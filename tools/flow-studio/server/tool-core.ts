import path from "node:path";
import type {
  ContractClaim,
  DraftVacuityAuditResponse,
  FlowBrief,
  FlowBriefPatch,
  ProposeSaveResponse,
  VacuityAuditLayerResult,
} from "../shared/architect.ts";
import type {
  CheckDiagnostic,
  CheckLimits,
  DiscoveredModel,
  FileReadResponse,
  FlowModelSnapshot,
  ModelHealthReport,
  ModelSourceKind,
  PlayableTrace,
  PlayableTraceStep,
  PlayInitialStatesResponse,
  PlayStepResponse,
  TddKitTier,
  WitnessResponse,
} from "../shared/snapshot.ts";
import { discoverModels } from "./discovery.ts";
import { readAllowedFile, resolveAllowedRepoFile } from "./files.ts";
import { explainDisabledActions, extractModelGuards } from "./guard-extractor.ts";
import { runMutantAudit } from "./mutant-audit.ts";
import { evaluateStatePreview } from "./preview-evaluator.ts";
import { computeModelHealthReport } from "./scenarios-health.ts";
import type { StateStore, StoredJobContext } from "./state-store.ts";
import { generateTddKit } from "./tdd-kit.ts";
import { enrichTraceWithView, extractViewActors } from "./view-sandbox.ts";
import type { WorkerCheckJob, WorkerHost } from "./worker-host.ts";

export const FLOW_STUDIO_MCP_TOOL_NAMES = [
  "list_models",
  "read_model",
  "update_flow_brief",
  "check_draft",
  "audit_draft_vacuity",
  "simulate_trace",
  "propose_save_and_tdd_kit",
] as const;

export type FlowStudioMcpToolName = (typeof FLOW_STUDIO_MCP_TOOL_NAMES)[number];

export interface DraftCheckInput {
  modelId?: string;
  sourceKind?: ModelSourceKind;
  entryPath: string;
  files: Record<string, string>;
  viewSource?: string | null;
  limits?: CheckLimits;
  sessionId?: string;
}

export interface DraftCheckOutput {
  modelId: string;
  snapshot: FlowModelSnapshot;
  compiledTla?: string;
  diagnostics: CheckDiagnostic[];
  health: ModelHealthReport | null;
}

export interface SimulateTraceInput {
  modelId: string;
  mode: "initial" | "step" | "witness" | "walk";
  stateId?: string;
  actions?: string[];
  targetBucketId?: string;
  targetStateId?: string;
  targetAction?: string;
}

export type SimulateTraceOutput =
  | { mode: "initial"; data: PlayInitialStatesResponse }
  | { mode: "step"; data: PlayStepResponse }
  | { mode: "witness"; data: WitnessResponse }
  | { mode: "walk"; found: boolean; reason?: string; trace?: PlayableTrace };

export interface ProposeSaveInput {
  modelId: string;
  tier?: TddKitTier;
  targetDir?: string;
  baseName?: string;
  includePropertyAdapter?: boolean;
  draftFiles?: Record<string, string>;
  sourceKind?: ModelSourceKind;
  entryPath?: string;
  viewSource?: string | null;
}

export interface ToolCoreCallbacks {
  onBriefUpdated?: (brief: FlowBrief) => void;
  onDraftChecked?: (draft: DraftCheckOutput) => void;
  onVacuityAudited?: (audit: DraftVacuityAuditResponse) => void;
  onProposalReady?: (proposal: ProposeSaveResponse) => void;
}

export interface FlowStudioToolCoreOptions {
  repoRoot: string;
  workerHost: WorkerHost;
  stateStore: StateStore;
  callbacks?: ToolCoreCallbacks;
}

const MAX_BRIEFS = 50;
const DRAFT_MAX_STATES = 10_000;
const DRAFT_TIMEOUT_MS = 10_000;
const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function clampDraftLimits(limits?: CheckLimits): CheckLimits {
  const maxStates =
    typeof limits?.maxStates === "number" && Number.isFinite(limits.maxStates)
      ? Math.max(1, Math.min(DRAFT_MAX_STATES, Math.floor(limits.maxStates)))
      : DRAFT_MAX_STATES;
  const timeoutMs =
    typeof limits?.timeoutMs === "number" && Number.isFinite(limits.timeoutMs)
      ? Math.max(20, Math.min(DRAFT_TIMEOUT_MS, Math.floor(limits.timeoutMs)))
      : DRAFT_TIMEOUT_MS;
  return { maxStates, timeoutMs };
}

function createEmptyBrief(sessionId: string): FlowBrief {
  return {
    sessionId,
    title: "Untitled Flow",
    tier: "A",
    actors: [],
    states: [],
    triggers: [],
    failureModes: [],
    invariants: [],
    mustReachJourneys: [],
    openQuestions: [],
    notes: "",
    updatedAt: Date.now(),
  };
}

function normalizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function humanizeIdentifier(name: string): string {
  const spaced = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!spaced) {
    return name;
  }
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

function buildContractClaims(
  snapshot: FlowModelSnapshot,
  jobContext?: StoredJobContext,
): ContractClaim[] {
  const claims: ContractClaim[] = [];
  for (const inv of snapshot.invariants) {
    const statusText =
      inv.outcome === "holds"
        ? "holds across all explored states."
        : inv.outcome === "broken"
          ? "is currently violated by a reachable counterexample."
          : "was not exhaustively verified due to exploration bounds.";
    claims.push({
      name: inv.name,
      kind: "invariant",
      claim: `${humanizeIdentifier(inv.name)} ${statusText}`,
    });
  }

  if (jobContext) {
    try {
      const guards = extractModelGuards({
        sourceKind: jobContext.sourceKind,
        entryPath: jobContext.entryPath,
        entrySource: jobContext.entrySource,
        configSource: jobContext.configSource,
      });
      for (const action of guards.actions.slice(0, 12)) {
        if (action.guards.length === 0) {
          continue;
        }
        const expression = action.guards.map((g) => g.expression).join(" && ");
        claims.push({
          name: action.action,
          kind: "guard",
          claim: `${humanizeIdentifier(action.action)} is enabled only when its guard holds.`,
          expression,
        });
      }
    } catch {
      // Best-effort guard extraction for contract card
    }
  }

  return claims;
}

function resolveDraftJob(input: DraftCheckInput): WorkerCheckJob {
  const entryPath = input.entryPath.trim();
  if (!entryPath) {
    throw new Error("`entryPath` must be a non-empty repo-relative path.");
  }
  const sourceKind: ModelSourceKind =
    input.sourceKind ?? (entryPath.endsWith(".tla.ts") ? "tla-ts" : "tla");

  const safeFiles: Record<string, string> = Object.create(null);
  for (const [k, v] of Object.entries(input.files ?? {})) {
    if (PROHIBITED_KEYS.has(k) || typeof v !== "string") {
      throw new Error(`Invalid draft file entry: ${k}`);
    }
    safeFiles[k] = v;
  }

  const entrySource = safeFiles[entryPath];
  if (entrySource === undefined) {
    throw new Error(`Draft \`files\` must include entryPath "${entryPath}".`);
  }

  const extraFiles: Record<string, string> = Object.create(null);
  let configSource: string | undefined;
  let viewSource: string | null | undefined = input.viewSource;
  let viewPath: string | undefined;

  for (const [relPath, content] of Object.entries(safeFiles)) {
    if (relPath === entryPath) {
      continue;
    }
    if (sourceKind === "tla" && relPath.endsWith(".cfg")) {
      configSource = content;
    } else if (relPath.endsWith(".view.mjs")) {
      if (viewSource === undefined) {
        viewSource = content;
        viewPath = relPath;
      }
    } else {
      extraFiles[relPath] = content;
    }
  }

  const modelId = input.modelId?.trim() || entryPath;
  const title = path.posix.basename(entryPath).replace(/(\.tla\.ts|\.tla)$/, "");

  return {
    modelId,
    title,
    sourceKind,
    entryPath,
    entrySource,
    configSource,
    extraFiles,
    viewPath,
    viewSource: viewSource === null ? null : viewSource,
    limits: clampDraftLimits(input.limits),
  };
}

export function createFlowStudioToolCore(options: FlowStudioToolCoreOptions) {
  const { repoRoot, workerHost, stateStore, callbacks } = options;
  const briefs = new Map<string, FlowBrief>();

  const touchBrief = (sessionId: string, brief: FlowBrief): void => {
    if (briefs.has(sessionId)) {
      briefs.delete(sessionId);
    }
    briefs.set(sessionId, brief);
    while (briefs.size > MAX_BRIEFS) {
      const oldest = briefs.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      briefs.delete(oldest);
    }
  };

  async function listModels(): Promise<{ models: DiscoveredModel[] }> {
    const models = await discoverModels(repoRoot);
    return { models };
  }

  async function readModel(input: { path: string }): Promise<FileReadResponse> {
    return readAllowedFile(repoRoot, input.path);
  }

  function getFlowBrief(sessionId: string): FlowBrief {
    const existing = briefs.get(sessionId);
    if (existing) {
      return existing;
    }
    const created = createEmptyBrief(sessionId);
    touchBrief(sessionId, created);
    return created;
  }

  function updateFlowBrief(input: { sessionId: string; patch: FlowBriefPatch }): FlowBrief {
    const current = getFlowBrief(input.sessionId);
    const { patch } = input;
    const updated: FlowBrief = {
      sessionId: input.sessionId,
      title:
        typeof patch.title === "string" && patch.title.trim() ? patch.title.trim() : current.title,
      tier: patch.tier === "A" || patch.tier === "B" ? patch.tier : current.tier,
      actors: patch.actors !== undefined ? normalizeStringList(patch.actors) : current.actors,
      states: patch.states !== undefined ? normalizeStringList(patch.states) : current.states,
      triggers:
        patch.triggers !== undefined ? normalizeStringList(patch.triggers) : current.triggers,
      failureModes:
        patch.failureModes !== undefined
          ? normalizeStringList(patch.failureModes)
          : current.failureModes,
      invariants:
        patch.invariants !== undefined ? normalizeStringList(patch.invariants) : current.invariants,
      mustReachJourneys:
        patch.mustReachJourneys !== undefined
          ? normalizeStringList(patch.mustReachJourneys)
          : current.mustReachJourneys,
      openQuestions:
        patch.openQuestions !== undefined
          ? normalizeStringList(patch.openQuestions)
          : current.openQuestions,
      notes: typeof patch.notes === "string" ? patch.notes : current.notes,
      updatedAt: Date.now(),
    };
    touchBrief(input.sessionId, updated);
    callbacks?.onBriefUpdated?.(updated);
    return updated;
  }

  async function checkDraft(input: DraftCheckInput): Promise<DraftCheckOutput> {
    const job = resolveDraftJob(input);
    const { response, raw, bucketStates, graphIndex } = await workerHost.runCheckWithIndex(job, {
      cancelPrevious: false,
    });

    const jobContext: StoredJobContext = {
      sourceKind: job.sourceKind,
      entryPath: job.entryPath,
      entrySource: job.entrySource,
      configSource: job.configSource,
      extraFiles: job.extraFiles,
      viewPath: job.viewPath,
      viewSource: job.viewSource,
      compiledTla: response.compiledTla,
    };

    if (raw) {
      stateStore.set({
        modelId: response.snapshot.modelId,
        snapshot: response.snapshot,
        bucketStates,
        ...(graphIndex ? { graphIndex } : {}),
        jobContext,
      });
    }

    const health = graphIndex ? computeModelHealthReport(graphIndex, jobContext) : null;
    const output: DraftCheckOutput = {
      modelId: response.snapshot.modelId,
      snapshot: response.snapshot,
      ...(response.compiledTla !== undefined ? { compiledTla: response.compiledTla } : {}),
      diagnostics: response.diagnostics,
      health,
    };
    callbacks?.onDraftChecked?.(output);
    return output;
  }

  async function auditDraftVacuity(input: {
    modelId: string;
    draft?: DraftCheckInput;
  }): Promise<DraftVacuityAuditResponse> {
    let modelId = input.modelId;
    if (input.draft) {
      const checked = await checkDraft({ ...input.draft, modelId: input.draft.modelId ?? modelId });
      modelId = checked.modelId;
    }

    const entry = stateStore.get(modelId);
    if (!entry?.graphIndex || !entry.jobContext) {
      throw new Error(`No checked model indexed for "${modelId}". Run check_draft first.`);
    }

    const health = computeModelHealthReport(entry.graphIndex, entry.jobContext);
    const declaredInvariants = entry.snapshot.invariants
      .filter((inv) => inv.kind === "invariant")
      .map((inv) => inv.name);

    const mutantAudit = await runMutantAudit({
      modelId,
      title: entry.snapshot.title,
      jobContext: entry.jobContext,
      declaredInvariants,
      workerHost,
      maxStates: DRAFT_MAX_STATES,
      timeoutMs: 8_000,
    });

    const warnings: string[] = [];
    const errors: string[] = [];
    const layers: VacuityAuditLayerResult[] = [];

    // Layer 1: Dead actions (strictly generated === 0 / dead status; never distinct === 0 alone)
    const deadActions = health.actions.filter((a) => a.status === "dead");
    if (deadActions.length > 0) {
      const names = deadActions.map((a) => a.action);
      if (health.boundedIncomplete) {
        const msg = `Bounded run may miss actions: ${names.join(", ")}`;
        warnings.push(msg);
        layers.push({
          layer: "dead_actions",
          status: "warn",
          summary: `${deadActions.length} unreached action(s) in bounded run`,
          details: names,
        });
      } else {
        const msg = `Dead action(s) never fired: ${names.join(", ")}`;
        errors.push(msg);
        layers.push({
          layer: "dead_actions",
          status: "fail",
          summary: `${deadActions.length} dead action(s) (generated === 0)`,
          details: names,
        });
      }
    } else {
      layers.push({
        layer: "dead_actions",
        status: "pass",
        summary: `All ${health.actions.length} declared action(s) fired at least once`,
        details: [],
      });
    }

    // Layer 2: Non-stuttering transitions (from !== to)
    const stuttering = health.actions.filter((a) => a.status === "stuttering");
    const shadowed = health.actions.filter((a) => a.status === "bfs_shadowed");
    if (stuttering.length > 0 || shadowed.length > 0) {
      const details = [
        ...stuttering.map((a) => `${a.action} only stutters (${a.totalTransitions} self-loop(s))`),
        ...shadowed.map(
          (a) =>
            `${a.action} is BFS-shadowed (${a.nonStutteringTransitions} non-stuttering, distinct=0)`,
        ),
      ];
      warnings.push(...details);
      layers.push({
        layer: "non_stuttering",
        status: "warn",
        summary: `${stuttering.length} stuttering, ${shadowed.length} BFS-shadowed action(s)`,
        details,
      });
    } else {
      layers.push({
        layer: "non_stuttering",
        status: "pass",
        summary: "All active actions produce non-stuttering transitions",
        details: [],
      });
    }

    // Layer 3: Named positive scenarios
    const failedScenarios = health.scenarios.filter((s) => !s.passed);
    if (failedScenarios.length > 0) {
      const erroredScenarios = failedScenarios.filter((s) => s.status === "error");
      const details = failedScenarios.map((s) => `${s.name}: ${s.reason ?? "failed"}`);
      if (health.boundedIncomplete && erroredScenarios.length === 0) {
        warnings.push(...details);
        layers.push({
          layer: "positive_scenarios",
          status: "warn",
          summary: `${failedScenarios.length} scenario(s) unreached within truncated run`,
          details,
        });
      } else {
        errors.push(...details);
        layers.push({
          layer: "positive_scenarios",
          status: "fail",
          summary: `${failedScenarios.length} named positive scenario(s) failed`,
          details,
        });
      }
    } else if (!health.hasScenarios || health.scenarios.length === 0) {
      const msg = "No positive scenarios declared in sibling view module.";
      warnings.push(msg);
      layers.push({
        layer: "positive_scenarios",
        status: "warn",
        summary: "No positive scenarios declared",
        details: [msg],
      });
    } else {
      const cov = health.scenarioCoverage;
      const coverageSuffix =
        cov && cov.totalActions > 0
          ? ` (${cov.coveredActions.length}/${cov.totalActions} actions covered)`
          : "";
      if (cov && cov.totalActions > 0 && cov.uncoveredActions.length > 0) {
        warnings.push(
          `Scenario coverage: ${cov.uncoveredActions.length}/${cov.totalActions} action(s) not exercised by any passing scenario: ${cov.uncoveredActions.join(", ")}`,
        );
      }
      layers.push({
        layer: "positive_scenarios",
        status: "pass",
        summary: `All ${health.scenarios.length} positive scenario(s) passed${coverageSuffix}`,
        details: health.scenarios.map((s) => s.name),
      });
    }

    // Layer 4: Implication antecedent reachability
    const vacuousImplications = health.implicationCoverage.filter((item) => item.vacuouslyTrue);
    if (vacuousImplications.length > 0) {
      const details = vacuousImplications.map(
        (item) => `${item.invariantName}: antecedent "${item.antecedent}" never reached`,
      );
      warnings.push(...details);
      layers.push({
        layer: "implication_antecedents",
        status: "warn",
        summary: `${vacuousImplications.length} vacuous implication invariant(s)`,
        details,
      });
    } else {
      layers.push({
        layer: "implication_antecedents",
        status: "pass",
        summary:
          health.implicationCoverage.length > 0
            ? `All ${health.implicationCoverage.length} implication antecedent(s) reached`
            : "No unreached implication antecedents detected",
        details: [],
      });
    }

    // Layer 5: In-memory mutant kill checks
    const killedCount = mutantAudit.mutants.filter((m) => m.status === "killed").length;
    if (mutantAudit.survivingInvariants.length > 0) {
      const details = mutantAudit.survivingInvariants.map((w) => `${w.name}: ${w.warning}`);
      warnings.push(...details);
      layers.push({
        layer: "mutant_kills",
        status: "warn",
        summary: `${killedCount}/${mutantAudit.mutants.length} mutants killed; ${mutantAudit.survivingInvariants.length} invariant(s) survived all mutations`,
        details,
      });
    } else if (mutantAudit.mutants.length === 0) {
      const msg = "No synthetic mutants could be generated for this model.";
      warnings.push(msg);
      layers.push({
        layer: "mutant_kills",
        status: "warn",
        summary: "No mutants generated",
        details: [msg],
      });
    } else {
      layers.push({
        layer: "mutant_kills",
        status: "pass",
        summary: `${killedCount}/${mutantAudit.mutants.length} mutants killed by invariants`,
        details: mutantAudit.mutants.map((m) => `${m.description}: ${m.status}`),
      });
    }

    const result: DraftVacuityAuditResponse = {
      modelId,
      passed: errors.length === 0 && warnings.length === 0,
      boundedIncomplete: health.boundedIncomplete,
      warnings,
      errors,
      layers,
      health,
      mutantAudit,
    };
    callbacks?.onVacuityAudited?.(result);
    return result;
  }

  function simulateTrace(input: SimulateTraceInput): SimulateTraceOutput {
    const entry = stateStore.get(input.modelId);
    if (!entry?.graphIndex) {
      throw new Error(`No concrete graph indexed for model "${input.modelId}".`);
    }
    const { graphIndex, jobContext } = entry;

    if (input.mode === "initial") {
      return { mode: "initial", data: graphIndex.getInitialStates() };
    }

    if (input.mode === "step") {
      const targetStateId = input.stateId ?? graphIndex.initialStateIds[0];
      if (!targetStateId) {
        throw new Error(`No initial state available for model "${input.modelId}".`);
      }
      const detail = graphIndex.getStepDetail(targetStateId, undefined, jobContext?.viewSource);
      if (!detail) {
        throw new Error(`State "${targetStateId}" not found for model "${input.modelId}".`);
      }
      const disabledActions = jobContext
        ? explainDisabledActions({
            sourceKind: jobContext.sourceKind,
            entryPath: jobContext.entryPath,
            entrySource: jobContext.entrySource,
            configSource: jobContext.configSource,
            viewSource: jobContext.viewSource,
            vars: detail.vars,
            enabledActions: new Set(detail.enabledTransitions.map((t) => t.action)),
          })
        : [];
      const previewEval = evaluateStatePreview(detail.vars, jobContext?.viewSource);
      return {
        mode: "step",
        data: {
          ...detail,
          disabledActions,
          preview: previewEval.descriptor,
        },
      };
    }

    if (input.mode === "witness") {
      const witness = graphIndex.findShortestWitness({
        ...(input.stateId !== undefined ? { fromStateId: input.stateId } : {}),
        ...(input.targetBucketId !== undefined ? { targetBucketId: input.targetBucketId } : {}),
        ...(input.targetStateId !== undefined ? { targetStateId: input.targetStateId } : {}),
        ...(input.targetAction !== undefined ? { targetAction: input.targetAction } : {}),
      });
      if (witness.found && witness.trace && jobContext?.viewSource) {
        const actors = extractViewActors(jobContext.viewSource);
        const enriched = enrichTraceWithView(witness.trace, jobContext.viewSource);
        return {
          mode: "witness",
          data: {
            ...witness,
            trace: {
              ...enriched.trace,
              ...(actors.length > 0 ? { actors } : {}),
            },
          },
        };
      }
      return { mode: "witness", data: witness };
    }

    // mode === "walk": step through an explicit action/signature sequence
    const actionSeq = input.actions ?? [];
    const startId = input.stateId ?? graphIndex.initialStateIds[0];
    if (!startId) {
      return {
        mode: "walk",
        found: false,
        reason: "No initial state indexed for this model.",
      };
    }
    const startState = graphIndex.statesById.get(startId);
    if (!startState) {
      return {
        mode: "walk",
        found: false,
        reason: `Start state "${startId}" not found.`,
      };
    }

    const steps: PlayableTraceStep[] = [
      {
        stepIndex: 0,
        action: startState.isInitial ? "Init" : "Start",
        signature: startState.isInitial ? "Init" : "Start",
        label: startState.isInitial ? "Initial state" : "Start state",
        quotientNodeId: startState.bucketId,
        concreteStateId: startState.id,
        vars: startState.vars,
        changedVars: [],
      },
    ];

    let currentId = startId;
    for (let i = 0; i < actionSeq.length; i += 1) {
      const wanted = actionSeq[i];
      const outgoing = graphIndex.outgoingByStateId.get(currentId) ?? [];
      const match = outgoing.find((tr) => tr.signature === wanted || tr.action === wanted);
      if (!match) {
        return {
          mode: "walk",
          found: false,
          reason: `Step ${i + 1}: action "${wanted}" is not enabled from state "${currentId}".`,
          trace: enrichTraceWithView(
            { id: `walk:${input.modelId}`, title: "Partial walk", tone: "interactive", steps },
            jobContext?.viewSource,
          ).trace,
        };
      }
      const nextState = graphIndex.statesById.get(match.to);
      if (!nextState) {
        break;
      }
      steps.push({
        stepIndex: steps.length,
        action: match.action,
        signature: match.signature,
        label: match.label,
        quotientNodeId: nextState.bucketId,
        concreteStateId: nextState.id,
        vars: nextState.vars,
        changedVars: match.changedVars,
      });
      currentId = nextState.id;
    }

    const { trace } = enrichTraceWithView(
      { id: `walk:${input.modelId}`, title: "Simulated walk", tone: "interactive", steps },
      jobContext?.viewSource,
    );
    return { mode: "walk", found: true, trace };
  }

  async function proposeSaveAndTddKit(input: ProposeSaveInput): Promise<ProposeSaveResponse> {
    let modelId = input.modelId;
    if (input.draftFiles && input.entryPath) {
      const checked = await checkDraft({
        modelId,
        sourceKind: input.sourceKind,
        entryPath: input.entryPath,
        files: input.draftFiles,
        viewSource: input.viewSource,
      });
      modelId = checked.modelId;
    }

    const entry = stateStore.get(modelId);
    if (!entry?.graphIndex) {
      throw new Error(`No checked model indexed for "${modelId}". Run check_draft first.`);
    }

    const kit = await generateTddKit({
      repoRoot,
      modelId,
      snapshot: entry.snapshot,
      graphIndex: entry.graphIndex,
      jobContext: entry.jobContext,
      ...(entry.lastTlcCrossCheck ? { tlcCrossCheck: entry.lastTlcCrossCheck } : {}),
      request: {
        ...(input.tier ? { tier: input.tier } : {}),
        ...(input.targetDir ? { targetDir: input.targetDir } : {}),
        ...(input.baseName ? { baseName: input.baseName } : {}),
        ...(input.includePropertyAdapter !== undefined
          ? { includePropertyAdapter: input.includePropertyAdapter }
          : {}),
      },
    });

    const warnings: string[] = [];
    for (const file of kit.files) {
      if (file.writable) {
        try {
          await resolveAllowedRepoFile(repoRoot, file.path);
        } catch (err) {
          warnings.push(
            `Allowlist rejected "${file.path}": ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    const proposal: ProposeSaveResponse = {
      modelId,
      tier: kit.tier,
      files: kit.files,
      contracts: buildContractClaims(entry.snapshot, entry.jobContext),
      handoffMarkdown: kit.handoffMarkdown,
      coveringTraces: kit.coveringTraces,
      warnings,
    };
    callbacks?.onProposalReady?.(proposal);
    return proposal;
  }

  return {
    listModels,
    readModel,
    getFlowBrief,
    updateFlowBrief,
    checkDraft,
    auditDraftVacuity,
    simulateTrace,
    proposeSaveAndTddKit,
  };
}

export type FlowStudioToolCore = ReturnType<typeof createFlowStudioToolCore>;
