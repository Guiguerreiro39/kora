import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import {
  buildTraceValidationSpec,
  JavaTlcRunner,
  parseNdjsonTrace,
  type TlcRunner,
} from "../../server/tlc-runner.ts";
import type { TddKitResponse, TraceValidationResponse } from "../../shared/snapshot.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const hostsToDispose: Array<{ dispose(): Promise<void> }> = [];

afterEach(async () => {
  for (const host of hostsToDispose.splice(0)) {
    await host.dispose();
  }
});

describe("Flow Studio Tier B NDJSON trace validation & handoff polish (#208)", () => {
  it("parses NDJSON, rejects invalid JSON / prototype keys, and generates a pure TLA+ wrapper spec", () => {
    const entries = parseNdjsonTrace(
      [
        '{"action":"Init","vars":{"dbStatus":"in_progress","quota":0}}',
        '{"action":"ReserveQuota","vars":{"dbStatus":"in_progress","quota":1}}',
      ].join("\n"),
    );
    expect(entries).toHaveLength(2);
    expect(entries[1].action).toBe("ReserveQuota");

    expect(() => parseNdjsonTrace("{bad json")).toThrow(/line 1/i);
    expect(() => parseNdjsonTrace('{"__proto__":{"polluted":true}}')).toThrow(/prototype/i);
    expect(() => parseNdjsonTrace("   \n  ")).toThrow(/empty/i);

    const spec = buildTraceValidationSpec({
      moduleName: "IntakeGeneration",
      configSource: "CONSTANTS\n  MaxRuns = 2\nINVARIANT TypeOK",
      entries,
    });
    expect(spec.wrapperName).toBe("IntakeGenerationTraceCheck");
    expect(spec.wrapperTla).toContain("EXTENDS IntakeGeneration, Naturals, Sequences");
    expect(spec.wrapperTla).toContain("traceLog ==");
    expect(spec.wrapperTla).not.toContain("TraceNotFinished");
    expect(spec.wrapperCfg).toContain("INIT TraceInit");
    expect(spec.wrapperCfg).toContain("NEXT TraceNext");

    const singularSpec = buildTraceValidationSpec({
      moduleName: "Demo",
      configSource: "CONSTANT\n  Limit = 3\nCHECK_DEADLOCK FALSE\nINIT Init",
      entries,
    });
    expect(singularSpec.wrapperCfg).toContain("CONSTANT\n  Limit = 3");
    expect(singularSpec.wrapperCfg).toContain("CHECK_DEADLOCK FALSE");
    expect(singularSpec.wrapperCfg.match(/CHECK_DEADLOCK/g)).toHaveLength(1);
  });

  it("validates NDJSON traces via injectable tlcRunner and includes cross-check status in Tier B handoff Markdown", async () => {
    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";
    const mockRunner: TlcRunner = {
      runCrossCheck: vi.fn(async (input) => ({
        modelId: input.modelId,
        status: "holds" as const,
        comparison: "match" as const,
        tlaTsDistinctStates: input.tlaTsDistinctStates,
        tlcDistinctStates: input.tlaTsDistinctStates,
        tlaTsBrokenInvariants: [],
        tlcBrokenInvariants: [],
        mismatchReasons: [],
        durationMs: 25,
      })),
      runTraceValidation: vi.fn(async (input): Promise<TraceValidationResponse> => {
        const entries = parseNdjsonTrace(input.ndjson);
        const diverges = input.ndjson.includes("BAD_STEP");
        return {
          modelId: input.modelId,
          status: diverges ? "diverged" : "valid",
          totalSteps: entries.length,
          matchedSteps: diverges ? 1 : entries.length,
          ...(diverges ? { divergingStepIndex: 1, reason: "Diverged at step 1." } : {}),
          durationMs: 30,
          trace: {
            id: "tv-1",
            title: diverges ? "Trace diverged at step 1" : "Validated runtime trace",
            tone: diverges ? "counterexample" : "witness",
            steps: entries.map((e, idx) => ({
              stepIndex: idx,
              action: e.action ?? "Step",
              signature: e.action ?? "Step",
              label: e.action ?? "Step",
              quotientNodeId: "Intake idle",
              concreteStateId: `tv-${idx}`,
              vars: e.vars,
              changedVars: idx > 0 ? ["quota"] : [],
            })),
          },
        };
      }),
    };

    const { app, workerHost } = createFlowStudioApp({
      repoRoot: REPO_ROOT,
      tlcRunner: mockRunner,
    });
    hostsToDispose.push(workerHost);

    // Check model & run cross-check so handoff picks it up
    await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    await app.request(`/api/models/${encodeURIComponent(modelId)}/tlc-crosscheck`, {
      method: "POST",
    });

    // 1. Valid trace
    const validRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/trace-validate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ndjson:
            '{"action":"Init","vars":{"quota":0}}\n{"action":"ReserveQuota","vars":{"quota":1}}',
        }),
      },
    );
    expect(validRes.status).toBe(200);
    const valid = (await validRes.json()) as TraceValidationResponse;
    expect(valid.status).toBe("valid");
    expect(valid.matchedSteps).toBe(2);

    // 2. Diverging trace
    const divRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/trace-validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ndjson: '{"action":"Init","vars":{"quota":0}}\n{"action":"BAD_STEP","vars":{"quota":99}}',
      }),
    });
    expect(divRes.status).toBe(200);
    const div = (await divRes.json()) as TraceValidationResponse;
    expect(div.status).toBe("diverged");
    expect(div.divergingStepIndex).toBe(1);

    // 3. Invalid NDJSON returns 400
    const badRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/trace-validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ndjson: "not-json" }),
    });
    expect(badRes.status).toBe(400);

    // 4. Tier B TDD kit handoffMarkdown contains TLC cross-check status & trace-validation command
    const kitRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/tdd-kit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tier: "B" }),
    });
    expect(kitRes.status).toBe(200);
    const kit = (await kitRes.json()) as TddKitResponse;
    expect(kit.handoffMarkdown).toContain("Java TLC Cross-Check & Trace Validation");
    expect(kit.handoffMarkdown).toContain("**match**");
    expect(kit.handoffMarkdown).toContain("trace-validate");
  });

  it("degrades cleanly to status='unavailable' when Java or tla2tools.jar is missing", async () => {
    const runner = new JavaTlcRunner({
      env: { PATH: "/nonexistent", JAVA: "/nonexistent/java", TLA2TOOLS: "/nonexistent/jar" },
    });
    const res = await runner.runTraceValidation({
      modelId: "Demo.tla",
      jobContext: {
        sourceKind: "tla",
        entryPath: "Demo.tla",
        entrySource: "---- MODULE Demo ----\n====",
        extraFiles: {},
      },
      ndjson: '{"action":"Init","vars":{"x":0}}',
    });
    expect(res.status).toBe("unavailable");
    expect(res.diagnostic).toMatch(/java/i);
  });
});
