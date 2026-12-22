import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import { FLOW_STUDIO_MCP_TOOL_NAMES } from "../../server/tool-core.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const tempDirs: string[] = [];
const hostsToDispose: Array<{ dispose(): Promise<void> }> = [];

afterEach(async () => {
  for (const host of hostsToDispose.splice(0)) {
    await host.dispose();
  }
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function callMcpJsonRpc(
  app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> },
  body: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const res = await app.request("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  const payload = text.trim().length > 0 ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: res.status, payload };
}

function parseToolJson(payload: Record<string, unknown>): Record<string, unknown> {
  const result = payload.result as {
    content?: Array<{ type: string; text?: string }>;
    isError?: boolean;
  };
  expect(result?.isError).not.toBe(true);
  const text = result?.content?.[0]?.text;
  expect(typeof text).toBe("string");
  return JSON.parse(text ?? "{}") as Record<string, unknown>;
}

describe("Flow Studio shared tool core & loopback /mcp server (#204)", () => {
  it("enforces loopback Host, Origin, and Sec-Fetch-Site guards on /mcp", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const badHost = await callMcpJsonRpc(
      app,
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { Host: "evil.example:4310" },
    );
    expect(badHost.status).toBe(403);

    const badOrigin = await callMcpJsonRpc(
      app,
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { Origin: "https://evil.example" },
    );
    expect(badOrigin.status).toBe(403);

    const badFetchSite = await callMcpJsonRpc(
      app,
      { jsonrpc: "2.0", id: 3, method: "tools/list" },
      { "Sec-Fetch-Site": "cross-site" },
    );
    expect(badFetchSite.status).toBe(403);
  });

  it("handles initialize, tools/list, and all 7 non-destructive tools against real Kora models and temp drafts", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-mcp-"));
    tempDirs.push(tmpDir);

    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    // 1. Initialize
    const init = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "vitest-mcp-client", version: "1.0.0" },
      },
    });
    expect(init.status).toBe(200);
    expect((init.payload.result as { serverInfo?: { name?: string } })?.serverInfo?.name).toBe(
      "kora-flow-studio",
    );

    // 2. tools/list
    const list = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    expect(list.status).toBe(200);
    const toolNames = (
      (list.payload.result as { tools?: Array<{ name: string }> })?.tools ?? []
    ).map((t) => t.name);
    for (const expectedName of FLOW_STUDIO_MCP_TOOL_NAMES) {
      expect(toolNames).toContain(expectedName);
    }

    // 3. list_models
    const modelsRes = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "list_models", arguments: {} },
    });
    const modelsJson = parseToolJson(modelsRes.payload) as { models: Array<{ id: string }> };
    expect(modelsJson.models.some((m) => m.id.includes("IntakeGeneration.tla"))).toBe(true);

    // 4. read_model
    const readRes = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "read_model",
        arguments: { path: ".agents/skills/verify-intake-generation/model/IntakeGeneration.cfg" },
      },
    });
    const readJson = parseToolJson(readRes.payload) as { content: string };
    expect(readJson.content).toContain("SPECIFICATION Spec");

    // 5. update_flow_brief (in-memory only)
    const briefRes = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "update_flow_brief",
        arguments: {
          sessionId: "sess-1",
          title: "Quiz Attempt Flow",
          tier: "A",
          actors: ["Learner", "Quiz API"],
          invariants: ["NoDoubleSubmit"],
        },
      },
    });
    const briefJson = parseToolJson(briefRes.payload) as {
      title: string;
      actors: string[];
      tier: string;
    };
    expect(briefJson.title).toBe("Quiz Attempt Flow");
    expect(briefJson.actors).toEqual(["Learner", "Quiz API"]);
    expect(briefJson.tier).toBe("A");

    // 6. check_draft in-memory WITHOUT writing to disk
    const draftPath = "web/src/features/draft-mcp/temp-counter.tla.ts";
    const draftSource = [
      "let count: number = 0;",
      "export function inc(): void {",
      "  if (count >= 2) return;",
      "  count = count + 1;",
      "}",
      "export function dec(): void {",
      "  if (count <= 0) return;",
      "  count = count - 1;",
      "}",
      "export function BoundedCount(): boolean {",
      "  return count >= 0 && count <= 2;",
      "}",
    ].join("\n");

    const checkRes = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "check_draft",
        arguments: {
          modelId: draftPath,
          sourceKind: "tla-ts",
          entryPath: draftPath,
          files: { [draftPath]: draftSource },
        },
      },
    });
    const checkJson = parseToolJson(checkRes.payload) as {
      snapshot: { stats: { distinctStates: number } };
    };
    expect(checkJson.snapshot.stats.distinctStates).toBe(3);

    // Confirm nothing was written to disk
    await expect(fs.access(path.join(REPO_ROOT, draftPath))).rejects.toThrow();

    // 7. audit_draft_vacuity (5-layer audit)
    const auditRes = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: {
        name: "audit_draft_vacuity",
        arguments: { modelId: draftPath },
      },
    });
    const auditJson = parseToolJson(auditRes.payload) as {
      layers: Array<{ layer: string; status: string }>;
    };
    expect(auditJson.layers).toHaveLength(5);
    expect(auditJson.layers.map((l) => l.layer)).toEqual([
      "dead_actions",
      "non_stuttering",
      "positive_scenarios",
      "implication_antecedents",
      "mutant_kills",
    ]);

    // 8. simulate_trace (initial + walk)
    const walkRes = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: {
        name: "simulate_trace",
        arguments: {
          modelId: draftPath,
          mode: "walk",
          actions: ["inc", "inc", "dec"],
        },
      },
    });
    const walkJson = parseToolJson(walkRes.payload) as {
      found: boolean;
      trace?: { steps: Array<{ action: string }> };
    };
    expect(walkJson.found).toBe(true);
    expect(walkJson.trace?.steps.map((s) => s.action)).toEqual(["Init", "inc", "inc", "dec"]);

    // 9. propose_save_and_tdd_kit (ZERO disk writes!)
    const targetDir = "web/src/features/draft-mcp-nonexistent";
    const proposeRes = await callMcpJsonRpc(app, {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: {
        name: "propose_save_and_tdd_kit",
        arguments: {
          modelId: draftPath,
          tier: "A",
          targetDir,
          baseName: "temp-counter",
        },
      },
    });
    const proposeJson = parseToolJson(proposeRes.payload) as {
      tier: string;
      files: Array<{ path: string; diff: string; writable: boolean }>;
      contracts: Array<{ name: string; claim: string }>;
      handoffMarkdown: string;
    };
    expect(proposeJson.tier).toBe("A");
    expect(proposeJson.files.length).toBeGreaterThanOrEqual(4);
    expect(proposeJson.contracts.length).toBeGreaterThan(0);
    expect(proposeJson.handoffMarkdown.length).toBeGreaterThan(0);
    // Zero disk mutation!
    await expect(fs.access(path.join(REPO_ROOT, targetDir))).rejects.toThrow();
  });
});
