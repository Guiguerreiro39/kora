import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AcpAgentRunner, evaluateAcpPermission } from "../../server/acp-runner.ts";
import { createFlowStudioApp } from "../../server/app.ts";
import { ConcreteGraphIndex } from "../../server/concrete-graph.ts";
import { FileAccessDeniedError, FileConflictError, writeAllowedFile } from "../../server/files.ts";
import { explainDisabledActions } from "../../server/guard-extractor.ts";
import { generateMutants, runMutantAudit } from "../../server/mutant-audit.ts";
import { evaluateStatePreview } from "../../server/preview-evaluator.ts";
import type { RawTransition, RawWorkerCheckOutput } from "../../server/projector.ts";
import {
  computeActionHealth,
  computeImplicationCoverage,
  evaluateViewScenarios,
} from "../../server/scenarios-health.ts";
import { StateStore } from "../../server/state-store.ts";
import { generateTddKit } from "../../server/tdd-kit.ts";
import {
  BadNdjsonError,
  buildTraceValidationSpec,
  parseNdjsonTrace,
  parseTlcOutput,
} from "../../server/tlc-runner.ts";
import { createFlowStudioToolCore } from "../../server/tool-core.ts";
import { enrichTraceWithView } from "../../server/view-sandbox.ts";
import type { WorkerHost } from "../../server/worker-host.ts";
import type { CoverageSummary, FlowModelSnapshot, PlayableTrace } from "../../shared/snapshot.ts";

function makeGraph(opts: {
  modelId: string;
  states: Array<{
    id: string;
    bucketId: string;
    isInitial: boolean;
    vars: Record<string, unknown>;
  }>;
  transitions?: Array<{
    from: string;
    to: string;
    action: string;
    signature?: string;
    label?: string;
  }>;
  truncated?: boolean;
  coverage?: CoverageSummary;
}): ConcreteGraphIndex {
  const rawStates = opts.states.map((s) => ({
    id: s.id,
    vars: s.vars,
    varsKey: JSON.stringify(s.vars),
    isInitial: s.isInitial,
    level: 0,
  }));
  const rawTransitions: RawTransition[] = (opts.transitions ?? []).map((t) => ({
    from: t.from,
    to: t.to,
    action: t.action,
    signature: t.signature ?? t.action,
    actionLabel: t.label ?? t.action,
    viewLabel: t.label ?? t.action,
  }));
  const raw: RawWorkerCheckOutput = {
    modelId: opts.modelId,
    title: opts.modelId,
    sourceKind: "tla-ts",
    distinctStates: rawStates.length,
    totalTransitions: rawTransitions.length,
    initialStates: rawStates.filter((s) => s.isInitial).length,
    maxDepth: 0,
    durationMs: 1,
    truncated: opts.truncated ?? false,
    declaredInvariants: [],
    declaredProperties: [],
    checkDeadlock: false,
    states: rawStates,
    transitions: rawTransitions,
    violations: [],
    viewMeta: { hasView: false },
    ...(opts.coverage ? { coverage: opts.coverage } : {}),
  };
  const bucketMap = new Map(opts.states.map((s) => [s.id, s.bucketId]));
  return new ConcreteGraphIndex(raw, bucketMap, new Map());
}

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

describe("Flow Studio interrogate hardening regressions", () => {
  it("blocks node:vm escapes to host process and enforces timeouts across view/preview/scenario/guard sandboxes", async () => {
    const baseTrace: PlayableTrace = {
      id: "t1",
      title: "Escape check",
      tone: "witness",
      steps: [
        {
          stepIndex: 0,
          action: "Init",
          signature: "Init",
          label: "Init",
          quotientNodeId: "idle",
          concreteStateId: "s0",
          vars: { status: "idle" },
          changedVars: [],
        },
      ],
    };

    const escapeView = `
      export const message = (_a, fromVars) => {
        try {
          const p = fromVars.constructor.constructor("return process")();
          return "ESCAPED:" + p.version;
        } catch (err) {
          return "BLOCKED:" + (err && err.name);
        }
      };
    `;
    const enriched = enrichTraceWithView(baseTrace, escapeView);
    expect(enriched.trace.steps[0].message).not.toContain("ESCAPED:");

    const htmlView = `
      export const actors = [{ id: "a".repeat(600), label: "ok" }];
      export const message = () => "<script>alert(1)</script>";
      export const narrate = () => "vbscript:msgbox(1)";
    `;
    const sanitized = enrichTraceWithView(baseTrace, htmlView);
    expect(sanitized.trace.steps[0].message).not.toContain("<script>");
    expect(sanitized.trace.steps[0].narration).not.toContain("vbscript:");

    const slowView = `
      export const message = () => {
        const end = Date.now() + 700;
        while (Date.now() < end) {}
        return "slow";
      };
    `;
    const t0 = Date.now();
    const timedOut = enrichTraceWithView(baseTrace, slowView);
    expect(Date.now() - t0).toBeLessThan(680);
    expect(timedOut.trace.steps[0].message).not.toBe("slow");

    // Proxy trap & thrown toString timeout in preview evaluator
    const slowProxyPreview = `
      export const preview = () => new Proxy({ summary: "ok", cards: [] }, {
        get(target, prop) {
          if (prop === "summary") {
            const end = Date.now() + 700;
            while (Date.now() < end) {}
          }
          return target[prop];
        }
      });
    `;
    const t1 = Date.now();
    const proxyRes = evaluateStatePreview({ x: 1 }, slowProxyPreview);
    expect(Date.now() - t1).toBeLessThan(680);
    expect(proxyRes.source).toBe("fallback");

    // Dangerous URI/event-handler/control-char strings rejected in preview
    for (const bad of [
      "vbscript:msgbox(1)",
      "data:text/html;base64,PHNjcmlwdD4=",
      "onanimationstart=alert(1)",
      "ontoggle=alert(1)",
      "<video src=x onpointerover=alert(1)",
      "java\x00script:alert(1)",
    ]) {
      const res = evaluateStatePreview(
        { x: 1 },
        `export const preview = () => ({ summary: ${JSON.stringify(bad)}, cards: [] });`,
      );
      expect(res.source).toBe("fallback");
    }

    // Scenarios sandbox blocks host Array/Object constructor escape
    const graphIndex = makeGraph({
      modelId: "m1",
      states: [{ id: "s0", bucketId: "idle", isInitial: true, vars: { x: [1] } }],
    });
    const scenarioRes = evaluateViewScenarios(
      graphIndex,
      `
      export const scenarios = [{
        name: "escape",
        reach: (v) => {
          const p = v.x.constructor.constructor("return process")();
          throw new Error("ESCAPED:" + p.version);
        }
      }];
      `,
    );
    expect(scenarioRes.scenarios[0].reason ?? "").not.toContain("ESCAPED:");

    // Guard extractor ignores globalThis.__actionJson setter without hanging
    const setterView = `
      Object.defineProperty(globalThis, "__actionJson", {
        set() {
          const end = Date.now() + 700;
          while (Date.now() < end) {}
        }
      });
      export const explainDisabled = () => "blocked";
    `;
    const t2 = Date.now();
    const disabled = explainDisabledActions({
      sourceKind: "tla-ts",
      entryPath: "demo.tla.ts",
      entrySource:
        "export let x = 0;\nexport function Act() {\n  if (x === 1) return;\n  x = 1;\n}\n",
      viewSource: setterView,
      vars: { x: 1 },
      enabledActions: new Set(),
    });
    expect(Date.now() - t2).toBeLessThan(680);
    expect(disabled[0].customReason).toBe("blocked");

    // /mcp check_draft blocks VM escape inside viewSource
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);
    const mcpRes = await app.request("/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "check_draft",
          arguments: {
            entryPath: "web/src/features/sec/sec.tla.ts",
            sourceKind: "tla-ts",
            files: {
              "web/src/features/sec/sec.tla.ts":
                "export let x = 0; export function Inc() { if (x < 1) x = 1; }",
            },
            viewSource:
              'export const state = (v) => { try { return "ESCAPED:" + v.constructor.constructor("return process")().version; } catch { return "SAFE"; } };',
          },
        },
      }),
    });
    expect(mcpRes.status).toBe(200);
    const mcpText = await mcpRes.text();
    expect(mcpText).not.toContain("ESCAPED:");
  });

  it("rejects cross-port/cross-scheme loopback origins, same-site fetch, and bad Content-Type", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const crossPortApi = await app.request("http://127.0.0.1:4310/api/models", {
      headers: { Origin: "http://127.0.0.1:9999" },
    });
    expect(crossPortApi.status).toBe(403);

    const sameSiteMcp = await app.request("http://127.0.0.1:4310/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-site",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(sameSiteMcp.status).toBe(403);

    const badSessions = await app.request("http://127.0.0.1:4310/api/agent/sessions", {
      method: "POST",
      body: '{"tier":"A"}',
    });
    expect(badSessions.status).toBe(415);

    const badAudit = await app.request("http://127.0.0.1:4310/api/models/demo/audit-vacuity", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hi",
    });
    expect(badAudit.status).toBe(415);

    const badTlc = await app.request("http://127.0.0.1:4310/api/models/demo/tlc-crosscheck", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hi",
    });
    expect(badTlc.status).toBe(415);
  });

  it("hardens evaluateAcpPermission against whitespace kinds, title spoofing, and dangerous kinds", () => {
    const opts = [
      { optionId: "allow", name: "Allow", kind: "allow_once" as const },
      { optionId: "deny", name: "Deny", kind: "reject_once" as const },
    ];
    expect(
      evaluateAcpPermission({
        sessionId: "s",
        toolCall: { toolCallId: "1", name: "check_draft", kind: "execute " as never },
        options: opts,
      }).allowed,
    ).toBe(false);

    expect(
      evaluateAcpPermission({
        sessionId: "s",
        toolCall: { toolCallId: "2", title: "check_draft", kind: "other" },
        options: opts,
      }).allowed,
    ).toBe(false);

    for (const kind of ["write", "terminal", "unknown_kind"]) {
      expect(
        evaluateAcpPermission({
          sessionId: "s",
          toolCall: { toolCallId: "3", name: "check_draft", kind: kind as never },
          options: opts,
        }).allowed,
      ).toBe(false);
    }
  });

  it("prevents create:true overwrite races and maps symlink loops to FileAccessDeniedError", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-files-"));
    tempDirs.push(tmpDir);
    const target = "web/src/features/race/demo.model.test.ts";

    const [r1, r2] = await Promise.allSettled([
      writeAllowedFile(tmpDir, { path: target, content: "first", create: true }),
      writeAllowedFile(tmpDir, { path: target, content: "second", create: true }),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(FileConflictError);

    const loopDir = path.join(tmpDir, "web/src/features/loop");
    await fs.mkdir(loopDir, { recursive: true });
    await fs.symlink(path.join(loopDir, "b.tla"), path.join(loopDir, "a.tla"));
    await fs.symlink(path.join(loopDir, "a.tla"), path.join(loopDir, "b.tla"));
    await expect(
      writeAllowedFile(tmpDir, {
        path: "web/src/features/loop/a.tla",
        content: "x",
        create: true,
      }),
    ).rejects.toBeInstanceOf(FileAccessDeniedError);
  });

  it("validates TLC identifiers, control chars, nesting depth, single-var output, and trailing CONSTANTS", () => {
    expect(() => parseNdjsonTrace(`{"x":${"[".repeat(50)}0${"]".repeat(50)}}`)).toThrow(
      BadNdjsonError,
    );

    expect(() =>
      buildTraceValidationSpec({
        moduleName: "Mod, TLC\nBad == TRUE\\*",
        configSource: "",
        entries: [{ vars: { x: 1 } }],
      }),
    ).toThrow(BadNdjsonError);

    expect(() =>
      buildTraceValidationSpec({
        moduleName: "Mod",
        configSource: "",
        entries: [{ vars: { "bad-key": 1 } }],
      }),
    ).toThrow(BadNdjsonError);

    expect(() =>
      buildTraceValidationSpec({
        moduleName: "Mod",
        configSource: "",
        entries: [{ vars: { ratio: 3.14 } }],
      }),
    ).toThrow(BadNdjsonError);

    expect(() =>
      buildTraceValidationSpec({
        moduleName: "Mod",
        configSource: "",
        entries: [{ vars: { msg: "hi\u0007bye" } }],
      }),
    ).toThrow(BadNdjsonError);

    expect(() =>
      buildTraceValidationSpec({
        moduleName: "Mod",
        configSource: "",
        entries: [{ vars: {} }],
      }),
    ).toThrow(BadNdjsonError);

    const cfgSpec = buildTraceValidationSpec({
      moduleName: "Demo",
      configSource: "\\* CONSTANT fake\nSPECIFICATION Spec\nCONSTANT N = 3",
      entries: [{ vars: { x: 1 } }],
    });
    expect(cfgSpec.wrapperCfg).toContain("CONSTANT N = 3");
    expect(cfgSpec.wrapperCfg).not.toContain("fake");

    const singleVar = parseTlcOutput(
      [
        "Error: Invariant NonNeg is violated.",
        "State 1: <Initial predicate>",
        "count = 0",
        "State 2: <Dec line 10, col 1 of module Demo>",
        "count = -1",
      ].join("\n"),
      "",
      "Demo",
    );
    expect(singleVar.counterexampleSteps[0].vars).toEqual({ count: 0 });
    expect(singleVar.counterexampleSteps[1].vars).toEqual({ count: -1 });
  });

  it("fixes functional edge cases in concrete-graph, scenarios-health, mutant-audit, tdd-kit, tool-core, and acp-runner", async () => {
    // 1. Empty targetBucketId formatting
    const g = makeGraph({
      modelId: "m1",
      states: [{ id: "s0", bucketId: "idle", isInitial: true, vars: { x: 0 } }],
    });
    expect(g.findShortestWitness({ targetBucketId: "" }).reason).toContain('bucket ""');

    // 2. Truncated dead & bfs_shadowed action classification
    const gTrunc = makeGraph({
      modelId: "m1",
      states: [{ id: "s0", bucketId: "idle", isInitial: true, vars: { x: 0 } }],
      truncated: true,
      coverage: {
        relations: [
          { kind: "next", label: "Unreached", name: "Unreached", generated: 0, distinct: 0 },
          { kind: "next", label: "Flush", name: "Flush", generated: 5, distinct: 0 },
        ],
      },
    });
    const health = computeActionHealth(gTrunc);
    expect(health.find((h) => h.action === "Unreached")?.status).not.toBe("dead");
    expect(health.find((h) => h.action === "Flush")?.status).toBe("bfs_shadowed");

    // 3. String literal preservation and escaped backslash in implication coverage
    const gStr = makeGraph({
      modelId: "m1",
      states: [
        {
          id: "s0",
          bucketId: "idle",
          isInitial: true,
          vars: { flag: "TRUE", label: "a=b", mode: "x/\\y", p: "\\" },
        },
      ],
    });
    const cov = computeImplicationCoverage(gStr, {
      sourceKind: "tla",
      entryPath: "Demo.tla",
      entrySource: [
        'InvTrue == flag = "TRUE" => label = "a=b"',
        'InvMode == mode = "x/\\\\y" => flag = "TRUE"',
        'InvEsc == p = "\\\\" => TRUE',
      ].join("\n"),
      extraFiles: {},
    });
    expect(cov.find((c) => c.invariantName === "InvTrue")?.antecedentReached).toBe(true);
    expect(cov.find((c) => c.invariantName === "InvMode")?.antecedentReached).toBe(true);
    expect(cov.find((c) => c.invariantName === "InvEsc")?.antecedentReached).toBe(true);

    // 4. Mutant audit fixes
    expect(
      generateMutants(
        "tla",
        "(* verifies safety invariants *)\nAct ==\n  /\\ x = 1\n  /\\ x' = 2\n",
        [],
      ).length,
    ).toBeGreaterThan(0);
    expect(generateMutants("tla", "Act ==\n  /\\ x = 1\n", [], 0)).toHaveLength(0);
    const tsMuts = generateMutants(
      "tla-ts",
      'import foo from "lodash";\nexport function Init() {\n  s = "idle";\n}\nexport function Reset() {\n  s = "idle";\n}\n',
      [],
    );
    expect(
      tsMuts.every((m) => !m.target.startsWith("Init:") && !m.description.includes("lodash")),
    ).toBe(true);

    const mockWorker = {
      runCheck: vi.fn(async () => ({
        snapshot: {
          stats: { truncated: true, distinctStates: 1 },
          invariants: [{ name: "Safe", kind: "invariant", outcome: "holds" }],
        },
        diagnostics: [],
      })),
    } as unknown as WorkerHost;
    const truncAudit = await runMutantAudit({
      modelId: "m1",
      title: "Demo",
      jobContext: {
        sourceKind: "tla",
        entryPath: "Demo.tla",
        entrySource: "Act ==\n  /\\ x = 1\n  /\\ x' = 2\n",
        extraFiles: {},
      },
      declaredInvariants: ["Safe"],
      workerHost: mockWorker,
    });
    expect(truncAudit.survivedCount).toBe(0);
    expect(truncAudit.survivingInvariants).toHaveLength(0);

    // 5. TDD kit reserved words, JSDoc '*/', '"' in invariant name, duplicate exports, Tier B Object.hasOwn
    const weirdSnap: FlowModelSnapshot = {
      schemaVersion: 1,
      modelId: "web/src/a*/b.tla.ts",
      title: "Weird Model",
      engine: "tla-ts",
      sourceKind: "tla-ts",
      stats: {
        distinctStates: 1,
        totalTransitions: 1,
        initialStates: 1,
        maxDepth: 0,
        durationMs: 1,
        truncated: false,
      },
      projection: { mode: "raw", availableVariables: ["x"], activeVariables: ["x"] },
      invariants: [
        { name: 'Safe"Quote', kind: "invariant", outcome: "holds" },
        { name: "enum", kind: "invariant", outcome: "holds" },
      ],
      groups: [],
      quotientNodes: [
        {
          id: "idle",
          label: "idle",
          isInitial: true,
          isTerminal: true,
          concreteStateCount: 1,
          selfLoopActions: [],
          invariantStatus: "holds",
          brokenInvariantNames: [],
          brokenConcreteStateCount: 0,
        },
      ],
      quotientEdges: [],
    };
    const weirdGraph = makeGraph({
      modelId: weirdSnap.modelId,
      states: [{ id: "s0", bucketId: "idle", isInitial: true, vars: { x: 0 } }],
      transitions: [
        { from: "s0", to: "s0", action: "enum", signature: "enum", label: "enum" },
        { from: "s0", to: "s0", action: "state", signature: "state", label: "state" },
        { from: "s0", to: "s0", action: "toString", signature: "toString", label: "toString" },
      ],
    });
    const tierAKit = await generateTddKit({
      repoRoot: REPO_ROOT,
      modelId: weirdSnap.modelId,
      snapshot: weirdSnap,
      graphIndex: weirdGraph,
      request: { tier: "A", targetDir: "web/src/features/weird", baseName: "weird" },
    });
    for (const file of tierAKit.files) {
      if (file.path.endsWith(".ts")) {
        const sf = ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true);
        const parseDiags = (sf as unknown as { parseDiagnostics: ts.Diagnostic[] })
          .parseDiagnostics;
        expect(parseDiags, `syntax errors in ${file.path}`).toHaveLength(0);
      }
    }
    const tierBKit = await generateTddKit({
      repoRoot: REPO_ROOT,
      modelId: "Demo.tla",
      snapshot: { ...weirdSnap, sourceKind: "tla", modelId: "Demo.tla" },
      graphIndex: weirdGraph,
      request: { tier: "B", targetDir: "web/src/features/weird", baseName: "weird" },
    });
    const tierBTest = tierBKit.files.find((f) => f.path.endsWith(".model.test.ts"));
    expect(tierBTest?.content).toContain("Object.hasOwn(driver, step.action)");

    // 6. ToolCore empty stateId and scenario error status when truncated
    const store = new StateStore();
    store.set({
      modelId: "m1",
      snapshot: { ...weirdSnap, modelId: "m1", stats: { ...weirdSnap.stats, truncated: true } },
      bucketStates: new Map(),
      graphIndex: gTrunc,
      jobContext: {
        sourceKind: "tla-ts",
        entryPath: "m1.tla.ts",
        entrySource: "export let x = 0;",
        extraFiles: {},
        viewSource:
          'export const scenarios = [{ name: "Boom", reach: () => { throw new Error("Kaboom"); } }];',
      },
    });
    const toolCore = createFlowStudioToolCore({
      repoRoot: REPO_ROOT,
      workerHost: mockWorker,
      stateStore: store,
    });
    const witnessEmpty = toolCore.simulateTrace({
      modelId: "m1",
      mode: "witness",
      stateId: "",
      targetBucketId: "idle",
    });
    expect(witnessEmpty.mode === "witness" ? witnessEmpty.data.found : false).toBe(false);
    const vacuity = await toolCore.auditDraftVacuity({ modelId: "m1" });
    expect(vacuity.layers.find((l) => l.layer === "positive_scenarios")?.status).toBe("fail");

    // 7. AcpAgentRunner explicit sessionId isolation
    const runner = new AcpAgentRunner({
      repoRoot: REPO_ROOT,
      toolCore,
      mcpUrl: "http://127.0.0.1:4310/mcp",
      env: {},
      whichFn: (bin) => (bin === "agy" ? "/usr/local/bin/agy" : null),
    });
    const sA = runner.createSession({ tier: "A" });
    const sB = runner.createSession({ tier: "A" });
    runner.handleDraftChecked(
      { modelId: "draft-A", snapshot: weirdSnap, diagnostics: [] },
      sA.sessionId,
    );
    expect(runner.getSession(sA.sessionId)?.lastDraftCheck?.modelId).toBe("draft-A");
    expect(runner.getSession(sB.sessionId)?.lastDraftCheck).toBeUndefined();
  });
});
