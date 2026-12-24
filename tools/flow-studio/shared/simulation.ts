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
  description?: string;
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

export interface PreviewEvaluateRequest {
  vars: Record<string, unknown>;
}

export interface PreviewEvaluateResponse {
  modelId: string;
  source: "view" | "fallback";
  descriptor: DomainPreviewDescriptor;
  warning?: string;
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

export interface WitnessPathStep {
  action: string;
  signature?: string;
  concreteStateId: string;
}

export interface WitnessRequest {
  fromStateId?: string;
  targetBucketId?: string;
  targetStateId?: string;
  targetAction?: string;
  concretePath?: WitnessPathStep[];
  title?: string;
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

export type ScenarioKind = "steps" | "reach";

export type ScenarioStatus = "pass" | "fail" | "bounded" | "error";

export interface ScenarioWitnessStep {
  action: string;
  signature: string;
  concreteStateId: string;
  quotientNodeId: string;
}

export interface ScenarioResult {
  name: string;
  description?: string;
  kind: ScenarioKind;
  status: ScenarioStatus;
  passed: boolean;
  boundedIncomplete: boolean;
  steps?: string[];
  expectBucket?: string;
  reason?: string;
  witness?: {
    targetStateId: string;
    targetBucketId: string;
    steps: ScenarioWitnessStep[];
  };
}

export type ActionHealthStatus = "healthy" | "bfs_shadowed" | "stuttering" | "dead";

export interface ActionHealthItem {
  action: string;
  description?: string;
  totalTransitions: number;
  nonStutteringTransitions: number;
  coverageGenerated?: number;
  coverageDistinct?: number;
  status: ActionHealthStatus;
}

export interface ImplicationCoverageItem {
  invariantName: string;
  antecedent: string;
  consequent: string;
  antecedentReached: boolean | null;
  matchedStates: number;
  vacuouslyTrue: boolean;
  boundedIncomplete: boolean;
}

export interface TerminalOutcomeItem {
  bucketId: string;
  concreteStateCount: number;
  deadlockStateCount: number;
  selfLoopOnlyCount: number;
  targetBucketId: string;
  targetStateId: string;
}

export interface ScenarioActionCoverage {
  coveredActions: string[];
  uncoveredActions: string[];
  totalActions: number;
}

export interface ModelHealthReport {
  modelId: string;
  boundedIncomplete: boolean;
  truncated: boolean;
  capReason?: "state_limit" | "timeout";
  hasScenarios: boolean;
  scenarios: ScenarioResult[];
  scenariosError?: string;
  scenarioCoverage?: ScenarioActionCoverage;
  actions: ActionHealthItem[];
  implicationCoverage: ImplicationCoverageItem[];
  terminalOutcomes: TerminalOutcomeItem[];
}

export type MutantStatus = "killed" | "survived" | "error";

export type MutantKind =
  | "drop_guard"
  | "replace_guard_true"
  | "flip_guard"
  | "weaken_assignment"
  | "disable_early_return"
  | "flip_literal";

export interface MutantKillRecord {
  mutantId: string;
  description: string;
  mutationKind: MutantKind;
  target: string;
  status: MutantStatus;
  killedByInvariants: string[];
  error?: string;
}

export interface SurvivingInvariantWarning {
  name: string;
  warning: string;
}

export interface MutantAuditResult {
  modelId: string;
  mutants: MutantKillRecord[];
  killedCount: number;
  survivedCount: number;
  errorCount: number;
  survivingInvariants: SurvivingInvariantWarning[];
  boundedIncomplete: boolean;
  durationMs: number;
}

export type TddKitTier = "A" | "B";

export interface TddKitRequest {
  tier?: TddKitTier;
  targetDir?: string;
  baseName?: string;
  includePropertyAdapter?: boolean;
}

export type TddKitFileRole =
  "machine" | "tla-ts" | "tla" | "cfg" | "view" | "test" | "covering-traces";

export interface TddKitFileProposal {
  path: string;
  role: TddKitFileRole;
  label: string;
  content: string;
  diff: string;
  existsOnDisk: boolean;
  writable: boolean;
  exportOnly?: boolean;
  writeRestrictionReason?: string;
}

export type CoveringTraceKind = "bucket" | "action" | "scenario" | "counterexample";

export interface TddKitCoveringTraceSummary {
  id: string;
  title: string;
  kind: CoveringTraceKind;
  stepCount: number;
  actions: string[];
  targetBucketId?: string;
  targetAction?: string;
  invariantName?: string;
  scenarioName?: string;
  steps: PlayableTraceStep[];
}

export interface TddKitResponse {
  modelId: string;
  title: string;
  tier: TddKitTier;
  sourceKind: "tla-ts" | "tla";
  targetDir: string;
  baseName: string;
  includePropertyAdapter: boolean;
  boundedIncomplete: boolean;
  truncated: boolean;
  capReason?: "state_limit" | "timeout";
  files: TddKitFileProposal[];
  coveringTraces: TddKitCoveringTraceSummary[];
  handoffMarkdown: string;
}

export type TlcCrossCheckVerdict = "match" | "mismatch" | "unavailable" | "error";

export interface TlcCrossCheckResponse {
  modelId: string;
  status: "holds" | "broken" | "unavailable" | "error";
  comparison: TlcCrossCheckVerdict;
  tlaTsDistinctStates: number;
  tlcDistinctStates?: number;
  tlcGeneratedStates?: number;
  tlcDepth?: number;
  tlaTsBrokenInvariants: string[];
  tlcBrokenInvariants: string[];
  mismatchReasons: string[];
  diagnostic?: string;
  durationMs: number;
  counterexample?: PlayableTrace;
}

export interface TraceValidationResponse {
  modelId: string;
  status: "valid" | "diverged" | "unavailable" | "error";
  totalSteps: number;
  matchedSteps: number;
  divergingStepIndex?: number;
  reason?: string;
  diagnostic?: string;
  durationMs: number;
  trace?: PlayableTrace;
}
