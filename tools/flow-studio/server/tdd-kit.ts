import fs from "node:fs/promises";
import path from "node:path";
import {
  buildFallbackActionDescription,
  buildFallbackInvariantDescription,
  buildFallbackStateDescription,
} from "../shared/descriptions.ts";
import type {
  CoveringTraceKind,
  FlowModelSnapshot,
  PlayableTraceStep,
  SnapshotInvariant,
  TddKitCoveringTraceSummary,
  TddKitFileProposal,
  TddKitRequest,
  TddKitResponse,
  TddKitTier,
  TlcCrossCheckResponse,
} from "../shared/snapshot.ts";
import type {
  ConcreteGraphIndex,
  IndexedConcreteState,
  IndexedTransition,
} from "./concrete-graph.ts";
import { FileAccessDeniedError, resolveAllowedRepoFile } from "./files.ts";
import { evaluateViewScenarios } from "./scenarios-health.ts";
import type { StoredJobContext } from "./state-store.ts";
import { canonicalJson } from "./tla-value.mjs";

const MAX_EMBEDDED_STATES = 2_000;
const MAX_EMBEDDED_TRANSITIONS = 10_000;
const MAX_SIGNATURE_TRACES = 40;
const MAX_LCS_CELLS = 250_000;
const DIFF_CONTEXT_LINES = 3;

export class BadTddKitRequestError extends Error {
  readonly status = 400 as const;

  constructor(message: string) {
    super(message);
    this.name = "BadTddKitRequestError";
  }
}

export interface GenerateTddKitOptions {
  repoRoot: string;
  modelId: string;
  snapshot: FlowModelSnapshot;
  graphIndex: ConcreteGraphIndex;
  jobContext?: StoredJobContext;
  tlcCrossCheck?: TlcCrossCheckResponse;
  request?: TddKitRequest;
}

interface DiskInspection {
  writable: boolean;
  existsOnDisk: boolean;
  diskContent: string | null;
  writeRestrictionReason?: string;
}

function toWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

function toPascalCase(input: string): string {
  const words = toWords(input);
  if (words.length === 0) {
    return "FlowModel";
  }
  const joined = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join("");
  return /^[0-9]/.test(joined) ? `Flow${joined}` : joined;
}

function toCamelCase(input: string): string {
  const pascal = toPascalCase(input);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

function toSlug(input: string): string {
  return toWords(input).join("-").toLowerCase() || "trace";
}

function sanitizeJsDocText(value: string): string {
  return value.replace(/\*\//g, "* /");
}

const RESERVED_TS_IDENTIFIERS = new Set([
  "default",
  "class",
  "function",
  "return",
  "switch",
  "case",
  "new",
  "delete",
  "void",
  "typeof",
  "in",
  "of",
  "var",
  "let",
  "const",
  "if",
  "else",
  "for",
  "while",
  "do",
  "try",
  "catch",
  "finally",
  "throw",
  "break",
  "continue",
  "export",
  "import",
  "enum",
  "super",
  "this",
  "true",
  "false",
  "null",
  "extends",
  "instanceof",
  "with",
  "debugger",
  "yield",
  "await",
  "implements",
  "interface",
  "package",
  "private",
  "protected",
  "public",
  "static",
  // Avoid colliding with the module-local `state` variable in generated `.tla.ts`
  "state",
]);

function formatPropertyKey(key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

function validateAndNormalizeTargetDir(rawDir: string): string {
  const trimmed = rawDir.trim().replace(/\/+$/, "");
  if (trimmed.length === 0) {
    throw new BadTddKitRequestError("`targetDir` must be a non-empty repo-relative directory.");
  }
  if (trimmed.includes("\0")) {
    throw new BadTddKitRequestError("`targetDir` contains invalid null byte.");
  }
  if (trimmed.includes("\\")) {
    throw new BadTddKitRequestError("`targetDir` must use forward slashes.");
  }
  if (trimmed.startsWith("/") || /^[A-Za-z]:/.test(trimmed)) {
    throw new BadTddKitRequestError("`targetDir` must be repo-relative, not absolute.");
  }
  const segments = trimmed.split("/");
  if (segments.some((seg) => seg === ".." || seg.length === 0)) {
    throw new BadTddKitRequestError(`Invalid \`targetDir\`: ${rawDir}`);
  }
  const normalized = path.posix.normalize(trimmed).replace(/^\.\//, "");
  if (
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.startsWith("/")
  ) {
    throw new BadTddKitRequestError(`\`targetDir\` escapes repository root: ${rawDir}`);
  }
  return normalized;
}

function validateBaseName(rawBaseName: string): string {
  const trimmed = rawBaseName.trim();
  if (trimmed.length === 0) {
    throw new BadTddKitRequestError("`baseName` must be a non-empty string.");
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(trimmed) || trimmed.includes("..")) {
    throw new BadTddKitRequestError(
      "`baseName` may only contain letters, numbers, '.', '_', and '-' and must start with a letter or digit.",
    );
  }
  return trimmed;
}

function deriveDefaultBaseName(entryPath: string): string {
  const base = path.posix.basename(entryPath);
  const stripped = base.replace(/\.(tla\.ts|tla)$/, "");
  const sanitized = stripped.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "");
  return sanitized || "flow-model";
}

function deriveDefaultTargetDir(entryPath: string, baseName: string): string {
  const normalized = entryPath.replace(/^\/+/, "");
  if (normalized.startsWith("api/src/") || normalized.startsWith("web/src/")) {
    const dir = path.posix.dirname(normalized);
    if (dir && dir !== ".") {
      return dir;
    }
  }
  return `web/src/features/flows/${toSlug(baseName)}`;
}

async function inspectDiskFile(
  repoRoot: string,
  relPath: string,
  exportOnly = false,
): Promise<DiskInspection> {
  if (exportOnly) {
    return {
      writable: false,
      existsOnDisk: false,
      diskContent: null,
      writeRestrictionReason:
        "Export-only fixture (.json is excluded from the narrow Flow Studio file write allowlist).",
    };
  }

  let fullPath: string;
  try {
    const resolved = await resolveAllowedRepoFile(repoRoot, relPath);
    fullPath = resolved.fullPath;
  } catch (err) {
    if (err instanceof FileAccessDeniedError) {
      return {
        writable: false,
        existsOnDisk: false,
        diskContent: null,
        writeRestrictionReason: err.message,
      };
    }
    throw err;
  }

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) {
      return {
        writable: false,
        existsOnDisk: true,
        diskContent: null,
        writeRestrictionReason: `Target is not a regular file: ${relPath}`,
      };
    }
    const content = await fs.readFile(fullPath, "utf8");
    return {
      writable: true,
      existsOnDisk: true,
      diskContent: content,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return {
        writable: true,
        existsOnDisk: false,
        diskContent: null,
      };
    }
    throw err;
  }
}

interface DiffOp {
  type: "equal" | "delete" | "insert";
  line: string;
}

function splitLines(content: string): string[] {
  if (content.length === 0) {
    return [];
  }
  const normalized = content.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

function computeLineOps(oldLines: string[], newLines: string[]): DiffOp[] {
  const m = oldLines.length;
  const n = newLines.length;
  if (m * n > MAX_LCS_CELLS) {
    return [
      ...oldLines.map((line): DiffOp => ({ type: "delete", line })),
      ...newLines.map((line): DiffOp => ({ type: "insert", line })),
    ];
  }

  // Common prefix & suffix trimming keeps the DP table tiny for real edits
  let prefix = 0;
  while (prefix < m && prefix < n && oldLines[prefix] === newLines[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < m - prefix &&
    suffix < n - prefix &&
    oldLines[m - 1 - suffix] === newLines[n - 1 - suffix]
  ) {
    suffix += 1;
  }

  const a = oldLines.slice(prefix, m - suffix);
  const b = newLines.slice(prefix, n - suffix);
  const am = a.length;
  const bn = b.length;

  const ops: DiffOp[] = [];
  for (let i = 0; i < prefix; i += 1) {
    ops.push({ type: "equal", line: oldLines[i] });
  }

  if (am === 0) {
    for (const line of b) {
      ops.push({ type: "insert", line });
    }
  } else if (bn === 0) {
    for (const line of a) {
      ops.push({ type: "delete", line });
    }
  } else {
    const dp: Uint32Array[] = Array.from({ length: am + 1 }, () => new Uint32Array(bn + 1));
    for (let i = am - 1; i >= 0; i -= 1) {
      for (let j = bn - 1; j >= 0; j -= 1) {
        if (a[i] === b[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < am && j < bn) {
      if (a[i] === b[j]) {
        ops.push({ type: "equal", line: a[i] });
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: "delete", line: a[i] });
        i += 1;
      } else {
        ops.push({ type: "insert", line: b[j] });
        j += 1;
      }
    }
    while (i < am) {
      ops.push({ type: "delete", line: a[i] });
      i += 1;
    }
    while (j < bn) {
      ops.push({ type: "insert", line: b[j] });
      j += 1;
    }
  }

  for (let i = m - suffix; i < m; i += 1) {
    ops.push({ type: "equal", line: oldLines[i] });
  }

  return ops;
}

export function createUnifiedDiff(
  relPath: string,
  diskContent: string | null,
  proposedContent: string,
): string {
  const newLines = splitLines(proposedContent);
  if (diskContent === null) {
    const header = [
      "--- /dev/null",
      `+++ b/${relPath}`,
      `@@ -0,0 +1,${newLines.length} @@`,
      ...newLines.map((line) => `+${line}`),
    ];
    return header.join("\n");
  }

  if (diskContent === proposedContent) {
    return "";
  }

  const oldLines = splitLines(diskContent);
  const ops = computeLineOps(oldLines, newLines);
  const changedIndices: number[] = [];
  for (let i = 0; i < ops.length; i += 1) {
    if (ops[i].type !== "equal") {
      changedIndices.push(i);
    }
  }
  if (changedIndices.length === 0) {
    return "";
  }

  // Merge overlapping hunk ranges with DIFF_CONTEXT_LINES padding
  const ranges: Array<{ start: number; end: number }> = [];
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - DIFF_CONTEXT_LINES);
    const end = Math.min(ops.length, idx + DIFF_CONTEXT_LINES + 1);
    const prev = ranges[ranges.length - 1];
    if (prev && start <= prev.end) {
      prev.end = Math.max(prev.end, end);
    } else {
      ranges.push({ start, end });
    }
  }

  const out: string[] = [`--- a/${relPath}`, `+++ b/${relPath}`];

  for (const range of ranges) {
    let oldLine = 1;
    let newLine = 1;
    for (let k = 0; k < range.start; k += 1) {
      const op = ops[k];
      if (op.type === "equal") {
        oldLine += 1;
        newLine += 1;
      } else if (op.type === "delete") {
        oldLine += 1;
      } else {
        newLine += 1;
      }
    }

    let oldCount = 0;
    let newCount = 0;
    const hunkBody: string[] = [];
    for (let k = range.start; k < range.end; k += 1) {
      const op = ops[k];
      if (op.type === "equal") {
        oldCount += 1;
        newCount += 1;
        hunkBody.push(` ${op.line}`);
      } else if (op.type === "delete") {
        oldCount += 1;
        hunkBody.push(`-${op.line}`);
      } else {
        newCount += 1;
        hunkBody.push(`+${op.line}`);
      }
    }

    out.push(`@@ -${oldLine},${oldCount} +${newLine},${newCount} @@`);
    out.push(...hunkBody);
  }

  return out.join("\n");
}

function reconstructStepsFromParent(
  graphIndex: ConcreteGraphIndex,
  endStateId: string,
  parent: Map<string, { prevStateId: string; transition: IndexedTransition }>,
  trailingEdge?: IndexedTransition,
): PlayableTraceStep[] {
  const chain: Array<{ state: IndexedConcreteState; transition?: IndexedTransition }> = [];
  let cursor: string | undefined = endStateId;
  const seen = new Set<string>();

  while (cursor !== undefined && !seen.has(cursor)) {
    seen.add(cursor);
    const state = graphIndex.statesById.get(cursor);
    if (!state) {
      break;
    }
    const edge = parent.get(cursor);
    chain.push({ state, transition: edge?.transition });
    cursor = edge?.prevStateId;
  }

  chain.reverse();

  const steps: PlayableTraceStep[] = chain.map((entry, idx) => {
    if (idx === 0 || !entry.transition) {
      return {
        stepIndex: idx,
        action: entry.state.isInitial ? "Init" : "Start",
        signature: entry.state.isInitial ? "Init" : "Start",
        label: entry.state.isInitial ? "Initial state" : "Start state",
        quotientNodeId: entry.state.bucketId,
        concreteStateId: entry.state.id,
        vars: entry.state.vars,
        changedVars: [],
      };
    }
    return {
      stepIndex: idx,
      action: entry.transition.action,
      signature: entry.transition.signature,
      label: entry.transition.label,
      quotientNodeId: entry.state.bucketId,
      concreteStateId: entry.state.id,
      vars: entry.state.vars,
      changedVars: entry.transition.changedVars,
    };
  });

  if (trailingEdge) {
    const nextState = graphIndex.statesById.get(trailingEdge.to);
    if (nextState) {
      steps.push({
        stepIndex: steps.length,
        action: trailingEdge.action,
        signature: trailingEdge.signature,
        label: trailingEdge.label,
        quotientNodeId: nextState.bucketId,
        concreteStateId: nextState.id,
        vars: nextState.vars,
        changedVars: trailingEdge.changedVars,
      });
    }
  }

  return steps;
}

function summarizeTrace(
  id: string,
  title: string,
  kind: CoveringTraceKind,
  steps: PlayableTraceStep[],
  extra: {
    targetBucketId?: string;
    targetAction?: string;
    invariantName?: string;
    scenarioName?: string;
  } = {},
): TddKitCoveringTraceSummary {
  const actions = steps.filter((s) => s.stepIndex > 0).map((s) => s.signature ?? s.action);
  return {
    id,
    title,
    kind,
    stepCount: actions.length,
    actions,
    ...(extra.targetBucketId !== undefined ? { targetBucketId: extra.targetBucketId } : {}),
    ...(extra.targetAction !== undefined ? { targetAction: extra.targetAction } : {}),
    ...(extra.invariantName !== undefined ? { invariantName: extra.invariantName } : {}),
    ...(extra.scenarioName !== undefined ? { scenarioName: extra.scenarioName } : {}),
    steps,
  };
}

/**
 * Extract shortest-path covering traces directly from ConcreteGraphIndex via BFS
 * (zero external state-machine graph dependency).
 */
export function extractCoveringTraces(
  snapshot: FlowModelSnapshot,
  graphIndex: ConcreteGraphIndex,
  viewSource?: string | null,
): TddKitCoveringTraceSummary[] {
  const traces: TddKitCoveringTraceSummary[] = [];
  const visited = new Set<string>();
  const parent = new Map<string, { prevStateId: string; transition: IndexedTransition }>();
  const queue: string[] = [];

  const bucketWitnesses = new Map<string, string>();
  const actionWitnesses = new Map<string, { fromStateId: string; transition: IndexedTransition }>();
  const signatureWitnesses = new Map<
    string,
    { fromStateId: string; transition: IndexedTransition }
  >();

  for (const initId of graphIndex.initialStateIds) {
    const initState = graphIndex.statesById.get(initId);
    if (!initState || visited.has(initId)) {
      continue;
    }
    visited.add(initId);
    queue.push(initId);
    if (!bucketWitnesses.has(initState.bucketId)) {
      bucketWitnesses.set(initState.bucketId, initId);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const currentId = queue[head];
    head += 1;
    const outgoing = graphIndex.outgoingByStateId.get(currentId) ?? [];

    for (const tr of outgoing) {
      const nextState = graphIndex.statesById.get(tr.to);
      if (!nextState) {
        continue;
      }

      if (tr.from !== tr.to) {
        if (!actionWitnesses.has(tr.action)) {
          actionWitnesses.set(tr.action, { fromStateId: currentId, transition: tr });
        }
        if (
          tr.signature !== tr.action &&
          !signatureWitnesses.has(tr.signature) &&
          signatureWitnesses.size < MAX_SIGNATURE_TRACES
        ) {
          signatureWitnesses.set(tr.signature, { fromStateId: currentId, transition: tr });
        }
      }

      if (!visited.has(tr.to)) {
        visited.add(tr.to);
        parent.set(tr.to, { prevStateId: currentId, transition: tr });
        queue.push(tr.to);
        if (!bucketWitnesses.has(nextState.bucketId)) {
          bucketWitnesses.set(nextState.bucketId, tr.to);
        }
      }
    }
  }

  // 1. Every reachable quotient bucket
  const sortedBuckets = [...bucketWitnesses.entries()].sort(([a], [b]) => a.localeCompare(b));
  for (const [bucketId, stateId] of sortedBuckets) {
    const steps = reconstructStepsFromParent(graphIndex, stateId, parent);
    traces.push(
      summarizeTrace(`bucket:${bucketId}`, `Reach bucket "${bucketId}"`, "bucket", steps, {
        targetBucketId: bucketId,
      }),
    );
  }

  // 2. Every non-stuttering action (and distinct parameterized signatures)
  const sortedActions = [...actionWitnesses.entries()].sort(([a], [b]) => a.localeCompare(b));
  const coveredSignatures = new Set<string>();
  for (const [action, witness] of sortedActions) {
    const steps = reconstructStepsFromParent(
      graphIndex,
      witness.fromStateId,
      parent,
      witness.transition,
    );
    coveredSignatures.add(witness.transition.signature);
    traces.push(
      summarizeTrace(`action:${action}`, `Trigger action "${action}"`, "action", steps, {
        targetAction: witness.transition.signature,
      }),
    );
  }

  const sortedSignatures = [...signatureWitnesses.entries()].sort(([a], [b]) => a.localeCompare(b));
  for (const [signature, witness] of sortedSignatures) {
    if (coveredSignatures.has(signature)) {
      continue;
    }
    const steps = reconstructStepsFromParent(
      graphIndex,
      witness.fromStateId,
      parent,
      witness.transition,
    );
    traces.push(
      summarizeTrace(`sig:${signature}`, `Trigger "${signature}"`, "action", steps, {
        targetAction: signature,
      }),
    );
  }

  // 3. Saved positive scenarios from sibling .view.mjs (when present)
  if (typeof viewSource === "string" && viewSource.trim().length > 0) {
    const evaluated = evaluateViewScenarios(graphIndex, viewSource);
    for (const scenario of evaluated.scenarios) {
      if (!scenario.passed || !scenario.witness) {
        continue;
      }
      const steps: PlayableTraceStep[] = scenario.witness.steps.map((wStep, idx) => {
        const stateObj = graphIndex.statesById.get(wStep.concreteStateId);
        const prevStateObj =
          idx > 0
            ? graphIndex.statesById.get(scenario.witness?.steps[idx - 1].concreteStateId ?? "")
            : undefined;
        const changedVars: string[] = [];
        if (idx > 0 && prevStateObj && stateObj) {
          const allKeys = new Set([
            ...Object.keys(prevStateObj.vars),
            ...Object.keys(stateObj.vars),
          ]);
          for (const key of [...allKeys].sort()) {
            if (canonicalJson(prevStateObj.vars[key]) !== canonicalJson(stateObj.vars[key])) {
              changedVars.push(key);
            }
          }
        }
        return {
          stepIndex: idx,
          action: wStep.action,
          signature: wStep.signature,
          label: idx === 0 ? "Initial state" : wStep.signature,
          quotientNodeId: wStep.quotientNodeId,
          concreteStateId: wStep.concreteStateId,
          vars: stateObj?.vars ?? {},
          changedVars,
        };
      });
      traces.push(
        summarizeTrace(
          `scenario:${toSlug(scenario.name)}`,
          `Scenario: ${scenario.name}`,
          "scenario",
          steps,
          {
            scenarioName: scenario.name,
            targetBucketId: scenario.witness.targetBucketId,
          },
        ),
      );
    }
  }

  // 4. Former counterexamples (broken invariant traces on snapshot.invariants)
  for (const inv of snapshot.invariants) {
    if (inv.counterexample && inv.counterexample.steps.length > 0) {
      const steps: PlayableTraceStep[] = inv.counterexample.steps.map((s) => ({
        ...s,
        signature: s.action,
      }));
      traces.push(
        summarizeTrace(
          `counterexample:${inv.name}`,
          `Regression: ${inv.name}`,
          "counterexample",
          steps,
          {
            invariantName: inv.name,
          },
        ),
      );
    }
  }

  return traces;
}

function inferTsFieldType(values: unknown[]): string {
  const uniqueJson = new Map<string, unknown>();
  for (const val of values) {
    const key = canonicalJson(val);
    if (!uniqueJson.has(key)) {
      uniqueJson.set(key, val);
    }
  }
  const distinct = [...uniqueJson.values()];
  if (distinct.length === 0) {
    return "unknown";
  }

  const allPrimitives = distinct.every(
    (v) => v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean",
  );
  if (allPrimitives) {
    if (distinct.length <= 12) {
      const types = new Set(distinct.map((v) => (v === null ? "null" : typeof v)));
      if (types.size === 1 && types.has("boolean")) {
        return "boolean";
      }
      return distinct
        .map((v) => JSON.stringify(v))
        .sort()
        .join(" | ");
    }
    const baseTypes = [...new Set(distinct.map((v) => (v === null ? "null" : typeof v)))].sort();
    return baseTypes.join(" | ");
  }

  if (distinct.every((v) => Array.isArray(v))) {
    return "ReadonlyArray<unknown>";
  }
  return "Record<string, unknown> | unknown";
}

function collectModelMetadata(snapshot: FlowModelSnapshot, graphIndex: ConcreteGraphIndex) {
  const states = [...graphIndex.statesById.values()];
  const varNameSet = new Set<string>();
  const valuesByVar = new Map<string, unknown[]>();
  for (const st of states) {
    for (const [key, value] of Object.entries(st.vars)) {
      varNameSet.add(key);
      const list = valuesByVar.get(key);
      if (list) {
        list.push(value);
      } else {
        valuesByVar.set(key, [value]);
      }
    }
  }
  const varNames = [...varNameSet].sort();
  const fieldTypes = new Map<string, string>();
  for (const name of varNames) {
    fieldTypes.set(name, inferTsFieldType(valuesByVar.get(name) ?? []));
  }

  const actionSet = new Set<string>();
  for (const outgoing of graphIndex.outgoingByStateId.values()) {
    for (const tr of outgoing) {
      if (tr.from !== tr.to) {
        actionSet.add(tr.action);
      }
    }
  }
  // Ensure declared actionStats are represented even if stuttering
  for (const action of graphIndex.actionStats.keys()) {
    actionSet.add(action);
  }
  const actions = [...actionSet].sort();

  const invariants = snapshot.invariants.filter((inv) => inv.kind === "invariant");
  return { states, varNames, fieldTypes, actions, invariants };
}

function buildStarterViewDescriptions(
  snapshot: FlowModelSnapshot,
  actions: string[],
  invariants: SnapshotInvariant[],
): {
  stateDescriptions: Record<string, string>;
  actionDescriptions: Record<string, string>;
  invariantDescriptions: Record<string, string>;
} {
  const stateDescriptions: Record<string, string> = {};
  const existingActionDescriptions: Record<string, string> = {};

  for (const node of snapshot.quotientNodes) {
    stateDescriptions[node.label] = node.description ?? buildFallbackStateDescription(node.label);
    for (const selfLoop of node.selfLoopActions) {
      const desc = selfLoop.description?.trim();
      if (desc && !existingActionDescriptions[selfLoop.action]) {
        existingActionDescriptions[selfLoop.action] = desc;
      }
    }
  }

  for (const edge of snapshot.quotientEdges) {
    if (!edge.actionDescriptions) {
      continue;
    }
    for (const [actionName, rawDesc] of Object.entries(edge.actionDescriptions)) {
      const desc = rawDesc?.trim();
      if (desc && !existingActionDescriptions[actionName]) {
        existingActionDescriptions[actionName] = desc;
      }
    }
  }

  const actionDescriptions: Record<string, string> = {};
  for (const action of actions) {
    actionDescriptions[action] =
      existingActionDescriptions[action] ?? buildFallbackActionDescription(action);
  }

  const invariantDescriptions: Record<string, string> = {};
  for (const inv of invariants) {
    invariantDescriptions[inv.name] =
      inv.description ?? buildFallbackInvariantDescription(inv.name, inv.kind);
  }

  return { stateDescriptions, actionDescriptions, invariantDescriptions };
}

function formatStarterViewDescriptionsBlock(
  descriptions: ReturnType<typeof buildStarterViewDescriptions>,
): string {
  return [
    `export const stateDescriptions = ${JSON.stringify(descriptions.stateDescriptions, null, 2)};`,
    "",
    `export const actionDescriptions = ${JSON.stringify(descriptions.actionDescriptions, null, 2)};`,
    "",
    `export const invariantDescriptions = ${JSON.stringify(descriptions.invariantDescriptions, null, 2)};`,
  ].join("\n");
}

function generateTierAFiles(
  baseName: string,
  pascal: string,
  camel: string,
  snapshot: FlowModelSnapshot,
  graphIndex: ConcreteGraphIndex,
  coveringTraces: TddKitCoveringTraceSummary[],
  includePropertyAdapter: boolean,
  jobContext?: StoredJobContext,
): Array<{ relName: string; role: TddKitFileProposal["role"]; label: string; content: string }> {
  const { states, varNames, fieldTypes, actions, invariants } = collectModelMetadata(
    snapshot,
    graphIndex,
  );

  const embeddedStates = states.slice(0, MAX_EMBEDDED_STATES);
  const embeddedStateIds = new Set(embeddedStates.map((s) => s.id));
  const initialStates = graphIndex.initialStateIds
    .map((id) => graphIndex.statesById.get(id))
    .filter((s): s is IndexedConcreteState => s !== undefined && embeddedStateIds.has(s.id));

  const primaryInitial = initialStates[0]?.vars ?? states[0]?.vars ?? {};
  const transitionEntries: Array<[string, Record<string, unknown>]> = [];
  const seenKeys = new Set<string>();
  let truncatedTransitions = false;

  for (const st of embeddedStates) {
    const outgoing = graphIndex.outgoingByStateId.get(st.id) ?? [];
    for (const tr of outgoing) {
      if (tr.from === tr.to) {
        continue;
      }
      const nextState = graphIndex.statesById.get(tr.to);
      if (!nextState) {
        continue;
      }
      const stateKey = canonicalJson(st.vars);
      for (const lookupKey of [`${stateKey}::${tr.signature}`, `${stateKey}::${tr.action}`]) {
        if (seenKeys.has(lookupKey)) {
          continue;
        }
        if (transitionEntries.length >= MAX_EMBEDDED_TRANSITIONS) {
          truncatedTransitions = true;
          break;
        }
        seenKeys.add(lookupKey);
        transitionEntries.push([lookupKey, nextState.vars]);
      }
      if (truncatedTransitions) {
        break;
      }
    }
    if (truncatedTransitions) {
      break;
    }
  }

  const brokenMapEntries = invariants
    .map((inv) => {
      const brokenKeys = embeddedStates
        .filter((st) => st.brokenInvariants.includes(inv.name))
        .map((st) => canonicalJson(st.vars));
      return [inv.name, brokenKeys] as const;
    })
    .filter(([, keys]) => keys.length > 0);

  const stateInterfaceFields =
    varNames.length > 0
      ? varNames
          .map(
            (name) =>
              `  readonly ${formatPropertyKey(name)}: ${fieldTypes.get(name) ?? "unknown"};`,
          )
          .join("\n")
      : "  readonly _empty?: true;";

  const eventUnion =
    actions.length > 0
      ? actions
          .map(
            (action) =>
              `  | { readonly type: ${JSON.stringify(action)}; readonly signature?: string }`,
          )
          .join("\n")
      : '  | { readonly type: "noop"; readonly signature?: string }';

  const effectUnion =
    actions.length > 0
      ? actions
          .map(
            (action) =>
              `  | { readonly type: ${JSON.stringify(action)}; readonly payload?: unknown }`,
          )
          .join("\n")
      : '  | { readonly type: "noop" }';

  const invariantNamesUnion =
    invariants.length > 0 ? invariants.map((inv) => JSON.stringify(inv.name)).join(" | ") : "never";

  const truncationNote =
    states.length > MAX_EMBEDDED_STATES || truncatedTransitions
      ? `\n// Note: Embedded kernel table capped (${embeddedStates.length}/${states.length} states, ${transitionEntries.length} transitions).`
      : "";

  const machineContent = `/**
 * Pure state machine & effect contract generated by Kora Flow Studio (Tier A).
 * Source model: ${sanitizeJsDocText(snapshot.modelId)}
 *
 * - \`step${pascal}\` is the verified pure transition kernel (GREEN out of the box).
 * - \`transition${pascal}\` is the Red-stubbed side-effect dispatcher (throws NotImplementedError).
 */${truncationNote}

export interface ${pascal}State {
${stateInterfaceFields}
}

export type ${pascal}Event =
${eventUnion};

export type ${pascal}Effect =
${effectUnion};

export interface ${pascal}Transition {
  readonly state: ${pascal}State;
  readonly effects: ReadonlyArray<${pascal}Effect>;
}

export type ${pascal}InvariantName = ${invariantNamesUnion};

export class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotImplementedError";
  }
}

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

export function serialize${pascal}State(state: ${pascal}State): string {
  return JSON.stringify(canonicalize(state));
}

const INITIAL_STATES: ReadonlyArray<${pascal}State> = ${JSON.stringify(
    initialStates.map((s) => s.vars),
    null,
    2,
  )} as unknown as ReadonlyArray<${pascal}State>;

const PURE_TRANSITIONS: Readonly<Record<string, ${pascal}State>> = ${JSON.stringify(
    Object.fromEntries(transitionEntries),
    null,
    2,
  )} as unknown as Readonly<Record<string, ${pascal}State>>;

const BROKEN_STATES_BY_INVARIANT: Readonly<Record<string, ReadonlyArray<string>>> = ${JSON.stringify(
    Object.fromEntries(brokenMapEntries),
    null,
    2,
  )};

export const ${camel.toUpperCase()}_ACTIONS: ReadonlyArray<${pascal}Event["type"]> = ${JSON.stringify(
    actions.length > 0 ? actions : ["noop"],
  )};

export function createInitial${pascal}State(): ${pascal}State {
  return ${JSON.stringify(primaryInitial, null, 2)} as unknown as ${pascal}State;
}

export function createInitial${pascal}States(): ReadonlyArray<${pascal}State> {
  return INITIAL_STATES.length > 0 ? INITIAL_STATES : [createInitial${pascal}State()];
}

/**
 * Pure verified transition kernel (GREEN).
 * Returns the next state for any modeled transition, or the unchanged state on stuttering/disabled events.
 */
export function step${pascal}(
  state: ${pascal}State,
  event: ${pascal}Event,
): ${pascal}State {
  const stateKey = serialize${pascal}State(state);
  if (event.signature !== undefined) {
    const bySig = PURE_TRANSITIONS[\`\${stateKey}::\${event.signature}\`];
    if (bySig !== undefined) {
      return bySig;
    }
  }
  return PURE_TRANSITIONS[\`\${stateKey}::\${event.type}\`] ?? state;
}

/**
 * Checks whether a single modeled invariant holds for the given state.
 */
export function check${pascal}Invariant(
  name: ${pascal}InvariantName,
  state: ${pascal}State,
): boolean {
  const broken = BROKEN_STATES_BY_INVARIANT[name as string];
  if (!broken) {
    return true;
  }
  return !broken.includes(serialize${pascal}State(state));
}

/**
 * Side-effect dispatcher (RED stub).
 * Implement domain guards and emit concrete effects matching \`step${pascal}\`.
 */
export function transition${pascal}(
  state: ${pascal}State,
  event: ${pascal}Event,
): ${pascal}Transition {
  void state;
  throw new NotImplementedError(
    \`Implement transition${pascal} side-effect dispatcher for event "\${event.type}".\`,
  );
}
`;

  const usedTlaTsExports = new Set<string>(["state"]);
  const claimExportName = (preferred: string, fallbackPrefix: string): string => {
    const base =
      /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(preferred) && !RESERVED_TS_IDENTIFIERS.has(preferred)
        ? preferred
        : fallbackPrefix;
    let candidate = base;
    let suffix = 2;
    while (usedTlaTsExports.has(candidate) || RESERVED_TS_IDENTIFIERS.has(candidate)) {
      candidate = `${base}_${suffix}`;
      suffix += 1;
    }
    usedTlaTsExports.add(candidate);
    return candidate;
  };

  const actionExports = (actions.length > 0 ? actions : ["noop"])
    .map((action, idx) => {
      const fnName = claimExportName(action, `action${idx}_${toPascalCase(action)}`);
      return `export function ${fnName}(): void {
  state = step${pascal}(state, { type: ${JSON.stringify(action)} });
}`;
    })
    .join("\n\n");

  const invariantExports =
    invariants.length > 0
      ? invariants
          .map((inv, idx) => {
            const invFnName = claimExportName(
              toPascalCase(inv.name),
              `invariant${idx}_${toPascalCase(inv.name)}`,
            );
            return `export function ${invFnName}(): boolean {
  return check${pascal}Invariant(${JSON.stringify(inv.name)}, state);
}`;
          })
          .join("\n\n")
      : `export function ${claimExportName("ModelHolds", "invariantModelHolds")}(): boolean {
  return true;
}`;

  const tlaTsContent = `/**
 * Bounded verification harness generated by Kora Flow Studio (Tier A).
 * Imports the pure \`step${pascal}\` kernel from ./${baseName}.machine.ts.
 */
import {
  check${pascal}Invariant,
  createInitial${pascal}State,
  type ${pascal}State,
  step${pascal},
} from "./${baseName}.machine.ts";

let state: ${pascal}State = createInitial${pascal}State();

${actionExports}

${invariantExports}
`;

  const existingView =
    typeof jobContext?.viewSource === "string" && jobContext.viewSource.trim().length > 0
      ? jobContext.viewSource
      : null;

  const viewStateExpr =
    varNames.length > 0
      ? `return ${varNames
          .slice(0, 3)
          .map((name) => `${JSON.stringify(`${name}=`)} + String(v[${JSON.stringify(name)}])`)
          .join(' + " · " + ')};`
      : 'return "State";';

  const starterDescriptions = buildStarterViewDescriptions(snapshot, actions, invariants);

  const viewContent =
    existingView ??
    `export const title = ${JSON.stringify(snapshot.title)};

export const colors = {
  Initial: "blue",
  Active: "orange",
  Terminal: "teal",
};

export const state = (v) => {
  ${viewStateExpr}
};

export const group = () => "Active";

${formatStarterViewDescriptionsBlock(starterDescriptions)}

export const scenarios = [];
`;

  const bucketAndActionTraces = coveringTraces.filter(
    (t) => t.kind === "bucket" || t.kind === "action",
  );
  const scenarioTraces = coveringTraces.filter((t) => t.kind === "scenario");
  const counterexampleTraces = coveringTraces.filter((t) => t.kind === "counterexample");
  const holdingInvariants = invariants.filter((inv) => inv.outcome === "holds");

  const suite1Tests =
    holdingInvariants.length > 0
      ? holdingInvariants
          .map(
            (
              inv,
            ) => `  it(${JSON.stringify(`holds invariant ${inv.name} across all reachable states`)}, () => {
    for (const state of reachable) {
      expect(check${pascal}Invariant(${JSON.stringify(inv.name)}, state)).toBe(true);
    }
  });`,
          )
          .join("\n\n")
      : `  it("explores reachable states without throwing", () => {
    expect(reachable.length).toBeGreaterThanOrEqual(1);
  });`;

  const suite2Tests =
    bucketAndActionTraces.length > 0
      ? bucketAndActionTraces
          .map((trace) => {
            const stepsLiteral = JSON.stringify(
              trace.steps
                .filter((s) => s.stepIndex > 0)
                .map((s) => ({
                  action: s.action,
                  signature: s.signature ?? s.action,
                  expected: s.vars,
                })),
              null,
              6,
            );
            const initLiteral = JSON.stringify(trace.steps[0]?.vars ?? primaryInitial);
            return `  it(${JSON.stringify(`dispatches effects for ${trace.title}`)}, () => {
    let current = ${initLiteral} as unknown as ${pascal}State;
    const steps = ${stepsLiteral} as ReadonlyArray<{
      action: ${pascal}Event["type"];
      signature: string;
      expected: ${pascal}State;
    }>;
    for (const step of steps) {
      const result = transition${pascal}(current, {
        type: step.action,
        signature: step.signature,
      });
      expect(result.state).toEqual(step.expected);
      expect(Array.isArray(result.effects)).toBe(true);
      current = result.state;
    }
  });`;
          })
          .join("\n\n")
      : `  it("dispatches initial transition effects", () => {
    const initial = createInitial${pascal}State();
    const result = transition${pascal}(initial, { type: ${camel.toUpperCase()}_ACTIONS[0] });
    expect(Array.isArray(result.effects)).toBe(true);
  });`;

  const suite3Blocks: string[] = [];
  for (const sc of scenarioTraces) {
    const initLiteral = JSON.stringify(sc.steps[0]?.vars ?? primaryInitial);
    const stepsLiteral = JSON.stringify(
      sc.steps
        .filter((s) => s.stepIndex > 0)
        .map((s) => ({
          action: s.action,
          signature: s.signature ?? s.action,
        })),
    );
    const endLiteral = JSON.stringify(sc.steps[sc.steps.length - 1]?.vars ?? primaryInitial);
    suite3Blocks.push(`  it(${JSON.stringify(`replays saved scenario: ${sc.scenarioName ?? sc.title}`)}, () => {
    let current = ${initLiteral} as unknown as ${pascal}State;
    const steps = ${stepsLiteral} as ReadonlyArray<{ action: ${pascal}Event["type"]; signature: string }>;
    for (const step of steps) {
      current = step${pascal}(current, { type: step.action, signature: step.signature });
    }
    expect(current).toEqual(${endLiteral});
  });`);
  }
  for (const cx of counterexampleTraces) {
    const invName = cx.invariantName ?? cx.title;
    const stepsLiteral = JSON.stringify(cx.actions);
    suite3Blocks.push(`  it(${JSON.stringify(`pins regression counterexample for ${invName}`)}, () => {
    // Former counterexample action sequence: ${stepsLiteral}
    const initState = ${JSON.stringify(cx.steps[0]?.vars ?? primaryInitial)} as unknown as ${pascal}State;
    expect(check${pascal}Invariant(${JSON.stringify(invName)}, initState)).toBe(true);
  });`);
  }
  if (suite3Blocks.length === 0) {
    suite3Blocks.push(
      `  it.todo("add saved positive scenarios in ${baseName}.view.mjs or pin regression counterexamples here");`,
    );
  }

  const suite4Block = includePropertyAdapter
    ? `
describe("4. Property-based stateful adapter (RED stub — fast-check)", () => {
  it("matches pure step${pascal} across arbitrary event sequences", () => {
    // Install fast-check (e.g. \`pnpm add -D fast-check\`) and replace with:
    //   fc.assert(fc.property(fc.array(fc.constantFrom(...${camel.toUpperCase()}_ACTIONS), { maxLength: 16 }), (events) => { ... }));
    const initial = createInitial${pascal}State();
    const firstAction = ${camel.toUpperCase()}_ACTIONS[0];
    const expected = step${pascal}(initial, { type: firstAction });
    const actual = transition${pascal}(initial, { type: firstAction });
    expect(actual.state).toEqual(expected);
  });
});
`
    : "";

  const testContent = `/**
 * Red-first Vitest TDD suite generated by Kora Flow Studio (Tier A).
 * Model: ${sanitizeJsDocText(snapshot.modelId)}
 * Covering traces: ${coveringTraces.length}
 *
 * Expected initial status:
 * - Suite 1 (exhaustive bounded invariants via step${pascal}): GREEN
 * - Suite 2 (shortest-path state/action effect tests via transition${pascal}): RED until implemented
 * - Suite 3 (saved scenarios & counterexample regressions): GREEN replay / regression pin${includePropertyAdapter ? "\n * - Suite 4 (fast-check stateful property adapter stub): RED until implemented" : ""}
 */
import { describe, expect, it } from "vitest";
import {
  ${camel.toUpperCase()}_ACTIONS,
  check${pascal}Invariant,
  createInitial${pascal}State,
  createInitial${pascal}States,
  type ${pascal}Event,
  type ${pascal}State,
  serialize${pascal}State,
  step${pascal},
  transition${pascal},
} from "./${baseName}.machine.ts";

function exploreReachableStates(): ReadonlyArray<${pascal}State> {
  const queue: ${pascal}State[] = [...createInitial${pascal}States()];
  const seen = new Set<string>();
  const states: ${pascal}State[] = [];

  for (const st of queue) {
    const key = serialize${pascal}State(st);
    if (!seen.has(key)) {
      seen.add(key);
      states.push(st);
    }
  }

  let head = 0;
  while (head < queue.length && states.length < ${MAX_EMBEDDED_STATES}) {
    const current = queue[head];
    head += 1;
    for (const action of ${camel.toUpperCase()}_ACTIONS) {
      const next = step${pascal}(current, { type: action });
      const key = serialize${pascal}State(next);
      if (!seen.has(key)) {
        seen.add(key);
        states.push(next);
        queue.push(next);
      }
    }
  }

  return states;
}

describe("1. Exhaustive bounded invariants via step${pascal} (GREEN)", () => {
  const reachable = exploreReachableStates();

${suite1Tests}
});

describe("2. Shortest-path state/action effects via transition${pascal} (RED)", () => {
${suite2Tests}
});

describe("3. Saved scenarios & counterexample regressions", () => {
${suite3Blocks.join("\n\n")}
});
${suite4Block}`;

  return [
    {
      relName: `${baseName}.machine.ts`,
      role: "machine",
      label: "Machine kernel (GREEN step* / RED transition*)",
      content: machineContent,
    },
    {
      relName: `${baseName}.tla.ts`,
      role: "tla-ts",
      label: "Bounded verification harness (.tla.ts)",
      content: tlaTsContent,
    },
    {
      relName: `${baseName}.view.mjs`,
      role: "view",
      label: existingView ? "View module (.view.mjs)" : "View module stub (.view.mjs)",
      content: viewContent,
    },
    {
      relName: `${baseName}.machine.test.ts`,
      role: "test",
      label: "Red-first Vitest suite (.machine.test.ts)",
      content: testContent,
    },
  ];
}

function buildItfFixture(
  snapshot: FlowModelSnapshot,
  graphIndex: ConcreteGraphIndex,
  coveringTraces: TddKitCoveringTraceSummary[],
): string {
  const varNameSet = new Set<string>();
  for (const st of graphIndex.statesById.values()) {
    for (const key of Object.keys(st.vars)) {
      varNameSet.add(key);
    }
  }
  const vars = [...varNameSet].sort();

  const toItfStates = (steps: PlayableTraceStep[]) =>
    steps.map((step, idx) => ({
      "#meta": {
        index: idx,
        action: step.action,
        signature: step.signature ?? step.action,
        bucket: step.quotientNodeId,
        concreteStateId: step.concreteStateId,
      },
      ...step.vars,
    }));

  const primaryTrace = coveringTraces[0];
  const itf = {
    "#meta": {
      format: "ITF",
      "format-description": "https://apalache-mc.org/docs/adr/015adr-trace.html",
      source: snapshot.modelId,
      generatedBy: "Kora Flow Studio",
      description: `Covering traces fixture for ${snapshot.title} (${coveringTraces.length} traces)`,
      truncated: snapshot.stats.truncated,
    },
    params: [],
    vars,
    states: primaryTrace ? toItfStates(primaryTrace.steps) : [],
    traces: coveringTraces.map((trace) => ({
      id: trace.id,
      kind: trace.kind,
      title: trace.title,
      ...(trace.targetBucketId ? { targetBucketId: trace.targetBucketId } : {}),
      ...(trace.targetAction ? { targetAction: trace.targetAction } : {}),
      ...(trace.invariantName ? { invariantName: trace.invariantName } : {}),
      ...(trace.scenarioName ? { scenarioName: trace.scenarioName } : {}),
      states: toItfStates(trace.steps),
    })),
  };

  return `${JSON.stringify(itf, null, 2)}\n`;
}

function generateTierBFiles(
  baseName: string,
  pascal: string,
  snapshot: FlowModelSnapshot,
  graphIndex: ConcreteGraphIndex,
  coveringTraces: TddKitCoveringTraceSummary[],
  jobContext?: StoredJobContext,
): Array<{
  relName: string;
  role: TddKitFileProposal["role"];
  label: string;
  content: string;
  exportOnly?: boolean;
}> {
  const { varNames, actions, invariants } = collectModelMetadata(snapshot, graphIndex);

  const existingTla =
    jobContext?.sourceKind === "tla" && jobContext.entrySource.trim().length > 0
      ? jobContext.entrySource
      : null;
  const existingCfg =
    jobContext?.sourceKind === "tla" &&
    jobContext.configSource &&
    jobContext.configSource.trim().length > 0
      ? jobContext.configSource
      : null;
  const existingView =
    typeof jobContext?.viewSource === "string" && jobContext.viewSource.trim().length > 0
      ? jobContext.viewSource
      : null;

  const tlaContent =
    existingTla ??
    `---- MODULE ${pascal} ----
EXTENDS Integers, FiniteSets

VARIABLES ${varNames.length > 0 ? varNames.join(", ") : "state"}

Init ==
  ${varNames.length > 0 ? varNames.map((v) => `/\\ ${v} = "init"`).join("\n  ") : 'state = "init"'}

Next ==
  ${actions.length > 0 ? actions.map((a) => `\\/ ${a}`).join("\n  ") : "UNCHANGED state"}

Spec == Init /\\ [][Next]_<<${varNames.length > 0 ? varNames.join(", ") : "state"}>>

====
`;

  const cfgContent =
    existingCfg ??
    [
      "SPECIFICATION Spec",
      "",
      ...(invariants.length > 0
        ? ["INVARIANTS", ...invariants.map((inv) => `    ${inv.name}`)]
        : []),
      "",
    ].join("\n");

  const viewStateExpr =
    varNames.length > 0
      ? `return ${varNames
          .slice(0, 3)
          .map((name) => `${JSON.stringify(`${name}=`)} + String(v[${JSON.stringify(name)}])`)
          .join(' + " · " + ')};`
      : 'return "State";';

  const tierBDescriptions = buildStarterViewDescriptions(snapshot, actions, invariants);

  const viewContent =
    existingView ??
    `export const title = ${JSON.stringify(snapshot.title)};

export const state = (v) => {
  ${viewStateExpr}
};

export const group = () => "Active";

${formatStarterViewDescriptionsBlock(tierBDescriptions)}

export const scenarios = [];
`;

  const fixtureContent = buildItfFixture(snapshot, graphIndex, coveringTraces);

  const actionNames = actions.length > 0 ? actions : ["step"];
  const driverMethods = actionNames
    .map((action) => `  ${JSON.stringify(action)}(step: ${pascal}TraceStep): Promise<void>;`)
    .join("\n");

  const traceSummariesLiteral = JSON.stringify(
    coveringTraces.map((trace) => ({
      id: trace.id,
      kind: trace.kind,
      title: trace.title,
      steps: trace.steps.map((s) => ({
        action: s.action,
        signature: s.signature ?? s.action,
        bucket: s.quotientNodeId,
        vars: s.vars,
      })),
    })),
    null,
    2,
  );

  const invariantNames = invariants.map((inv) => inv.name);

  const modelTestContent = `/**
 * Red-first ActionDriver conformance test skeleton generated by Kora Flow Studio (Tier B).
 * Source spec: ${sanitizeJsDocText(snapshot.modelId)}
 * Fixture: ./${baseName}.covering-traces.json (export-only ITF fixture; copy or download from modal)
 *
 * Implement \`create${pascal}ActionDriver\` against real repositories/services so every covering trace
 * and invariant assertion turns GREEN.
 */
import { describe, expect, it } from "vitest";

export class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotImplementedError";
  }
}

export type ${pascal}ActionName = ${actionNames.map((a) => JSON.stringify(a)).join(" | ")};

export interface ${pascal}TraceStep {
  readonly action: string;
  readonly signature: string;
  readonly bucket: string;
  readonly vars: Readonly<Record<string, unknown>>;
}

export interface ${pascal}CoveringTrace {
  readonly id: string;
  readonly kind: "bucket" | "action" | "scenario" | "counterexample";
  readonly title: string;
  readonly steps: ReadonlyArray<${pascal}TraceStep>;
}

export interface ${pascal}ActionDriver {
  reset(): Promise<void>;
  readAbstractState(): Promise<Readonly<Record<string, unknown>>>;
  assertInvariants(names: ReadonlyArray<string>): Promise<void>;
${driverMethods}
}

export function create${pascal}ActionDriver(): ${pascal}ActionDriver {
  throw new NotImplementedError(
    "Wire ${pascal}ActionDriver to real repository/service implementations.",
  );
}

const MODELED_INVARIANTS: ReadonlyArray<string> = ${JSON.stringify(invariantNames)};

const COVERING_TRACES: ReadonlyArray<${pascal}CoveringTrace> = ${traceSummariesLiteral};

describe("${pascal} Tier B ActionDriver conformance (RED skeleton)", () => {
  for (const trace of COVERING_TRACES) {
    it(\`conforms to \${trace.id} (\${trace.title})\`, async () => {
      const driver = create${pascal}ActionDriver();
      await driver.reset();

      for (const step of trace.steps) {
        if (step.action === "Init" || step.action === "Start") {
          continue;
        }
        const handler = Object.hasOwn(driver, step.action)
          ? (driver[step.action as keyof ${pascal}ActionDriver] as
              | ((s: ${pascal}TraceStep) => Promise<void>)
              | undefined)
          : undefined;
        if (typeof handler !== "function") {
          throw new NotImplementedError(\`Missing driver handler for action "\${step.action}".\`);
        }
        await handler.call(driver, step);
        await driver.assertInvariants(MODELED_INVARIANTS);
      }

      const finalStep = trace.steps[trace.steps.length - 1];
      if (finalStep) {
        const observed = await driver.readAbstractState();
        expect(observed).toMatchObject(finalStep.vars);
      }
    });
  }
});
`;

  return [
    {
      relName: `${baseName}.tla`,
      role: "tla",
      label: "TLA+ specification (.tla)",
      content: tlaContent,
    },
    {
      relName: `${baseName}.cfg`,
      role: "cfg",
      label: "TLC model config (.cfg)",
      content: cfgContent,
    },
    {
      relName: `${baseName}.view.mjs`,
      role: "view",
      label: "View module (.view.mjs)",
      content: viewContent,
    },
    {
      relName: `${baseName}.covering-traces.json`,
      role: "covering-traces",
      label: "ITF covering traces fixture (.covering-traces.json — export only)",
      content: fixtureContent,
      exportOnly: true,
    },
    {
      relName: `${baseName}.model.test.ts`,
      role: "test",
      label: "Red-first ActionDriver test (.model.test.ts)",
      content: modelTestContent,
    },
  ];
}

function extractSourceBindingsFromEntry(entrySource?: string): string[] {
  if (!entrySource) {
    return [];
  }
  const matches = entrySource.match(/\b(?:api|web)\/src\/[A-Za-z0-9._/-]+\.(?:ts|tsx|mjs|js)\b/g);
  if (!matches) {
    return [];
  }
  return [...new Set(matches)].sort();
}

function buildHandoffMarkdown(params: {
  snapshot: FlowModelSnapshot;
  tier: TddKitTier;
  targetDir: string;
  baseName: string;
  files: TddKitFileProposal[];
  coveringTraces: TddKitCoveringTraceSummary[];
  entrySource?: string;
  tlcCrossCheck?: TlcCrossCheckResponse;
}): string {
  const { snapshot, tier, targetDir, baseName, files, coveringTraces, entrySource, tlcCrossCheck } =
    params;
  const bucketCount = coveringTraces.filter((t) => t.kind === "bucket").length;
  const actionCount = coveringTraces.filter((t) => t.kind === "action").length;
  const scenarioCount = coveringTraces.filter((t) => t.kind === "scenario").length;
  const cxCount = coveringTraces.filter((t) => t.kind === "counterexample").length;

  const invariantLines =
    snapshot.invariants.length > 0
      ? snapshot.invariants.map((inv) => `- \`${inv.name}\` (${inv.kind}): **${inv.outcome}**`)
      : ["- None declared"];

  const fileLines = files.map((file) => {
    const statusTag = file.exportOnly
      ? "EXPORT-ONLY"
      : file.existsOnDisk
        ? "EXISTS"
        : file.writable
          ? "NEW"
          : "READ-ONLY";
    return `- \`${file.path}\` — ${statusTag} (${file.label})`;
  });

  const sourceBindings = extractSourceBindingsFromEntry(entrySource);
  const bindingChecklist =
    tier === "B"
      ? [
          "",
          "## Source-Binding Checklist",
          ...(sourceBindings.length > 0
            ? sourceBindings.map(
                (filePath) => `- [ ] Verify action-to-code mapping in \`${filePath}\``,
              )
            : ["- [ ] Map each modeled TLA+ action to its real indivisible DB/service step"]),
          `- [ ] Copy or download \`${targetDir}/${baseName}.covering-traces.json\` into the repo if needed`,
          "- [ ] Implement `ActionDriver` methods without weakening modeled invariants",
        ]
      : [];

  const testCmd = targetDir.startsWith("api/")
    ? `pnpm --dir api exec vitest run ${targetDir.replace(/^api\//, "")}/${baseName}.machine.test.ts`
    : targetDir.startsWith("web/")
      ? `pnpm --dir web exec vitest run ${targetDir.replace(/^web\//, "")}/${baseName}.machine.test.ts`
      : "pnpm test";

  const tierBTestCmd = targetDir.startsWith("api/")
    ? `pnpm --dir api exec vitest run ${targetDir.replace(/^api\//, "")}/${baseName}.model.test.ts`
    : targetDir.startsWith("web/")
      ? `pnpm --dir web exec vitest run ${targetDir.replace(/^web\//, "")}/${baseName}.model.test.ts`
      : "pnpm test";

  const tlcSection =
    tier === "B"
      ? [
          "",
          "## Java TLC Cross-Check & Trace Validation",
          tlcCrossCheck
            ? `- **Cross-check status**: **${tlcCrossCheck.comparison}** (tla-ts=${tlcCrossCheck.tlaTsDistinctStates}${tlcCrossCheck.tlcDistinctStates !== undefined ? `, Java TLC=${tlcCrossCheck.tlcDistinctStates}` : ""})`
            : "- **Cross-check status**: Not yet run",
          "- **Run pinned Java TLC**: `bash .agents/skills/verify-intake-generation/scripts/check.sh` (or your skill's `scripts/check.sh`)",
          `- **Validate NDJSON runtime trace**: \`POST /api/models/${encodeURIComponent(snapshot.modelId)}/trace-validate\` with \`{ "ndjson": "..." }\``,
        ]
      : [];

  return [
    `# Spec Handoff: ${snapshot.title} (Tier ${tier})`,
    "",
    `- **Model**: \`${snapshot.modelId}\``,
    `- **Engine**: \`${snapshot.engine}\` (\`${snapshot.sourceKind}\`)`,
    `- **States**: ${snapshot.stats.distinctStates} distinct, ${snapshot.stats.totalTransitions} transitions, max depth ${snapshot.stats.maxDepth}${snapshot.stats.truncated ? ` (truncated: ${snapshot.stats.capReason ?? "limit"})` : ""}`,
    `- **Covering traces**: ${coveringTraces.length} total (${bucketCount} buckets, ${actionCount} actions/signatures, ${scenarioCount} scenarios, ${cxCount} counterexamples)`,
    "",
    "## Invariants",
    ...invariantLines,
    "",
    "## Proposed Files",
    ...fileLines,
    ...bindingChecklist,
    ...tlcSection,
    "",
    "## Verification Commands",
    "```bash",
    "npm run check:models --prefix tools/flow-studio",
    tier === "A" ? testCmd : tierBTestCmd,
    "pnpm test",
    "```",
  ].join("\n");
}

export async function generateTddKit(options: GenerateTddKitOptions): Promise<TddKitResponse> {
  const {
    repoRoot,
    modelId,
    snapshot,
    graphIndex,
    jobContext,
    tlcCrossCheck,
    request = {},
  } = options;

  const entryPath = jobContext?.entryPath ?? modelId;
  const tier: TddKitTier = request.tier ?? (snapshot.sourceKind === "tla-ts" ? "A" : "B");
  if (tier !== "A" && tier !== "B") {
    throw new BadTddKitRequestError("`tier` must be 'A' or 'B'.");
  }

  const baseName =
    request.baseName !== undefined
      ? validateBaseName(request.baseName)
      : deriveDefaultBaseName(entryPath);
  const targetDir =
    request.targetDir !== undefined
      ? validateAndNormalizeTargetDir(request.targetDir)
      : deriveDefaultTargetDir(entryPath, baseName);
  const includePropertyAdapter = request.includePropertyAdapter !== false;

  const pascal = toPascalCase(baseName);
  const camel = toCamelCase(baseName);

  const coveringTraces = extractCoveringTraces(snapshot, graphIndex, jobContext?.viewSource);

  const generated =
    tier === "A"
      ? generateTierAFiles(
          baseName,
          pascal,
          camel,
          snapshot,
          graphIndex,
          coveringTraces,
          includePropertyAdapter,
          jobContext,
        )
      : generateTierBFiles(baseName, pascal, snapshot, graphIndex, coveringTraces, jobContext);

  const files: TddKitFileProposal[] = await Promise.all(
    generated.map(async (item): Promise<TddKitFileProposal> => {
      const fullRelPath = `${targetDir}/${item.relName}`;
      const exportOnly = "exportOnly" in item && item.exportOnly === true;
      const disk = await inspectDiskFile(repoRoot, fullRelPath, exportOnly);
      const diff = createUnifiedDiff(fullRelPath, disk.diskContent, item.content);

      return {
        path: fullRelPath,
        role: item.role,
        label: item.label,
        content: item.content,
        diff,
        existsOnDisk: disk.existsOnDisk,
        writable: disk.writable,
        ...(exportOnly ? { exportOnly: true } : {}),
        ...(disk.writeRestrictionReason
          ? { writeRestrictionReason: disk.writeRestrictionReason }
          : {}),
      };
    }),
  );

  const handoffMarkdown = buildHandoffMarkdown({
    snapshot,
    tier,
    targetDir,
    baseName,
    files,
    coveringTraces,
    entrySource: jobContext?.entrySource,
    tlcCrossCheck,
  });

  return {
    modelId,
    title: snapshot.title,
    tier,
    sourceKind: snapshot.sourceKind,
    targetDir,
    baseName,
    includePropertyAdapter,
    boundedIncomplete: snapshot.stats.truncated,
    truncated: snapshot.stats.truncated,
    ...(snapshot.stats.capReason ? { capReason: snapshot.stats.capReason } : {}),
    files,
    coveringTraces,
    handoffMarkdown,
  };
}
