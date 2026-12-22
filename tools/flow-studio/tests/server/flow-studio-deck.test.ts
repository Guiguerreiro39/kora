import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import { enrichTraceWithView, loadViewModule } from "../../server/view-sandbox.ts";
import type {
  CheckResponse,
  PlayableTrace,
  TraceEnrichResponse,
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

describe("Flow Studio view sandbox & trace enrichment (#200)", () => {
  it("blocks import/require and preserves legacy views lacking actors/message/narrate", () => {
    expect(() => loadViewModule('import fs from "node:fs"; export const title = "bad";')).toThrow(
      /without import\/require/i,
    );
    expect(() =>
      loadViewModule('const fs = require("node:fs"); export const title = "bad";'),
    ).toThrow(/without import\/require/i);

    const legacyView = `
      export const title = "Legacy";
      export const state = (v) => v.status;
      export const step = (action) => "did " + action;
    `;
    const baseTrace: PlayableTrace = {
      id: "legacy-1",
      title: "Legacy Trace",
      tone: "counterexample",
      invariantName: "Safe",
      steps: [
        {
          stepIndex: 0,
          action: "Init",
          label: "Init",
          quotientNodeId: "idle",
          concreteStateId: "s0",
          vars: { dbStatus: "in_progress" },
          changedVars: [],
        },
        {
          stepIndex: 1,
          action: "Finish",
          signature: "Finish(1)",
          label: "Finish",
          quotientNodeId: "done",
          concreteStateId: "s1",
          vars: { dbStatus: "completed" },
          changedVars: ["dbStatus"],
        },
      ],
    };

    const enriched = enrichTraceWithView(baseTrace, legacyView);
    expect(enriched.actors.map((a) => a.id)).toEqual(["System", "Actor 1"]);
    expect(enriched.trace.steps[1]?.message).toBe("did Finish");
    expect(enriched.trace.steps[1]?.narration).toBe(
      'Changed dbStatus from "in_progress" to "completed".',
    );
  });

  it("enriches real IntakeGeneration.tla witness trace via POST /api/models/:id/trace/enrich", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const witnessRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/witness`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetBucketId: "Path started" }),
    });
    expect(witnessRes.status).toBe(200);
    const witness = (await witnessRes.json()) as WitnessResponse;
    expect(witness.found).toBe(true);
    expect(witness.trace).toBeDefined();
    expect(witness.trace?.actors?.map((a) => a.id)).toEqual([
      "Learner",
      "API/DB",
      "Worker 1",
      "Worker 2",
      "Quota",
      "Recovery",
    ]);

    const enrichRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/trace/enrich`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trace: witness.trace }),
    });
    expect(enrichRes.status).toBe(200);
    const enriched = (await enrichRes.json()) as TraceEnrichResponse;
    expect(enriched.actors.map((a) => a.id)).toEqual([
      "Learner",
      "API/DB",
      "Worker 1",
      "Worker 2",
      "Quota",
      "Recovery",
    ]);

    const reserveStep = enriched.trace.steps.find((s) => s.action === "ReserveQuota");
    expect(reserveStep?.fromActor).toBe("API/DB");
    expect(reserveStep?.toActor).toBe("Quota");
    expect(reserveStep?.message).toBe("reserve draft_path slot");
    expect(reserveStep?.narration).toMatch(/reserved a draft_path quota slot/i);

    const commitStep = enriched.trace.steps.find((s) => s.action === "StartPathCommit");
    expect(commitStep?.fromActor).toBe("Learner");
    expect(commitStep?.toActor).toBe("API/DB");
  });

  it("enriches real step-note-autosave.tla.ts with flagship view actors and narration", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = "web/src/features/progress/model/step-note-autosave.tla.ts";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);
    const checked = (await checkRes.json()) as CheckResponse;
    expect(checked.snapshot.projection.mode).toBe("view");
    expect(checked.snapshot.title).toBe("Step Note Autosave Machine");

    const witnessRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/witness`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetBucketId: "Saved" }),
    });
    expect(witnessRes.status).toBe(200);
    const witness = (await witnessRes.json()) as WitnessResponse;
    expect(witness.found).toBe(true);

    const enrichRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/trace/enrich`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trace: witness.trace }),
    });
    expect(enrichRes.status).toBe(200);
    const enriched = (await enrichRes.json()) as TraceEnrichResponse;
    expect(enriched.actors.map((a) => a.id)).toEqual([
      "Learner",
      "Autosave Machine",
      "Debounce Timer",
      "Save API",
      "Component",
    ]);

    const editStep = enriched.trace.steps.find((s) => s.action === "edit");
    expect(editStep?.fromActor).toBe("Learner");
    expect(editStep?.toActor).toBe("Autosave Machine");
    expect(editStep?.narration).toMatch(/updated the draft/i);
  });

  it("falls back to System / parameter-grouped lanes and diff prose on a viewless fixture model", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-deck-"));
    tempDirs.push(tmpDir);
    const modelDir = path.join(tmpDir, ".agents/skills/verify-pair/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "Pair.tla"),
      [
        "---- MODULE Pair ----",
        "EXTENDS Integers",
        "VARIABLE x",
        "Init == x = 0",
        "Bump(p) == x < 2 /\\ x' = x + 1",
        "Next == \\E p \\in {1, 2} : Bump(p)",
        "Safe == x <= 2",
        "====",
      ].join("\n"),
    );
    await fs.writeFile(
      path.join(modelDir, "Pair.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT Safe"].join("\n"),
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-pair/model/Pair.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const trace: PlayableTrace = {
      id: "viewless-1",
      title: "Viewless Trace",
      tone: "interactive",
      steps: [
        {
          stepIndex: 0,
          action: "Init",
          label: "Initial state",
          quotientNodeId: "x=0",
          concreteStateId: "s0",
          vars: { x: 0 },
          changedVars: [],
        },
        {
          stepIndex: 1,
          action: "Bump",
          signature: "Bump(1)",
          label: "Bump",
          quotientNodeId: "x=1",
          concreteStateId: "s1",
          vars: { x: 1 },
          changedVars: ["x"],
        },
        {
          stepIndex: 2,
          action: "Bump",
          signature: "Bump(2)",
          label: "Bump",
          quotientNodeId: "x=2",
          concreteStateId: "s2",
          vars: { x: 2 },
          changedVars: ["x"],
        },
      ],
    };

    const enrichRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/trace/enrich`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trace }),
    });
    expect(enrichRes.status).toBe(200);
    const enriched = (await enrichRes.json()) as TraceEnrichResponse;
    expect(enriched.actors.map((a) => a.id)).toEqual(["System", "Actor 1", "Actor 2"]);
    expect(enriched.trace.steps[0]?.narration).toBe("Started at initial state.");
    expect(enriched.trace.steps[1]?.actor).toBe("Actor 1");
    expect(enriched.trace.steps[1]?.narration).toBe("Changed x from 0 to 1.");
    expect(enriched.trace.steps[2]?.actor).toBe("Actor 2");
    expect(enriched.trace.steps[2]?.narration).toBe("Changed x from 1 to 2.");

    // Guard validation errors
    const missingModel = await app.request("/api/models/missing/trace/enrich", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trace }),
    });
    expect(missingModel.status).toBe(404);

    const wrongContentType = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/trace/enrich`,
      {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "nope",
      },
    );
    expect(wrongContentType.status).toBe(415);

    const polluted = await app.request(`/api/models/${encodeURIComponent(modelId)}/trace/enrich`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"trace":{"id":"x","title":"t","tone":"witness","steps":[{"stepIndex":0,"action":"Init","label":"Init","quotientNodeId":"a","concreteStateId":"s0","vars":{"__proto__":{"bad":1}},"changedVars":[]}]}}',
    });
    expect(polluted.status).toBe(400);
  });
});
