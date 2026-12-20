import type { Logger } from "pino";
import type {
  BlueprintRetryReason,
  ChapterRepairReason,
  IntakeGenerationProgress,
  IntakeGenerationStage,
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
  DraftChapter,
  DraftChapterBlueprint,
  DraftPath,
  DraftPathBlueprint,
  IntakeBrief,
  IntakeBriefPatch,
  IntakeConversationMessage,
  RawDraftChapter,
  ResourceDossier,
  StructurePreference,
  TriggerGenerationToolResult,
} from "@/core/ports/ai.port";
import type { UrlReachabilityPort, UrlReachabilityResult } from "@/core/ports/url-reachability.port";
import {
  AppError,
  ConflictError,
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
  ValidationError,
} from "@/core/errors";
import { createIntakeGenerationRegistry } from "@/core/intake-generation-registry";
import { validateDraftPathReadability, validateDraftPathTopology } from "@/core/path-graph";
import {
  createSeededIntakeBrief,
  DraftChapterSchema,
  DraftPathBlueprintSchema,
  DraftPathSchema,
  mergeIntakeBrief,
  RawDraftChapterSchema,
} from "@/core/ports/ai.port";
import { isSafeHttpsUrl } from "@/core/ports/url-reachability.port";
import { wrapUntrustedInput } from "@/infra/ai/prompts/shared";

export const DEFAULT_PER_CALL_TIMEOUT_MS = 60_000;
export const DEFAULT_OVERALL_GENERATION_TIMEOUT_MS = 360_000;
export const DEFAULT_CHAPTER_EXPANSION_CONCURRENCY = 3;
export const DEFAULT_STALE_GENERATION_MS = 600_000;
export const MAX_BLUEPRINT_ATTEMPTS = 3;
export const MAX_CHAPTER_REPAIR_ATTEMPTS = 2;
export const MAX_CONCURRENT_GENERATIONS_PER_LEARNER = 2;
export const MAX_DROPPED_URL_RATIO = 0.4;
const STALE_GENERATION_ERROR_MESSAGE = "Draft Path generation timed out or was interrupted. Please retry.";

export interface IntakeServiceDeps {
  intakeRepository: IntakeRepository;
  ai: AiPort;
  urlReachability: UrlReachabilityPort;
  aiQuota: AiQuotaService;
  generationRegistry?: IntakeGenerationRegistry;
  perCallTimeoutMs?: number;
  perAttemptTimeoutMs?: number;
  overallGenerationTimeoutMs?: number;
  chapterExpansionConcurrency?: number;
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
  generationStage: IntakeGenerationStage | null;
  generationChaptersCompleted: number | null;
  generationChaptersTotal: number | null;
  generationProgress: IntakeGenerationProgress | null;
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
  generationStage: IntakeGenerationStage | null;
  generationChaptersCompleted: number | null;
  generationChaptersTotal: number | null;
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
    generationStage: record.generationStage,
    generationChaptersCompleted: record.generationChaptersCompleted,
    generationChaptersTotal: record.generationChaptersTotal,
    generationProgress: record.generationProgress,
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
    generationStage: record.generationStage,
    generationChaptersCompleted: record.generationChaptersCompleted,
    generationChaptersTotal: record.generationChaptersTotal,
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

interface VerifiedChapterCandidate {
  chapter: DraftChapter;
  checked: number;
  kept: number;
  dropped: number;
  keptRatio: number;
  droppedRatio: number;
  hasQuizStep: boolean;
  hasQualityFailure: boolean;
  stepReports: StepVerificationReport[];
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

function collectUrlsToProbeForChapters(chapters: ReadonlyArray<RawDraftChapter>): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const ch of chapters) {
    for (const step of ch.steps) {
      for (const res of step.resources) {
        if (classifyPrecheckDropReason(res.url, res.kind) === null && !seen.has(res.url)) {
          seen.add(res.url);
          urls.push(res.url);
        }
      }
    }
  }
  return urls;
}

function summarizeUrlVerification(
  chapters: ReadonlyArray<RawDraftChapter>,
  checkedMap: Map<string, UrlReachabilityResult>,
): { total: number; checked: number; kept: number; dropped: number } {
  const seen = new Set<string>();
  let total = 0;
  let kept = 0;
  let dropped = 0;
  for (const ch of chapters) {
    for (const step of ch.steps) {
      for (const res of step.resources) {
        const isLab = isLabResourceKind(res.kind);
        const dedupKey = `${res.url}\0${isLab ? "1" : "0"}`;
        if (seen.has(dedupKey)) {
          continue;
        }
        seen.add(dedupKey);
        total += 1;
        if (classifyPrecheckDropReason(res.url, res.kind) !== null) {
          dropped += 1;
          continue;
        }
        const result = checkedMap.get(res.url);
        if (!result?.reachable) {
          dropped += 1;
          continue;
        }
        if (!isLab && result.finalUrl && isBareRootHomepageUrl(result.finalUrl)) {
          dropped += 1;
          continue;
        }
        kept += 1;
      }
    }
  }
  return { total, checked: total, kept, dropped };
}

function verifyAndEvaluateChapter(
  bpChapter: DraftChapterBlueprint,
  rawChapter: RawDraftChapter,
  checkedMap: Map<string, UrlReachabilityResult>,
): VerifiedChapterCandidate {
  let checked = 0;
  let kept = 0;
  let dropped = 0;
  const stepReports: StepVerificationReport[] = [];

  const filteredChapterCandidate = {
    key: bpChapter.key,
    title: rawChapter.title,
    description: rawChapter.description,
    prerequisiteKeys: Array.from(new Set(bpChapter.prerequisiteKeys)),
    steps: rawChapter.steps.map((step) => {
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
  };

  const validated = DraftChapterSchema.safeParse(filteredChapterCandidate);
  if (!validated.success) {
    throw new ServiceUnavailableError("Generated Draft Chapter failed validation. Please try again.", {
      code: "DRAFT_PATH_INVALID",
      details: validated.error.issues,
    });
  }

  const keptRatio = checked > 0 ? kept / checked : 0;
  const droppedRatio = checked > 0 ? dropped / checked : 0;
  const hasQuizStep = validated.data.steps.some(step => step.completionMode === "quiz");
  const hasQualityFailure
    = (checked > 0 && droppedRatio > MAX_DROPPED_URL_RATIO)
      || (kept === 0 && (checked > 0 || hasQuizStep));

  return {
    chapter: validated.data,
    checked,
    kept,
    dropped,
    keptRatio,
    droppedRatio,
    hasQuizStep,
    hasQualityFailure,
    stepReports,
  };
}

function isBetterChapterCandidate(
  next: VerifiedChapterCandidate,
  currentBest: VerifiedChapterCandidate | null,
): boolean {
  if (!currentBest) {
    return true;
  }
  const nextAcceptableZero = !next.hasQualityFailure;
  const currentAcceptableZero = !currentBest.hasQualityFailure;
  if (nextAcceptableZero !== currentAcceptableZero) {
    return nextAcceptableZero;
  }
  const nextHasKept = next.kept > 0;
  const currentHasKept = currentBest.kept > 0;
  if (nextHasKept !== currentHasKept) {
    return nextHasKept;
  }
  if (next.keptRatio !== currentBest.keptRatio) {
    return next.keptRatio > currentBest.keptRatio;
  }
  return next.kept >= currentBest.kept;
}

function buildChapterVerificationRetryFeedback(candidate: VerifiedChapterCandidate): string {
  const issues: string[] = [];

  if (candidate.kept === 0) {
    issues.push(
      `Chapter "${candidate.chapter.title}" has 0 surviving Resources. Provide reachable, deep-linked https:// Resources grounded in real labs, sandboxes, or docs (self-contained practice/deliverable manual Steps may carry 0 Resources only if the Chapter has no quiz Steps and no broken URLs).`,
    );
  }

  if (candidate.checked > 0 && candidate.droppedRatio > MAX_DROPPED_URL_RATIO) {
    const pct = Math.round(candidate.droppedRatio * 100);
    issues.push(
      `${candidate.dropped} of ${candidate.checked} Resource URLs in Chapter "${candidate.chapter.title}" were rejected (${pct}% dropped).`,
    );
  }

  for (const report of candidate.stepReports) {
    const needsStepFeedback
      = report.droppedEntries.length > 0
        || (report.keptCount === 0 && candidate.kept === 0 && report.completionMode === "quiz");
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

function formatZodIssues(details: unknown): string[] {
  if (!Array.isArray(details)) {
    return [];
  }
  return details.slice(0, 6).map((issue) => {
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
}

function buildBlueprintRetryFeedback(err: unknown): string {
  if (err instanceof AppError && err.code === "DRAFT_PATH_TOPOLOGY_INVALID") {
    const issueMsg = err.details && typeof err.details === "object" && "message" in err.details
      ? String((err.details as { message: unknown }).message)
      : err.message;
    const wrappedIssue = wrapUntrustedInput("topology_error", issueMsg);
    return [
      `Prior Draft Path Blueprint failed Chapter Prerequisite graph validation: ${wrappedIssue}.`,
      "Fix the Chapter prerequisite DAG so every Chapter has a unique kebab-case `key`, all `prerequisiteKeys` reference valid Chapter keys in the Blueprint, there are no self-loops or cycles, there are 1 to 3 root Chapters (`prerequisiteKeys: []`), and maximum parallel width is <= 4.",
    ].join("\n");
  }

  if (err instanceof AppError && err.code === "DRAFT_PATH_INVALID") {
    const issueLines = formatZodIssues(err.details);
    return [
      "Prior Draft Path Blueprint failed schema validation:",
      ...issueLines,
      "Return a valid Blueprint with 1 to 20 Chapters, valid unique kebab-case keys, targetStepCount between 1 and 30, and valid title/description.",
    ].join("\n");
  }

  const causeMsg = err instanceof Error && err.cause instanceof Error
    ? ` (${wrapUntrustedInput("validation_cause", err.cause.message)})`
    : "";
  const message = wrapUntrustedInput("validation_error", err instanceof Error ? err.message : "Invalid Blueprint schema");
  return `Prior Draft Path Blueprint failed structured validation: ${message}${causeMsg}. Return a valid Draft Path Blueprint matching the schema strictly.`;
}

function buildChapterSchemaRetryFeedback(err: unknown): string {
  if (err instanceof AppError && err.code === "DRAFT_PATH_INVALID") {
    const issueLines = formatZodIssues(err.details);
    return [
      "Prior Draft Chapter output failed schema validation:",
      ...issueLines,
      "Fix every schema issue (valid unique kebab-case key, title, description, 1-30 Steps, studyBriefMarkdown >= 10 chars, XP 25-250, valid https:// URLs strictly from the Chapter Resource dossier).",
    ].join("\n");
  }

  const causeMsg = err instanceof Error && err.cause instanceof Error
    ? ` (${wrapUntrustedInput("validation_cause", err.cause.message)})`
    : "";
  const message = wrapUntrustedInput("validation_error", err instanceof Error ? err.message : "Invalid Draft Chapter schema");
  return `Prior Draft Chapter output failed structured schema validation: ${message}${causeMsg}. Return a valid Draft Chapter matching the schema strictly and using ONLY URLs from the Chapter Resource dossier.`;
}

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number, batchSignal: AbortSignal) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (items.length === 0) {
    return;
  }
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  const batchController = new AbortController();
  const batchSignal = signal
    ? AbortSignal.any([signal, batchController.signal])
    : batchController.signal;
  let nextIndex = 0;
  let aborted = false;
  let hasError = false;
  let firstError: unknown;

  const runners = Array.from({ length: workerCount }, async () => {
    while (!aborted && !batchSignal.aborted && nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      try {
        await worker(items[idx]!, idx, batchSignal);
      }
      catch (err) {
        if (!hasError) {
          hasError = true;
          firstError = err;
        }
        aborted = true;
        batchController.abort(err);
        break;
      }
    }
  });

  await Promise.allSettled(runners);
  if (hasError) {
    throw firstError;
  }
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

function classifyBlueprintRetryReason(err: unknown): BlueprintRetryReason {
  if (err instanceof AppError) {
    if (err.code === "DRAFT_PATH_INVALID" || err.code === "AI_INVALID_OUTPUT") {
      return "schema_invalid";
    }
    if (err.code === "DRAFT_PATH_TOPOLOGY_INVALID") {
      if (err.details && typeof err.details === "object" && "code" in err.details) {
        const issueCode = (err.details as { code?: unknown }).code;
        if (issueCode === "TOO_MANY_ROOTS" || issueCode === "PARALLEL_WIDTH_EXCEEDED") {
          return "readability_invalid";
        }
      }
      return "topology_invalid";
    }
    if (err.status === 408) {
      return "timeout";
    }
    return "transient_error";
  }
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return "timeout";
  }
  return "transient_error";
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
  const perCallTimeoutMs = deps.perCallTimeoutMs ?? deps.perAttemptTimeoutMs ?? DEFAULT_PER_CALL_TIMEOUT_MS;
  const overallGenerationTimeoutMs = deps.overallGenerationTimeoutMs ?? DEFAULT_OVERALL_GENERATION_TIMEOUT_MS;
  const chapterExpansionConcurrency = deps.chapterExpansionConcurrency ?? DEFAULT_CHAPTER_EXPANSION_CONCURRENCY;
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
      const entry = registry.abort(id, "stale", { onlyIfStartedBefore: staleBefore });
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

  async function startBackgroundGeneration(
    intake: IntakeRecord,
    reservation: AiQuotaReservation,
    options: {
      instruction?: string;
      topicOverride?: string;
      messagesOverride?: IntakeConversationMessage[];
      briefOverride?: IntakeBrief | null;
    } = {},
  ): Promise<void> {
    const expectedStartedAt = intake.generationStartedAt;
    if (!expectedStartedAt) {
      throw new Error(`Intake "${intake.id}" started generation without generationStartedAt`);
    }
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
      if (controller.signal.aborted) {
        await releaseQuotaOnce();
        return;
      }
      const updated = await deps.intakeRepository.completeGeneration(
        intake.learnerId,
        intake.id,
        draftPath,
        expectedStartedAt,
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

      const overallController = new AbortController();
      const overallTimer = setTimeout(() => {
        overallController.abort(new DOMException("Draft Path generation timed out", "TimeoutError"));
      }, overallGenerationTimeoutMs);
      const pipelineSignal = AbortSignal.any([controller.signal, overallController.signal]);

      let progressChain: Promise<void> = Promise.resolve();
      const progressState: Omit<IntakeGenerationProgress, "updatedAt"> = {
        draftTitle: null,
        sourcesFound: 0,
        totalUrls: null,
        verifiedUrls: null,
        keptUrls: null,
        droppedUrls: null,
        blueprintRetryReason: null,
        repairingChapterCount: null,
        repairReason: null,
        chapters: [],
      };
      const snapshotProgress = (): IntakeGenerationProgress => ({
        draftTitle: progressState.draftTitle,
        sourcesFound: progressState.sourcesFound,
        totalUrls: progressState.totalUrls,
        verifiedUrls: progressState.verifiedUrls,
        keptUrls: progressState.keptUrls,
        droppedUrls: progressState.droppedUrls,
        blueprintRetryReason: progressState.blueprintRetryReason,
        repairingChapterCount: progressState.repairingChapterCount,
        repairReason: progressState.repairReason,
        chapters: progressState.chapters.map(ch => ({ ...ch })),
        updatedAt: now().toISOString(),
      });

      const URL_PROGRESS_THROTTLE_MS = 200;
      let pendingUrlFlushTimer: ReturnType<typeof setTimeout> | null = null;
      let pendingUrlFlushArgs: {
        stage: IntakeGenerationStage;
        chaptersCompleted: number | null;
        chaptersTotal: number | null;
      } | null = null;
      let lastUrlFlushMs = 0;

      const clearPendingUrlFlush = () => {
        if (pendingUrlFlushTimer !== null) {
          clearTimeout(pendingUrlFlushTimer);
          pendingUrlFlushTimer = null;
        }
        pendingUrlFlushArgs = null;
      };

      const updateProgress = (
        stage: IntakeGenerationStage,
        chaptersCompleted: number | null,
        chaptersTotal: number | null,
      ): Promise<void> => {
        clearPendingUrlFlush();
        const progressSnapshot = snapshotProgress();
        const next = progressChain.then(async () => {
          if (controller.signal.aborted) {
            return;
          }
          await deps.intakeRepository.updateGenerationProgress(intake.id, {
            stage,
            chaptersCompleted,
            chaptersTotal,
            progress: progressSnapshot,
            expectedStartedAt,
          });
        });
        progressChain = next.catch(() => {});
        return next;
      };

      const scheduleThrottledProgress = (
        stage: IntakeGenerationStage,
        chaptersCompleted: number | null,
        chaptersTotal: number | null,
        forceImmediate: boolean,
      ) => {
        if (controller.signal.aborted || pipelineSignal.aborted) {
          return;
        }
        const elapsedMs = Date.now() - lastUrlFlushMs;
        if (forceImmediate || elapsedMs >= URL_PROGRESS_THROTTLE_MS) {
          clearPendingUrlFlush();
          lastUrlFlushMs = Date.now();
          void updateProgress(stage, chaptersCompleted, chaptersTotal);
          return;
        }
        pendingUrlFlushArgs = { stage, chaptersCompleted, chaptersTotal };
        if (pendingUrlFlushTimer === null) {
          pendingUrlFlushTimer = setTimeout(() => {
            const flushArgs = pendingUrlFlushArgs;
            pendingUrlFlushTimer = null;
            pendingUrlFlushArgs = null;
            if (!flushArgs || controller.signal.aborted || pipelineSignal.aborted) {
              return;
            }
            lastUrlFlushMs = Date.now();
            void updateProgress(
              flushArgs.stage,
              flushArgs.chaptersCompleted,
              flushArgs.chaptersTotal,
            );
          }, URL_PROGRESS_THROTTLE_MS);
          pendingUrlFlushTimer.unref?.();
        }
      };

      const withPerCallTimeout = async <T>(
        fn: (signal: AbortSignal) => Promise<T>,
        batchSignal: AbortSignal = pipelineSignal,
      ): Promise<T> => {
        if (batchSignal.aborted) {
          throw batchSignal.reason ?? new DOMException("Aborted", "AbortError");
        }
        const callController = new AbortController();
        const callTimer = setTimeout(() => {
          callController.abort(new DOMException("AI call timed out", "TimeoutError"));
        }, perCallTimeoutMs);
        const callSignal = AbortSignal.any([batchSignal, callController.signal]);
        try {
          return await raceWithAbort(fn(callSignal), callSignal);
        }
        finally {
          clearTimeout(callTimer);
        }
      };

      try {
        // Pass 1: Blueprint planning with DAG topology + readability validation (up to 3 attempts)
        let blueprint: DraftPathBlueprint | null = null;
        let blueprintFeedback: string | undefined;

        for (let attempt = 1; attempt <= MAX_BLUEPRINT_ATTEMPTS; attempt += 1) {
          if (pipelineSignal.aborted) {
            throw pipelineSignal.reason ?? new DOMException("Aborted", "AbortError");
          }
          if (attempt > 1) {
            progressState.draftTitle = null;
            progressState.chapters = [];
            const retrySnapshot = snapshotProgress();
            await deps.intakeRepository.updateGenerationAttempt(
              intake.id,
              attempt,
              retrySnapshot,
              expectedStartedAt,
            );
          }

          try {
            const rawBlueprint = await withPerCallTimeout(signal => deps.ai.planDraftPathBlueprint({
              topic,
              brief,
              messages,
              existingDraft: intake.draftPath,
              instruction: options.instruction,
              retryFeedback: blueprintFeedback,
              signal,
            }));

            const parsedBp = DraftPathBlueprintSchema.safeParse(rawBlueprint);
            if (!parsedBp.success) {
              throw new ServiceUnavailableError("Generated Draft Path failed validation. Please try again.", {
                code: "DRAFT_PATH_INVALID",
                details: parsedBp.error.issues,
              });
            }

            const topology = validateDraftPathTopology(parsedBp.data.chapters);
            if (!topology.ok) {
              throw new ServiceUnavailableError(
                `Generated Draft Path has invalid Chapter prerequisites (${topology.issue.message}). Please try again.`,
                {
                  code: "DRAFT_PATH_TOPOLOGY_INVALID",
                  details: topology.issue,
                },
              );
            }

            const readability = validateDraftPathReadability(topology);
            if (!readability.ok) {
              throw new ServiceUnavailableError(
                `Generated Draft Path failed readability validation (${readability.issue.message}). Please try again.`,
                {
                  code: "DRAFT_PATH_TOPOLOGY_INVALID",
                  details: readability.issue,
                },
              );
            }

            blueprint = parsedBp.data;
            break;
          }
          catch (err) {
            lastErr = err;
            if (!isRetryableGenerationError(err, pipelineSignal)) {
              throw err;
            }
            progressState.draftTitle = null;
            progressState.chapters = [];
            progressState.blueprintRetryReason = classifyBlueprintRetryReason(err);
            blueprintFeedback = buildBlueprintRetryFeedback(err);
          }
        }

        if (!blueprint) {
          throw lastErr ?? new ServiceUnavailableError("Failed to generate Draft Path blueprint. Please try again.");
        }

        // Pass 2: Bounded parallel per-Chapter expansion (reusing untouched Chapters on Stage 3 revisions)
        const existingChapterByKey = new Map<string, DraftChapter>(
          intake.draftPath?.chapters.map(ch => [ch.key, ch]) ?? [],
        );

        interface ChapterWorkState {
          index: number;
          bpChapter: DraftChapterBlueprint;
          existingChapter: DraftChapter | null;
          copiedUnchanged: DraftChapter | null;
          dossier: ResourceDossier | null;
          rawChapter: RawDraftChapter | null;
          expansionError: unknown;
          verified: VerifiedChapterCandidate | null;
        }

        const chapterStates: ChapterWorkState[] = blueprint.chapters.map((bpChapter, index) => {
          const existingChapter = existingChapterByKey.get(bpChapter.key) ?? null;
          if (bpChapter.action === "unchanged" && existingChapter) {
            return {
              index,
              bpChapter,
              existingChapter,
              copiedUnchanged: {
                ...existingChapter,
                prerequisiteKeys: Array.from(new Set(bpChapter.prerequisiteKeys)),
              },
              dossier: null,
              rawChapter: null,
              expansionError: null,
              verified: null,
            };
          }
          return {
            index,
            bpChapter,
            existingChapter: bpChapter.action === "added" ? null : existingChapter,
            copiedUnchanged: null,
            dossier: null,
            rawChapter: null,
            expansionError: null,
            verified: null,
          };
        });

        const chaptersToExpand = chapterStates.filter(state => state.copiedUnchanged === null);
        const chaptersToExpandTotal = chaptersToExpand.length;
        let chaptersCompleted = 0;

        progressState.draftTitle = blueprint.title;
        progressState.chapters = chapterStates.map(state => ({
          key: state.bpChapter.key,
          title: state.copiedUnchanged ? state.copiedUnchanged.title : state.bpChapter.title,
          targetStepCount: state.bpChapter.targetStepCount,
          stepCount: state.copiedUnchanged ? state.copiedUnchanged.steps.length : null,
          status: state.copiedUnchanged ? "reused" : "pending",
        }));
        await updateProgress("planning_blueprint", 0, chaptersToExpandTotal);

        if (chaptersToExpandTotal > 0) {
          await updateProgress("expanding_chapters", 0, chaptersToExpandTotal);

          await runWithConcurrency(chaptersToExpand, chapterExpansionConcurrency, async (state, _idx, batchSignal) => {
            if (batchSignal.aborted) {
              throw batchSignal.reason ?? new DOMException("Aborted", "AbortError");
            }

            progressState.chapters[state.index]!.status = "expanding";
            void updateProgress("expanding_chapters", Math.min(chaptersCompleted, chaptersToExpandTotal), chaptersToExpandTotal);

            try {
              const dossier = await withPerCallTimeout(signal => deps.ai.retrieveChapterResources({
                topic,
                brief,
                blueprint,
                chapter: state.bpChapter,
                existingChapter: state.existingChapter,
                instruction: options.instruction,
                signal,
              }), batchSignal);
              state.dossier = dossier;
              if (dossier.sources.length > 0) {
                progressState.sourcesFound += dossier.sources.length;
                await updateProgress("expanding_chapters", Math.min(chaptersCompleted, chaptersToExpandTotal), chaptersToExpandTotal);
              }

              const rawChapter = await withPerCallTimeout(signal => deps.ai.generateDraftChapter({
                topic,
                brief,
                messages,
                blueprint,
                chapter: state.bpChapter,
                existingChapter: state.existingChapter,
                instruction: options.instruction,
                resourceDossier: dossier,
                signal,
              }), batchSignal);

              const parsedChapter = RawDraftChapterSchema.safeParse(rawChapter);
              if (!parsedChapter.success) {
                throw new ServiceUnavailableError("Generated Draft Chapter failed validation. Please try again.", {
                  code: "DRAFT_PATH_INVALID",
                  details: parsedChapter.error.issues,
                });
              }
              state.rawChapter = parsedChapter.data;
              progressState.chapters[state.index]!.stepCount = parsedChapter.data.steps.length;
              progressState.chapters[state.index]!.status = "expanded";
            }
            catch (err) {
              if (
                batchSignal.aborted
                || (err instanceof AppError && err.code === "AI_NOT_CONFIGURED")
              ) {
                throw err;
              }
              if (state.dossier && state.dossier.sources.length === 0) {
                state.dossier = null;
              }
              state.expansionError = err;
              progressState.chapters[state.index]!.stepCount = null;
              progressState.chapters[state.index]!.status = "pending";
            }

            if (batchSignal.aborted) {
              throw batchSignal.reason ?? new DOMException("Aborted", "AbortError");
            }
            chaptersCompleted += 1;
            await updateProgress("expanding_chapters", Math.min(chaptersCompleted, chaptersToExpandTotal), chaptersToExpandTotal);
          }, pipelineSignal);

          if (pipelineSignal.aborted) {
            throw pipelineSignal.reason ?? new DOMException("Aborted", "AbortError");
          }

          // Pass 3: Parallel URL verification & targeted per-Chapter repair
          const expandedRawChapters = chaptersToExpand
            .map(state => state.rawChapter)
            .filter((ch): ch is RawDraftChapter => ch !== null);
          const urlsToProbe = collectUrlsToProbeForChapters(expandedRawChapters);
          let pass3aTotals = { checked: 0, total: urlsToProbe.length, kept: 0, dropped: 0 };
          let sawPass3aProgress = false;
          progressState.totalUrls = urlsToProbe.length;
          progressState.verifiedUrls = 0;
          progressState.keptUrls = 0;
          progressState.droppedUrls = 0;
          await updateProgress("verifying_resources", chaptersToExpandTotal, chaptersToExpandTotal);

          let checkedMap: Map<string, UrlReachabilityResult>;
          try {
            checkedMap = await raceWithAbort(
              deps.urlReachability.checkUrls(urlsToProbe, {
                signal: pipelineSignal,
                onProgress(progress) {
                  sawPass3aProgress = true;
                  pass3aTotals = { ...progress };
                  progressState.totalUrls = progress.total;
                  progressState.verifiedUrls = progress.checked;
                  progressState.keptUrls = progress.kept;
                  progressState.droppedUrls = progress.dropped;
                  scheduleThrottledProgress(
                    "verifying_resources",
                    chaptersToExpandTotal,
                    chaptersToExpandTotal,
                    progress.checked === 0 || progress.checked === progress.total,
                  );
                },
              }),
              pipelineSignal,
            );
          }
          finally {
            clearPendingUrlFlush();
          }

          if (!sawPass3aProgress) {
            let kept = 0;
            let dropped = 0;
            for (const url of urlsToProbe) {
              if (checkedMap.get(url)?.reachable) {
                kept += 1;
              }
              else {
                dropped += 1;
              }
            }
            pass3aTotals = { checked: urlsToProbe.length, total: urlsToProbe.length, kept, dropped };
            progressState.totalUrls = pass3aTotals.total;
            progressState.verifiedUrls = pass3aTotals.checked;
            progressState.keptUrls = pass3aTotals.kept;
            progressState.droppedUrls = pass3aTotals.dropped;
          }

          for (const state of chaptersToExpand) {
            if (!state.rawChapter) {
              continue;
            }
            try {
              state.verified = verifyAndEvaluateChapter(state.bpChapter, state.rawChapter, checkedMap);
              if (!state.verified.hasQualityFailure) {
                progressState.chapters[state.index]!.stepCount = state.verified.chapter.steps.length;
                progressState.chapters[state.index]!.status = "ready";
              }
            }
            catch (err) {
              state.expansionError = err;
            }
          }
          pass3aTotals = summarizeUrlVerification(expandedRawChapters, checkedMap);
          progressState.totalUrls = pass3aTotals.total;
          progressState.verifiedUrls = pass3aTotals.checked;
          progressState.keptUrls = pass3aTotals.kept;
          progressState.droppedUrls = pass3aTotals.dropped;
          await updateProgress("verifying_resources", chaptersToExpandTotal, chaptersToExpandTotal);

          const failingChapters = chaptersToExpand.filter(
            state => !state.verified || state.verified.hasQualityFailure,
          );

          if (failingChapters.length > 0) {
            let repairCompleted = chaptersToExpandTotal - failingChapters.length;
            const hasVerificationFailure = failingChapters.some(state => Boolean(state.verified?.hasQualityFailure));
            const hasExpansionFailure = failingChapters.some(state => !state.verified);
            const repairReason: ChapterRepairReason = hasVerificationFailure && hasExpansionFailure
              ? "mixed"
              : hasVerificationFailure
                ? "verification_quality"
                : "expansion_failed";
            for (const state of failingChapters) {
              progressState.chapters[state.index]!.status = "repairing";
            }
            progressState.repairingChapterCount = failingChapters.length;
            progressState.repairReason = repairReason;
            await updateProgress("repairing_chapters", repairCompleted, chaptersToExpandTotal);

            const activeRepairProbes = new Map<string, { checked: number; total: number; kept: number; dropped: number }>();
            const syncRepairUrlTotals = () => {
              let total = pass3aTotals.total;
              let checked = pass3aTotals.checked;
              let kept = pass3aTotals.kept;
              let dropped = pass3aTotals.dropped;
              for (const entry of activeRepairProbes.values()) {
                total += entry.total;
                checked += entry.checked;
                kept += entry.kept;
                dropped += entry.dropped;
              }
              progressState.totalUrls = total;
              progressState.verifiedUrls = checked;
              progressState.keptUrls = kept;
              progressState.droppedUrls = dropped;
            };

            try {
              await runWithConcurrency(failingChapters, chapterExpansionConcurrency, async (state, _idx, batchSignal) => {
                let bestCandidate: VerifiedChapterCandidate | null = state.verified;
                let lastChapterErr: unknown = state.expansionError;
                let chapterFeedback = bestCandidate
                  ? buildChapterVerificationRetryFeedback(bestCandidate)
                  : buildChapterSchemaRetryFeedback(lastChapterErr);
                let needsFreshSearch = Boolean(
                  bestCandidate?.hasQualityFailure || !state.dossier || state.dossier.sources.length === 0,
                );

                for (let repairAttempt = 1; repairAttempt <= MAX_CHAPTER_REPAIR_ATTEMPTS; repairAttempt += 1) {
                  if (batchSignal.aborted) {
                    throw batchSignal.reason ?? new DOMException("Aborted", "AbortError");
                  }

                  try {
                    if (needsFreshSearch || !state.dossier) {
                      state.dossier = await withPerCallTimeout(signal => deps.ai.retrieveChapterResources({
                        topic,
                        brief,
                        blueprint,
                        chapter: state.bpChapter,
                        existingChapter: state.existingChapter,
                        instruction: options.instruction,
                        retryFeedback: chapterFeedback,
                        signal,
                      }), batchSignal);
                      if (state.dossier.sources.length > 0) {
                        progressState.sourcesFound += state.dossier.sources.length;
                        await updateProgress(
                          "repairing_chapters",
                          Math.min(repairCompleted, chaptersToExpandTotal),
                          chaptersToExpandTotal,
                        );
                      }
                    }

                    const rawRepaired = await withPerCallTimeout(signal => deps.ai.generateDraftChapter({
                      topic,
                      brief,
                      messages,
                      blueprint,
                      chapter: state.bpChapter,
                      existingChapter: state.existingChapter,
                      instruction: options.instruction,
                      resourceDossier: state.dossier ?? undefined,
                      retryFeedback: chapterFeedback,
                      signal,
                    }), batchSignal);

                    const parsedRepaired = RawDraftChapterSchema.safeParse(rawRepaired);
                    if (!parsedRepaired.success) {
                      throw new ServiceUnavailableError("Generated Draft Chapter failed validation. Please try again.", {
                        code: "DRAFT_PATH_INVALID",
                        details: parsedRepaired.error.issues,
                      });
                    }

                    const chapterUrls = collectUrlsToProbeForChapters([parsedRepaired.data]);
                    const probeKey = `${state.bpChapter.key}:${repairAttempt}`;
                    const chapterCheckedMap = await raceWithAbort(
                      deps.urlReachability.checkUrls(chapterUrls, {
                        signal: batchSignal,
                        onProgress(progress) {
                          activeRepairProbes.set(probeKey, { ...progress });
                          syncRepairUrlTotals();
                          scheduleThrottledProgress(
                            "repairing_chapters",
                            Math.min(repairCompleted, chaptersToExpandTotal),
                            chaptersToExpandTotal,
                            progress.checked === 0 || progress.checked === progress.total,
                          );
                        },
                      }),
                      batchSignal,
                    );

                    const reconciledRepairTotals = summarizeUrlVerification([parsedRepaired.data], chapterCheckedMap);
                    const prevRepairTotals = activeRepairProbes.get(probeKey) ?? {
                      total: 0,
                      checked: 0,
                      kept: 0,
                      dropped: 0,
                    };
                    const repairTotalsChanged
                      = prevRepairTotals.total !== reconciledRepairTotals.total
                        || prevRepairTotals.checked !== reconciledRepairTotals.checked
                        || prevRepairTotals.kept !== reconciledRepairTotals.kept
                        || prevRepairTotals.dropped !== reconciledRepairTotals.dropped;
                    activeRepairProbes.set(probeKey, reconciledRepairTotals);
                    syncRepairUrlTotals();
                    if (repairTotalsChanged) {
                      await updateProgress(
                        "repairing_chapters",
                        Math.min(repairCompleted, chaptersToExpandTotal),
                        chaptersToExpandTotal,
                      );
                    }

                    const candidate = verifyAndEvaluateChapter(
                      state.bpChapter,
                      parsedRepaired.data,
                      chapterCheckedMap,
                    );

                    if (isBetterChapterCandidate(candidate, bestCandidate)) {
                      bestCandidate = candidate;
                    }

                    if (!candidate.hasQualityFailure) {
                      break;
                    }

                    needsFreshSearch = true;
                    chapterFeedback = buildChapterVerificationRetryFeedback(candidate);
                  }
                  catch (err) {
                    lastChapterErr = err;
                    if (
                      batchSignal.aborted
                      || (err instanceof AppError && err.code === "AI_NOT_CONFIGURED")
                    ) {
                      throw err;
                    }
                    if (state.dossier && state.dossier.sources.length === 0) {
                      state.dossier = null;
                    }
                    needsFreshSearch = !state.dossier;
                    chapterFeedback = buildChapterSchemaRetryFeedback(err);
                  }
                }

                if (batchSignal.aborted) {
                  throw batchSignal.reason ?? new DOMException("Aborted", "AbortError");
                }
                state.verified = bestCandidate;
                state.expansionError = lastChapterErr;
                if (bestCandidate) {
                  progressState.chapters[state.index]!.stepCount = bestCandidate.chapter.steps.length;
                  progressState.chapters[state.index]!.status = "ready";
                }
                repairCompleted += 1;
                await updateProgress("repairing_chapters", Math.min(repairCompleted, chaptersToExpandTotal), chaptersToExpandTotal);
              }, pipelineSignal);
            }
            finally {
              clearPendingUrlFlush();
            }
          }
        }

        if (pipelineSignal.aborted) {
          throw pipelineSignal.reason ?? new DOMException("Aborted", "AbortError");
        }

        const unresolvedChapter = chaptersToExpand.find(state => state.verified === null);
        if (unresolvedChapter) {
          throw unresolvedChapter.expansionError ?? new ServiceUnavailableError(
            "Generated Draft Path failed validation. Please try again.",
          );
        }

        const assembledChapters = chapterStates.map((state) => {
          if (state.copiedUnchanged) {
            return state.copiedUnchanged;
          }
          return state.verified!.chapter;
        });

        const finalDraft = DraftPathSchema.parse({
          title: blueprint.title,
          description: blueprint.description,
          chapters: assembledChapters,
        });

        const finalTopology = validateDraftPathTopology(finalDraft.chapters);
        if (!finalTopology.ok) {
          throw new ServiceUnavailableError(finalTopology.issue.message, {
            code: "DRAFT_PATH_TOPOLOGY_INVALID",
            details: finalTopology.issue,
          });
        }

        await progressChain.catch(() => {});
        await saveDraftAndSettleQuota(finalDraft);
        return;
      }
      catch (err) {
        lastErr = err;
        if (!controller.signal.aborted && !(err instanceof AppError)) {
          deps.logger?.error({ err, intakeId: intake.id }, "Unexpected Draft Path generation failure");
        }
      }
      finally {
        clearPendingUrlFlush();
        clearTimeout(overallTimer);
        await progressChain.catch(() => {});
      }

      await releaseQuotaOnce();

      if (controller.signal.aborted) {
        if (controller.signal.reason === "shutdown") {
          await deps.intakeRepository.failGeneration(
            intake.learnerId,
            intake.id,
            "Draft Path generation was interrupted by server shutdown. Please retry.",
            expectedStartedAt,
          ).catch(() => {});
        }
        return;
      }

      await deps.intakeRepository.failGeneration(
        intake.learnerId,
        intake.id,
        formatGenerationFailureMessage(lastErr),
        expectedStartedAt,
      ).catch((err) => {
        deps.logger?.warn({ err, intakeId: intake.id }, "Failed to persist Draft Path generation error");
      });
    };

    let resolveEntrySettled!: () => void;
    const entrySettledPromise = new Promise<void>((resolve) => {
      resolveEntrySettled = resolve;
    });

    const entry: ActiveIntakeGeneration = {
      intakeId: intake.id,
      startedAt: expectedStartedAt,
      controller,
      releaseQuotaOnce,
      promise: entrySettledPromise,
    };

    if (!registry.register(entry)) {
      controller.abort("superseded");
      await releaseQuotaOnce();
      resolveEntrySettled();
      throw new ConflictError("Draft Path generation is currently in progress", {
        code: "GENERATION_IN_PROGRESS",
      });
    }

    // Dekker publish-then-recheck: confirm this run still owns the active DB row
    // AFTER registering in `registry` and BEFORE returning 202 / launching Pass 1,
    // so a concurrent Discard or stale recovery committed before registration cannot
    // leave an unaborted worker running.
    let stillActive = false;
    try {
      stillActive = await deps.intakeRepository.isGenerationRunActive(intake.id, expectedStartedAt);
    }
    catch (err) {
      controller.abort("verify_failed");
      registry.delete(intake.id, entry);
      await releaseQuotaOnce();
      resolveEntrySettled();
      throw err;
    }

    if (!stillActive || controller.signal.aborted) {
      if (!controller.signal.aborted) {
        controller.abort("superseded");
      }
      registry.delete(intake.id, entry);
      await releaseQuotaOnce();
      resolveEntrySettled();
      const current = await requireActiveAndIdleIntake(intake.learnerId, intake.id);
      throw new ConflictError(
        "Draft Path generation could not be started because the Intake state changed.",
        {
          code: current.status !== "in_progress" ? "INTAKE_NOT_ACTIVE" : "GENERATION_IN_PROGRESS",
        },
      );
    }

    const jobPromise = run()
      .catch(async (err) => {
        deps.logger?.error({ err, intakeId: intake.id }, "Unhandled error in Draft Path background generation");
        await releaseQuotaOnce();
      })
      .finally(() => {
        registry.delete(intake.id, entry);
        resolveEntrySettled();
      });
    entry.promise = jobPromise;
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
    const pendingStart = registry.beginStart(intakeId);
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
        getStartedAt: now,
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

      if (pendingStart.aborted || registry.isDiscarding(intakeId)) {
        throw new ConflictError("Intake was discarded or shutdown while starting Draft Path generation", {
          code: "INTAKE_NOT_ACTIVE",
        });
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

      await startBackgroundGeneration(started, reservation, {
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
    finally {
      pendingStart.release();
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
      const releaseDiscard = registry.beginDiscard(intakeId);
      try {
        // Abort pending starts & any active controller immediately (without refunding quota yet)
        // so no racing startGeneration can register a worker while discard commits in DB.
        const preEntry = registry.abort(intakeId, "discard", { abortPendingStarts: true });
        const discarded = await deps.intakeRepository.discard(learnerId, intakeId);
        if (!discarded) {
          const current = await requireOwnedIntake(learnerId, intakeId);
          throw new ConflictError(`Intake is already ${current.status} and cannot be modified`, {
            code: "INTAKE_NOT_ACTIVE",
          });
        }
        const activeEntry = registry.abort(intakeId, "discard", { abortPendingStarts: true }) ?? preEntry;
        if (activeEntry) {
          await activeEntry.releaseQuotaOnce();
          await activeEntry.promise.catch(() => {});
        }
        return serializeIntake(discarded);
      }
      finally {
        releaseDiscard();
      }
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

      const result = await deps.intakeRepository.startPathTransaction({
        learnerId,
        intakeId,
        draftPath: validated.data,
      });
      const activeEntry = registry.abort(intakeId, "completed", { abortPendingStarts: true });
      if (activeEntry) {
        await activeEntry.releaseQuotaOnce();
        await activeEntry.promise.catch(() => {});
      }
      return result;
    },
  };
}
