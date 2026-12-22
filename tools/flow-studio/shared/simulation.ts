import type { CounterexampleStep, PhaseTone } from "./snapshot.ts";

export type TraceTone = "counterexample" | "witness" | "interactive";

export interface CoverageRelationSummary {
  kind: string;
  name: string;
  label: string;
  distinct: number;
  generated: number;
}

export interface CoverageSummary {
  relations: CoverageRelationSummary[];
}

export interface PlayableTraceStep extends CounterexampleStep {
  signature?: string;
  actor?: string;
  fromActor?: string;
  toActor?: string;
  message?: string;
  narration?: string;
}

export interface PlayableTrace {
  id: string;
  title: string;
  tone: TraceTone;
  invariantName?: string;
  loopStartIndex?: number;
  actors?: ViewActorDefinition[];
  steps: PlayableTraceStep[];
}

export interface TraceEnrichRequest {
  trace: PlayableTrace;
}

export interface TraceEnrichResponse {
  trace: PlayableTrace;
  actors: ViewActorDefinition[];
}

export interface VariableDiffEntry {
  before: unknown;
  after: unknown;
}

export interface ConcreteActionTransition {
  transitionId: string;
  fromStateId: string;
  toStateId: string;
  toBucketId: string;
  action: string;
  signature: string;
  label: string;
  actor: string;
  changedVars: string[];
  previewDiff: Record<string, VariableDiffEntry>;
}

export interface ActionActorGroup {
  actor: string;
  transitions: ConcreteActionTransition[];
}

export interface PlayInitialStateItem {
  stateId: string;
  bucketId: string;
  vars: Record<string, unknown>;
  brokenInvariants: string[];
}

export interface PlayInitialStatesResponse {
  modelId: string;
  truncated: boolean;
  capReason?: "state_limit" | "timeout";
  initialStates: PlayInitialStateItem[];
}

export interface DisabledActionGuard {
  expression: string;
  satisfied: boolean | null;
  liveValues: Record<string, unknown>;
}

export interface DisabledActionExplanation {
  action: string;
  actor?: string;
  guards: DisabledActionGuard[];
  customReason?: string;
}

export interface PreviewBadge {
  label: string;
  tone: PhaseTone;
}

export interface PreviewField {
  label: string;
  value: string;
  tone?: PhaseTone;
}

export interface PreviewAction {
  label: string;
  action: string;
  signature?: string;
  tone?: PhaseTone;
}

export interface PreviewCard {
  title: string;
  subtitle?: string;
  tone?: PhaseTone;
  fields: PreviewField[];
  actions?: PreviewAction[];
}

export interface DomainPreviewDescriptor {
  summary: string;
  badges?: PreviewBadge[];
  cards: PreviewCard[];
}

export interface PlayStepResponse {
  modelId: string;
  stateId: string;
  bucketId: string;
  isInitial: boolean;
  truncated: boolean;
  capReason?: "state_limit" | "timeout";
  vars: Record<string, unknown>;
  brokenInvariants: string[];
  enabledTransitions: ConcreteActionTransition[];
  enabledByActor: ActionActorGroup[];
  disabledActions?: DisabledActionExplanation[];
  preview?: DomainPreviewDescriptor | null;
}

export interface WitnessRequest {
  fromStateId?: string;
  targetBucketId?: string;
  targetStateId?: string;
  targetAction?: string;
}

export interface WitnessResponse {
  modelId: string;
  found: boolean;
  boundedIncomplete: boolean;
  truncated: boolean;
  capReason?: "state_limit" | "timeout";
  reason?: string;
  trace?: PlayableTrace;
}

export interface ViewActorDefinition {
  id: string;
  label: string;
  tone?: PhaseTone;
}
