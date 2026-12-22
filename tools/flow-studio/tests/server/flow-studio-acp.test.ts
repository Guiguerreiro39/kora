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
});
