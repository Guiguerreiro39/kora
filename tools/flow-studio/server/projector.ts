import { buildFallbackEdgeDescription } from "../shared/descriptions.ts";
import type {
  ConcreteStateItem,
  CounterexampleStep,
  CounterexampleTrace,
  CoverageSummary,
  FlowModelSnapshot,
  InvariantBucketStatus,
  ModelSourceKind,
  PhaseTone,
  ProjectionMode,
  QuotientEdge,
  QuotientNode,
  SelfLoopAction,
  SnapshotGroup,
  SnapshotInvariant,
  ViewDescriptionCoverage,
} from "../shared/snapshot.ts";
import { canonicalJson } from "./tla-value.mjs";
import { createViewDescriptionEvaluator } from "./view-sandbox.ts";

export interface RawConcreteState {
  id: string;
  vars: Record<string, unknown>;
  varsKey: string;
  isInitial: boolean;
  level: number;
  viewBucket?: string;
  viewGroup?: string;
}

export interface RawTransition {
  from: string;
  to: string;
  action: string;
  signature?: string;
  actionLabel: string;
  viewLabel?: string;
}

export interface RawViolationTraceStep {
  action: string;
  label: string;
  vars: Record<string, unknown>;
  varsKey: string;
}

export interface RawViolationRecord {
  name: string;
  kind: "invariant" | "deadlock" | "temporal";
  violatingVarsKey: string;
  trace: RawViolationTraceStep[];
  loopStartIndex?: number;
}

export interface RawViewMetadata {
  title?: string;
  colors?: Record<string, string>;
  hasView: boolean;
}

export interface RawWorkerCheckOutput {
  modelId: string;
  title: string;
  sourceKind: ModelSourceKind;
  distinctStates: number;
  totalTransitions: number;
  initialStates: number;
  maxDepth: number;
  durationMs: number;
  truncated: boolean;
  capReason?: "state_limit" | "timeout";
  declaredInvariants: string[];
  declaredProperties: string[];
  checkDeadlock: boolean;
  states: RawConcreteState[];
  transitions: RawTransition[];
  violations: RawViolationRecord[];
  viewMeta: RawViewMetadata;
  coverage?: CoverageSummary;
  compiledTla?: string;
}

export interface ProjectOptions {
  requestedMode?: ProjectionMode;
  requestedVariables?: string[];
  viewSource?: string | null;
}

export interface ProjectedSnapshotResult {
  snapshot: FlowModelSnapshot;
  bucketStates: Map<string, ConcreteStateItem[]>;
  stateBucketMap: Map<string, string>;
  brokenByStateId: Map<string, string[]>;
}

const RAW_STATE_AUTO_THRESHOLD = 60;
const AUTO_BUCKET_BUDGET = 24;
const AUTO_MAX_CONTROL_VARS = 3;

export function mapColorToPhaseTone(groupName: string, colorHint?: unknown): PhaseTone {
  const hint = typeof colorHint === "string" ? colorHint.toLowerCase() : "";
  if (hint === "pink" || hint === "red" || hint === "rose" || hint === "alarm") {
    return "alarm";
  }
  if (hint === "orange" || hint === "amber" || hint === "yellow" || hint === "accent") {
    return "accent";
  }
  if (
    hint === "teal" ||
    hint === "green" ||
    hint === "gray" ||
    hint === "slate" ||
    hint === "muted"
  ) {
    return "muted";
  }
  if (hint === "blue" || hint === "neutral") {
    return "neutral";
  }

  if (/anomaly|error|broken|fault|invalid|violation/i.test(groupName)) {
    return "alarm";
  }
  if (/generat|active|running|pending|progress|refin|saving/i.test(groupName)) {
    return "accent";
  }
  if (/terminal|done|complete|closed|discard|saved/i.test(groupName)) {
    return "muted";
  }
  return "neutral";
}

function formatCompactValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "null";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(formatCompactValue).join(",")}]`;
  }
  return canonicalJson(value);
}

function collectAvailableVariables(states: RawConcreteState[]): string[] {
  const vars = new Set<string>();
  for (const state of states) {
    for (const key of Object.keys(state.vars)) {
      vars.add(key);
    }
  }
  return [...vars].sort();
}

function countProjectedBuckets(states: RawConcreteState[], activeVars: string[]): number {
  const seen = new Set<string>();
  for (const state of states) {
    seen.add(computeBucketLabelForVars(state.vars, activeVars));
  }
  return seen.size;
}

function pickDefaultProjectionVariables(
  states: RawConcreteState[],
  availableVariables: string[],
): string[] {
  if (availableVariables.length <= 2) {
    return availableVariables;
  }

  const scored = availableVariables.map((name) => {
    const distinct = new Set<string>();
    let allStringBoolOrNull = true;
    let hasString = false;
    let hasBoolean = false;

    for (const state of states) {
      const value = state.vars[name];
      if (typeof value === "string") {
        hasString = true;
      } else if (typeof value === "boolean") {
        hasBoolean = true;
      } else if (value !== null && value !== undefined) {
        allStringBoolOrNull = false;
      }
      if (distinct.size <= 24) {
        distinct.add(canonicalJson(value));
      }
    }

    const cardinality = distinct.size;
    const isControlVar =
      allStringBoolOrNull && (hasString || hasBoolean) && cardinality > 1 && cardinality <= 12;

    return {
      name,
      cardinality,
      isControlVar,
      isStringEnum: isControlVar && hasString,
    };
  });

  const controlVars = scored
    .filter((item) => item.isControlVar)
    .sort((a, b) => {
      if (a.isStringEnum !== b.isStringEnum) {
        return a.isStringEnum ? -1 : 1;
      }
      if (a.cardinality !== b.cardinality) {
        return a.cardinality - b.cardinality;
      }
      return a.name < b.name ? -1 : 1;
    });

  if (controlVars.length > 0) {
    const chosen: string[] = [controlVars[0].name];
    for (let i = 1; i < controlVars.length && chosen.length < AUTO_MAX_CONTROL_VARS; i += 1) {
      const candidate = [...chosen, controlVars[i].name];
      const buckets = countProjectedBuckets(states, candidate);
      if (buckets <= AUTO_BUCKET_BUDGET || (chosen.length === 1 && buckets <= 36)) {
        chosen.push(controlVars[i].name);
      }
    }
    return chosen.sort();
  }

  const varying = scored
    .filter((item) => item.cardinality > 1 && item.cardinality <= 12)
    .sort((a, b) => a.cardinality - b.cardinality || (a.name < b.name ? -1 : 1));

  if (varying.length > 0) {
    return varying.slice(0, 2).map((item) => item.name);
  }
  return availableVariables.slice(0, 2);
}

function computeBucketLabelForVars(vars: Record<string, unknown>, activeVars: string[]): string {
  if (activeVars.length === 0) {
    return "State";
  }
  return activeVars.map((key) => `${key}=${formatCompactValue(vars[key])}`).join(", ");
}

function computeChangedVars(
  prevVars: Record<string, unknown> | undefined,
  currVars: Record<string, unknown>,
): string[] {
  if (!prevVars) {
    return [];
  }
  const keys = new Set([...Object.keys(prevVars), ...Object.keys(currVars)]);
  const changed: string[] = [];
  for (const key of [...keys].sort()) {
    if (canonicalJson(prevVars[key]) !== canonicalJson(currVars[key])) {
      changed.push(key);
    }
  }
  return changed;
}

function resolveProjectionMode(
  raw: RawWorkerCheckOutput,
  availableVariables: string[],
  options: ProjectOptions,
): { mode: ProjectionMode; activeVariables: string[] } {
  const requested = options.requestedMode;
  const validRequestedVars = Array.from(
    new Set((options.requestedVariables ?? []).filter((v) => availableVariables.includes(v))),
  );

  if (requested === "variables" || validRequestedVars.length > 0) {
    return {
      mode: "variables",
      activeVariables:
        validRequestedVars.length > 0
          ? validRequestedVars
          : pickDefaultProjectionVariables(raw.states, availableVariables),
    };
  }

  if (requested === "raw") {
    return { mode: "raw", activeVariables: availableVariables };
  }

  if (raw.viewMeta.hasView) {
    return { mode: "view", activeVariables: availableVariables };
  }

  if (
    raw.distinctStates <= RAW_STATE_AUTO_THRESHOLD &&
    raw.states.length <= RAW_STATE_AUTO_THRESHOLD
  ) {
    return { mode: "raw", activeVariables: availableVariables };
  }

  return {
    mode: "variables",
    activeVariables: pickDefaultProjectionVariables(raw.states, availableVariables),
  };
}

export function projectToSnapshotWithIndex(
  raw: RawWorkerCheckOutput,
  options: ProjectOptions = {},
): ProjectedSnapshotResult {
  const availableVariables = collectAvailableVariables(raw.states);
  const { mode, activeVariables } = resolveProjectionMode(raw, availableVariables, options);
  const descriptionEvaluator = createViewDescriptionEvaluator(options.viewSource);

  // Build varsKey -> concreteStateId[] lookup so violations attach to exact concrete states
  // BEFORE any quotient bucketing happens.
  const statesById = new Map<string, RawConcreteState>();
  const stateIdsByVarsKey = new Map<string, string[]>();
  const brokenByStateId = new Map<string, Set<string>>();

  for (const state of raw.states) {
    statesById.set(state.id, state);
    const list = stateIdsByVarsKey.get(state.varsKey);
    if (list) {
      list.push(state.id);
    } else {
      stateIdsByVarsKey.set(state.varsKey, [state.id]);
    }
  }

  const shortestViolationByName = new Map<string, RawViolationRecord>();
  const violatedNames = new Set<string>();

  for (const violation of raw.violations) {
    violatedNames.add(violation.name);
    const existing = shortestViolationByName.get(violation.name);
    if (!existing || violation.trace.length < existing.trace.length) {
      shortestViolationByName.set(violation.name, violation);
    }
    const matchedIds = stateIdsByVarsKey.get(violation.violatingVarsKey) ?? [];
    for (const stateId of matchedIds) {
      let set = brokenByStateId.get(stateId);
      if (!set) {
        set = new Set<string>();
        brokenByStateId.set(stateId, set);
      }
      set.add(violation.name);
    }
  }

  // Map every concrete state to a quotient bucket and optional phase group
  const stateToBucketId = new Map<string, string>();
  const bucketStates = new Map<string, ConcreteStateItem[]>();
  const groupOrder: string[] = [];
  const groupMap = new Map<string, SnapshotGroup>();

  interface BucketAccumulator {
    id: string;
    label: string;
    groupId?: string;
    sampleVars: Record<string, unknown>;
    isInitial: boolean;
    concreteStateCount: number;
    brokenConcreteStateCount: number;
    brokenInvariantNames: Set<string>;
    selfLoops: Map<
      string,
      SelfLoopAction & {
        sampleFromVars?: Record<string, unknown>;
        sampleToVars?: Record<string, unknown>;
        sampleLabel?: string;
      }
    >;
  }

  const buckets = new Map<string, BucketAccumulator>();

  for (const state of raw.states) {
    let bucketLabel: string;
    let groupName: string | undefined;

    if (mode === "view" && state.viewBucket !== undefined) {
      bucketLabel = state.viewBucket;
      groupName = state.viewGroup;
    } else if (mode === "variables") {
      bucketLabel = computeBucketLabelForVars(state.vars, activeVariables);
    } else {
      bucketLabel = computeBucketLabelForVars(state.vars, availableVariables);
    }

    const bucketId = bucketLabel;
    stateToBucketId.set(state.id, bucketId);

    let groupId: string | undefined;
    if (groupName) {
      groupId = groupName;
      if (!groupMap.has(groupId)) {
        const colors = raw.viewMeta.colors;
        const colorHint =
          colors && Object.hasOwn(colors, groupName) ? colors[groupName] : undefined;
        groupOrder.push(groupId);
        groupMap.set(groupId, {
          id: groupId,
          label: groupName,
          tone: mapColorToPhaseTone(groupName, colorHint),
        });
      }
    }

    let acc = buckets.get(bucketId);
    if (!acc) {
      acc = {
        id: bucketId,
        label: bucketLabel,
        groupId,
        sampleVars: state.vars,
        isInitial: false,
        concreteStateCount: 0,
        brokenConcreteStateCount: 0,
        brokenInvariantNames: new Set<string>(),
        selfLoops: new Map(),
      };
      buckets.set(bucketId, acc);
      bucketStates.set(bucketId, []);
    }

    if (state.isInitial) {
      acc.isInitial = true;
    }
    if (!acc.groupId && groupId) {
      acc.groupId = groupId;
    }

    acc.concreteStateCount += 1;
    const stateBroken = brokenByStateId.get(state.id);
    const brokenList = stateBroken ? [...stateBroken].sort() : [];
    if (brokenList.length > 0) {
      acc.brokenConcreteStateCount += 1;
      for (const invName of brokenList) {
        acc.brokenInvariantNames.add(invName);
      }
    }

    bucketStates.get(bucketId)?.push({
      id: state.id,
      isInitial: state.isInitial,
      vars: state.vars,
      brokenInvariants: brokenList,
    });
  }

  // Aggregate transitions: intra-bucket -> selfLoopActions, cross-bucket -> quotientEdges
  interface SampleTransitionInfo {
    fromVars?: Record<string, unknown>;
    toVars?: Record<string, unknown>;
    stepLabel?: string;
  }

  interface EdgeAccumulator {
    id: string;
    source: string;
    target: string;
    label: string;
    actions: Set<string>;
    actionSamples: Map<string, SampleTransitionInfo>;
    transitionCount: number;
    onCounterexampleOf: Set<string>;
  }

  const edgeMap = new Map<string, EdgeAccumulator>();
  const nodesWithOutgoingEdge = new Set<string>();
  const observedActionSamples = new Map<string, SampleTransitionInfo>();

  for (const tr of raw.transitions) {
    const sourceBucket = stateToBucketId.get(tr.from);
    const targetBucket = stateToBucketId.get(tr.to);
    if (sourceBucket === undefined || targetBucket === undefined) {
      continue;
    }

    const fromState = statesById.get(tr.from);
    const toState = statesById.get(tr.to);
    if (!observedActionSamples.has(tr.action)) {
      observedActionSamples.set(tr.action, {
        fromVars: fromState?.vars,
        toVars: toState?.vars,
        stepLabel: tr.viewLabel,
      });
    }

    const label = mode === "view" && tr.viewLabel !== undefined ? tr.viewLabel : tr.action;

    if (sourceBucket === targetBucket) {
      const bucket = buckets.get(sourceBucket);
      if (bucket) {
        const loopKey = `${tr.action}\0${label}`;
        const existing = bucket.selfLoops.get(loopKey);
        if (existing) {
          existing.transitionCount += 1;
        } else {
          bucket.selfLoops.set(loopKey, {
            action: tr.action,
            label,
            transitionCount: 1,
            sampleFromVars: fromState?.vars,
            sampleToVars: toState?.vars,
            sampleLabel: tr.viewLabel,
          });
        }
      }
      continue;
    }

    nodesWithOutgoingEdge.add(sourceBucket);
    const edgeKey = `${sourceBucket}\0${targetBucket}\0${label}`;
    let edgeAcc = edgeMap.get(edgeKey);
    if (!edgeAcc) {
      edgeAcc = {
        id: `${sourceBucket}-->${targetBucket}::${label}`,
        source: sourceBucket,
        target: targetBucket,
        label,
        actions: new Set<string>(),
        actionSamples: new Map<string, SampleTransitionInfo>(),
        transitionCount: 0,
        onCounterexampleOf: new Set<string>(),
      };
      edgeMap.set(edgeKey, edgeAcc);
    }
    edgeAcc.actions.add(tr.action);
    if (!edgeAcc.actionSamples.has(tr.action)) {
      edgeAcc.actionSamples.set(tr.action, {
        fromVars: fromState?.vars,
        toVars: toState?.vars,
        stepLabel: tr.viewLabel,
      });
    }
    edgeAcc.transitionCount += 1;
  }

  if (raw.coverage?.relations) {
    for (const rel of raw.coverage.relations) {
      if (rel.kind === "next" && !observedActionSamples.has(rel.name)) {
        observedActionSamples.set(rel.name, {});
      }
    }
  }

  // Build counterexamples & annotate edges lying on counterexample paths
  const counterexampleByInvariant = new Map<string, CounterexampleTrace>();

  for (const [invName, violation] of shortestViolationByName.entries()) {
    const steps: CounterexampleStep[] = [];
    for (let i = 0; i < violation.trace.length; i += 1) {
      const step = violation.trace[i];
      const matchedStateId = stateIdsByVarsKey.get(step.varsKey)?.[0] ?? `trace-${i}`;
      const quotientNodeId =
        stateToBucketId.get(matchedStateId) ??
        computeBucketLabelForVars(step.vars, activeVariables);
      const prevVars = i > 0 ? violation.trace[i - 1]?.vars : undefined;

      steps.push({
        stepIndex: i,
        action: step.action,
        label: step.label,
        quotientNodeId,
        concreteStateId: matchedStateId,
        vars: step.vars,
        changedVars: computeChangedVars(prevVars, step.vars),
      });

      if (i > 0) {
        const prevStep = steps[i - 1];
        if (prevStep && prevStep.quotientNodeId !== quotientNodeId) {
          // Highlight matching quotient edge(s) for this trace step
          let matchedAny = false;
          for (const edge of edgeMap.values()) {
            if (
              edge.source === prevStep.quotientNodeId &&
              edge.target === quotientNodeId &&
              (edge.actions.has(step.action) || edge.label === step.label)
            ) {
              edge.onCounterexampleOf.add(invName);
              matchedAny = true;
            }
          }
          if (!matchedAny) {
            for (const edge of edgeMap.values()) {
              if (edge.source === prevStep.quotientNodeId && edge.target === quotientNodeId) {
                edge.onCounterexampleOf.add(invName);
              }
            }
          }
        }
      }
    }

    counterexampleByInvariant.set(invName, {
      invariantName: invName,
      ...(violation.loopStartIndex !== undefined
        ? { loopStartIndex: violation.loopStartIndex }
        : {}),
      steps,
    });
  }

  // Build SnapshotInvariants preserving declared order + Deadlock check + any extra violated names.
  // When exploration was truncated by a safety cap, non-violated checks cannot be claimed to hold.
  const invariants: SnapshotInvariant[] = [];
  const seenInvNames = new Set<string>();
  const defaultNonBrokenOutcome: SnapshotInvariant["outcome"] = raw.truncated
    ? "not_checked"
    : "holds";

  for (const invName of raw.declaredInvariants) {
    seenInvNames.add(invName);
    const broken = violatedNames.has(invName);
    const resolved = descriptionEvaluator.describeInvariant(invName, "invariant");
    invariants.push({
      name: invName,
      kind: "invariant",
      outcome: broken ? "broken" : defaultNonBrokenOutcome,
      description: resolved.description,
      descriptionSource: resolved.source,
      ...(broken ? { counterexample: counterexampleByInvariant.get(invName) } : {}),
    });
  }

  for (const propName of raw.declaredProperties) {
    if (seenInvNames.has(propName)) {
      continue;
    }
    seenInvNames.add(propName);
    const broken = violatedNames.has(propName);
    const resolved = descriptionEvaluator.describeInvariant(propName, "temporal");
    invariants.push({
      name: propName,
      kind: "temporal",
      outcome: broken ? "broken" : defaultNonBrokenOutcome,
      description: resolved.description,
      descriptionSource: resolved.source,
      ...(broken ? { counterexample: counterexampleByInvariant.get(propName) } : {}),
    });
  }

  for (const [name, violation] of shortestViolationByName.entries()) {
    if (seenInvNames.has(name)) {
      continue;
    }
    seenInvNames.add(name);
    const resolved = descriptionEvaluator.describeInvariant(name, violation.kind);
    invariants.push({
      name,
      kind: violation.kind,
      outcome: "broken",
      description: resolved.description,
      descriptionSource: resolved.source,
      counterexample: counterexampleByInvariant.get(name),
    });
  }

  if (raw.checkDeadlock && !seenInvNames.has("Deadlock")) {
    seenInvNames.add("Deadlock");
    const resolved = descriptionEvaluator.describeInvariant("Deadlock", "deadlock");
    invariants.push({
      name: "Deadlock",
      kind: "deadlock",
      outcome: defaultNonBrokenOutcome,
      description: resolved.description,
      descriptionSource: resolved.source,
    });
  }

  const groups: SnapshotGroup[] = groupOrder
    .map((id) => groupMap.get(id))
    .filter((g): g is SnapshotGroup => g !== undefined);

  const quotientNodes: QuotientNode[] = [...buckets.values()].map((acc) => {
    let invariantStatus: InvariantBucketStatus = "holds";
    if (acc.brokenConcreteStateCount > 0) {
      invariantStatus =
        acc.brokenConcreteStateCount === acc.concreteStateCount ? "breaks" : "mayBreak";
    }
    const resolvedState = descriptionEvaluator.describeState(acc.label, acc.sampleVars);
    const selfLoopActions: SelfLoopAction[] = [...acc.selfLoops.values()]
      .sort((a, b) => b.transitionCount - a.transitionCount || (a.action < b.action ? -1 : 1))
      .map((loop) => ({
        action: loop.action,
        label: loop.label,
        transitionCount: loop.transitionCount,
        description: descriptionEvaluator.describeAction(loop.action, {
          stepLabel: loop.sampleLabel,
          fromVars: loop.sampleFromVars,
          toVars: loop.sampleToVars,
        }).description,
      }));

    return {
      id: acc.id,
      label: acc.label,
      ...(acc.groupId ? { groupId: acc.groupId } : {}),
      description: resolvedState.description,
      descriptionSource: resolvedState.source,
      isInitial: acc.isInitial,
      isTerminal: !nodesWithOutgoingEdge.has(acc.id),
      concreteStateCount: acc.concreteStateCount,
      selfLoopActions,
      invariantStatus,
      brokenInvariantNames: [...acc.brokenInvariantNames].sort(),
      brokenConcreteStateCount: acc.brokenConcreteStateCount,
    };
  });

  const quotientEdges: QuotientEdge[] = [...edgeMap.values()].map((edge) => {
    const actions = [...edge.actions].sort();
    const actionDescriptions: Record<string, string> = {};
    for (const action of actions) {
      const sample = edge.actionSamples.get(action);
      actionDescriptions[action] = descriptionEvaluator.describeAction(action, {
        stepLabel: sample?.stepLabel,
        fromVars: sample?.fromVars,
        toVars: sample?.toVars,
      }).description;
    }
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      description: buildFallbackEdgeDescription(actions, actionDescriptions),
      actions,
      actionDescriptions,
      transitionCount: edge.transitionCount,
      onCounterexampleOf: [...edge.onCounterexampleOf].sort(),
    };
  });

  const missingStates =
    mode === "view"
      ? quotientNodes.filter((node) => node.descriptionSource !== "view").map((node) => node.label)
      : [];
  const allActionNames = [...observedActionSamples.keys()].sort();
  const missingActions: string[] = [];
  for (const actionName of allActionNames) {
    const sample = observedActionSamples.get(actionName);
    const resolved = descriptionEvaluator.describeAction(actionName, sample);
    if (resolved.source !== "view") {
      missingActions.push(actionName);
    }
  }
  const trackedInvariants = invariants.filter((inv) => inv.kind !== "deadlock");
  const missingInvariants = trackedInvariants
    .filter((inv) => inv.descriptionSource !== "view")
    .map((inv) => inv.name);

  const descriptionCoverage: ViewDescriptionCoverage = {
    hasView: descriptionEvaluator.hasView,
    states: {
      covered: mode === "view" ? quotientNodes.length - missingStates.length : quotientNodes.length,
      total: quotientNodes.length,
      missing: missingStates,
    },
    actions: {
      covered: allActionNames.length - missingActions.length,
      total: allActionNames.length,
      missing: missingActions,
    },
    invariants: {
      covered: trackedInvariants.length - missingInvariants.length,
      total: trackedInvariants.length,
      missing: missingInvariants,
    },
  };

  const snapshot: FlowModelSnapshot = {
    schemaVersion: 1,
    modelId: raw.modelId,
    title: mode === "view" && raw.viewMeta.title ? raw.viewMeta.title : raw.title,
    engine: "tla-ts",
    sourceKind: raw.sourceKind,
    stats: {
      distinctStates: raw.distinctStates,
      totalTransitions: raw.totalTransitions,
      initialStates: raw.initialStates,
      maxDepth: raw.maxDepth,
      durationMs: raw.durationMs,
      truncated: raw.truncated,
      ...(raw.capReason ? { capReason: raw.capReason } : {}),
    },
    projection: {
      mode,
      availableVariables,
      activeVariables,
    },
    invariants,
    groups,
    quotientNodes,
    quotientEdges,
    descriptionCoverage,
  };

  const brokenByStateList = new Map<string, string[]>();
  for (const [stateId, set] of brokenByStateId.entries()) {
    brokenByStateList.set(stateId, [...set].sort());
  }

  return {
    snapshot,
    bucketStates,
    stateBucketMap: stateToBucketId,
    brokenByStateId: brokenByStateList,
  };
}

export function projectToSnapshot(
  raw: RawWorkerCheckOutput,
  options: ProjectOptions = {},
): FlowModelSnapshot {
  return projectToSnapshotWithIndex(raw, options).snapshot;
}
