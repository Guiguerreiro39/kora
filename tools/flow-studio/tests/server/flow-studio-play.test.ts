import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import type {
  BucketStatesResponse,
  CheckResponse,
  PlayInitialStatesResponse,
  PlayStepResponse,
  WitnessResponse,
} from "../../shared/snapshot.ts";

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

describe("Flow Studio Play Mode & Concrete Graph Index (#198)", () => {
  it("retains concrete graph for real IntakeGeneration.tla with parameterized signatures and BFS witnesses", async () => {
    const { app, workerHost, stateStore } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);
    const checkBody = (await checkRes.json()) as CheckResponse;
    expect(checkBody.snapshot.stats.truncated).toBe(false);

    // Coverage metrics should be stored on the ConcreteGraphIndex
    const stored = stateStore.get(modelId);
    expect(stored?.graphIndex).toBeDefined();
    expect(stored?.graphIndex?.coverage?.relations.length).toBeGreaterThan(0);

    // 1. Initial states
    const initRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/play/initial`);
    expect(initRes.status).toBe(200);
    const initBody = (await initRes.json()) as PlayInitialStatesResponse;
    expect(initBody.truncated).toBe(false);
    expect(initBody.initialStates.length).toBeGreaterThanOrEqual(1);
    const firstInit = initBody.initialStates[0];

    // 2. Step from initial state -> ReserveQuota or DiscardDb available
    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(firstInit.stateId)}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;
    expect(stepBody.stateId).toBe(firstInit.stateId);
    expect(stepBody.enabledTransitions.length).toBeGreaterThan(0);
    expect(stepBody.enabledByActor.length).toBeGreaterThan(0);

    const reserveTr = stepBody.enabledTransitions.find((t) => t.action === "ReserveQuota");
    expect(reserveTr).toBeDefined();
    expect(reserveTr?.changedVars.length).toBeGreaterThan(0);
    expect(reserveTr?.previewDiff).toBeDefined();

    // 3. Advance one step and verify parameterized action signatures (e.g. ClaimGenerationSuccess(1))
    const nextStepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(reserveTr?.toStateId ?? "")}`,
    );
    expect(nextStepRes.status).toBe(200);
    const nextStep = (await nextStepRes.json()) as PlayStepResponse;
    const claimParam = nextStep.enabledTransitions.find((t) =>
      /^ClaimGenerationSuccess\(\d+\)$/.test(t.signature),
    );
    expect(claimParam).toBeDefined();

    // 4. Witness to target bucket
    const bucketWitnessRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/witness`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetBucketId: "Path started" }),
      },
    );
    expect(bucketWitnessRes.status).toBe(200);
    const bucketWitness = (await bucketWitnessRes.json()) as WitnessResponse;
    expect(bucketWitness.found).toBe(true);
    expect(bucketWitness.boundedIncomplete).toBe(false);
    expect(bucketWitness.trace?.tone).toBe("witness");
    expect(bucketWitness.trace?.steps.length).toBeGreaterThan(1);
    expect(bucketWitness.trace?.steps[bucketWitness.trace.steps.length - 1]?.quotientNodeId).toBe(
      "Path started",
    );

    // 5. Witness to specific concrete state (for "Play from here")
    const bucketPageRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/buckets/${encodeURIComponent("Generating Draft Path")}/states?offset=0&limit=1`,
    );
    expect(bucketPageRes.status).toBe(200);
    const bucketPage = (await bucketPageRes.json()) as BucketStatesResponse;
    const targetStateId = bucketPage.states[0]?.id;
    expect(targetStateId).toBeDefined();

    const stateWitnessRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/witness`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetStateId }),
      },
    );
    expect(stateWitnessRes.status).toBe(200);
    const stateWitness = (await stateWitnessRes.json()) as WitnessResponse;
    expect(stateWitness.found).toBe(true);
    expect(stateWitness.trace?.steps[stateWitness.trace.steps.length - 1]?.concreteStateId).toBe(
      targetStateId,
    );

    // 6. Witness to target action
    const actionWitnessRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/witness`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetAction: "StaleRecoverDb" }),
      },
    );
    expect(actionWitnessRes.status).toBe(200);
    const actionWitness = (await actionWitnessRes.json()) as WitnessResponse;
    expect(actionWitness.found).toBe(true);
    expect(actionWitness.trace?.steps[actionWitness.trace.steps.length - 1]?.action).toBe(
      "StaleRecoverDb",
    );

    // 7. Cross-origin guard on Play Mode endpoints
    const forbiddenRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/initial`,
      { headers: { Origin: "https://evil.example" } },
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it("retains concrete graph and action stats for real step-note-autosave.tla.ts", async () => {
    const { app, workerHost, stateStore } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = "web/src/features/progress/model/step-note-autosave.tla.ts";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const index = stateStore.get(modelId)?.graphIndex;
    expect(index).toBeDefined();
    expect(index?.actionStats.get("edit")?.nonStutteringTransitions).toBeGreaterThan(0);
    // Empirical tla@0.0.24 check: valid actions flush/retry have non-stuttering transitions even if distinct === 0
    expect(index?.actionStats.get("flush")?.totalTransitions).toBeGreaterThan(0);
    expect(index?.actionStats.get("retry")?.totalTransitions).toBeGreaterThan(0);

    const initRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/play/initial`);
    expect(initRes.status).toBe(200);
    const initBody = (await initRes.json()) as PlayInitialStatesResponse;
    const initId = initBody.initialStates[0]?.stateId;
    expect(initId).toBeDefined();

    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(initId ?? "")}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;
    expect(stepBody.enabledTransitions.some((t) => t.action === "edit")).toBe(true);
  });

  it("propagates truncated=true and marks missing witnesses as boundedIncomplete", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-play-cap-"));
    tempDirs.push(tmpDir);
    const modelDir = path.join(tmpDir, ".agents/skills/verify-counter/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "Counter.tla"),
      [
        "---- MODULE Counter ----",
        "EXTENDS Naturals",
        "VARIABLE n",
        "Init == n = 0",
        "Inc == n < 10 /\\ n' = n + 1",
        "Next == Inc",
        "Inv == n <= 10",
        "====",
      ].join("\n"),
    );
    await fs.writeFile(
      path.join(modelDir, "Counter.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT Inv"].join("\n"),
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-counter/model/Counter.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId, limits: { maxStates: 3 } }),
    });
    expect(checkRes.status).toBe(200);
    const checkBody = (await checkRes.json()) as CheckResponse;
    expect(checkBody.snapshot.stats.truncated).toBe(true);

    const initRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/play/initial`);
    expect(initRes.status).toBe(200);
    const initBody = (await initRes.json()) as PlayInitialStatesResponse;
    expect(initBody.truncated).toBe(true);

    const witnessRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/witness`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetBucketId: "n=9" }),
    });
    expect(witnessRes.status).toBe(200);
    const witness = (await witnessRes.json()) as WitnessResponse;
    expect(witness.found).toBe(false);
    expect(witness.truncated).toBe(true);
    expect(witness.boundedIncomplete).toBe(true);
    expect(witness.reason).toMatch(/bounded\/incomplete/i);
  });

  it("returns 404 when model or state is not indexed", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const missingModel = await app.request("/api/models/nonexistent/play/initial");
    expect(missingModel.status).toBe(404);

    const missingWitness = await app.request("/api/models/nonexistent/witness", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetBucketId: "x" }),
    });
    expect(missingWitness.status).toBe(404);
  });
});
