export type InvariantBucketStatus = "holds" | "mayBreak" | "breaks";

export type PhaseTone = "neutral" | "accent" | "alarm" | "muted";

export type ModelSourceKind = "tla-ts" | "tla";

export type ProjectionMode = "view" | "raw" | "variables";

export interface SourceBinding {
  file: string;
  symbol?: string;
  startLine?: number;
  endLine?: number;
}

export interface CounterexampleStep {
  stepIndex: number;
  action: string;
  label: string;
  quotientNodeId: string;
  concreteStateId: string;
  vars: Record<string, unknown>;
  changedVars: string[];
}

export interface CounterexampleTrace {
  invariantName: string;
  loopStartIndex?: number;
  steps: CounterexampleStep[];
}

export type DescriptionSource = "view" | "fallback";

export interface ViewDescriptionBucketCoverage {
  covered: number;
  total: number;
  missing: string[];
}

export interface ViewDescriptionCoverage {
  hasView: boolean;
  states: ViewDescriptionBucketCoverage;
  actions: ViewDescriptionBucketCoverage;
  invariants: ViewDescriptionBucketCoverage;
}

export interface SnapshotInvariant {
  name: string;
  kind: "invariant" | "deadlock" | "temporal";
  outcome: "holds" | "broken" | "not_checked";
  description?: string;
  descriptionSource?: DescriptionSource;
  counterexample?: CounterexampleTrace;
}

export interface SnapshotGroup {
  id: string;
  label: string;
  tone: PhaseTone;
}

export interface SelfLoopAction {
  action: string;
  label: string;
  transitionCount: number;
  description?: string;
}

export interface QuotientNode {
  id: string;
  label: string;
  groupId?: string;
  description?: string;
  descriptionSource?: DescriptionSource;
  isInitial: boolean;
  isTerminal: boolean;
  concreteStateCount: number;
  selfLoopActions: SelfLoopAction[];
  invariantStatus: InvariantBucketStatus;
  brokenInvariantNames: string[];
  brokenConcreteStateCount: number;
}

export interface QuotientEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  description?: string;
  actions: string[];
  actionDescriptions?: Record<string, string>;
  transitionCount: number;
  onCounterexampleOf: string[];
}

export interface FlowModelSnapshot {
  schemaVersion: 1;
  modelId: string;
  title: string;
  engine: "tla-ts" | "tlc";
  sourceKind: ModelSourceKind;
  stats: {
    distinctStates: number;
    totalTransitions: number;
    initialStates: number;
    maxDepth: number;
    durationMs: number;
    truncated: boolean;
    capReason?: "state_limit" | "timeout";
  };
  projection: {
    mode: ProjectionMode;
    availableVariables: string[];
    activeVariables: string[];
  };
  invariants: SnapshotInvariant[];
  groups: SnapshotGroup[];
  quotientNodes: QuotientNode[];
  quotientEdges: QuotientEdge[];
  descriptionCoverage?: ViewDescriptionCoverage;
}

export type ModelFileRole = "entry" | "config" | "view" | "machine";

export interface ModelFileEntry {
  path: string;
  role: ModelFileRole;
  editable: boolean;
}

export interface DiscoveredModel {
  id: string;
  title: string;
  sourceKind: ModelSourceKind;
  entryPath: string;
  cfgPath?: string;
  viewPath?: string;
  files: ModelFileEntry[];
}

export interface ModelsResponse {
  models: DiscoveredModel[];
}

export interface CheckLimits {
  maxStates?: number;
  timeoutMs?: number;
}

export interface ProjectionRequest {
  mode?: ProjectionMode;
  variables?: string[];
}

export interface CheckRequest {
  modelId?: string;
  sourceKind?: ModelSourceKind;
  entryPath?: string;
  files?: Record<string, string>;
  viewSource?: string | null;
  projection?: ProjectionRequest;
  limits?: CheckLimits;
  supersede?: boolean;
}

export interface CheckDiagnostic {
  severity: "error" | "warning" | "info";
  message: string;
  file?: string;
  line?: number;
  column?: number;
}

export interface CheckResponse {
  snapshot: FlowModelSnapshot;
  compiledTla?: string;
  diagnostics: CheckDiagnostic[];
}

export interface CheckCancelledResponse {
  cancelled: true;
  error: string;
}

export interface FileReadResponse {
  path: string;
  content: string;
  mtimeMs: number;
}

export interface FileWriteRequest {
  path: string;
  content: string;
  expectedMtimeMs?: number | null;
  force?: boolean;
  create?: boolean;
}

export interface FileWriteResponse {
  path: string;
  mtimeMs: number;
}

export interface FileConflictResponse {
  error: string;
  path: string;
  diskContent: string;
  diskMtimeMs: number;
}

export interface ConcreteStateItem {
  id: string;
  isInitial: boolean;
  vars: Record<string, unknown>;
  brokenInvariants: string[];
}

export * from "./architect.ts";
export * from "./simulation.ts";

export interface BucketStatesResponse {
  modelId: string;
  bucketId: string;
  total: number;
  offset: number;
  limit: number;
  states: ConcreteStateItem[];
}
