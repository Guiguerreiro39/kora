import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import type { CheckResponse, ModelsResponse } from "../../shared/snapshot.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("Flow Studio HTTP server — real Kora repository", () => {
  const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });

  afterAll(async () => {
    await workerHost.dispose();
  });

  it("serves /api/health and discovers Kora's IntakeGeneration TLA+ model with sibling cfg and view", async () => {
    const healthRes = await app.request("/api/health");
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ status: "ok" });

    const modelsRes = await app.request("/api/models");
    expect(modelsRes.status).toBe(200);
    const body = (await modelsRes.json()) as ModelsResponse;

    const intakeModel = body.models.find((m) => m.entryPath.endsWith("IntakeGeneration.tla"));
    expect(intakeModel).toBeDefined();
    expect(intakeModel?.sourceKind).toBe("tla");
    expect(intakeModel?.cfgPath).toMatch(/IntakeGeneration\.cfg$/);
    expect(intakeModel?.viewPath).toMatch(/IntakeGeneration\.view\.mjs$/);
    expect(intakeModel?.title).toBe("Kora Async Draft Path Generation Lifecycle");
  });

  it("checks real IntakeGeneration.tla and produces exact quotient graph + fast warm rerun", async () => {
    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";

    const firstRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(firstRes.status).toBe(200);
    const first = (await firstRes.json()) as CheckResponse;

    expect(first.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(first.snapshot.schemaVersion).toBe(1);
    expect(first.snapshot.engine).toBe("tla-ts");
    expect(first.snapshot.sourceKind).toBe("tla");
    expect(first.snapshot.projection.mode).toBe("view");
    expect(first.snapshot.stats.distinctStates).toBe(3169);
    expect(first.snapshot.stats.truncated).toBe(false);
    expect(first.snapshot.quotientNodes).toHaveLength(10);
    expect(first.snapshot.groups.map((g) => g.label).sort()).toEqual([
      "Generating",
      "Idle",
      "Terminal",
    ]);
    expect(first.snapshot.quotientEdges).toHaveLength(23);
    // Intra-bucket transitions collapse into selfLoopActions, never self-loop edges
    expect(first.snapshot.quotientEdges.every((e) => e.source !== e.target)).toBe(true);
    expect(first.snapshot.quotientNodes.some((n) => n.selfLoopActions.length > 0)).toBe(true);
    // All 7 declared invariants hold
    expect(first.snapshot.invariants).toHaveLength(8);
    expect(first.snapshot.invariants.every((inv) => inv.outcome === "holds")).toBe(true);
    expect(first.snapshot.invariants).toContainEqual(
      expect.objectContaining({
        name: "Deadlock",
        kind: "deadlock",
        outcome: "holds",
        description: expect.any(String),
      }),
    );
    expect(first.snapshot.quotientNodes.every((n) => n.invariantStatus === "holds")).toBe(true);

    // Warm second run reuses the persistent worker thread
    const secondRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(secondRes.status).toBe(200);
    const second = (await secondRes.json()) as CheckResponse;
    expect(second.snapshot.stats.distinctStates).toBe(3169);
    expect(second.snapshot.quotientNodes).toHaveLength(10);
    expect(second.snapshot.quotientEdges).toHaveLength(23);
    expect(second.snapshot.stats.durationMs).toBeLessThan(1500);
  });
});

describe("Flow Studio HTTP server — isolated fixture repository", () => {
  let tmpDir = "";
  let disposeWorker: (() => Promise<void>) | null = null;

  afterAll(async () => {
    if (disposeWorker) {
      await disposeWorker();
    }
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  async function setupFixtureRepo() {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "kora-flow-studio-test-"));

    // 1. A .tla.ts model importing a sibling .machine.ts
    const tsDir = path.join(tmpDir, "api", "src", "counter");
    await fs.mkdir(tsDir, { recursive: true });
    await fs.writeFile(
      path.join(tsDir, "counter.machine.ts"),
      `export interface CounterState {
  count: number;
  phase: "idle" | "active";
}

export function advanceCounter(s: CounterState): CounterState {
  if (s.count >= 2) {
    return s;
  }
  return { count: s.count + 1, phase: "active" };
}
`,
      "utf8",
    );
    await fs.writeFile(
      path.join(tsDir, "counter.tla.ts"),
      `import { advanceCounter, type CounterState } from "./counter.machine.ts";

let state: CounterState = { count: 0, phase: "idle" };

export const tick = () => {
  state = advanceCounter(state);
};

export const reset = () => {
  state = { count: 0, phase: "idle" };
};

export const bounded = () => state.count <= 2;
`,
      "utf8",
    );

    // 2. A .tla model + .cfg + .view.mjs exercising holds, mayBreak, breaks, and self-loops
    const skillDir = path.join(tmpDir, ".agents", "skills", "verify-soundness", "model");
    await fs.mkdir(skillDir, { recursive: true });
    await fs.writeFile(
      path.join(skillDir, "Soundness.tla"),
      `---- MODULE Soundness ----
EXTENDS Integers
VARIABLES phase, level

Init == phase = "safe" /\\ level = 0

StepSafeLoop == phase = "safe" /\\ level = 0 /\\ phase' = "safe" /\\ level' = 1
EnterMixedOk == phase = "safe" /\\ level = 1 /\\ phase' = "mixed" /\\ level' = 1
EnterMixedBad == phase = "mixed" /\\ level = 1 /\\ phase' = "mixed" /\\ level' = 2
EnterBroken == phase = "mixed" /\\ level = 2 /\\ phase' = "broken" /\\ level' = 3
StayBroken == phase = "broken" /\\ level = 3 /\\ UNCHANGED <<phase, level>>

Next == StepSafeLoop \\/ EnterMixedOk \\/ EnterMixedBad \\/ EnterBroken \\/ StayBroken

LevelSafe == level <= 1
====
`,
      "utf8",
    );
    await fs.writeFile(
      path.join(skillDir, "Soundness.cfg"),
      `INIT Init
NEXT Next
INVARIANT LevelSafe
`,
      "utf8",
    );
    await fs.writeFile(
      path.join(skillDir, "Soundness.view.mjs"),
      `export const title = "Soundness Fixture";
export const colors = { Healthy: "blue", Danger: "pink" };
export const state = (v) => {
  if (v.phase === "safe") return "Safe Stage";
  if (v.phase === "mixed") return "Mixed Stage";
  return "Broken Stage";
};
export const group = (v) => (v.phase === "broken" ? "Danger" : "Healthy");
export const step = (action) => action;
`,
      "utf8",
    );

    const created = createFlowStudioApp({ repoRoot: tmpDir });
    disposeWorker = () => created.workerHost.dispose();
    return created.app;
  }

  it("discovers and checks .tla.ts + .machine.ts, computes sound holds/mayBreak/breaks, busts view cache, and enforces state cap", async () => {
    const app = await setupFixtureRepo();

    // Discovery
    const modelsRes = await app.request("/api/models");
    expect(modelsRes.status).toBe(200);
    const { models } = (await modelsRes.json()) as ModelsResponse;
    expect(models).toHaveLength(2);

    const tsModel = models.find((m) => m.entryPath === "api/src/counter/counter.tla.ts");
    expect(tsModel).toBeDefined();
    expect(tsModel?.sourceKind).toBe("tla-ts");
    expect(tsModel?.files.some((f) => f.path === "api/src/counter/counter.machine.ts")).toBe(true);

    // 1. Check .tla.ts model importing .machine.ts
    const tsCheckRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: tsModel?.id }),
    });
    expect(tsCheckRes.status).toBe(200);
    const tsCheck = (await tsCheckRes.json()) as CheckResponse;
    expect(tsCheck.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(tsCheck.compiledTla).toBeDefined();
    expect(tsCheck.compiledTla?.length).toBeGreaterThan(100);
    expect(tsCheck.snapshot.sourceKind).toBe("tla-ts");
    expect(tsCheck.snapshot.stats.distinctStates).toBe(3);
    expect(tsCheck.snapshot.projection.availableVariables).toContain("state");
    expect(tsCheck.snapshot.invariants).toEqual([
      expect.objectContaining({
        name: "bounded",
        kind: "invariant",
        outcome: "holds",
        description: expect.any(String),
      }),
    ]);

    // 2. Check soundness model: holds vs mayBreak vs breaks + self-loops + counterexample
    const soundnessId = ".agents/skills/verify-soundness/model/Soundness.tla";
    const soundRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: soundnessId }),
    });
    expect(soundRes.status).toBe(200);
    const sound = (await soundRes.json()) as CheckResponse;

    expect(sound.snapshot.stats.distinctStates).toBe(5);
    expect(sound.snapshot.quotientNodes).toHaveLength(3);

    const safeNode = sound.snapshot.quotientNodes.find((n) => n.label === "Safe Stage");
    const mixedNode = sound.snapshot.quotientNodes.find((n) => n.label === "Mixed Stage");
    const brokenNode = sound.snapshot.quotientNodes.find((n) => n.label === "Broken Stage");

    expect(safeNode).toMatchObject({
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 2,
      invariantStatus: "holds",
      brokenConcreteStateCount: 0,
      brokenInvariantNames: [],
    });
    expect(safeNode?.selfLoopActions).toEqual([
      expect.objectContaining({
        action: "StepSafeLoop",
        label: "StepSafeLoop",
        transitionCount: 1,
        description: expect.any(String),
      }),
    ]);

    expect(mixedNode).toMatchObject({
      isInitial: false,
      isTerminal: false,
      concreteStateCount: 2,
      invariantStatus: "mayBreak",
      brokenConcreteStateCount: 1,
      brokenInvariantNames: ["LevelSafe"],
    });
    expect(mixedNode?.selfLoopActions).toEqual([
      expect.objectContaining({
        action: "EnterMixedBad",
        label: "EnterMixedBad",
        transitionCount: 1,
        description: expect.any(String),
      }),
    ]);

    expect(brokenNode).toMatchObject({
      isInitial: false,
      isTerminal: true,
      concreteStateCount: 1,
      invariantStatus: "breaks",
      brokenConcreteStateCount: 1,
      brokenInvariantNames: ["LevelSafe"],
    });

    // Counterexample trace populated with changedVars & edge tagging
    const levelInv = sound.snapshot.invariants.find((i) => i.name === "LevelSafe");
    expect(levelInv?.outcome).toBe("broken");
    expect(levelInv?.counterexample?.steps.length).toBeGreaterThanOrEqual(3);
    expect(levelInv?.counterexample?.steps[1]?.changedVars).toEqual(["level"]);
    expect(
      sound.snapshot.quotientEdges.some((e) => e.onCounterexampleOf.includes("LevelSafe")),
    ).toBe(true);

    // 3. Cache-busting: override viewSource and confirm labels change immediately
    const updatedView = `
export const title = "Renamed Soundness View";
export const state = (v) => "Phase:" + v.phase;
export const group = () => "All";
`;
    const bustRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: soundnessId, viewSource: updatedView }),
    });
    expect(bustRes.status).toBe(200);
    const busted = (await bustRes.json()) as CheckResponse;
    expect(busted.snapshot.title).toBe("Renamed Soundness View");
    expect(busted.snapshot.quotientNodes.map((n) => n.label).sort()).toEqual([
      "Phase:broken",
      "Phase:mixed",
      "Phase:safe",
    ]);

    // 4. State cap truncation
    const cappedRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: soundnessId, limits: { maxStates: 2 } }),
    });
    expect(cappedRes.status).toBe(200);
    const capped = (await cappedRes.json()) as CheckResponse;
    expect(capped.snapshot.stats.truncated).toBe(true);
    expect(capped.snapshot.stats.capReason).toBe("state_limit");
    expect(capped.snapshot.stats.distinctStates).toBe(2);
  });
});
