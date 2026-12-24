import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import { ConcreteGraphIndex } from "../../server/concrete-graph.ts";
import type { RawWorkerCheckOutput } from "../../server/projector.ts";
import {
  computeActionHealth,
  computeScenarioActionCoverage,
  evaluateViewScenarios,
} from "../../server/scenarios-health.ts";
import type { CheckResponse, ModelHealthReport, MutantAuditResult } from "../../shared/snapshot.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const tempDirs: string[] = [];
const hostsToDispose: Array<{ dispose(): Promise<void> }> = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const host of hostsToDispose.splice(0)) {
    await host.dispose();
  }
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("Scenarios & action health rules (#201)", () => {
  it("distinguishes dead, bfs_shadowed, stuttering, and healthy actions accurately", () => {
    const raw: RawWorkerCheckOutput = {
      modelId: "fixture",
      title: "Fixture",
      sourceKind: "tla-ts",
      distinctStates: 2,
      totalTransitions: 3,
      initialStates: 1,
      maxDepth: 1,
      durationMs: 1,
      truncated: false,
      declaredInvariants: [],
      declaredProperties: [],
      checkDeadlock: false,
      states: [
        { id: "s0", vars: { s: "a" }, varsKey: '{"s":"a"}', isInitial: true, level: 0 },
        { id: "s1", vars: { s: "b" }, varsKey: '{"s":"b"}', isInitial: false, level: 1 },
      ],
      transitions: [
        { from: "s0", to: "s1", action: "direct", actionLabel: "direct" },
        { from: "s0", to: "s1", action: "shadowed", actionLabel: "shadowed" },
        { from: "s1", to: "s1", action: "tick", actionLabel: "tick" },
      ],
      violations: [],
      viewMeta: { hasView: false },
      coverage: {
        relations: [
          { kind: "next", name: "direct", label: "direct", generated: 1, distinct: 1 },
          // Empirical tla@0.0.24 case: valid state-changing action with distinct === 0
          { kind: "next", name: "shadowed", label: "shadowed", generated: 1, distinct: 0 },
          { kind: "next", name: "tick", label: "tick", generated: 1, distinct: 0 },
          { kind: "next", name: "neverFired", label: "neverFired", generated: 0, distinct: 0 },
        ],
      },
    };

    const buckets = new Map([
      ["s0", "a"],
      ["s1", "b"],
    ]);
    const index = new ConcreteGraphIndex(raw, buckets, new Map());
    const health = computeActionHealth(index);
    const byAction = new Map(health.map((item) => [item.action, item.status]));

    expect(byAction.get("direct")).toBe("healthy");
    expect(byAction.get("shadowed")).toBe("bfs_shadowed");
    expect(byAction.get("tick")).toBe("stuttering");
    expect(byAction.get("neverFired")).toBe("dead");
  });

  it("blocks import/require inside .view.mjs scenarios sandbox", () => {
    const raw: RawWorkerCheckOutput = {
      modelId: "fixture",
      title: "Fixture",
      sourceKind: "tla-ts",
      distinctStates: 1,
      totalTransitions: 0,
      initialStates: 1,
      maxDepth: 0,
      durationMs: 1,
      truncated: false,
      declaredInvariants: [],
      declaredProperties: [],
      checkDeadlock: false,
      states: [{ id: "s0", vars: { s: "a" }, varsKey: '{"s":"a"}', isInitial: true, level: 0 }],
      transitions: [],
      violations: [],
      viewMeta: { hasView: false },
    };
    const index = new ConcreteGraphIndex(raw, new Map([["s0", "a"]]), new Map());

    const result = evaluateViewScenarios(
      index,
      `import fs from "node:fs";\nexport const scenarios = [];`,
    );
    expect(result.hasScenarios).toBe(false);
    expect(result.error).toMatch(/import\/require/i);
  });

  it("times out runaway predicates safely inside the VM sandbox", () => {
    const raw: RawWorkerCheckOutput = {
      modelId: "fixture",
      title: "Fixture",
      sourceKind: "tla-ts",
      distinctStates: 1,
      totalTransitions: 0,
      initialStates: 1,
      maxDepth: 0,
      durationMs: 1,
      truncated: false,
      declaredInvariants: [],
      declaredProperties: [],
      checkDeadlock: false,
      states: [{ id: "s0", vars: { s: "a" }, varsKey: '{"s":"a"}', isInitial: true, level: 0 }],
      transitions: [],
      violations: [],
      viewMeta: { hasView: false },
    };
    const index = new ConcreteGraphIndex(raw, new Map([["s0", "a"]]), new Map());

    const result = evaluateViewScenarios(
      index,
      `export const scenarios = [{ name: "Infinite", reach: () => { while (true) {} } }];`,
    );
    expect(result.hasScenarios).toBe(true);
    expect(result.scenarios[0]?.status).toBe("error");
    expect(result.scenarios[0]?.passed).toBe(false);
  });
});

describe("Flow Studio health & vacuity audit API (#201)", () => {
  it("evaluates health and scenarios for real IntakeGeneration.tla", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const healthRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as ModelHealthReport;

    expect(health.truncated).toBe(false);
    expect(health.boundedIncomplete).toBe(false);
    expect(health.hasScenarios).toBe(true);
    expect(health.scenarios.length).toBeGreaterThanOrEqual(2);
    expect(health.scenarios.every((s) => s.passed && s.status === "pass")).toBe(true);
    expect(health.scenarios.every((s) => Boolean(s.witness?.targetStateId))).toBe(true);

    // No action should be dead in IntakeGeneration.tla
    expect(health.actions.filter((a) => a.status === "dead")).toHaveLength(0);
    expect(health.terminalOutcomes.length).toBeGreaterThanOrEqual(1);
    expect(health.implicationCoverage.length).toBeGreaterThanOrEqual(1);
  }, 30_000);

  it("evaluates health and validates candidate scenarios snippet for real step-note-autosave.tla.ts", async () => {
    const { app, workerHost, stateStore } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = "web/src/features/progress/model/step-note-autosave.tla.ts";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const healthRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as ModelHealthReport;

    expect(health.truncated).toBe(false);
    // Crucial empirical tla@0.0.24 rule: flush and retry must NOT be marked dead!
    const flush = health.actions.find((a) => a.action === "flush");
    const retry = health.actions.find((a) => a.action === "retry");
    expect(flush).toBeDefined();
    expect(retry).toBeDefined();
    expect(flush?.status).not.toBe("dead");
    expect(retry?.status).not.toBe("dead");
    expect(health.actions.filter((a) => a.status === "dead")).toHaveLength(0);

    // Validate implication coverage extracts all 4 TS implication invariants
    expect(health.implicationCoverage.length).toBe(4);
    expect(health.implicationCoverage.every((i) => i.antecedentReached === true)).toBe(true);
    expect(health.implicationCoverage.every((i) => !i.vacuouslyTrue)).toBe(true);

    // Verify candidate scenarios snippet for Ticket #200's step-note-autosave.view.mjs
    const graphIndex = stateStore.get(modelId)?.graphIndex;
    expect(graphIndex).toBeDefined();
    if (!graphIndex) {
      throw new Error("Expected graphIndex to be defined");
    }
    const candidateSnippet = `
export const scenarios = [
  {
    name: "Edit, debounce fire, and save succeeds",
    description: "Learner edits a note, the debounce timer fires, and the server confirms save.",
    steps: ["edit(\\"v1\\")", "timerFire", "saveSucceeded"],
    expect: (v) => v.status === "saved" && v.draft === v.lastSaved && v.inFlight === null,
  },
  {
    name: "Save failure and retry recovery",
    description: "An in-flight save fails into error status and Learner retries until saved.",
    steps: ["edit(\\"v1\\")", "timerFire", "saveFailed", "retry", "saveSucceeded"],
    expect: (v) => v.status === "saved" && v.lastSaved === "v1" && v.inFlight === null,
  },
  {
    name: "Unmount while dirty clears pending timer",
    description: "Unmounting mid-debounce cancels the pending timer cleanly.",
    reach: (v) => v.unmounted === true && v.timerPending === false,
  },
];
`;
    const evalResult = evaluateViewScenarios(graphIndex, candidateSnippet);
    expect(evalResult.error).toBeUndefined();
    expect(evalResult.hasScenarios).toBe(true);
    expect(evalResult.scenarios).toHaveLength(3);
    expect(evalResult.scenarios.every((s) => s.passed)).toBe(true);
  }, 30_000);

  it("propagates boundedIncomplete=true when exploration is truncated", async () => {
    const tmpDir = await makeTempDir("flow-studio-health-cap-");
    const modelDir = path.join(tmpDir, ".agents/skills/verify-cap/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "Cap.tla"),
      [
        "---- MODULE Cap ----",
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
      path.join(modelDir, "Cap.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT Inv"].join("\n"),
    );
    await fs.writeFile(
      path.join(modelDir, "Cap.view.mjs"),
      [
        `export const title = "Cap";`,
        'export const state = (v) => "n=" + String(v.n);',
        `export const scenarios = [{ name: "Reach 9", reach: (v) => v.n === 9 }];`,
      ].join("\n"),
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-cap/model/Cap.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId, limits: { maxStates: 3 } }),
    });
    expect(checkRes.status).toBe(200);
    const checkBody = (await checkRes.json()) as CheckResponse;
    expect(checkBody.snapshot.stats.truncated).toBe(true);

    const healthRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as ModelHealthReport;

    expect(health.truncated).toBe(true);
    expect(health.boundedIncomplete).toBe(true);
    expect(health.scenarios[0]?.passed).toBe(false);
    expect(health.scenarios[0]?.status).toBe("bounded");
    expect(health.scenarios[0]?.boundedIncomplete).toBe(true);
  });

  it("kills mutants with strong invariants and flags tautological surviving invariants", async () => {
    const tmpDir = await makeTempDir("flow-studio-audit-");
    const modelDir = path.join(tmpDir, "web/src/features/audit/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "lock.tla.ts"),
      [
        `let locked: boolean = false;`,
        `let inCritical: boolean = false;`,
        "export function enter(): void {",
        "  if (!locked) return;",
        "  inCritical = true;",
        "}",
        "export function lock(): void {",
        "  locked = true;",
        "}",
        "export function exit(): void {",
        "  if (!inCritical) return;",
        "  inCritical = false;",
        "  locked = false;",
        "}",
        "export function CriticalRequiresLock(): boolean {",
        "  if (inCritical) return locked;",
        "  return true;",
        "}",
        "export function AlwaysTrueTautology(): boolean {",
        "  return true;",
        "}",
      ].join("\n"),
      "utf8",
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const modelId = "web/src/features/audit/model/lock.tla.ts";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const auditRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/audit-vacuity`, {
      method: "POST",
    });
    expect(auditRes.status).toBe(200);
    const audit = (await auditRes.json()) as MutantAuditResult;

    expect(audit.mutants.length).toBeGreaterThanOrEqual(2);
    expect(audit.killedCount).toBeGreaterThanOrEqual(1);
    expect(
      audit.mutants.some(
        (m) => m.status === "killed" && m.killedByInvariants.includes("CriticalRequiresLock"),
      ),
    ).toBe(true);

    // Tautological invariant never kills any mutant and must appear in survivingInvariants
    const tautologyWarning = audit.survivingInvariants.find(
      (item) => item.name === "AlwaysTrueTautology",
    );
    expect(tautologyWarning).toBeDefined();
    expect(tautologyWarning?.warning).toMatch(/tautological|redundant/i);
  }, 30_000);

  it("replays full round-trip scenario concretePath on POST /api/models/:id/witness and validates bad payloads", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = "web/src/features/auth/model/app-navigation-auth.tla.ts";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const healthRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as ModelHealthReport;
    expect(health.scenarioCoverage?.totalActions).toBe(health.actions.length);
    expect(health.scenarioCoverage?.coveredActions).toContain("signInReturning");
    expect(health.scenarioCoverage?.coveredActions).toContain("openPath");
    const scenario = health.scenarios.find(
      (s) => s.name === "Sign in, create path, enter step, sign out",
    );
    expect(scenario?.passed).toBe(true);
    expect(scenario?.witness?.steps.map((s) => s.action)).toEqual([
      "Init",
      "openAuthPage",
      "signIn",
      "createPath",
      "openStep",
      "signOut",
    ]);

    // Shortest BFS to final state alone collapses to the 1-step shortcut
    const shortcutRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/witness`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetStateId: scenario?.witness?.targetStateId }),
    });
    expect(shortcutRes.status).toBe(200);
    const shortcut = (await shortcutRes.json()) as {
      found: boolean;
      trace?: { steps: Array<{ action: string }> };
    };
    expect(shortcut.found).toBe(true);
    expect(shortcut.trace?.steps.map((s) => s.action)).toEqual(["Init", "openAuthPage"]);

    // Passing concretePath replays the exact 6-entry scenario with custom title and view actors
    const fullRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/witness`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        concretePath: scenario?.witness?.steps.map((s) => ({
          action: s.action,
          signature: s.signature,
          concreteStateId: s.concreteStateId,
        })),
        title: `Scenario: ${scenario?.name}`,
      }),
    });
    expect(fullRes.status).toBe(200);
    const full = (await fullRes.json()) as {
      found: boolean;
      trace?: { title: string; actors?: Array<{ id: string }>; steps: Array<{ action: string }> };
    };
    expect(full.found).toBe(true);
    expect(full.trace?.title).toBe("Scenario: Sign in, create path, enter step, sign out");
    expect(full.trace?.steps.map((s) => s.action)).toEqual([
      "Init",
      "openAuthPage",
      "signIn",
      "createPath",
      "openStep",
      "signOut",
    ]);
    expect((full.trace?.actors ?? []).length).toBeGreaterThanOrEqual(1);

    // Invalid concretePath returns 400
    for (const badBody of [
      { concretePath: [] },
      { concretePath: [{ action: "", concreteStateId: "s0" }] },
      { concretePath: [{ action: "openAuthPage", concreteStateId: "" }] },
      { title: 123 },
    ]) {
      const badRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/witness`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(badBody),
      });
      expect(badRes.status).toBe(400);
    }
  }, 30_000);

  it("computes scenario action coverage excluding initial synthetic Init/Start steps and failed scenarios", () => {
    const coverage = computeScenarioActionCoverage(
      [
        {
          action: "zeta",
          totalTransitions: 1,
          nonStutteringTransitions: 1,
          status: "healthy",
        },
        {
          action: "alpha",
          totalTransitions: 1,
          nonStutteringTransitions: 1,
          status: "healthy",
        },
        {
          action: "beta",
          totalTransitions: 1,
          nonStutteringTransitions: 1,
          status: "healthy",
        },
        {
          action: "Start",
          totalTransitions: 1,
          nonStutteringTransitions: 1,
          status: "healthy",
        },
      ],
      [
        {
          name: "passing scenario",
          kind: "steps",
          status: "pass",
          passed: true,
          boundedIncomplete: false,
          witness: {
            targetStateId: "s1",
            targetBucketId: "done",
            steps: [
              { action: "Init", signature: "Init", concreteStateId: "s0", quotientNodeId: "idle" },
              {
                action: "Start",
                signature: "Start",
                concreteStateId: "s0",
                quotientNodeId: "idle",
              },
              {
                action: "alpha",
                signature: "alpha",
                concreteStateId: "s1",
                quotientNodeId: "done",
              },
            ],
          },
        },
        {
          name: "failed scenario",
          kind: "steps",
          status: "fail",
          passed: false,
          boundedIncomplete: false,
          witness: {
            targetStateId: "s2",
            targetBucketId: "err",
            steps: [
              {
                action: "beta",
                signature: "beta",
                concreteStateId: "s2",
                quotientNodeId: "err",
              },
            ],
          },
        },
      ],
    );

    expect(coverage).toEqual({
      coveredActions: ["Start", "alpha"],
      uncoveredActions: ["beta", "zeta"],
      totalActions: 4,
    });
  });

  it("rejects mismatched signatures and non-initial start states in buildTraceFromConcretePath", () => {
    const raw: RawWorkerCheckOutput = {
      modelId: "t",
      title: "T",
      sourceKind: "tla-ts",
      distinctStates: 2,
      totalTransitions: 1,
      initialStates: 1,
      maxDepth: 1,
      durationMs: 1,
      truncated: false,
      declaredInvariants: [],
      declaredProperties: [],
      checkDeadlock: false,
      states: [
        { id: "s0", vars: { x: 0 }, varsKey: '{"x":0}', isInitial: true, level: 0 },
        { id: "s1", vars: { x: 1 }, varsKey: '{"x":1}', isInitial: false, level: 1 },
      ],
      transitions: [
        { from: "s0", to: "s1", action: "Step", actionLabel: "Step a", signature: "Step(a)" },
      ],
      violations: [],
      viewMeta: { hasView: false },
    };
    const idx = new ConcreteGraphIndex(
      raw,
      new Map([
        ["s0", "B0"],
        ["s1", "B1"],
      ]),
      new Map(),
    );

    expect(
      idx.buildTraceFromConcretePath([
        { action: "Init", concreteStateId: "s0" },
        { action: "Step", signature: "Step(WRONG)", concreteStateId: "s1" },
      ]).found,
    ).toBe(false);
    expect(
      idx.buildTraceFromConcretePath([{ action: "SpoofedAction", concreteStateId: "s1" }]).found,
    ).toBe(false);
  });

  it("returns 404 when model is not indexed", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const healthRes = await app.request("/api/models/nonexistent/health");
    expect(healthRes.status).toBe(404);

    const auditRes = await app.request("/api/models/nonexistent/audit-vacuity", {
      method: "POST",
    });
    expect(auditRes.status).toBe(404);
  });
});
