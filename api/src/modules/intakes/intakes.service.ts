import type { Logger } from "pino";
import type {
  IntakeGenerationStatus,
  IntakeMessageRecord,
  IntakeRecord,
  IntakeRepository,
  IntakeStatus,
  StartPathTransactionResult,
} from "./intakes.repository";
import type { AiQuotaReservation, AiQuotaService } from "@/core/ai-quota";
import type { ActiveIntakeGeneration, IntakeGenerationRegistry } from "@/core/intake-generation-registry";
import type {
  AiPort,
  DraftPath,
  IntakeBrief,
  IntakeBriefPatch,
  IntakeConversationMessage,
  RawDraftPath,
  ResourceDossier,
  StructurePreference,
  TriggerGenerationToolResult,
} from "@/core/ports/ai.port";
import type { UrlReachabilityPort } from "@/core/ports/url-reachability.port";
import {
  AppError,
  ConflictError,
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
  ValidationError,
} from "@/core/errors";
import { createIntakeGenerationRegistry } from "@/core/intake-generation-registry";
import { validateDraftPathTopology } from "@/core/path-graph";
import { createSeededIntakeBrief, DraftPathSchema, mergeIntakeBrief } from "@/core/ports/ai.port";
import { isSafeHttpsUrl } from "@/core/ports/url-reachability.port";
import { wrapUntrustedInput } from "@/infra/ai/prompts/shared";

export const DEFAULT_PER_ATTEMPT_TIMEOUT_MS = 180_000;
export const DEFAULT_STALE_GENERATION_MS = 600_000;
export const MAX_GENERATION_ATTEMPTS = 3;
export const MAX_CONCURRENT_GENERATIONS_PER_LEARNER = 2;
const MAX_DROPPED_URL_RATIO = 0.4;
const STALE_GENERATION_ERROR_MESSAGE = "Draft Path generation timed out or was interrupted. Please retry.";

export interface IntakeServiceDeps {
  intakeRepository: IntakeRepository;
  ai: AiPort;
  urlReachability: UrlReachabilityPort;
  aiQuota: AiQuotaService;
  generationRegistry?: IntakeGenerationRegistry;
  perAttemptTimeoutMs?: number;
  staleGenerationMs?: number;
  now?: () => Date;
  logger?: Pick<Logger, "warn" | "error" | "info">;
}

export interface IntakeMessageView {
  id: string;
  role: "user" | "assistant";
  content: string;
  orderIndex: number;
  createdAt: string;
}

export interface IntakeView {
  id: string;
  topic: string;
  status: IntakeStatus;
  brief: IntakeBrief | null;
  draftPath: DraftPath | null;
  generationStatus: IntakeGenerationStatus;
  generationAttempts: number;
  generationError: string | null;
  generationStartedAt: string | null;
  messages: IntakeMessageView[];
  createdAt: string;
  updatedAt: string;
}

export interface IntakeSummaryView {
  id: string;
  topic: string;
  status: IntakeStatus;
  messageCount: number;
  hasDraftPath: boolean;
  draftPathTitle: string | null;
  generationStatus: IntakeGenerationStatus;
  generationAttempts: number;
  generationError: string | null;
  generationStartedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntakeListView {
  intakes: IntakeSummaryView[];
}

export interface UrlVerificationSummary {
  checked: number;
  kept: number;
  dropped: number;
}

function serializeMessage(msg: IntakeMessageRecord): IntakeMessageView {
  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    orderIndex: msg.orderIndex,
    createdAt: msg.createdAt.toISOString(),
  };
}

export function serializeIntake(record: IntakeRecord): IntakeView {
  return {
    id: record.id,
    topic: record.topic,
    status: record.status,
    brief: record.brief,
    draftPath: record.draftPath,
    generationStatus: record.generationStatus,
    generationAttempts: record.generationAttempts,
    generationError: record.generationError,
    generationStartedAt: record.generationStartedAt ? record.generationStartedAt.toISOString() : null,
    messages: record.messages.map(serializeMessage),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function serializeIntakeSummary(record: IntakeRecord): IntakeSummaryView {
  return {
    id: record.id,
    topic: record.topic,
    status: record.status,
    messageCount: record.messages.length,
    hasDraftPath: record.draftPath !== null,
    draftPathTitle: record.draftPath?.title ?? null,
    generationStatus: record.generationStatus,
    generationAttempts: record.generationAttempts,
    generationError: record.generationError,
    generationStartedAt: record.generationStartedAt ? record.generationStartedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export interface CreateIntakeOptions {
  topic?: string;
  experience?: string;
  pace?: string;
  focus?: string;
}

type DroppedUrlReason = "root-domain homepage" | "unreachable" | "invalid-url";

interface DroppedResourceEntry {
  url: string;
  reason: DroppedUrlReason;
}

interface StepVerificationReport {
  stepTitle: string;
  completionMode: "quiz" | "manual";
  keptCount: number;
  droppedEntries: DroppedResourceEntry[];
}

interface VerifiedDraftCandidate {
  draftPath: DraftPath;
  verificationSummary: UrlVerificationSummary;
  stepReports: StepVerificationReport[];
  zeroResourceStepCount: number;
  zeroResourceManualStepCount: number;
  keptRatio: number;
  droppedRatio: number;
}

function isBareRootHomepageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return (parsed.pathname === "" || parsed.pathname === "/") && parsed.search === "";
  }
  catch {
    return false;
  }
}

function isLabResourceKind(kind: string): boolean {
  return kind.trim().toLowerCase() === "lab";
}

function classifyPrecheckDropReason(url: string, kind: string): DroppedUrlReason | null {
  if (!isSafeHttpsUrl(url)) {
    return "invalid-url";
  }
  if (!isLabResourceKind(kind) && isBareRootHomepageUrl(url)) {
    return "root-domain homepage";
  }
  return null;
}

async function verifyAndValidateDraftPath(
  rawDraft: RawDraftPath,
  urlReachability: UrlReachabilityPort,
  signal?: AbortSignal,
): Promise<VerifiedDraftCandidate> {
  const urlsToProbe: string[] = [];
  for (const ch of rawDraft.chapters) {
    for (const step of ch.steps) {
      for (const res of step.resources) {
        if (classifyPrecheckDropReason(res.url, res.kind) === null) {
          urlsToProbe.push(res.url);
        }
      }
    }
  }

  const checkedMap = await urlReachability.checkUrls(urlsToProbe, { signal });
  let checked = 0;
  let kept = 0;
  let dropped = 0;
  const stepReports: StepVerificationReport[] = [];

  const filteredCandidate = {
    title: rawDraft.title,
    description: rawDraft.description,
    chapters: rawDraft.chapters.map(ch => ({
      key: ch.key,
      title: ch.title,
      description: ch.description,
      prerequisiteKeys: Array.from(new Set(ch.prerequisiteKeys)),
      steps: ch.steps.map((step) => {
        const droppedEntries: DroppedResourceEntry[] = [];
        const verifiedResources = step.resources.flatMap((res) => {
          checked += 1;

          const precheckReason = classifyPrecheckDropReason(res.url, res.kind);
          if (precheckReason) {
            dropped += 1;
            droppedEntries.push({ url: res.url, reason: precheckReason });
            return [];
          }

          const result = checkedMap.get(res.url);
          if (!result?.reachable) {
            dropped += 1;
            const reason: DroppedUrlReason = result?.reason === "invalid_or_non_https_url"
              ? "invalid-url"
              : "unreachable";
            droppedEntries.push({ url: res.url, reason });
            return [];
          }

          if (!isLabResourceKind(res.kind) && result.finalUrl && isBareRootHomepageUrl(result.finalUrl)) {
            dropped += 1;
            droppedEntries.push({ url: res.url, reason: "root-domain homepage" });
            return [];
          }

          kept += 1;
          const safeOgImageUrl = result.ogImageUrl && isSafeHttpsUrl(result.ogImageUrl)
            ? result.ogImageUrl
            : null;
          return [{
            ...res,
            ogImageUrl: safeOgImageUrl,
          }];
        }).slice(0, 8);

        stepReports.push({
          stepTitle: step.title,
          completionMode: step.completionMode,
          keptCount: verifiedResources.length,
          droppedEntries,
        });

        return {
          title: step.title,
          studyBriefMarkdown: step.studyBriefMarkdown,
          xp: step.xp,
          completionMode: step.completionMode,
          resources: verifiedResources,
        };
      }),
    })),
  };

  const validated = DraftPathSchema.safeParse(filteredCandidate);
  if (!validated.success) {
    throw new ServiceUnavailableError("Generated Draft Path failed validation. Please try again.", {
      code: "DRAFT_PATH_INVALID",
      details: validated.error.issues,
    });
  }

  const topology = validateDraftPathTopology(validated.data.chapters);
  if (!topology.ok) {
    throw new ServiceUnavailableError(
      `Generated Draft Path has invalid Chapter prerequisites (${topology.issue.message}). Please try again.`,
      {
        code: "DRAFT_PATH_TOPOLOGY_INVALID",
        details: topology.issue,
      },
    );
  }

  const zeroResourceStepCount = stepReports.filter(r => r.keptCount === 0).length;
  const zeroResourceManualStepCount = stepReports.filter(
    r => r.completionMode === "manual" && r.keptCount === 0,
  ).length;
  const keptRatio = checked > 0 ? kept / checked : 0;
  const droppedRatio = checked > 0 ? dropped / checked : 0;

  return {
    draftPath: validated.data,
    verificationSummary: { checked, kept, dropped },
    stepReports,
    zeroResourceStepCount,
    zeroResourceManualStepCount,
    keptRatio,
    droppedRatio,
  };
}

function hasVerificationQualityFailure(candidate: VerifiedDraftCandidate): boolean {
  return (
    candidate.zeroResourceManualStepCount > 0
    || candidate.verificationSummary.kept === 0
    || candidate.droppedRatio > MAX_DROPPED_URL_RATIO
  );
}

function isBetterDraftCandidate(
  next: VerifiedDraftCandidate,
  currentBest: VerifiedDraftCandidate | null,
): boolean {
  if (!currentBest) {
    return true;
  }
  const nextHasKept = next.verificationSummary.kept > 0;
  const currentHasKept = currentBest.verificationSummary.kept > 0;
  if (nextHasKept !== currentHasKept) {
    return nextHasKept;
  }
  if (next.zeroResourceManualStepCount !== currentBest.zeroResourceManualStepCount) {
    return next.zeroResourceManualStepCount < currentBest.zeroResourceManualStepCount;
  }
  if (next.keptRatio !== currentBest.keptRatio) {
    return next.keptRatio > currentBest.keptRatio;
  }
  return next.verificationSummary.kept >= currentBest.verificationSummary.kept;
}

function buildVerificationRetryFeedback(candidate: VerifiedDraftCandidate): string {
  const issues: string[] = [];

  if (candidate.verificationSummary.kept === 0) {
    issues.push(
      "The Draft Path has 0 surviving Resources across all Steps. Provide reachable, deep-linked https:// Resources grounded in real labs, sandboxes, or docs.",
    );
  }

  if (candidate.verificationSummary.checked > 0 && candidate.droppedRatio > MAX_DROPPED_URL_RATIO) {
    const pct = Math.round(candidate.droppedRatio * 100);
    issues.push(
      `${candidate.verificationSummary.dropped} of ${candidate.verificationSummary.checked} Resource URLs were rejected (${pct}% dropped).`,
    );
  }

  for (const report of candidate.stepReports) {
    const needsStepFeedback
      = report.droppedEntries.length > 0
        || (report.keptCount === 0
          && (report.completionMode === "manual" || candidate.verificationSummary.kept === 0));
    if (needsStepFeedback) {
      const wrappedStepTitle = wrapUntrustedInput("step_title", report.stepTitle);
      if (report.droppedEntries.length > 0) {
        const droppedDesc = report.droppedEntries
          .map(entry => `${wrapUntrustedInput("rejected_url", entry.url)} (${entry.reason})`)
          .join(", ");
        issues.push(
          `Step ${wrappedStepTitle} (${report.keptCount} valid Resources left): dropped ${droppedDesc}.`,
        );
      }
      else {
        issues.push(
          `Step ${wrappedStepTitle} (${report.completionMode}) has 0 valid Resources. Provide at least 1 verifiable deep-linked HTTPS Resource.`,
        );
      }
    }
  }

  issues.push(
    "Replace every rejected or missing Resource with a reachable, deep-linked https:// URL (never use bare root-domain homepages except single-page interactive \"lab\" tools), and keep studyBriefMarkdown tied directly to the surviving Resources.",
  );

  return issues.join("\n");
}

function buildSchemaValidationRetryFeedback(err: unknown): string {
  if (err instanceof AppError && err.code === "DRAFT_PATH_TOPOLOGY_INVALID") {
    const issueMsg = err.details && typeof err.details === "object" && "message" in err.details
      ? String((err.details as { message: unknown }).message)
      : err.message;
    const wrappedIssue = wrapUntrustedInput("topology_error", issueMsg);
    return [
      `Prior Draft Path output failed Chapter Prerequisite graph validation: ${wrappedIssue}.`,
      "Fix the Chapter prerequisite DAG so every Chapter has a unique kebab-case `key`, all `prerequisiteKeys` reference valid earlier Chapter keys, there are no self-loops or cycles, and at least 1 root Chapter has `prerequisiteKeys: []`. Keep using ONLY URLs from the Step 1 Resource dossier.",
    ].join("\n");
  }

  if (err instanceof AppError && err.code === "DRAFT_PATH_INVALID" && Array.isArray(err.details)) {
    const issueLines = err.details
      .slice(0, 6)
      .map((issue) => {
        if (issue && typeof issue === "object") {
          const path = Array.isArray((issue as { path?: unknown }).path)
            ? (issue as { path: unknown[] }).path.join(".")
            : "";
          const msg = (issue as { message?: unknown }).message;
          const wrappedMsg = wrapUntrustedInput("validation_error", String(msg));
          return path ? `- ${wrapUntrustedInput("validation_path", path)}: ${wrappedMsg}` : `- ${wrappedMsg}`;
        }
        return `- ${wrapUntrustedInput("validation_error", String(issue))}`;
      });

    return [
      "Prior Draft Path output failed schema validation after Resource verification:",
      ...issueLines,
      "Fix every schema issue (valid unique kebab-case keys, valid prerequisiteKeys, title, description, 2-8 Chapters, 1-20 Steps per Chapter, studyBriefMarkdown >= 10 chars, XP 25-250, valid https:// URLs strictly from the Step 1 Resource dossier).",
    ].join("\n");
  }

  const causeMsg = err instanceof Error && err.cause instanceof Error
    ? ` (${wrapUntrustedInput("validation_cause", err.cause.message)})`
    : "";
  const message = wrapUntrustedInput("validation_error", err instanceof Error ? err.message : "Invalid Draft Path schema");
  return `Prior Draft Path output failed structured schema validation: ${message}${causeMsg}. Return a valid Draft Path matching the schema strictly and using ONLY URLs from the Step 1 Resource dossier.`;
}

function extractHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") {
    return undefined;
  }
  const candidate = err as { status?: unknown; statusCode?: unknown };
  if (typeof candidate.status === "number") {
    return candidate.status;
  }
  if (typeof candidate.statusCode === "number") {
    return candidate.statusCode;
  }
  return undefined;
}

function isRetryableGenerationError(err: unknown, externalSignal: AbortSignal): boolean {
  if (externalSignal.aborted) {
    return false;
  }
  if (err instanceof AppError) {
    if (err.code === "AI_NOT_CONFIGURED") {
      return false;
    }
    if (
      err.code === "AI_INVALID_OUTPUT"
      || err.code === "DRAFT_PATH_INVALID"
      || err.code === "DRAFT_PATH_TOPOLOGY_INVALID"
    ) {
      return true;
    }
    return err.status === 408 || err.status === 429 || err.status >= 500;
  }
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return true;
  }
  const status = extractHttpStatus(err);
  if (status !== undefined) {
    return status === 408 || status === 429 || status >= 500;
  }
  return true;
}

function formatGenerationFailureMessage(err: unknown): string {
  if (err instanceof AppError) {
    return err.message;
  }
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return "Draft Path generation timed out. Please retry.";
  }
  return "Draft Path generation failed due to a temporary AI error. Please retry.";
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export function createIntakeService(deps: IntakeServiceDeps) {
  const registry = deps.generationRegistry ?? createIntakeGenerationRegistry();
  const perAttemptTimeoutMs = deps.perAttemptTimeoutMs ?? DEFAULT_PER_ATTEMPT_TIMEOUT_MS;
  const staleGenerationMs = deps.staleGenerationMs ?? DEFAULT_STALE_GENERATION_MS;
  const now = deps.now ?? (() => new Date());

  async function recoverLearnerStaleIfNeeded(learnerId?: string): Promise<string[]> {
    const current = now();
    const staleBefore = new Date(current.getTime() - staleGenerationMs);
    const recoveredIds = await deps.intakeRepository.recoverStaleGenerations({
      learnerId,
      staleBefore,
      errorMessage: STALE_GENERATION_ERROR_MESSAGE,
      now: current,
    });
    const abortedEntries: ActiveIntakeGeneration[] = [];
    for (const id of recoveredIds) {
      const entry = registry.abort(id, "stale");
      if (entry) {
        await entry.releaseQuotaOnce();
        abortedEntries.push(entry);
      }
    }
    if (abortedEntries.length > 0) {
      await Promise.allSettled(abortedEntries.map(entry => entry.promise));
    }
    return recoveredIds;
  }

  function isRecordStale(record: IntakeRecord): boolean {
    if (record.generationStatus !== "generating") {
      return false;
    }
    if (!record.generationStartedAt) {
      return true;
    }
    return now().getTime() - record.generationStartedAt.getTime() >= staleGenerationMs;
  }

  async function requireOwnedIntake(learnerId: string, intakeId: string): Promise<IntakeRecord> {
    const existing = await deps.intakeRepository.findByIdForLearner(learnerId, intakeId);
    if (!existing) {
      throw new NotFoundError("Intake not found");
    }
    return existing;
  }

  async function requireActiveIntake(learnerId: string, intakeId: string): Promise<IntakeRecord> {
    const existing = await requireOwnedIntake(learnerId, intakeId);
    if (existing.status !== "in_progress") {
      throw new ConflictError(`Intake is already ${existing.status} and cannot be modified`, {
        code: "INTAKE_NOT_ACTIVE",
      });
    }
    return existing;
  }

  async function requireActiveAndIdleIntake(learnerId: string, intakeId: string): Promise<IntakeRecord> {
    let existing = await requireActiveIntake(learnerId, intakeId);
    if (isRecordStale(existing)) {
      const recoveredIds = await recoverLearnerStaleIfNeeded(learnerId);
      if (recoveredIds.length > 0) {
        existing = await requireActiveIntake(learnerId, intakeId);
      }
    }
    if (existing.generationStatus === "generating") {
      throw new ConflictError("Draft Path generation is currently in progress", {
        code: "GENERATION_IN_PROGRESS",
      });
    }
    return existing;
  }

  function startBackgroundGeneration(
    intake: IntakeRecord,
    reservation: AiQuotaReservation,
    options: {
      instruction?: string;
      topicOverride?: string;
      messagesOverride?: IntakeConversationMessage[];
      briefOverride?: IntakeBrief | null;
    } = {},
  ): void {
    const controller = new AbortController();
    let quotaSettled = false;

    const releaseQuotaOnce = async () => {
      if (quotaSettled) {
        return;
      }
      quotaSettled = true;
      await deps.aiQuota.releaseSlot(reservation.eventId).catch(() => {});
    };

    const saveDraftAndSettleQuota = async (draftPath: DraftPath) => {
      const updated = await deps.intakeRepository.completeGeneration(
        intake.learnerId,
        intake.id,
        draftPath,
      );
      if (updated) {
        quotaSettled = true;
      }
      else {
        await releaseQuotaOnce();
      }
    };

    const run = async () => {
      const topic = options.topicOverride ?? intake.topic;
      const brief = options.briefOverride !== undefined ? options.briefOverride : intake.brief;
      const messages = options.messagesOverride ?? intake.messages.map(m => ({ role: m.role, content: m.content }));
      let lastErr: unknown;
      let bestCandidate: VerifiedDraftCandidate | null = null;
      const cachedDossier: { current: ResourceDossier | null } = { current: null };
      let retryFeedback: string | undefined;

      try {
        for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt += 1) {
          if (controller.signal.aborted) {
            break;
          }

          if (attempt > 1) {
            await deps.intakeRepository.updateGenerationAttempt(intake.id, attempt);
          }

          const timeoutController = new AbortController();
          const timeoutTimer = setTimeout(() => {
            timeoutController.abort(new DOMException("Draft Path generation attempt timed out", "TimeoutError"));
          }, perAttemptTimeoutMs);
          const attemptSignal = AbortSignal.any([controller.signal, timeoutController.signal]);

          try {
            const verified = await raceWithAbort(
              (async () => {
                if (!cachedDossier.current) {
                  cachedDossier.current = await deps.ai.retrieveDraftResources({
                    topic,
                    brief,
                    messages,
                    existingDraft: intake.draftPath,
                    instruction: options.instruction,
                    retryFeedback,
                    signal: attemptSignal,
                  });
                }

                const rawDraft = await deps.ai.generateDraftPath({
                  topic,
                  brief,
                  messages,
                  existingDraft: intake.draftPath,
                  instruction: options.instruction,
                  resourceDossier: cachedDossier.current,
                  retryFeedback,
                  signal: attemptSignal,
                });
                return verifyAndValidateDraftPath(rawDraft, deps.urlReachability, attemptSignal);
              })(),
              attemptSignal,
            );

            if (controller.signal.aborted) {
              await releaseQuotaOnce();
              return;
            }

            if (isBetterDraftCandidate(verified, bestCandidate)) {
              bestCandidate = verified;
            }

            if (attempt < MAX_GENERATION_ATTEMPTS && hasVerificationQualityFailure(verified)) {
              cachedDossier.current = null;
              retryFeedback = buildVerificationRetryFeedback(verified);
              continue;
            }

            await saveDraftAndSettleQuota(bestCandidate?.draftPath ?? verified.draftPath);
            return;
          }
          catch (err) {
            lastErr = err;
            if (!isRetryableGenerationError(err, controller.signal)) {
              break;
            }
            if (cachedDossier.current && cachedDossier.current.sources.length === 0) {
              cachedDossier.current = null;
            }
            if (
              err instanceof AppError
              && (
                err.code === "AI_INVALID_OUTPUT"
                || err.code === "DRAFT_PATH_INVALID"
                || err.code === "DRAFT_PATH_TOPOLOGY_INVALID"
              )
            ) {
              retryFeedback = buildSchemaValidationRetryFeedback(err);
            }
          }
          finally {
            clearTimeout(timeoutTimer);
          }
        }

        if (!controller.signal.aborted && bestCandidate) {
          await saveDraftAndSettleQuota(bestCandidate.draftPath);
          return;
        }
      }
      catch (err) {
        lastErr = err;
        deps.logger?.error({ err, intakeId: intake.id }, "Unexpected Draft Path generation persistence failure");
      }

      await releaseQuotaOnce();

      if (controller.signal.aborted) {
        if (controller.signal.reason === "shutdown") {
          await deps.intakeRepository.failGeneration(
            intake.learnerId,
            intake.id,
            "Draft Path generation was interrupted by server shutdown. Please retry.",
          ).catch(() => {});
        }
        return;
      }

      await deps.intakeRepository.failGeneration(
        intake.learnerId,
        intake.id,
        formatGenerationFailureMessage(lastErr),
      ).catch((err) => {
        deps.logger?.warn({ err, intakeId: intake.id }, "Failed to persist Draft Path generation error");
      });
    };

    const entry: ActiveIntakeGeneration = {
      intakeId: intake.id,
      controller,
      releaseQuotaOnce,
      promise: Promise.resolve(),
    };

    const jobPromise = run()
      .catch(async (err) => {
        deps.logger?.error({ err, intakeId: intake.id }, "Unhandled error in Draft Path background generation");
        await releaseQuotaOnce();
      })
      .finally(() => {
        registry.delete(intake.id, entry);
      });
    entry.promise = jobPromise;
    registry.abort(intake.id, "superseded");
    registry.register(entry);
  }

  async function enqueueBackgroundGeneration(
    learnerId: string,
    intakeId: string,
    options: {
      existingReservation?: AiQuotaReservation;
      instruction?: string;
      structurePreference?: StructurePreference;
      topicOverride?: string;
      messagesOverride?: IntakeConversationMessage[];
      briefOverride?: IntakeBrief | null;
    } = {},
  ): Promise<IntakeView> {
    let reservation = options.existingReservation;
    try {
      await recoverLearnerStaleIfNeeded(learnerId);
      const existing = await requireActiveAndIdleIntake(learnerId, intakeId);

      const activeCount = await deps.intakeRepository.countActiveGenerations(learnerId);
      if (activeCount >= MAX_CONCURRENT_GENERATIONS_PER_LEARNER) {
        throw new ConflictError(
          "You already have 2 Draft Paths generating. Wait for one to finish before starting another.",
          { code: "MAX_CONCURRENT_GENERATIONS" },
        );
      }

      if (!reservation) {
        reservation = await deps.aiQuota.reserveSlot(learnerId, "draft_path");
      }

      const syncedBrief = options.structurePreference !== undefined
        ? mergeIntakeBrief(options.briefOverride ?? existing.brief, {
            structurePreference: options.structurePreference,
          })
        : undefined;

      const started = await deps.intakeRepository.startGeneration({
        learnerId,
        intakeId,
        startedAt: now(),
        maxConcurrentForLearner: MAX_CONCURRENT_GENERATIONS_PER_LEARNER,
        brief: syncedBrief,
      });

      if (!started) {
        await requireActiveAndIdleIntake(learnerId, intakeId);
        throw new ConflictError(
          "You already have 2 Draft Paths generating. Wait for one to finish before starting another.",
          { code: "MAX_CONCURRENT_GENERATIONS" },
        );
      }

      if (started.status !== "in_progress" || started.generationStatus !== "generating") {
        await requireActiveAndIdleIntake(learnerId, intakeId);
        throw new ConflictError(
          "Draft Path generation could not be started because the Intake state changed.",
          {
            code: started.status !== "in_progress" ? "INTAKE_NOT_ACTIVE" : "GENERATION_IN_PROGRESS",
          },
        );
      }

      startBackgroundGeneration(started, reservation, {
        instruction: options.instruction,
        topicOverride: options.topicOverride,
        messagesOverride: options.messagesOverride,
        briefOverride: syncedBrief ?? options.briefOverride,
      });
      return serializeIntake(started);
    }
    catch (err) {
      if (reservation) {
        await deps.aiQuota.releaseSlot(reservation.eventId).catch(() => {});
      }
      throw err;
    }
  }

  return {
    shutdown: () => registry.shutdown(),
    drain: () => registry.shutdown(),
    recoverOrphanedGenerations: async () => (await deps.intakeRepository.recoverStaleGenerations({
      errorMessage: "Draft Path generation was interrupted by a server restart. Please retry.",
      now: now(),
    })).length,

    async createIntake(
      learnerId: string,
      topicOrOptions?: string | CreateIntakeOptions,
    ): Promise<IntakeView> {
      const options: CreateIntakeOptions = typeof topicOrOptions === "string"
        ? { topic: topicOrOptions }
        : (topicOrOptions ?? {});
      const topic = (options.topic ?? "").trim();
      if (!topic) {
        throw new ValidationError("Topic is required");
      }
      const brief = createSeededIntakeBrief({
        experience: options.experience,
        pace: options.pace,
        focus: options.focus,
      });
      const record = await deps.intakeRepository.create({
        learnerId,
        topic,
        brief,
      });
      return serializeIntake(record);
    },

    async listIntakes(
      learnerId: string,
      statusFilter: IntakeStatus | "all" = "in_progress",
    ): Promise<IntakeListView> {
      await recoverLearnerStaleIfNeeded(learnerId);
      const records = await deps.intakeRepository.listByLearner(
        learnerId,
        statusFilter === "all" ? undefined : statusFilter,
      );
      return {
        intakes: records.map(serializeIntakeSummary),
      };
    },

    async getIntake(learnerId: string, intakeId: string): Promise<IntakeView> {
      let record = await requireOwnedIntake(learnerId, intakeId);
      if (isRecordStale(record)) {
        const recoveredIds = await recoverLearnerStaleIfNeeded(learnerId);
        if (recoveredIds.length > 0) {
          record = await requireOwnedIntake(learnerId, intakeId);
        }
      }
      return serializeIntake(record);
    },

    async discardIntake(learnerId: string, intakeId: string): Promise<IntakeView> {
      await requireActiveIntake(learnerId, intakeId);
      const activeEntry = registry.abort(intakeId, "discard");
      if (activeEntry) {
        await activeEntry.releaseQuotaOnce();
      }
      const discarded = await deps.intakeRepository.discard(learnerId, intakeId);
      if (!discarded) {
        const current = await requireOwnedIntake(learnerId, intakeId);
        throw new ConflictError(`Intake is already ${current.status} and cannot be modified`, {
          code: "INTAKE_NOT_ACTIVE",
        });
      }
      if (activeEntry) {
        await activeEntry.promise.catch(() => {});
      }
      return serializeIntake(discarded);
    },

    async prepareOpenerStream(learnerId: string, intakeId: string) {
      const existing = await requireActiveAndIdleIntake(learnerId, intakeId);
      if (existing.messages.length > 0) {
        return {
          alreadyOpened: true as const,
          intake: serializeIntake(existing),
        };
      }

      const chatReservation = await deps.aiQuota.reserveSlot(learnerId, "intake_chat");
      let latestBrief = existing.brief ?? createSeededIntakeBrief();
      let quotaReleased = false;
      let briefMutationChain: Promise<unknown> = Promise.resolve();

      const releaseChatQuota = async () => {
        if (quotaReleased) {
          return;
        }
        quotaReleased = true;
        await deps.aiQuota.releaseSlot(chatReservation.eventId).catch(() => {});
      };

      const onUpdateBrief = (patch: IntakeBriefPatch): Promise<IntakeBrief> => {
        const run = briefMutationChain.then(async () => {
          const updated = await deps.intakeRepository.patchBrief(learnerId, intakeId, patch);
          if (!updated) {
            await requireActiveIntake(learnerId, intakeId);
            latestBrief = mergeIntakeBrief(latestBrief, patch);
            return latestBrief;
          }
          latestBrief = updated.brief ?? mergeIntakeBrief(latestBrief, patch);
          return latestBrief;
        });
        briefMutationChain = run.catch(() => {});
        return run;
      };

      return {
        alreadyOpened: false as const,
        intakeId,
        learnerId,
        streamEvents: (signal?: AbortSignal) => deps.ai.streamIntakeReply({
          phase: "opener",
          topic: existing.topic,
          brief: latestBrief,
          messages: [],
          onUpdateBrief,
          signal,
        }),
        releaseChatQuota,
        finalizeOpenerMessage: async (
          assistantContent: string,
        ): Promise<{ message: IntakeMessageView | null; intake: IntakeView } | null> => {
          const trimmed = assistantContent.trim();
          if (trimmed.length === 0) {
            await releaseChatQuota();
            return null;
          }

          const inserted = await deps.intakeRepository.appendOpenerMessageIfEmpty(intakeId, trimmed);
          if (!inserted) {
            await releaseChatQuota();
          }
          const refreshed = await requireOwnedIntake(learnerId, intakeId);
          const serialized = serializeIntake(refreshed);
          return {
            message: inserted ? serializeMessage(inserted) : (serialized.messages[0] ?? null),
            intake: serialized,
          };
        },
      };
    },

    async prepareMessageStream(learnerId: string, intakeId: string, rawContent: string) {
      const content = rawContent.trim();
      const existing = await requireActiveAndIdleIntake(learnerId, intakeId);
      const isReviewPhase = existing.draftPath !== null;

      // Atomically reserve intake_chat quota BEFORE streaming starts so callers get a clean 429 JSON error
      // and concurrent callers cannot bypass limits. Stage 3 draft_path quota is reserved only when
      // request_draft_revision executes via enqueueBackgroundGeneration.
      const chatReservation = await deps.aiQuota.reserveSlot(learnerId, "intake_chat");

      const topicNeedsUpdate = !existing.topic;
      const resolvedTopic = existing.topic || content.slice(0, 160);
      const conversation: IntakeConversationMessage[] = [
        ...existing.messages.map(m => ({ role: m.role, content: m.content })),
        { role: "user" as const, content },
      ];

      let generationTriggered = false;
      let lastToolRejectionMessage: string | null = null;
      let quotaReleased = false;
      let latestBrief = existing.brief ?? createSeededIntakeBrief();
      let briefMutationChain: Promise<unknown> = Promise.resolve();
      let generationMutationChain: Promise<TriggerGenerationToolResult> = Promise.resolve({
        ok: true,
        generationStatus: "generating",
      });

      const releaseChatQuota = async () => {
        if (quotaReleased) {
          return;
        }
        quotaReleased = true;
        await deps.aiQuota.releaseSlot(chatReservation.eventId).catch(() => {});
      };

      const onUpdateBrief = (patch: IntakeBriefPatch): Promise<IntakeBrief> => {
        const run = briefMutationChain.then(async () => {
          const updated = await deps.intakeRepository.patchBrief(learnerId, intakeId, patch);
          if (!updated) {
            await requireActiveIntake(learnerId, intakeId);
            latestBrief = mergeIntakeBrief(latestBrief, patch);
            return latestBrief;
          }
          latestBrief = updated.brief ?? mergeIntakeBrief(latestBrief, patch);
          return latestBrief;
        });
        briefMutationChain = run.catch(() => {});
        return run;
      };

      const enqueueFromTool = (instruction?: string): Promise<TriggerGenerationToolResult> => {
        const run = generationMutationChain.catch(() => {}).then(async (): Promise<TriggerGenerationToolResult> => {
          if (generationTriggered) {
            return { ok: true, generationStatus: "generating" };
          }

          await briefMutationChain;

          try {
            const started = await enqueueBackgroundGeneration(learnerId, intakeId, {
              instruction,
              topicOverride: resolvedTopic,
              messagesOverride: conversation,
              briefOverride: latestBrief,
            });
            generationTriggered = true;
            return {
              ok: true,
              generationStatus: started.generationStatus === "generating" ? "generating" : "generating",
            };
          }
          catch (err) {
            if (err instanceof RateLimitError) {
              lastToolRejectionMessage = err.message;
              return { ok: false, code: err.code, message: err.message };
            }
            if (
              err instanceof ConflictError
              && (err.code === "MAX_CONCURRENT_GENERATIONS" || err.code === "GENERATION_IN_PROGRESS")
            ) {
              lastToolRejectionMessage = err.message;
              return { ok: false, code: err.code, message: err.message };
            }
            throw err;
          }
        });
        generationMutationChain = run;
        return run;
      };

      const onTriggerDraftGeneration = isReviewPhase
        ? undefined
        : () => enqueueFromTool();

      const onRequestDraftRevision = isReviewPhase
        ? (args: { instruction: string }) => enqueueFromTool(args.instruction.trim() || content)
        : undefined;

      return {
        intakeId,
        learnerId,
        topic: resolvedTopic,
        existingDraft: existing.draftPath,
        conversation,
        streamEvents: (signal?: AbortSignal) => deps.ai.streamIntakeReply({
          phase: isReviewPhase ? "review" : "scoping",
          topic: resolvedTopic,
          brief: latestBrief,
          messages: conversation,
          existingDraft: existing.draftPath,
          onUpdateBrief,
          onTriggerDraftGeneration,
          onRequestDraftRevision,
          signal,
        }),
        releaseChatQuota,
        finalizeAssistantMessage: async (assistantContent: string): Promise<IntakeView> => {
          const fallbackText = isReviewPhase
            ? (generationTriggered
                ? "I have started updating your Draft Path now."
                : (lastToolRejectionMessage ?? "Your Draft Path is ready to review. Ask any questions or let me know what you would like to change."))
            : (generationTriggered
                ? "I have started generating your Draft Path now."
                : (lastToolRejectionMessage ?? "Ready to generate your Draft Path whenever you are."));
          const text = assistantContent.trim() || fallbackText;
          if (topicNeedsUpdate) {
            await deps.intakeRepository.updateTopic(learnerId, intakeId, resolvedTopic);
          }
          await deps.intakeRepository.appendMessages(intakeId, [
            { role: "user", content },
            { role: "assistant", content: text },
          ]);
          const refreshed = await requireOwnedIntake(learnerId, intakeId);
          return serializeIntake(refreshed);
        },
      };
    },

    async generateDraftPath(
      learnerId: string,
      intakeId: string,
      optionsOrInstruction?: string | { instruction?: string; structurePreference?: StructurePreference },
    ): Promise<IntakeView> {
      const options = typeof optionsOrInstruction === "string"
        ? { instruction: optionsOrInstruction }
        : (optionsOrInstruction ?? {});
      return enqueueBackgroundGeneration(learnerId, intakeId, {
        instruction: options.instruction,
        structurePreference: options.structurePreference,
      });
    },

    async startPath(learnerId: string, intakeId: string): Promise<StartPathTransactionResult> {
      const existing = await requireActiveAndIdleIntake(learnerId, intakeId);
      if (!existing.draftPath) {
        throw new ValidationError("Generate a Draft Path before starting this Path", {
          code: "DRAFT_PATH_REQUIRED",
        });
      }

      const validated = DraftPathSchema.safeParse(existing.draftPath);
      if (!validated.success) {
        throw new ValidationError("Current Draft Path is invalid and cannot be started", {
          code: "DRAFT_PATH_INVALID",
          details: validated.error.issues,
        });
      }

      const topology = validateDraftPathTopology(validated.data.chapters);
      if (!topology.ok) {
        throw new ValidationError(topology.issue.message, {
          code: "DRAFT_PATH_TOPOLOGY_INVALID",
          details: topology.issue,
        });
      }

      return deps.intakeRepository.startPathTransaction({
        learnerId,
        intakeId,
        draftPath: validated.data,
      });
    },
  };
}
