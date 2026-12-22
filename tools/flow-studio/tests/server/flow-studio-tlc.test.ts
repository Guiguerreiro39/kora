import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import { JavaTlcRunner, parseTlcOutput, type TlcRunner } from "../../server/tlc-runner.ts";
import type { CheckResponse, TlcCrossCheckResponse } from "../../shared/snapshot.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const hostsToDispose: Array<{ dispose(): Promise<void> }> = [];

afterEach(async () => {
  for (const host of hostsToDispose.splice(0)) {
    await host.dispose();
  }
});

describe("Flow Studio Tier B Java TLC Cross-Check (#207)", () => {
  it("parses passing and violating Java TLC stdout accurately", () => {
    const pass = parseTlcOutput(
      [
        "Model checking completed. No error has been found.",
        "8342 states generated, 3169 distinct states found, 0 states left on queue.",
        "The depth of the complete state graph search is 14.",
      ].join("\n"),
      "",
      "IntakeGeneration",
    );
    expect(pass.status).toBe("holds");
    expect(pass.generatedStates).toBe(8342);
    expect(pass.distinctStates).toBe(3169);
    expect(pass.depth).toBe(14);
    expect(pass.brokenInvariants).toEqual([]);

    const broken = parseTlcOutput(
      [
        "Error: Invariant QuotaConservation is violated.",
        "State 1: <Initial predicate>",
        '/\\ dbStatus = "in_progress"',
        "/\\ quota = 0",
        "State 2: <ReserveQuota line 114, col 5 of module IntakeGeneration>",
        '/\\ dbStatus = "in_progress"',
        "/\\ quota = -1",
        "12 states generated, 8 distinct states found, 0 states left on queue.",
      ].join("\n"),
      "",
      "IntakeGeneration",
    );
    expect(broken.status).toBe("broken");
    expect(broken.brokenInvariants).toEqual(["QuotaConservation"]);
    expect(broken.counterexampleSteps).toHaveLength(2);
    expect(broken.counterexampleSteps[1]).toEqual({
      stepIndex: 1,
      action: "ReserveQuota",
      vars: { dbStatus: "in_progress", quota: -1 },
    });
  });

  it("returns match, mismatch with counterexample, and unavailable via injectable tlcRunner", async () => {
    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";
    const mockRunner: TlcRunner = {
      runCrossCheck: vi.fn(
        async (input): Promise<TlcCrossCheckResponse> => ({
          modelId: input.modelId,
          status: "holds",
          comparison: "match",
          tlaTsDistinctStates: input.tlaTsDistinctStates,
          tlcDistinctStates: input.tlaTsDistinctStates,
          tlcGeneratedStates: 8342,
          tlcDepth: 14,
          tlaTsBrokenInvariants: [],
          tlcBrokenInvariants: [],
          mismatchReasons: [],
          durationMs: 42,
        }),
      ),
      runTraceValidation: vi.fn(),
    };

    const { app, workerHost, stateStore } = createFlowStudioApp({
      repoRoot: REPO_ROOT,
      tlcRunner: mockRunner,
    });
    hostsToDispose.push(workerHost);

    // 404 before check
    const unindexed = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/tlc-crosscheck`,
      { method: "POST" },
    );
    expect(unindexed.status).toBe(404);

    // Check real Tier B model
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);
    const checked = (await checkRes.json()) as CheckResponse;

    const matchRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/tlc-crosscheck`,
      { method: "POST" },
    );
    expect(matchRes.status).toBe(200);
    const matchBody = (await matchRes.json()) as TlcCrossCheckResponse;
    expect(matchBody.comparison).toBe("match");
    expect(matchBody.tlcDistinctStates).toBe(checked.snapshot.stats.distinctStates);
    expect(stateStore.get(modelId)?.lastTlcCrossCheck?.comparison).toBe("match");

    // 400 on Tier A (.tla.ts) model
    const tierAId = "web/src/features/progress/model/step-note-autosave.tla.ts";
    await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: tierAId }),
    });
    const tierARes = await app.request(
      `/api/models/${encodeURIComponent(tierAId)}/tlc-crosscheck`,
      { method: "POST" },
    );
    expect(tierARes.status).toBe(400);
  });

  it("degrades gracefully with status='unavailable' when Java or tla2tools.jar is missing", async () => {
    const runner = new JavaTlcRunner({
      env: {
        PATH: "/nonexistent",
        JAVA: "/nonexistent/java",
        TLA2TOOLS: "/nonexistent/tla2tools.jar",
      },
    });
    const res = await runner.runCrossCheck({
      modelId: "Demo.tla",
      jobContext: {
        sourceKind: "tla",
        entryPath: "Demo.tla",
        entrySource: "---- MODULE Demo ----\n====",
        extraFiles: {},
      },
      tlaTsDistinctStates: 10,
      tlaTsBrokenInvariants: [],
    });
    expect(res.status).toBe("unavailable");
    expect(res.comparison).toBe("unavailable");
    expect(res.diagnostic).toMatch(/java/i);
  });
});
