import type {
  ModelHealthReport,
  MutantAuditResult,
  TddKitCoveringTraceSummary,
  TddKitFileProposal,
  TddKitTier,
} from "./simulation.ts";
import type { CheckDiagnostic, FlowModelSnapshot } from "./snapshot.ts";

export interface FlowBrief {
  sessionId: string;
  title: string;
  tier: TddKitTier;
  actors: string[];
  states: string[];
  triggers: string[];
  failureModes: string[];
  invariants: string[];
  mustReachJourneys: string[];
  openQuestions: string[];
  notes: string;
  updatedAt: number;
}

export type FlowBriefPatch = Partial<Omit<FlowBrief, "sessionId" | "updatedAt">>;

export interface ContractClaim {
  name: string;
  kind: "invariant" | "guard";
  claim: string;
  expression?: string;
}

export type VacuityAuditLayer =
  | "dead_actions"
  | "non_stuttering"
  | "positive_scenarios"
  | "implication_antecedents"
  | "mutant_kills";

export interface VacuityAuditLayerResult {
  layer: VacuityAuditLayer;
  status: "pass" | "warn" | "fail";
  summary: string;
  details: string[];
}

export interface DraftVacuityAuditResponse {
  modelId: string;
  passed: boolean;
  boundedIncomplete: boolean;
  warnings: string[];
  errors: string[];
  layers: VacuityAuditLayerResult[];
  health: ModelHealthReport;
  mutantAudit: MutantAuditResult;
}

export interface ProposeSaveResponse {
  modelId: string;
  tier: TddKitTier;
  files: TddKitFileProposal[];
  contracts: ContractClaim[];
  handoffMarkdown: string;
  coveringTraces: TddKitCoveringTraceSummary[];
  warnings: string[];
}

export interface AcpProviderInfo {
  id: string;
  label: string;
  command: string;
  args: string[];
  available: boolean;
  source: "auto" | "env";
  reason?: string;
}

export interface AcpProvidersResponse {
  providers: AcpProviderInfo[];
  defaultProviderId: string | null;
  hasAvailableProvider: boolean;
  setupHint: string;
}

export interface ArchitectToolEvent {
  toolName: string;
  status: "running" | "approved" | "denied" | "completed" | "error";
  detail?: string;
}

export interface ArchitectPermissionEvent {
  toolName: string;
  allowed: boolean;
  reason: string;
}

export interface ArchitectMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  thoughts?: string[];
  toolEvents?: ArchitectToolEvent[];
  permissions?: ArchitectPermissionEvent[];
  createdAt: number;
}

export interface ArchitectDraftCheckResult {
  modelId: string;
  snapshot: FlowModelSnapshot;
  diagnostics: CheckDiagnostic[];
  compiledTla?: string;
  health?: ModelHealthReport;
}

export interface ArchitectSessionState {
  sessionId: string;
  providerId: string;
  tier: TddKitTier;
  brief: FlowBrief;
  messages: ArchitectMessage[];
  lastDraftCheck?: ArchitectDraftCheckResult;
  lastAudit?: DraftVacuityAuditResponse;
  lastProposal?: ProposeSaveResponse;
  activeTurn: boolean;
  activeTurnStartEventIndex?: number;
  eventOffset?: number;
  eventCount?: number;
  updatedAt?: number;
}

export interface ArchitectSessionSummary {
  sessionId: string;
  providerId: string;
  tier: TddKitTier;
  brief: { title: string };
  activeTurn: boolean;
  hasDraft: boolean;
  hasProposal: boolean;
  updatedAt: number;
}

export interface ArchitectSessionsResponse {
  sessions: ArchitectSessionSummary[];
}

export type ArchitectStreamEvent =
  | { type: "thought"; text: string }
  | { type: "text"; text: string }
  | { type: "tool_call"; toolName: string; status: ArchitectToolEvent["status"]; detail?: string }
  | { type: "permission"; toolName: string; allowed: boolean; reason: string }
  | { type: "brief_updated"; brief: FlowBrief }
  | { type: "draft_checked"; draft: ArchitectDraftCheckResult }
  | { type: "vacuity_audited"; audit: DraftVacuityAuditResponse }
  | { type: "proposal_ready"; proposal: ProposeSaveResponse }
  | { type: "done"; messageId: string; stopReason?: string }
  | { type: "error"; message: string };
