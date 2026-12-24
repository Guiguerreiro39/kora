import vm from "node:vm";
import type {
  ActionHealthItem,
  ActionHealthStatus,
  ImplicationCoverageItem,
  ModelHealthReport,
  ScenarioActionCoverage,
  ScenarioResult,
  ScenarioWitnessStep,
  TerminalOutcomeItem,
} from "../shared/simulation.ts";
import type { ConcreteGraphIndex, IndexedTransition } from "./concrete-graph.ts";
import type { StoredJobContext } from "./state-store.ts";
import { createViewDescriptionEvaluator } from "./view-sandbox.ts";

const SANDBOX_TIMEOUT_MS = 500;
const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

interface ScenarioDefinition {
  name: string;
  description?: string;
  steps?: string[];
  expect?: unknown;
  expectBucket?: string;
  reach?: unknown;
}

interface CompiledViewSandbox {
  context: vm.Context;
  exports: Record<string, unknown>;
}

/**
 * Replace string literals and JS comments with whitespace so import/require
 * checks do not false-positive on scenario descriptions or comments.
 */
function stripJsStringsAndComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
}

function assertPureViewSource(viewSource: string): void {
  const scrubbed = stripJsStringsAndComments(viewSource);
  if (
    /\bimport\s*(?:[\s{*'"(]|\bfrom\b)/.test(scrubbed) ||
    /\bexport\s+(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\})\s*from\s*["']/.test(scrubbed) ||
    /\brequire\s*\(/.test(scrubbed)
  ) {
    throw new Error("View modules must be pure JavaScript without import/require statements.");
  }
}

function cloneSafeValue(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneSafeValue(item));
  }
  const out: Record<string, unknown> = Object.create(null);
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (PROHIBITED_KEYS.has(key)) {
      continue;
    }
    out[key] = cloneSafeValue(val);
  }
  return out;
}

function loadViewScenariosInSandbox(viewSource: string): {
  sandbox: CompiledViewSandbox;
  scenarios: ScenarioDefinition[];
} {
  assertPureViewSource(viewSource);

  const exportNames: string[] = [];
  let transformed = viewSource.replace(
    /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b/gm,
    (_match, name: string) => {
      exportNames.push(name);
      return `const ${name}`;
    },
  );
  transformed = transformed.replace(
    /^\s*export\s+function\s+([A-Za-z_$][\w$]*)\b/gm,
    (_match, name: string) => {
      exportNames.push(name);
      return `function ${name}`;
    },
  );
  let hasDefaultExport = false;
  transformed = transformed.replace(/^\s*export\s+default\s+/gm, () => {
    hasDefaultExport = true;
    return "const __defaultExport = ";
  });

  const exportLines = exportNames.map(
    (name) =>
      `Object.defineProperty(__exports, ${JSON.stringify(name)}, { value: ${name}, enumerable: true });`,
  );
  if (hasDefaultExport) {
    exportLines.push(
      `if (__defaultExport && typeof __defaultExport === "object") { for (const [k, v] of Object.entries(__defaultExport)) { if (k !== "__proto__" && k !== "constructor" && k !== "prototype") Object.defineProperty(__exports, k, { value: v, enumerable: true }); } }`,
    );
  }

  const wrapped = `"use strict";\n(() => {\n${transformed}\nconst __exports = Object.create(null);\n${exportLines.join("\n")}\nreturn __exports;\n})()`;
  const globals: Record<string, unknown> = Object.create(null);
  const context = vm.createContext(globals, {
    codeGeneration: { strings: false, wasm: false },
  });
  const script = new vm.Script(wrapped, { filename: "flow-studio-view-scenarios.mjs" });
  const exportsObj = script.runInContext(context, { timeout: SANDBOX_TIMEOUT_MS }) as Record<
    string,
    unknown
  >;

  const rawScenarios = exportsObj.scenarios;
  if (rawScenarios === undefined || rawScenarios === null) {
    return {
      sandbox: { context, exports: exportsObj },
      scenarios: [],
    };
  }
  if (!Array.isArray(rawScenarios)) {
    throw new Error("`scenarios` export in .view.mjs must be an array.");
  }

  const scenarios: ScenarioDefinition[] = rawScenarios.map((entry, idx) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`Scenario at index ${idx} must be an object.`);
    }
    const rec = entry as Record<string, unknown>;
    if (typeof rec.name !== "string" || rec.name.trim().length === 0) {
      throw new Error(`Scenario at index ${idx} must have a non-empty string \`name\`.`);
    }
    if (rec.steps !== undefined) {
      if (!Array.isArray(rec.steps) || !rec.steps.every((s) => typeof s === "string")) {
        throw new Error(`Scenario "${rec.name}" \`steps\` must be an array of strings.`);
      }
    }
    return {
      name: rec.name,
      ...(typeof rec.description === "string" ? { description: rec.description } : {}),
      ...(Array.isArray(rec.steps) ? { steps: [...rec.steps] } : {}),
      ...(rec.expect !== undefined ? { expect: rec.expect } : {}),
      ...(typeof rec.expectBucket === "string" ? { expectBucket: rec.expectBucket } : {}),
      ...(rec.reach !== undefined ? { reach: rec.reach } : {}),
    };
  });

  return {
    sandbox: { context, exports: exportsObj },
    scenarios,
  };
}

function invokePredicateInSandbox(
  context: vm.Context,
  fn: unknown,
  vars: Record<string, unknown>,
): boolean {
  if (typeof fn !== "function") {
    throw new Error("Scenario predicate must be a function.");
  }
  const varsLit = JSON.stringify(JSON.stringify(cloneSafeValue(vars)));
  Object.defineProperty(context, "__fn", { value: fn, configurable: true, writable: false });
  const runner = new vm.Script(
    `"use strict"; (() => { try { return JSON.stringify({ ok: true, value: Boolean(__fn(JSON.parse(${varsLit}))) }); } catch (__e) { let __m = "Predicate threw"; try { __m = typeof __e === "object" && __e && typeof __e.message === "string" ? __e.message : String(__e); } catch {} return JSON.stringify({ ok: false, error: __m }); } })()`,
    { filename: "flow-studio-predicate.mjs" },
  );
  try {
    const raw = runner.runInContext(context, { timeout: SANDBOX_TIMEOUT_MS });
    if (typeof raw !== "string") {
      throw new Error("Scenario predicate returned invalid output.");
    }
    const parsed = JSON.parse(raw) as { ok: boolean; value?: boolean; error?: string };
    if (!parsed.ok) {
      throw new Error(parsed.error ?? "Scenario predicate threw.");
    }
    return Boolean(parsed.value);
  } finally {
    delete context.__fn;
  }
}

function evaluateStepScenario(
  graphIndex: ConcreteGraphIndex,
  context: vm.Context,
  scenario: ScenarioDefinition,
): ScenarioResult {
  const steps = scenario.steps ?? [];
  const base = {
    name: scenario.name,
    ...(scenario.description ? { description: scenario.description } : {}),
    kind: "steps" as const,
    steps,
    ...(scenario.expectBucket !== undefined ? { expectBucket: scenario.expectBucket } : {}),
  };

  if (graphIndex.initialStateIds.length === 0) {
    return {
      ...base,
      status: graphIndex.truncated ? "bounded" : "fail",
      passed: false,
      boundedIncomplete: graphIndex.truncated,
      reason: graphIndex.truncated
        ? "No initial states indexed before exploration cap."
        : "No initial states available.",
    };
  }

  interface FrontierEntry {
    stateId: string;
    path: ScenarioWitnessStep[];
  }

  let frontier: FrontierEntry[] = [];
  for (const initId of graphIndex.initialStateIds) {
    const initState = graphIndex.statesById.get(initId);
    if (!initState) {
      continue;
    }
    frontier.push({
      stateId: initId,
      path: [
        {
          action: "Init",
          signature: "Init",
          concreteStateId: initState.id,
          quotientNodeId: initState.bucketId,
        },
      ],
    });
  }

  for (let i = 0; i < steps.length; i += 1) {
    const targetStep = steps[i];
    const nextFrontier: FrontierEntry[] = [];
    const seenAtNextStep = new Set<string>();

    for (const current of frontier) {
      const outgoing = graphIndex.outgoingByStateId.get(current.stateId) ?? [];
      for (const tr of outgoing as IndexedTransition[]) {
        if (tr.action !== targetStep && tr.signature !== targetStep) {
          continue;
        }
        if (seenAtNextStep.has(tr.to)) {
          continue;
        }
        seenAtNextStep.add(tr.to);
        nextFrontier.push({
          stateId: tr.to,
          path: [
            ...current.path,
            {
              action: tr.action,
              signature: tr.signature,
              concreteStateId: tr.to,
              quotientNodeId: tr.toBucketId,
            },
          ],
        });
      }
    }

    if (nextFrontier.length === 0) {
      return {
        ...base,
        status: graphIndex.truncated ? "bounded" : "fail",
        passed: false,
        boundedIncomplete: graphIndex.truncated,
        reason: graphIndex.truncated
          ? `Step ${i + 1} ("${targetStep}") was not matched within truncated exploration.`
          : `Step ${i + 1} ("${targetStep}") could not be taken from any state matching prior steps.`,
      };
    }

    frontier = nextFrontier;
  }

  const hasExpectFn = scenario.expect !== undefined;
  const hasExpectBucket = scenario.expectBucket !== undefined;
  let lastBucketMismatch: string | undefined;

  for (const candidate of frontier) {
    const endState = graphIndex.statesById.get(candidate.stateId);
    if (!endState) {
      continue;
    }
    if (hasExpectBucket && endState.bucketId !== scenario.expectBucket) {
      lastBucketMismatch = endState.bucketId;
      continue;
    }
    if (hasExpectFn) {
      try {
        if (!invokePredicateInSandbox(context, scenario.expect, endState.vars)) {
          continue;
        }
      } catch (err) {
        return {
          ...base,
          status: "error",
          passed: false,
          boundedIncomplete: graphIndex.truncated,
          reason: `expect() threw: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    return {
      ...base,
      status: "pass",
      passed: true,
      boundedIncomplete: false,
      witness: {
        targetStateId: endState.id,
        targetBucketId: endState.bucketId,
        steps: candidate.path,
      },
    };
  }

  const detail =
    hasExpectBucket && lastBucketMismatch !== undefined && !hasExpectFn
      ? `Expected end bucket "${scenario.expectBucket}", reached "${lastBucketMismatch}".`
      : hasExpectBucket && hasExpectFn
        ? `No matching path satisfied both expectBucket "${scenario.expectBucket}" and expect().`
        : hasExpectBucket
          ? `No matching path ended in bucket "${scenario.expectBucket}".`
          : `No matching path satisfied expect().`;

  return {
    ...base,
    status: graphIndex.truncated ? "bounded" : "fail",
    passed: false,
    boundedIncomplete: graphIndex.truncated,
    reason: graphIndex.truncated ? `${detail} (exploration truncated)` : detail,
  };
}

function evaluateReachScenario(
  graphIndex: ConcreteGraphIndex,
  context: vm.Context,
  scenario: ScenarioDefinition,
): ScenarioResult {
  const base = {
    name: scenario.name,
    ...(scenario.description ? { description: scenario.description } : {}),
    kind: "reach" as const,
  };

  if (typeof scenario.reach !== "function") {
    return {
      ...base,
      status: "error",
      passed: false,
      boundedIncomplete: graphIndex.truncated,
      reason: `Scenario "${scenario.name}" must define a \`reach(vars)\` function or \`steps\` array.`,
    };
  }

  const sortedStates = [...graphIndex.statesById.values()].sort((a, b) => a.level - b.level);
  for (const state of sortedStates) {
    try {
      if (invokePredicateInSandbox(context, scenario.reach, state.vars)) {
        const witnessRes = graphIndex.findShortestWitness({ targetStateId: state.id });
        const steps: ScenarioWitnessStep[] = witnessRes.trace
          ? witnessRes.trace.steps.map((s) => ({
              action: s.action,
              signature: s.signature ?? s.action,
              concreteStateId: s.concreteStateId,
              quotientNodeId: s.quotientNodeId,
            }))
          : [
              {
                action: state.isInitial ? "Init" : "Start",
                signature: state.isInitial ? "Init" : "Start",
                concreteStateId: state.id,
                quotientNodeId: state.bucketId,
              },
            ];

        return {
          ...base,
          status: "pass",
          passed: true,
          boundedIncomplete: false,
          witness: {
            targetStateId: state.id,
            targetBucketId: state.bucketId,
            steps,
          },
        };
      }
    } catch (err) {
      return {
        ...base,
        status: "error",
        passed: false,
        boundedIncomplete: graphIndex.truncated,
        reason: `reach() threw: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  return {
    ...base,
    status: graphIndex.truncated ? "bounded" : "fail",
    passed: false,
    boundedIncomplete: graphIndex.truncated,
    reason: graphIndex.truncated
      ? "No reachable state matched reach() within truncated exploration."
      : "No reachable state satisfied reach().",
  };
}

export function evaluateViewScenarios(
  graphIndex: ConcreteGraphIndex,
  viewSource: string | null | undefined,
): { hasScenarios: boolean; scenarios: ScenarioResult[]; error?: string } {
  if (typeof viewSource !== "string" || viewSource.trim().length === 0) {
    return { hasScenarios: false, scenarios: [] };
  }

  let loaded: { sandbox: CompiledViewSandbox; scenarios: ScenarioDefinition[] };
  try {
    loaded = loadViewScenariosInSandbox(viewSource);
  } catch (err) {
    return {
      hasScenarios: false,
      scenarios: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }

  if (loaded.scenarios.length === 0) {
    return { hasScenarios: false, scenarios: [] };
  }

  const results = loaded.scenarios.map((scenario) => {
    if (scenario.steps !== undefined) {
      return evaluateStepScenario(graphIndex, loaded.sandbox.context, scenario);
    }
    return evaluateReachScenario(graphIndex, loaded.sandbox.context, scenario);
  });

  return {
    hasScenarios: true,
    scenarios: results,
  };
}

/**
 * Compute per-action health metrics honoring the empirical tla@0.0.24 rule:
 * valid actions (e.g. `flush`, `retry`) frequently report `coverage.distinct === 0`
 * when BFS reaches their target states earlier via another action.
 * Never mark an action `"dead"` based on `coverageDistinct === 0` alone.
 */
export function computeActionHealth(
  graphIndex: ConcreteGraphIndex,
  viewSource?: string | null,
): ActionHealthItem[] {
  const descriptionEvaluator = createViewDescriptionEvaluator(viewSource);
  const actionsByName = new Map(graphIndex.actionStats);
  const sampleByAction = new Map<
    string,
    {
      stepLabel?: string;
      fromVars?: Record<string, unknown>;
      toVars?: Record<string, unknown>;
      changedVars?: string[];
    }
  >();
  for (const outgoing of graphIndex.outgoingByStateId.values()) {
    for (const tr of outgoing) {
      if (!sampleByAction.has(tr.action)) {
        sampleByAction.set(tr.action, {
          stepLabel: tr.label,
          fromVars: graphIndex.statesById.get(tr.from)?.vars,
          toVars: graphIndex.statesById.get(tr.to)?.vars,
          changedVars: tr.changedVars,
        });
      }
    }
  }

  // Ensure coverage relations of kind === "next" are always represented
  if (graphIndex.coverage?.relations) {
    for (const rel of graphIndex.coverage.relations) {
      if (rel.kind !== "next") {
        continue;
      }
      if (!actionsByName.has(rel.name)) {
        actionsByName.set(rel.name, {
          action: rel.name,
          totalTransitions: 0,
          nonStutteringTransitions: 0,
          coverageGenerated: rel.generated,
          coverageDistinct: rel.distinct,
        });
      }
    }
  }

  const items: ActionHealthItem[] = [];
  for (const stat of actionsByName.values()) {
    const effectiveCount = stat.coverageGenerated ?? stat.totalTransitions;
    let status: ActionHealthStatus;

    if (
      stat.coverageGenerated !== undefined
        ? !graphIndex.truncated && stat.coverageGenerated === 0
        : !graphIndex.truncated && stat.totalTransitions === 0
    ) {
      status = "dead";
    } else if (
      (stat.nonStutteringTransitions > 0 || stat.totalTransitions === 0) &&
      stat.coverageDistinct === 0 &&
      effectiveCount > 0
    ) {
      status = "bfs_shadowed";
    } else if (stat.nonStutteringTransitions === 0 && effectiveCount > 0) {
      status = "stuttering";
    } else {
      status = "healthy";
    }

    items.push({
      action: stat.action,
      description: descriptionEvaluator.describeAction(stat.action, sampleByAction.get(stat.action))
        .description,
      totalTransitions: stat.totalTransitions,
      nonStutteringTransitions: stat.nonStutteringTransitions,
      ...(stat.coverageGenerated !== undefined
        ? { coverageGenerated: stat.coverageGenerated }
        : {}),
      ...(stat.coverageDistinct !== undefined ? { coverageDistinct: stat.coverageDistinct } : {}),
      status,
    });
  }

  const order: Record<ActionHealthStatus, number> = {
    dead: 0,
    stuttering: 1,
    bfs_shadowed: 2,
    healthy: 3,
  };
  return items.sort(
    (a, b) =>
      order[a.status] - order[b.status] || (a.action < b.action ? -1 : a.action > b.action ? 1 : 0),
  );
}

interface ExtractedImplication {
  invariantName: string;
  antecedent: string;
  consequent: string;
  sourceKind: "tla" | "tla-ts";
}

function stripTlaComments(source: string): string {
  return source.replace(/\(\*[\s\S]*?\*\)/g, "").replace(/\\\*[^\n]*/g, "");
}

function splitTopLevelImplication(expr: string): { antecedent: string; consequent: string } | null {
  let depth = 0;
  let inString = false;

  for (let i = 0; i < expr.length - 1; i += 1) {
    const ch = expr[i];
    if (inString) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") {
      depth += 1;
    } else if (ch === ")" || ch === "]" || ch === "}") {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && ch === "=" && expr[i + 1] === ">") {
      const antecedent = expr.slice(0, i).trim();
      const consequent = expr.slice(i + 2).trim();
      if (antecedent.length > 0 && consequent.length > 0) {
        return { antecedent, consequent };
      }
      return null;
    }
  }
  return null;
}

function extractTlaImplications(source: string): ExtractedImplication[] {
  const cleaned = stripTlaComments(source);
  const lines = cleaned.split(/\r?\n/);
  const defs: Array<{ name: string; body: string }> = [];

  let currentName: string | null = null;
  let currentBody: string[] = [];

  const flush = () => {
    if (currentName !== null) {
      defs.push({ name: currentName, body: currentBody.join(" ").replace(/\s+/g, " ").trim() });
    }
    currentName = null;
    currentBody = [];
  };

  for (const line of lines) {
    if (/^={4,}\s*$/.test(line.trim())) {
      flush();
      break;
    }
    const defMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*==\s*(.*)$/.exec(line);
    if (defMatch) {
      flush();
      currentName = defMatch[1];
      currentBody = [defMatch[2]];
      continue;
    }
    if (currentName !== null) {
      if (line.trim().length === 0) {
        flush();
      } else {
        currentBody.push(line);
      }
    }
  }
  flush();

  const results: ExtractedImplication[] = [];
  for (const def of defs) {
    const split = splitTopLevelImplication(def.body);
    if (split) {
      results.push({
        invariantName: def.name,
        antecedent: split.antecedent,
        consequent: split.consequent,
        sourceKind: "tla",
      });
    }
  }
  return results;
}

function extractTsImplications(source: string): ExtractedImplication[] {
  const results: ExtractedImplication[] = [];
  const fnRe = /export\s+function\s+([A-Za-z_$][\w$]*)\s*\(\s*\)\s*(?::\s*boolean\s*)?\{/g;
  let match: RegExpExecArray | null = fnRe.exec(source);

  while (match !== null) {
    const name = match[1];
    const startIdx = match.index + match[0].length;
    let depth = 1;
    let cursor = startIdx;
    while (cursor < source.length && depth > 0) {
      const ch = source[cursor];
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      cursor += 1;
    }
    const body = source.slice(startIdx, cursor - 1).trim();
    const ifMatch = /^if\s*\(([\s\S]+?)\)\s*(?:\{([\s\S]*?)\}|return\s+([^;]+);)/.exec(body);
    if (ifMatch) {
      const antecedent = ifMatch[1].trim();
      const rawConsequent = (ifMatch[2] ?? ifMatch[3] ?? "").trim();
      const consequent = rawConsequent
        .replace(/^return\s+/, "")
        .replace(/;$/, "")
        .trim();
      if (antecedent.length > 0) {
        results.push({
          invariantName: name,
          antecedent,
          consequent: consequent || "true",
          sourceKind: "tla-ts",
        });
      }
    }
    match = fnRe.exec(source);
  }

  return results;
}

function translateTlaExprToJs(expr: string): string | null {
  // Reject complex TLA+ constructs that cannot be safely evaluated as flat JS expressions
  if (/\\[AE]\b|\bLET\b|\bIN\b|\bCHOOSE\b|\bIF\b|\bCASE\b|\bUNCHANGED\b|\bEXCEPT\b/.test(expr)) {
    return null;
  }

  let js = expr.trim();
  // Strip outer matching parens if needed
  while (js.startsWith("(") && js.endsWith(")")) {
    let depth = 0;
    let wrapsWhole = true;
    for (let i = 0; i < js.length - 1; i += 1) {
      if (js[i] === "(") depth += 1;
      else if (js[i] === ")") {
        depth -= 1;
        if (depth === 0) {
          wrapsWhole = false;
          break;
        }
      }
    }
    if (!wrapsWhole) break;
    js = js.slice(1, -1).trim();
  }

  // Protect double-quoted TLA+ string literals so operator/boolean rewrites never corrupt them
  const stringLiterals: string[] = [];
  js = js.replace(/"(?:\\.|[^"\\])*"/g, (lit) => {
    const token = `__KORA_STR_${stringLiterals.length}__`;
    stringLiterals.push(lit);
    return token;
  });

  // Replace `x \in {a, b}` and `x \notin {a, b}`
  js = js.replace(
    /([A-Za-z_][A-Za-z0-9_]*)\s*\\in\s*\{([^}]*)\}/g,
    (_m, lhs: string, setBody: string) => `[${setBody}].includes(${lhs})`,
  );
  js = js.replace(
    /([A-Za-z_][A-Za-z0-9_]*)\s*\\notin\s*\{([^}]*)\}/g,
    (_m, lhs: string, setBody: string) => `![${setBody}].includes(${lhs})`,
  );

  // Bail out if remaining backslash operators exist besides /\ and \/
  const stripped = js.replace(/\/\\|\\\//g, " ");
  if (/\\[A-Za-z]+/.test(stripped)) {
    return null;
  }

  js = js
    .replace(/\/\\/g, " && ")
    .replace(/\\\//g, " || ")
    .replace(/\/=/g, " !== ")
    .replace(/(?<![=!<>])=(?![=>])/g, " === ")
    .replace(/~(?!=)/g, "!")
    .replace(/\bTRUE\b/g, "true")
    .replace(/\bFALSE\b/g, "false")
    .replace(/\bCardinality\s*\(/g, "__cardinality(");

  // Restore original string literals unchanged
  js = js.replace(/__KORA_STR_(\d+)__/g, (_m, idxStr: string) => {
    const idx = Number.parseInt(idxStr, 10);
    return stringLiterals[idx] ?? "";
  });

  return js;
}

function compileAntecedentScript(
  implication: ExtractedImplication,
  varNames: string[],
): vm.Script | null {
  const jsExpr =
    implication.sourceKind === "tla"
      ? translateTlaExprToJs(implication.antecedent)
      : implication.antecedent;
  if (!jsExpr) {
    return null;
  }

  // Safety guard: reject identifiers suggesting code injection or module access
  if (
    /\b(?:import|require|process|globalThis|Function|eval|constructor|__proto__)\b/.test(jsExpr)
  ) {
    return null;
  }

  const bindings = varNames
    .filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && !PROHIBITED_KEYS.has(name))
    .map((name) => `const ${name} = __vars[${JSON.stringify(name)}];`)
    .join("\n");

  const source = `"use strict";\n(() => {\nconst __cardinality = (v) => Array.isArray(v) ? v.length : (v && typeof v === "object" ? Object.keys(v).length : 0);\n${bindings}\nreturn Boolean(${jsExpr});\n})()`;
  try {
    return new vm.Script(source, { filename: `implication-${implication.invariantName}.mjs` });
  } catch {
    return null;
  }
}

export function computeImplicationCoverage(
  graphIndex: ConcreteGraphIndex,
  jobContext: StoredJobContext | undefined,
): ImplicationCoverageItem[] {
  if (!jobContext) {
    return [];
  }

  const extracted =
    jobContext.sourceKind === "tla"
      ? extractTlaImplications(jobContext.entrySource)
      : extractTsImplications(jobContext.entrySource);

  if (extracted.length === 0) {
    return [];
  }

  const states = [...graphIndex.statesById.values()];
  const varNameSet = new Set<string>();
  for (const st of states) {
    for (const key of Object.keys(st.vars)) {
      varNameSet.add(key);
    }
  }
  const varNames = [...varNameSet];

  return extracted.map((imp) => {
    const script = compileAntecedentScript(imp, varNames);
    if (!script) {
      return {
        invariantName: imp.invariantName,
        antecedent: imp.antecedent,
        consequent: imp.consequent,
        antecedentReached: null,
        matchedStates: 0,
        vacuouslyTrue: false,
        boundedIncomplete: graphIndex.truncated,
      };
    }

    const jsExpr = imp.sourceKind === "tla" ? translateTlaExprToJs(imp.antecedent) : imp.antecedent;
    if (!jsExpr || !script) {
      return {
        invariantName: imp.invariantName,
        antecedent: imp.antecedent,
        consequent: imp.consequent,
        antecedentReached: null,
        matchedStates: 0,
        vacuouslyTrue: false,
        boundedIncomplete: graphIndex.truncated,
      };
    }

    const bindings = varNames
      .filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && !PROHIBITED_KEYS.has(name))
      .map((name) => `const ${name} = __vars[${JSON.stringify(name)}];`)
      .join("\n");

    const sandboxGlobals: Record<string, unknown> = Object.create(null);
    const context = vm.createContext(sandboxGlobals, {
      codeGeneration: { strings: false, wasm: false },
    });
    let matchedStates = 0;
    let evaluable = true;

    for (const state of states) {
      const varsLit = JSON.stringify(JSON.stringify(cloneSafeValue(state.vars)));
      try {
        const evalSrc = `"use strict";\n(() => {\nconst __vars = JSON.parse(${varsLit});\nconst __cardinality = (v) => Array.isArray(v) ? v.length : (v && typeof v === "object" ? Object.keys(v).length : 0);\n${bindings}\nreturn Boolean(${jsExpr});\n})()`;
        if (vm.runInContext(evalSrc, context, { timeout: 50 })) {
          matchedStates += 1;
        }
      } catch {
        evaluable = false;
        break;
      }
    }

    if (!evaluable) {
      return {
        invariantName: imp.invariantName,
        antecedent: imp.antecedent,
        consequent: imp.consequent,
        antecedentReached: null,
        matchedStates: 0,
        vacuouslyTrue: false,
        boundedIncomplete: graphIndex.truncated,
      };
    }

    const antecedentReached = matchedStates > 0;
    return {
      invariantName: imp.invariantName,
      antecedent: imp.antecedent,
      consequent: imp.consequent,
      antecedentReached,
      matchedStates,
      vacuouslyTrue: !antecedentReached && !graphIndex.truncated,
      boundedIncomplete: graphIndex.truncated,
    };
  });
}

export function computeTerminalOutcomes(graphIndex: ConcreteGraphIndex): TerminalOutcomeItem[] {
  interface BucketAccum {
    bucketId: string;
    concreteStateCount: number;
    deadlockStateCount: number;
    selfLoopOnlyCount: number;
    representativeStateId: string;
  }

  const byBucket = new Map<string, BucketAccum>();

  for (const state of graphIndex.statesById.values()) {
    const outgoing = graphIndex.outgoingByStateId.get(state.id) ?? [];
    const nonSelfLoops = outgoing.filter((tr) => tr.to !== state.id);
    if (nonSelfLoops.length > 0) {
      continue;
    }

    const isDeadlock = outgoing.length === 0;
    let acc = byBucket.get(state.bucketId);
    if (!acc) {
      acc = {
        bucketId: state.bucketId,
        concreteStateCount: 0,
        deadlockStateCount: 0,
        selfLoopOnlyCount: 0,
        representativeStateId: state.id,
      };
      byBucket.set(state.bucketId, acc);
    }
    acc.concreteStateCount += 1;
    if (isDeadlock) {
      acc.deadlockStateCount += 1;
    } else {
      acc.selfLoopOnlyCount += 1;
    }
  }

  return [...byBucket.values()]
    .sort(
      (a, b) =>
        b.concreteStateCount - a.concreteStateCount ||
        (a.bucketId < b.bucketId ? -1 : a.bucketId > b.bucketId ? 1 : 0),
    )
    .map((item) => ({
      bucketId: item.bucketId,
      concreteStateCount: item.concreteStateCount,
      deadlockStateCount: item.deadlockStateCount,
      selfLoopOnlyCount: item.selfLoopOnlyCount,
      targetBucketId: item.bucketId,
      targetStateId: item.representativeStateId,
    }));
}

export function computeScenarioActionCoverage(
  actions: ActionHealthItem[],
  scenarios: ScenarioResult[],
): ScenarioActionCoverage {
  const coveredSet = new Set<string>();
  for (const scenario of scenarios) {
    if (!scenario.passed) {
      continue;
    }
    const steps = scenario.witness?.steps ?? [];
    for (let idx = 0; idx < steps.length; idx += 1) {
      const step = steps[idx];
      if (idx === 0 && (step.action === "Init" || step.action === "Start")) {
        continue;
      }
      coveredSet.add(step.action);
    }
  }

  const uniqueActions = [...new Set(actions.map((a) => a.action))].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const coveredActions: string[] = [];
  const uncoveredActions: string[] = [];
  for (const action of uniqueActions) {
    if (coveredSet.has(action)) {
      coveredActions.push(action);
    } else {
      uncoveredActions.push(action);
    }
  }

  return {
    coveredActions,
    uncoveredActions,
    totalActions: uniqueActions.length,
  };
}

export function computeModelHealthReport(
  graphIndex: ConcreteGraphIndex,
  jobContext?: StoredJobContext,
): ModelHealthReport {
  const scenarioEval = evaluateViewScenarios(graphIndex, jobContext?.viewSource);
  const actions = computeActionHealth(graphIndex, jobContext?.viewSource);
  const scenarioCoverage = computeScenarioActionCoverage(actions, scenarioEval.scenarios);
  const implicationCoverage = computeImplicationCoverage(graphIndex, jobContext);
  const terminalOutcomes = computeTerminalOutcomes(graphIndex);

  return {
    modelId: graphIndex.modelId,
    boundedIncomplete: graphIndex.truncated,
    truncated: graphIndex.truncated,
    ...(graphIndex.capReason ? { capReason: graphIndex.capReason } : {}),
    hasScenarios: scenarioEval.hasScenarios,
    scenarios: scenarioEval.scenarios,
    ...(scenarioEval.error ? { scenariosError: scenarioEval.error } : {}),
    scenarioCoverage,
    actions,
    implicationCoverage,
    terminalOutcomes,
  };
}
