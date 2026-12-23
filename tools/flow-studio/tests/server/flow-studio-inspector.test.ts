import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import { projectToSnapshotWithIndex, type RawWorkerCheckOutput } from "../../server/projector.ts";
import { StateStore } from "../../server/state-store.ts";
import type { BucketStatesResponse, CheckResponse } from "../../shared/snapshot.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("Flow Studio zero-config projection, variable override & bucket state inspection", () => {
  const { app: realApp, workerHost: realWorkerHost } = createFlowStudioApp({
    repoRoot: REPO_ROOT,
  });

  let tmpDir = "";
  let disposeFixtureWorker: (() => Promise<void>) | null = null;

  afterAll(async () => {
    await realWorkerHost.dispose();
    if (disposeFixtureWorker) {
      await disposeFixtureWorker();
    }
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  async function setupInspectorFixtureRepo() {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "kora-flow-studio-inspector-"));

    // 1. Small viewless model (<= 60 states) -> auto mode: "raw"
    const smallDir = path.join(tmpDir, "web", "src", "features", "toggle", "model");
    await fs.mkdir(smallDir, { recursive: true });
    await fs.writeFile(
      path.join(smallDir, "toggle.tla.ts"),
      `let mode: "off" | "on" = "off";
let count = 0;

export const flip = () => {
  if (mode === "off") {
    mode = "on";
    if (count < 2) {
      count = count + 1;
    }
  } else {
    mode = "off";
  }
};

export const countBounded = () => count <= 2;
`,
      "utf8",
    );

    // 2. Larger viewless model (> 60 states, 84+ states) with string enum + boolean control vars + numeric counters
    const autosaveDir = path.join(tmpDir, "web", "src", "features", "progress", "model");
    await fs.mkdir(autosaveDir, { recursive: true });
    await fs.writeFile(
      path.join(autosaveDir, "step-note-autosave.tla.ts"),
      `let status: "idle" | "saving" | "error" = "idle";
let dirty = false;
let localVersion = 0;
let serverVersion = 0;

export const edit = () => {
  if (localVersion < 6) {
    localVersion = localVersion + 1;
    dirty = true;
  }
};

export const startSave = () => {
  if (status === "idle" && dirty) {
    status = "saving";
    dirty = false;
  }
};

export const saveOk = () => {
  if (status === "saving") {
    serverVersion = localVersion;
    status = "idle";
  }
};

export const saveFail = () => {
  if (status === "saving") {
    status = "error";
    dirty = true;
  }
};

export const retry = () => {
  if (status === "error") {
    status = "saving";
    dirty = false;
  }
};

export const serverNeverAhead = () => serverVersion <= localVersion;
`,
      "utf8",
    );

    // 3. Multi-invariant violation + deadlock TLA+ fixture (isContinued: true)
    const multiDir = path.join(tmpDir, ".agents", "skills", "verify-multi-inv", "model");
    await fs.mkdir(multiDir, { recursive: true });
    await fs.writeFile(
      path.join(multiDir, "MultiViolation.tla"),
      `---- MODULE MultiViolation ----
EXTENDS Integers
VARIABLES phase, x, y

Init == phase = "start" /\\ x = 0 /\\ y = 0

BumpX == x < 2 /\\ x' = x + 1 /\\ y' = y /\\ phase' = IF x + 1 >= 2 THEN "bad_x" ELSE "mid"
BumpY == y < 2 /\\ y' = y + 1 /\\ x' = x /\\ phase' = IF y + 1 >= 2 THEN "bad_y" ELSE "mid"

Next == BumpX \\/ BumpY

AlwaysNonNegative == x >= 0 /\\ y >= 0
XWithinLimit == x <= 1
YWithinLimit == y <= 1
====
`,
      "utf8",
    );
    await fs.writeFile(
      path.join(multiDir, "MultiViolation.cfg"),
      `INIT Init
NEXT Next
INVARIANT AlwaysNonNegative
INVARIANT XWithinLimit
INVARIANT YWithinLimit
`,
      "utf8",
    );

    const created = createFlowStudioApp({ repoRoot: tmpDir });
    disposeFixtureWorker = () => created.workerHost.dispose();
    return created.app;
  }

  it("overrides IntakeGeneration.view.mjs with dynamic variable projection and paginates concrete states", async () => {
    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";

    const overrideRes = await realApp.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId,
        projection: { mode: "variables", variables: ["dbStatus", "dbGenStatus"] },
      }),
    });
    expect(overrideRes.status).toBe(200);
    const override = (await overrideRes.json()) as CheckResponse;

    expect(override.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(override.snapshot.projection.mode).toBe("variables");
    expect(override.snapshot.projection.activeVariables).toEqual(["dbStatus", "dbGenStatus"]);
    expect(override.snapshot.projection.availableVariables).toContain("dbStatus");
    expect(override.snapshot.projection.availableVariables).toContain("dbGenStatus");
    expect(override.snapshot.groups).toEqual([]);
    expect(override.snapshot.quotientNodes.length).toBeGreaterThan(0);
    expect(
      override.snapshot.quotientNodes.every(
        (n) => n.label.includes("dbStatus=") && n.label.includes("dbGenStatus="),
      ),
    ).toBe(true);

    // Fetch paginated concrete states for the largest bucket
    const targetNode = [...override.snapshot.quotientNodes].sort(
      (a, b) => b.concreteStateCount - a.concreteStateCount,
    )[0];
    expect(targetNode).toBeDefined();
    expect(targetNode.concreteStateCount).toBeGreaterThan(10);

    const page1Res = await realApp.request(
      `/api/models/${encodeURIComponent(modelId)}/buckets/${encodeURIComponent(targetNode.id)}/states?offset=0&limit=10`,
    );
    expect(page1Res.status).toBe(200);
    const page1 = (await page1Res.json()) as BucketStatesResponse;
    expect(page1.modelId).toBe(modelId);
    expect(page1.bucketId).toBe(targetNode.id);
    expect(page1.total).toBe(targetNode.concreteStateCount);
    expect(page1.offset).toBe(0);
    expect(page1.limit).toBe(10);
    expect(page1.states).toHaveLength(10);

    const page2Res = await realApp.request(
      `/api/models/${encodeURIComponent(modelId)}/buckets/${encodeURIComponent(targetNode.id)}/states?offset=10&limit=10`,
    );
    expect(page2Res.status).toBe(200);
    const page2 = (await page2Res.json()) as BucketStatesResponse;
    expect(page2.total).toBe(targetNode.concreteStateCount);
    expect(page2.offset).toBe(10);
    expect(page2.states.length).toBeGreaterThan(0);

    const page1Ids = new Set(page1.states.map((s) => s.id));
    for (const s of page2.states) {
      expect(page1Ids.has(s.id)).toBe(false);
    }

    // Passing explicit requestedVariables without mode also overrides view.mjs
    const implicitVarsRes = await realApp.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId,
        projection: { variables: ["dbStatus"] },
      }),
    });
    expect(implicitVarsRes.status).toBe(200);
    const implicitVars = (await implicitVarsRes.json()) as CheckResponse;
    expect(implicitVars.snapshot.projection.mode).toBe("variables");
    expect(implicitVars.snapshot.projection.activeVariables).toEqual(["dbStatus"]);

    // 404 on unknown bucket or model
    const missingBucketRes = await realApp.request(
      `/api/models/${encodeURIComponent(modelId)}/buckets/${encodeURIComponent("does-not-exist")}/states`,
    );
    expect(missingBucketRes.status).toBe(404);

    const missingModelRes = await realApp.request(
      `/api/models/${encodeURIComponent("unknown/model.tla")}/buckets/any/states`,
    );
    expect(missingModelRes.status).toBe(404);
  });

  it("handles zero-config raw vs auto-projected control vars, slash-encoded bucket inspection, and multi-invariant violations", async () => {
    const app = await setupInspectorFixtureRepo();

    // 1. Small viewless model (<= 60 states) renders raw concrete states directly
    const smallModelId = "web/src/features/toggle/model/toggle.tla.ts";
    const smallRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: smallModelId }),
    });
    expect(smallRes.status).toBe(200);
    const small = (await smallRes.json()) as CheckResponse;
    expect(small.snapshot.stats.distinctStates).toBeLessThanOrEqual(60);
    expect(small.snapshot.projection.mode).toBe("raw");
    expect(small.snapshot.projection.activeVariables).toEqual(
      small.snapshot.projection.availableVariables,
    );
    expect(small.snapshot.quotientNodes).toHaveLength(small.snapshot.stats.distinctStates);

    // 2. Larger viewless model (> 60 states) auto-projects by string enum + boolean control vars
    const autosaveModelId = "web/src/features/progress/model/step-note-autosave.tla.ts";
    const autosaveRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: autosaveModelId }),
    });
    expect(autosaveRes.status).toBe(200);
    const autosave = (await autosaveRes.json()) as CheckResponse;
    expect(autosave.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(autosave.snapshot.stats.distinctStates).toBeGreaterThan(60);
    expect(autosave.snapshot.projection.mode).toBe("variables");
    expect(autosave.snapshot.projection.activeVariables).toEqual(["dirty", "status"]);
    expect(autosave.snapshot.quotientNodes.length).toBeLessThanOrEqual(6);

    // Verify URL-encoded slash-containing modelId bucket state pagination
    const biggestAutosaveBucket = [...autosave.snapshot.quotientNodes].sort(
      (a, b) => b.concreteStateCount - a.concreteStateCount,
    )[0];
    expect(biggestAutosaveBucket).toBeDefined();
    expect(biggestAutosaveBucket.concreteStateCount).toBeGreaterThan(10);

    const bucketPageRes = await app.request(
      `/api/models/${encodeURIComponent(autosaveModelId)}/buckets/${encodeURIComponent(biggestAutosaveBucket.id)}/states?offset=0&limit=10`,
    );
    expect(bucketPageRes.status).toBe(200);
    const bucketPage = (await bucketPageRes.json()) as BucketStatesResponse;
    expect(bucketPage.modelId).toBe(autosaveModelId);
    expect(bucketPage.total).toBe(biggestAutosaveBucket.concreteStateCount);
    expect(bucketPage.states).toHaveLength(10);
    expect(bucketPage.states[0]?.vars).toHaveProperty("status");
    expect(bucketPage.states[0]?.vars).toHaveProperty("dirty");
    expect(bucketPage.states[0]?.vars).toHaveProperty("localVersion");

    // 3. Multi-invariant violation + deadlock in a single pass (isContinued: true)
    const multiId = ".agents/skills/verify-multi-inv/model/MultiViolation.tla";
    const multiRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: multiId }),
    });
    expect(multiRes.status).toBe(200);
    const multi = (await multiRes.json()) as CheckResponse;

    const invNonNeg = multi.snapshot.invariants.find((i) => i.name === "AlwaysNonNegative");
    const invX = multi.snapshot.invariants.find((i) => i.name === "XWithinLimit");
    const invY = multi.snapshot.invariants.find((i) => i.name === "YWithinLimit");
    const deadlockInv = multi.snapshot.invariants.find((i) => i.kind === "deadlock");

    expect(invNonNeg).toMatchObject({
      name: "AlwaysNonNegative",
      kind: "invariant",
      outcome: "holds",
      description: expect.any(String),
    });

    expect(invX?.outcome).toBe("broken");
    expect(invX?.counterexample?.steps.length).toBe(3);
    expect(invX?.counterexample?.steps[0]?.changedVars).toEqual([]);
    expect(invX?.counterexample?.steps[1]?.changedVars).toEqual(["phase", "x"]);
    expect(invX?.counterexample?.steps[2]?.changedVars).toEqual(["phase", "x"]);

    expect(invY?.outcome).toBe("broken");
    expect(invY?.counterexample?.steps.length).toBe(3);
    expect(invY?.counterexample?.steps[0]?.changedVars).toEqual([]);
    expect(invY?.counterexample?.steps[1]?.changedVars).toEqual(["phase", "y"]);
    expect(invY?.counterexample?.steps[2]?.changedVars).toEqual(["phase", "y"]);

    expect(deadlockInv?.outcome).toBe("broken");
    expect(deadlockInv?.counterexample?.steps.length).toBeGreaterThanOrEqual(4);

    // Edges traversed by both failing traces are tagged in onCounterexampleOf
    expect(
      multi.snapshot.quotientEdges.some((e) => e.onCounterexampleOf.includes("XWithinLimit")),
    ).toBe(true);
    expect(
      multi.snapshot.quotientEdges.some((e) => e.onCounterexampleOf.includes("YWithinLimit")),
    ).toBe(true);
  });

  it("preserves lasso loopStartIndex and enforces StateStore LRU bounds", () => {
    const raw: RawWorkerCheckOutput = {
      modelId: "lasso-model",
      title: "Lasso Model",
      sourceKind: "tla",
      distinctStates: 2,
      totalTransitions: 2,
      initialStates: 1,
      maxDepth: 1,
      durationMs: 3,
      truncated: false,
      declaredInvariants: [],
      declaredProperties: ["EventuallyDone"],
      checkDeadlock: true,
      states: [
        {
          id: "s0",
          vars: { phase: "init", tick: 0 },
          varsKey: '{"phase":"init","tick":0}',
          isInitial: true,
          level: 0,
        },
        {
          id: "s1",
          vars: { phase: "spin", tick: 1 },
          varsKey: '{"phase":"spin","tick":1}',
          isInitial: false,
          level: 1,
        },
      ],
      transitions: [
        { from: "s0", to: "s1", action: "Start", actionLabel: "Start" },
        { from: "s1", to: "s1", action: "Spin", actionLabel: "Spin" },
      ],
      violations: [
        {
          name: "EventuallyDone",
          kind: "temporal",
          violatingVarsKey: '{"phase":"spin","tick":1}',
          loopStartIndex: 1,
          trace: [
            {
              action: "Init",
              label: "Init",
              vars: { phase: "init", tick: 0 },
              varsKey: '{"phase":"init","tick":0}',
            },
            {
              action: "Start",
              label: "Start",
              vars: { phase: "spin", tick: 1 },
              varsKey: '{"phase":"spin","tick":1}',
            },
          ],
        },
      ],
      viewMeta: { hasView: false },
    };

    const { snapshot, bucketStates } = projectToSnapshotWithIndex(raw);
    const temporal = snapshot.invariants.find((i) => i.name === "EventuallyDone");
    expect(temporal?.kind).toBe("temporal");
    expect(temporal?.outcome).toBe("broken");
    expect(temporal?.counterexample?.loopStartIndex).toBe(1);
    expect(temporal?.counterexample?.steps[0]?.changedVars).toEqual([]);
    expect(temporal?.counterexample?.steps[1]?.changedVars).toEqual(["phase", "tick"]);

    const store = new StateStore(2);
    store.set({ modelId: "m1", snapshot, bucketStates });
    store.set({ modelId: "m2", snapshot, bucketStates });
    // Touch m1 so m2 becomes oldest
    expect(store.get("m1")).toBeDefined();
    store.set({ modelId: "m3", snapshot, bucketStates });
    expect(store.get("m1")).toBeDefined();
    expect(store.get("m2")).toBeUndefined();
    expect(store.get("m3")).toBeDefined();
  });
});
