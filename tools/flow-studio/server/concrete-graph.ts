import type {
  ActionActorGroup,
  ConcreteActionTransition,
  CoverageSummary,
  PlayableTrace,
  PlayableTraceStep,
  PlayInitialStatesResponse,
  PlayStepResponse,
  VariableDiffEntry,
  WitnessPathStep,
  WitnessRequest,
  WitnessResponse,
} from "../shared/simulation.ts";
import type { RawWorkerCheckOutput } from "./projector.ts";
import { canonicalJson } from "./tla-value.mjs";
import { createViewDescriptionEvaluator } from "./view-sandbox.ts";

export interface IndexedConcreteState {
  id: string;
  vars: Record<string, unknown>;
  varsKey: string;
  isInitial: boolean;
  level: number;
  bucketId: string;
  brokenInvariants: string[];
}

export interface IndexedTransition {
  id: string;
  from: string;
  to: string;
  toBucketId: string;
  action: string;
  signature: string;
  label: string;
  changedVars: string[];
}

export interface ActionCoverageStat {
  action: string;
  totalTransitions: number;
  nonStutteringTransitions: number;
  coverageGenerated?: number;
  coverageDistinct?: number;
}

export type ActorResolver = (action: string, signature: string) => string;

function computeDiff(
  fromVars: Record<string, unknown>,
  toVars: Record<string, unknown>,
): { changedVars: string[]; previewDiff: Record<string, VariableDiffEntry> } {
  const keys = new Set([...Object.keys(fromVars), ...Object.keys(toVars)]);
  const changedVars: string[] = [];
  const previewDiff: Record<string, VariableDiffEntry> = {};

  for (const key of [...keys].sort()) {
    const before = fromVars[key];
    const after = toVars[key];
    if (canonicalJson(before) !== canonicalJson(after)) {
      changedVars.push(key);
      previewDiff[key] = { before, after };
    }
  }
  return { changedVars, previewDiff };
}

function defaultActorForAction(_action: string, signature: string): string {
  const paramMatch = /\(([^)]+)\)\s*$/.exec(signature);
  if (paramMatch) {
    return `Actor ${paramMatch[1].trim()}`;
  }
  return "System";
}

function groupTransitionsByActor(transitions: ConcreteActionTransition[]): ActionActorGroup[] {
  const byActor = new Map<string, ConcreteActionTransition[]>();
  for (const tr of transitions) {
    const list = byActor.get(tr.actor);
    if (list) {
      list.push(tr);
    } else {
      byActor.set(tr.actor, [tr]);
    }
  }
  return [...byActor.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([actor, items]) => ({
      actor,
      transitions: items,
    }));
}

export class ConcreteGraphIndex {
  readonly modelId: string;
  readonly truncated: boolean;
  readonly capReason?: "state_limit" | "timeout";
  readonly statesById = new Map<string, IndexedConcreteState>();
  readonly initialStateIds: string[] = [];
  readonly outgoingByStateId = new Map<string, IndexedTransition[]>();
  readonly bucketToStateIds = new Map<string, string[]>();
  readonly actionStats = new Map<string, ActionCoverageStat>();
  readonly coverage?: CoverageSummary;

  constructor(
    raw: RawWorkerCheckOutput,
    stateBucketMap: Map<string, string>,
    brokenByStateId: Map<string, string[]>,
  ) {
    this.modelId = raw.modelId;
    this.truncated = raw.truncated;
    this.capReason = raw.capReason;
    this.coverage = raw.coverage;

    for (const st of raw.states) {
      const bucketId = stateBucketMap.get(st.id) ?? "State";
      const brokenInvariants = brokenByStateId.get(st.id) ?? [];
      const indexed: IndexedConcreteState = {
        id: st.id,
        vars: st.vars,
        varsKey: st.varsKey,
        isInitial: st.isInitial,
        level: st.level,
        bucketId,
        brokenInvariants,
      };
      this.statesById.set(st.id, indexed);
      this.outgoingByStateId.set(st.id, []);

      if (st.isInitial) {
        this.initialStateIds.push(st.id);
      }

      const bucketList = this.bucketToStateIds.get(bucketId);
      if (bucketList) {
        bucketList.push(st.id);
      } else {
        this.bucketToStateIds.set(bucketId, [st.id]);
      }
    }

    let transitionSeq = 0;
    for (const tr of raw.transitions) {
      const fromState = this.statesById.get(tr.from);
      const toState = this.statesById.get(tr.to);
      if (!fromState || !toState) {
        continue;
      }

      const { changedVars } = computeDiff(fromState.vars, toState.vars);
      const signature = tr.signature ?? tr.action;
      const label = tr.viewLabel ?? tr.action;
      const indexedTr: IndexedTransition = {
        id: `t-${transitionSeq}`,
        from: tr.from,
        to: tr.to,
        toBucketId: toState.bucketId,
        action: tr.action,
        signature,
        label,
        changedVars,
      };
      transitionSeq += 1;

      this.outgoingByStateId.get(tr.from)?.push(indexedTr);

      let stat = this.actionStats.get(tr.action);
      if (!stat) {
        stat = {
          action: tr.action,
          totalTransitions: 0,
          nonStutteringTransitions: 0,
        };
        this.actionStats.set(tr.action, stat);
      }
      stat.totalTransitions += 1;
      if (tr.from !== tr.to) {
        stat.nonStutteringTransitions += 1;
      }
    }

    // Merge tla.check coverage metrics when available
    if (raw.coverage?.relations) {
      for (const rel of raw.coverage.relations) {
        if (rel.kind !== "next") {
          continue;
        }
        let stat = this.actionStats.get(rel.name);
        if (!stat) {
          stat = {
            action: rel.name,
            totalTransitions: 0,
            nonStutteringTransitions: 0,
          };
          this.actionStats.set(rel.name, stat);
        }
        stat.coverageGenerated = (stat.coverageGenerated ?? 0) + rel.generated;
        stat.coverageDistinct = (stat.coverageDistinct ?? 0) + rel.distinct;
      }
    }

    // Sort outgoing transitions deterministically for stable UI ordering
    for (const list of this.outgoingByStateId.values()) {
      list.sort((a, b) =>
        a.signature < b.signature
          ? -1
          : a.signature > b.signature
            ? 1
            : a.to < b.to
              ? -1
              : a.to > b.to
                ? 1
                : 0,
      );
    }
  }

  getInitialStates(): PlayInitialStatesResponse {
    return {
      modelId: this.modelId,
      truncated: this.truncated,
      ...(this.capReason ? { capReason: this.capReason } : {}),
      initialStates: this.initialStateIds
        .map((id) => this.statesById.get(id))
        .filter((s): s is IndexedConcreteState => s !== undefined)
        .map((s) => ({
          stateId: s.id,
          bucketId: s.bucketId,
          vars: s.vars,
          brokenInvariants: s.brokenInvariants,
        })),
    };
  }

  getStepDetail(
    stateId: string,
    actorResolver?: ActorResolver,
    viewSource?: string | null,
  ): PlayStepResponse | null {
    const state = this.statesById.get(stateId);
    if (!state) {
      return null;
    }
    const resolveActor = actorResolver ?? defaultActorForAction;
    const descriptionEvaluator = createViewDescriptionEvaluator(viewSource);
    const rawOutgoing = this.outgoingByStateId.get(stateId) ?? [];

    const enabledTransitions: ConcreteActionTransition[] = rawOutgoing.map((tr) => {
      const toState = this.statesById.get(tr.to);
      const { changedVars, previewDiff } = toState
        ? computeDiff(state.vars, toState.vars)
        : { changedVars: tr.changedVars, previewDiff: {} };
      const actor = resolveActor(tr.action, tr.signature);
      const { description } = descriptionEvaluator.describeAction(tr.action, {
        stepLabel: tr.label,
        fromVars: state.vars,
        toVars: toState?.vars,
        changedVars,
      });

      return {
        transitionId: tr.id,
        fromStateId: tr.from,
        toStateId: tr.to,
        toBucketId: tr.toBucketId,
        action: tr.action,
        signature: tr.signature,
        label: tr.label,
        description,
        actor,
        changedVars,
        previewDiff,
      };
    });

    return {
      modelId: this.modelId,
      stateId: state.id,
      bucketId: state.bucketId,
      isInitial: state.isInitial,
      truncated: this.truncated,
      ...(this.capReason ? { capReason: this.capReason } : {}),
      vars: state.vars,
      brokenInvariants: state.brokenInvariants,
      enabledTransitions,
      enabledByActor: groupTransitionsByActor(enabledTransitions),
    };
  }

  findShortestWitness(request: WitnessRequest): WitnessResponse {
    const { fromStateId, targetBucketId, targetStateId, targetAction } = request;
    const hasTarget =
      targetBucketId !== undefined || targetStateId !== undefined || targetAction !== undefined;

    if (!hasTarget) {
      return {
        modelId: this.modelId,
        found: false,
        boundedIncomplete: this.truncated,
        truncated: this.truncated,
        ...(this.capReason ? { capReason: this.capReason } : {}),
        reason: "Witness request must specify targetBucketId, targetStateId, or targetAction.",
      };
    }

    const startIds = fromStateId !== undefined ? [fromStateId] : this.initialStateIds;
    if (startIds.length === 0 || (fromStateId !== undefined && !this.statesById.has(fromStateId))) {
      return {
        modelId: this.modelId,
        found: false,
        boundedIncomplete: this.truncated,
        truncated: this.truncated,
        ...(this.capReason ? { capReason: this.capReason } : {}),
        reason:
          fromStateId !== undefined
            ? `Start state "${fromStateId}" is not present in the indexed concrete graph.`
            : "No initial states indexed for this model.",
      };
    }

    const matchesState = (state: IndexedConcreteState): boolean => {
      if (targetStateId !== undefined && state.id !== targetStateId) {
        return false;
      }
      if (targetBucketId !== undefined && state.bucketId !== targetBucketId) {
        return false;
      }
      return true;
    };

    const targetIsStateOnly = targetAction === undefined;

    const visited = new Set<string>();
    const parent = new Map<string, { prevStateId: string; transition: IndexedTransition }>();
    const queue: string[] = [];

    for (const startId of startIds) {
      const startState = this.statesById.get(startId);
      if (!startState || visited.has(startId)) {
        continue;
      }
      if (targetIsStateOnly && matchesState(startState)) {
        const trace = this.reconstructTrace(startId, parent, request);
        return {
          modelId: this.modelId,
          found: true,
          boundedIncomplete: false,
          truncated: this.truncated,
          ...(this.capReason ? { capReason: this.capReason } : {}),
          trace,
        };
      }
      visited.add(startId);
      queue.push(startId);
    }

    let head = 0;
    while (head < queue.length) {
      const currentId = queue[head];
      head += 1;
      const outgoing = this.outgoingByStateId.get(currentId) ?? [];

      for (const tr of outgoing) {
        const nextState = this.statesById.get(tr.to);
        if (!nextState) {
          continue;
        }

        const actionMatches =
          targetAction === undefined || tr.action === targetAction || tr.signature === targetAction;
        const stateMatches = matchesState(nextState);

        if (actionMatches && stateMatches) {
          const matchedParent = new Map(parent);
          if (!visited.has(tr.to)) {
            matchedParent.set(tr.to, { prevStateId: currentId, transition: tr });
            const trace = this.reconstructTrace(tr.to, matchedParent, request);
            return {
              modelId: this.modelId,
              found: true,
              boundedIncomplete: false,
              truncated: this.truncated,
              ...(this.capReason ? { capReason: this.capReason } : {}),
              trace,
            };
          }
          // Even if tr.to was already visited via another edge, we may have matched targetAction here
          const traceToCurrent = this.reconstructTrace(currentId, parent, request);
          const finalStep: PlayableTraceStep = {
            stepIndex: traceToCurrent.steps.length,
            action: tr.action,
            signature: tr.signature,
            label: tr.label,
            quotientNodeId: nextState.bucketId,
            concreteStateId: nextState.id,
            vars: nextState.vars,
            changedVars: tr.changedVars,
          };
          return {
            modelId: this.modelId,
            found: true,
            boundedIncomplete: false,
            truncated: this.truncated,
            ...(this.capReason ? { capReason: this.capReason } : {}),
            trace: {
              ...traceToCurrent,
              steps: [...traceToCurrent.steps, finalStep],
            },
          };
        }

        if (!visited.has(tr.to)) {
          visited.add(tr.to);
          parent.set(tr.to, { prevStateId: currentId, transition: tr });
          queue.push(tr.to);
        }
      }
    }

    const boundedIncomplete = this.truncated;
    const targetDesc = [
      targetBucketId !== undefined ? `bucket "${targetBucketId}"` : null,
      targetStateId !== undefined ? `state "${targetStateId}"` : null,
      targetAction !== undefined ? `action "${targetAction}"` : null,
    ]
      .filter(Boolean)
      .join(", ");

    return {
      modelId: this.modelId,
      found: false,
      boundedIncomplete,
      truncated: this.truncated,
      ...(this.capReason ? { capReason: this.capReason } : {}),
      reason: boundedIncomplete
        ? `No witness found for ${targetDesc} within the truncated exploration (${this.capReason ?? "limit"}). Reachability is bounded/incomplete.`
        : `No reachable witness found for ${targetDesc}.`,
    };
  }

  buildTraceFromConcretePath(pathSteps: WitnessPathStep[], title?: string): WitnessResponse {
    if (pathSteps.length === 0) {
      return {
        modelId: this.modelId,
        found: false,
        boundedIncomplete: this.truncated,
        truncated: this.truncated,
        ...(this.capReason ? { capReason: this.capReason } : {}),
        reason: "Scenario witness path is empty.",
      };
    }

    const first = pathSteps[0];
    const firstState = this.statesById.get(first.concreteStateId);
    if (!firstState) {
      return {
        modelId: this.modelId,
        found: false,
        boundedIncomplete: this.truncated,
        truncated: this.truncated,
        ...(this.capReason ? { capReason: this.capReason } : {}),
        reason: `Initial scenario state "${first.concreteStateId}" is not indexed.`,
      };
    }

    const steps: PlayableTraceStep[] = [
      {
        stepIndex: 0,
        action: firstState.isInitial ? "Init" : first.action,
        signature: firstState.isInitial ? "Init" : (first.signature ?? first.action),
        label: firstState.isInitial ? "Initial state" : first.action,
        quotientNodeId: firstState.bucketId,
        concreteStateId: firstState.id,
        vars: firstState.vars,
        changedVars: [],
      },
    ];

    let prevStateId = firstState.id;
    let endState = firstState;

    for (let i = 1; i < pathSteps.length; i += 1) {
      const wanted = pathSteps[i];
      const nextState = this.statesById.get(wanted.concreteStateId);
      if (!nextState) {
        return {
          modelId: this.modelId,
          found: false,
          boundedIncomplete: this.truncated,
          truncated: this.truncated,
          ...(this.capReason ? { capReason: this.capReason } : {}),
          reason: `Scenario step ${i} state "${wanted.concreteStateId}" is not indexed.`,
        };
      }
      const outgoing = this.outgoingByStateId.get(prevStateId) ?? [];
      const exactMatch = wanted.signature
        ? outgoing.find((tr) => tr.to === nextState.id && tr.signature === wanted.signature)
        : undefined;
      const transition =
        exactMatch ?? outgoing.find((tr) => tr.to === nextState.id && tr.action === wanted.action);

      if (!transition) {
        return {
          modelId: this.modelId,
          found: false,
          boundedIncomplete: this.truncated,
          truncated: this.truncated,
          ...(this.capReason ? { capReason: this.capReason } : {}),
          reason: `Scenario transition "${wanted.signature ?? wanted.action}" at step ${i} is not indexed.`,
        };
      }

      steps.push({
        stepIndex: i,
        action: transition.action,
        signature: transition.signature,
        label: transition.label,
        quotientNodeId: nextState.bucketId,
        concreteStateId: nextState.id,
        vars: nextState.vars,
        changedVars: transition.changedVars,
      });
      prevStateId = nextState.id;
      endState = nextState;
    }

    return {
      modelId: this.modelId,
      found: true,
      boundedIncomplete: false,
      truncated: this.truncated,
      ...(this.capReason ? { capReason: this.capReason } : {}),
      trace: {
        id: `witness:scenario:${endState.id}`,
        title: title ?? `Path to ${endState.bucketId}`,
        tone: "witness",
        steps,
      },
    };
  }

  private reconstructTrace(
    endStateId: string,
    parent: Map<string, { prevStateId: string; transition: IndexedTransition }>,
    request: WitnessRequest,
  ): PlayableTrace {
    const chain: Array<{ state: IndexedConcreteState; transition?: IndexedTransition }> = [];
    let cursor: string | undefined = endStateId;
    const seen = new Set<string>();

    while (cursor !== undefined && !seen.has(cursor)) {
      seen.add(cursor);
      const state = this.statesById.get(cursor);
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

    const title = request.targetAction
      ? `Witness for ${request.targetAction}`
      : request.targetBucketId
        ? `Path to ${request.targetBucketId}`
        : `Path to state ${request.targetStateId ?? endStateId}`;

    return {
      id: `witness:${request.targetBucketId ?? request.targetStateId ?? request.targetAction ?? endStateId}`,
      title,
      tone: "witness",
      steps,
    };
  }
}
