import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { detectAcpProviders, evaluateAcpPermission } from "../../server/acp-runner.ts";
import { createFlowStudioApp } from "../../server/app.ts";
import type {
  AcpProvidersResponse,
  ArchitectSessionState,
  ArchitectStreamEvent,
} from "../../shared/snapshot.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const FIXTURE_AGENT = path.resolve(import.meta.dirname, "../fixtures/mock-acp-agent.mjs");

const disposables: Array<{ dispose(): Promise<void> }> = [];

afterEach(async () => {
  for (const item of disposables.splice(0)) {
    await item.dispose();
  }
});

function parseSseEvents(raw: string): ArchitectStreamEvent[] {
  const events: ArchitectStreamEvent[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("data: ")) {
      events.push(JSON.parse(trimmed.slice(6)) as ArchitectStreamEvent);
    }
  }
  return events;
}

describe("Flow Studio local ACP runner & permission sandbox (#205)", () => {
  it("auto-detects local ACP providers, respects FLOW_STUDIO_ACP_COMMAND, and degrades cleanly when missing", () => {
    const empty = detectAcpProviders({
      env: {},
      whichFn: () => null,
    });
    expect(empty.hasAvailableProvider).toBe(false);
    expect(empty.defaultProviderId).toBeNull();
    expect(empty.setupHint).toMatch(/agy acp/i);

    const detected = detectAcpProviders({
      env: { FLOW_STUDIO_ACP_COMMAND: `"${process.execPath}" "${FIXTURE_AGENT}"` },
      whichFn: (bin) =>
        bin === "agy" ? "/usr/local/bin/agy" : bin === process.execPath ? bin : null,
    });
    expect(detected.hasAvailableProvider).toBe(true);
    expect(detected.defaultProviderId).toBe("env");
    expect(detected.providers.find((p) => p.id === "agy")?.available).toBe(true);
    expect(detected.providers.find((p) => p.id === "cursor")?.available).toBe(false);
  });

  it("enforces strict permission sandboxing on safe MCP tools vs shell/write requests", () => {
    const safe = evaluateAcpPermission({
      sessionId: "s1",
      toolCall: {
        toolCallId: "t1",
        name: "kora-flow-studio__audit_draft_vacuity",
        kind: "other",
      },
      options: [
        { optionId: "a", name: "Allow", kind: "allow_once" },
        { optionId: "d", name: "Deny", kind: "reject_once" },
      ],
    });
    expect(safe.allowed).toBe(true);
    expect(safe.response.outcome).toEqual({ outcome: "selected", optionId: "a" });

    const shell = evaluateAcpPermission({
      sessionId: "s1",
      toolCall: { toolCallId: "t2", name: "bash", kind: "execute" },
      options: [
        { optionId: "a", name: "Allow", kind: "allow_once" },
        { optionId: "d", name: "Deny", kind: "reject_once" },
      ],
    });
    expect(shell.allowed).toBe(false);
    expect(shell.response.outcome).toEqual({ outcome: "selected", optionId: "d" });

    const disguisedWrite = evaluateAcpPermission({
      sessionId: "s1",
      toolCall: { toolCallId: "t3", name: "check_draft", kind: "edit" },
      options: [
        { optionId: "a", name: "Allow", kind: "allow_once" },
        { optionId: "d", name: "Deny", kind: "reject_once" },
      ],
    });
    expect(disguisedWrite.allowed).toBe(false);
    expect(disguisedWrite.response.outcome).toEqual({ outcome: "selected", optionId: "d" });
  });

  it("returns 503 with setupHint gracefully when no ACP CLI is installed", async () => {
    const { app, workerHost, agentRunner } = createFlowStudioApp({
      repoRoot: REPO_ROOT,
      env: {},
      whichFn: () => null,
    });
    disposables.push(workerHost, agentRunner);

    const providersRes = await app.request("/api/agent/providers");
    expect(providersRes.status).toBe(200);
    const providers = (await providersRes.json()) as AcpProvidersResponse;
    expect(providers.hasAvailableProvider).toBe(false);

    const sessionRes = await app.request("/api/agent/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tier: "A" }),
    });
    expect(sessionRes.status).toBe(503);
    const errBody = (await sessionRes.json()) as { error: string; setupHint: string };
    expect(errBody.setupHint).toMatch(/FLOW_STUDIO_ACP_COMMAND/);
  });

  it("runs real ACP JSON-RPC handshake over stdio, registers /mcp, enforces permission denies, streams SSE, and cancels cleanly", async () => {
    const mcpUrl = "http://127.0.0.1:4310/mcp";
    const { app, workerHost, agentRunner } = createFlowStudioApp({
      repoRoot: REPO_ROOT,
      mcpUrl,
      env: {
        ...process.env,
        FLOW_STUDIO_ACP_COMMAND: `"${process.execPath}" "${FIXTURE_AGENT}"`,
      },
      whichFn: (bin) => (bin === process.execPath ? bin : null),
    });
    disposables.push(workerHost, agentRunner);

    // 1. Create session
    const createRes = await app.request("/api/agent/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerId: "env",
        tier: "A",
        brief: { title: "Draft Quiz Flow", actors: ["Learner"] },
      }),
    });
    expect(createRes.status).toBe(201);
    const session = (await createRes.json()) as ArchitectSessionState;
    expect(session.brief.title).toBe("Draft Quiz Flow");

    // 2. Update brief
    const briefRes = await app.request(`/api/agent/sessions/${session.sessionId}/brief`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invariants: ["NoDoubleSubmit"] }),
    });
    expect(briefRes.status).toBe(200);
    const updated = (await briefRes.json()) as ArchitectSessionState;
    expect(updated.brief.invariants).toEqual(["NoDoubleSubmit"]);

    // 3. Send message and inspect streamed SSE events
    const msgRes = await app.request(`/api/agent/sessions/${session.sessionId}/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Design the quiz submission flow", mode: "generate_draft" }),
    });
    expect(msgRes.status).toBe(200);
    expect(msgRes.headers.get("content-type")).toContain("text/event-stream");
    const sseText = await msgRes.text();
    const events = parseSseEvents(sseText);

    expect(events.some((e) => e.type === "thought")).toBe(true);
    const permissions = events.filter((e) => e.type === "permission");
    expect(permissions).toHaveLength(3);
    expect(permissions.find((p) => p.toolName === "check_draft")?.allowed).toBe(true);
    expect(permissions.find((p) => p.toolName === "bash")?.allowed).toBe(false);
    expect(permissions.find((p) => p.toolName === "write_file")?.allowed).toBe(false);

    const textChunk = events
      .filter((e) => e.type === "text")
      .map((e) => e.text)
      .join("");
    const fixtureReport = JSON.parse(textChunk) as {
      mcpServers: Array<{ type: string; name: string; url: string }>;
      safePerm: { outcome: string; optionId: string };
      shellPerm: { outcome: string; optionId: string };
      writePerm: { outcome: string; optionId: string };
    };
    expect(fixtureReport.mcpServers).toEqual([
      { type: "http", name: "kora-flow-studio", url: mcpUrl, headers: [] },
    ]);
    expect(fixtureReport.safePerm).toEqual({ outcome: "selected", optionId: "allow-1" });
    expect(fixtureReport.shellPerm).toEqual({ outcome: "selected", optionId: "deny-2" });
    expect(fixtureReport.writePerm).toEqual({ outcome: "selected", optionId: "deny-3" });
    expect(events.some((e) => e.type === "done")).toBe(true);

    // 4. Cancel route responds cleanly
    const cancelRes = await app.request(`/api/agent/sessions/${session.sessionId}/cancel`, {
      method: "POST",
    });
    expect(cancelRes.status).toBe(200);
  });

  it("decouples turn execution from SSE disconnect, lists sessions, and replays buffered + live events via GET /events", async () => {
    const { app, workerHost, agentRunner } = createFlowStudioApp({
      repoRoot: REPO_ROOT,
      mcpUrl: "http://127.0.0.1:4310/mcp",
      env: {
        ...process.env,
        FLOW_STUDIO_ACP_COMMAND: `"${process.execPath}" "${FIXTURE_AGENT}"`,
      },
      whichFn: (bin) => (bin === process.execPath ? bin : null),
    });
    disposables.push(workerHost, agentRunner);

    const createRes = await app.request("/api/agent/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerId: "env",
        tier: "A",
        brief: { title: "Detached Flow" },
      }),
    });
    expect(createRes.status).toBe(201);
    const session = (await createRes.json()) as ArchitectSessionState;

    // 404 for unknown session events and 400 for invalid `after` cursor
    const missingEventsRes = await app.request("/api/agent/sessions/does-not-exist/events");
    expect(missingEventsRes.status).toBe(404);
    const badCursorRes = await app.request(
      `/api/agent/sessions/${session.sessionId}/events?after=-1`,
    );
    expect(badCursorRes.status).toBe(400);

    // Start slow turn and immediately disconnect after reading the first chunk
    const msgRes = await app.request(`/api/agent/sessions/${session.sessionId}/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "SLOW_DETACH test turn", mode: "chat" }),
    });
    expect(msgRes.status).toBe(200);
    const reader = msgRes.body?.getReader();
    if (!reader) {
      throw new Error("Expected SSE response body reader");
    }
    const firstChunk = await reader.read();
    expect(firstChunk.done).toBe(false);
    await reader.cancel();

    // Session should still be active on the server after disconnect
    const listRes = await app.request("/api/agent/sessions");
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      sessions: Array<{
        sessionId: string;
        providerId: string;
        tier: string;
        brief: { title: string };
        activeTurn: boolean;
        hasDraft: boolean;
        hasProposal: boolean;
        updatedAt: number;
      }>;
    };
    const listed = listBody.sessions.find((s) => s.sessionId === session.sessionId);
    expect(listed).toMatchObject({
      sessionId: session.sessionId,
      providerId: "env",
      tier: "A",
      brief: { title: "Detached Flow" },
      activeTurn: true,
      hasDraft: false,
      hasProposal: false,
    });
    expect(typeof listed?.updatedAt).toBe("number");

    // Concurrent message while activeTurn=true returns 409
    const conflictRes = await app.request(`/api/agent/sessions/${session.sessionId}/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Second turn while busy", mode: "chat" }),
    });
    expect(conflictRes.status).toBe(409);

    // Re-attach mid-turn via GET /events and receive full replay + live tail until done
    const eventsRes = await app.request(`/api/agent/sessions/${session.sessionId}/events`);
    expect(eventsRes.status).toBe(200);
    expect(eventsRes.headers.get("content-type")).toContain("text/event-stream");
    const replayed = parseSseEvents(await eventsRes.text());
    expect(replayed.some((e) => e.type === "thought")).toBe(true);
    expect(replayed.some((e) => e.type === "tool_call" && e.status === "running")).toBe(true);
    expect(replayed.some((e) => e.type === "permission" && e.allowed)).toBe(true);
    expect(replayed.some((e) => e.type === "tool_call" && e.status === "completed")).toBe(true);
    expect(
      replayed
        .filter((e) => e.type === "text")
        .map((e) => e.text)
        .join(""),
    ).toBe("Completed after client disconnect.");
    expect(replayed.some((e) => e.type === "done" && e.stopReason === "end_turn")).toBe(true);

    // Post-turn replay with `after` cursor skips earlier events and closes cleanly
    const tailRes = await app.request(
      `/api/agent/sessions/${session.sessionId}/events?after=${replayed.length - 1}`,
    );
    expect(tailRes.status).toBe(200);
    const tailEvents = parseSseEvents(await tailRes.text());
    expect(tailEvents).toHaveLength(1);
    expect(tailEvents[0]?.type).toBe("done");

    // GET session snapshot includes thoughts, toolEvents, permissions, and text
    const sessionRes = await app.request(`/api/agent/sessions/${session.sessionId}`);
    const finalSession = (await sessionRes.json()) as ArchitectSessionState & {
      messages: Array<{ permissions?: Array<{ toolName: string; allowed: boolean }> }>;
    };
    expect(finalSession.activeTurn).toBe(false);
    const assistantMsg = finalSession.messages.find((m) => m.role === "assistant");
    expect(assistantMsg?.text).toBe("Completed after client disconnect.");
    expect(assistantMsg?.thoughts?.length).toBeGreaterThan(0);
    expect(assistantMsg?.toolEvents?.length).toBeGreaterThanOrEqual(2);
    expect(assistantMsg?.permissions).toEqual([
      expect.objectContaining({ toolName: "check_draft", allowed: true }),
    ]);
  });

  it("cancels a hung turn immediately on POST /cancel and aborts orphaned turns after FLOW_STUDIO_ACP_TURN_TIMEOUT_MS", async () => {
    const { app, workerHost, agentRunner } = createFlowStudioApp({
      repoRoot: REPO_ROOT,
      mcpUrl: "http://127.0.0.1:4310/mcp",
      env: {
        ...process.env,
        FLOW_STUDIO_ACP_COMMAND: `"${process.execPath}" "${FIXTURE_AGENT}"`,
        FLOW_STUDIO_ACP_TURN_TIMEOUT_MS: "180",
      },
      whichFn: (bin) => (bin === process.execPath ? bin : null),
    });
    disposables.push(workerHost, agentRunner);

    // 1. Explicit cancel stops hung turn immediately
    const s1 = (await (
      await app.request("/api/agent/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: "env", tier: "A", brief: { title: "Cancel Test" } }),
      })
    ).json()) as ArchitectSessionState;

    const msg1 = await app.request(`/api/agent/sessions/${s1.sessionId}/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "HANG_FOREVER cancel me", mode: "chat" }),
    });
    const reader1 = msg1.body?.getReader();
    if (!reader1) {
      throw new Error("Expected SSE response body reader");
    }
    await reader1.read();
    await reader1.cancel();

    const t0 = Date.now();
    const cancelRes = await app.request(`/api/agent/sessions/${s1.sessionId}/cancel`, {
      method: "POST",
    });
    expect(cancelRes.status).toBe(200);
    const replay1 = parseSseEvents(
      await (await app.request(`/api/agent/sessions/${s1.sessionId}/events`)).text(),
    );
    expect(Date.now() - t0).toBeLessThan(150);
    expect(replay1.some((e) => e.type === "done" && e.stopReason === "cancelled")).toBe(true);

    // 2. Safety timeout aborts hung turn automatically without client cancel
    const s2 = (await (
      await app.request("/api/agent/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: "env", tier: "A", brief: { title: "Timeout Test" } }),
      })
    ).json()) as ArchitectSessionState;

    const msg2 = await app.request(`/api/agent/sessions/${s2.sessionId}/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "HANG_FOREVER timeout me", mode: "chat" }),
    });
    const reader2 = msg2.body?.getReader();
    if (!reader2) {
      throw new Error("Expected SSE response body reader");
    }
    await reader2.read();
    await reader2.cancel();

    const replay2 = parseSseEvents(
      await (await app.request(`/api/agent/sessions/${s2.sessionId}/events`)).text(),
    );
    expect(replay2.some((e) => e.type === "error" && /timed out/i.test(e.message))).toBe(true);
    const afterTimeout = (await (
      await app.request(`/api/agent/sessions/${s2.sessionId}`)
    ).json()) as ArchitectSessionState;
    expect(afterTimeout.activeTurn).toBe(false);
    expect(afterTimeout.eventOffset).toBe(0);
  });

  it("resets transport cleanly when cancelling or timing out during ensureConnected without unhandled rejections", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      const { app, workerHost, agentRunner } = createFlowStudioApp({
        repoRoot: REPO_ROOT,
        mcpUrl: "http://127.0.0.1:4310/mcp",
        env: {
          ...process.env,
          FLOW_STUDIO_ACP_COMMAND: `"${process.execPath}" "${FIXTURE_AGENT}"`,
          FLOW_STUDIO_ACP_TURN_TIMEOUT_MS: "150",
          MOCK_ACP_HANG_INIT: "1",
        },
        whichFn: (bin) => (bin === process.execPath ? bin : null),
      });
      disposables.push(workerHost, agentRunner);

      // 1. Cancel during initialize handshake (internal.acpSession is still null)
      const s1 = (await (
        await app.request("/api/agent/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ providerId: "env", tier: "A", brief: { title: "Cancel Init" } }),
        })
      ).json()) as ArchitectSessionState;

      const msg1 = await app.request(`/api/agent/sessions/${s1.sessionId}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "hello", mode: "chat" }),
      });
      const reader1 = msg1.body?.getReader();
      await reader1?.cancel();

      const cancelRes = await app.request(`/api/agent/sessions/${s1.sessionId}/cancel`, {
        method: "POST",
      });
      expect(cancelRes.status).toBe(200);
      const replay1 = parseSseEvents(
        await (await app.request(`/api/agent/sessions/${s1.sessionId}/events`)).text(),
      );
      expect(replay1.some((e) => e.type === "done" && e.stopReason === "cancelled")).toBe(true);

      // 2. Timeout during initialize handshake
      const s2 = (await (
        await app.request("/api/agent/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ providerId: "env", tier: "A", brief: { title: "Timeout Init" } }),
        })
      ).json()) as ArchitectSessionState;

      const msg2 = await app.request(`/api/agent/sessions/${s2.sessionId}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "hello", mode: "chat" }),
      });
      const reader2 = msg2.body?.getReader();
      await reader2?.cancel();

      const replay2 = parseSseEvents(
        await (await app.request(`/api/agent/sessions/${s2.sessionId}/events`)).text(),
      );
      expect(replay2.some((e) => e.type === "error" && /timed out/i.test(e.message))).toBe(true);
      await new Promise((r) => setTimeout(r, 40));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
