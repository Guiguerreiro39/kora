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
import type { AiPort, DraftPath, RawDraftPath } from "@/core/ports/ai.port";
import type { UrlReachabilityPort } from "@/core/ports/url-reachability.port";
import {
  AppError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "@/core/errors";
import { createIntakeGenerationRegistry } from "@/core/intake-generation-registry";
import { DraftPathSchema } from "@/core/ports/ai.port";
import { isSafeHttpsUrl } from "@/core/ports/url-reachability.port";

const AUTO_GENERATE_USER_TURN_THRESHOLD = 4;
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

export interface GenerateDraftPathResult {
  intake: IntakeView;
  draftPath: DraftPath;
  verificationSummary: UrlVerificationSummary;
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

type TopicIntentKind = "empty" | "improve" | "learn" | "prepare" | "build" | "general" | "topic" | "sentence";

interface ParsedTopicIntent {
  kind: TopicIntentKind;
  subject: string;
}

const PROPER_LANGUAGE_WORDS = new Set([
  "arabic",
  "chinese",
  "dutch",
  "english",
  "french",
  "german",
  "greek",
  "hebrew",
  "hindi",
  "italian",
  "japanese",
  "korean",
  "latin",
  "mandarin",
  "polish",
  "portuguese",
  "russian",
  "spanish",
  "swedish",
  "turkish",
  "vietnamese",
]);

function formatExtractedSubject(raw: string): string {
  const cleaned = raw.trim().replace(/^my\s+/i, "").replace(/[.!?]+$/g, "").trim();
  if (!cleaned) {
    return "";
  }
  const words = cleaned.split(/\s+/);
  if (words.length === 1 && cleaned === cleaned.toLowerCase()) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  return words
    .map((word) => {
      const lower = word.toLowerCase();
      if (PROPER_LANGUAGE_WORDS.has(lower) && word === lower) {
        return word.charAt(0).toUpperCase() + word.slice(1);
      }
      return word;
    })
    .join(" ");
}

const IMPROVE_INTENT_RE = /^(?:(?:i(?:'d| would)? (?:want|like|love|need) to|i(?:'m| am) (?:trying|looking|hoping) to|help me|can you help me|how (?:do i|can i|to)) )?(?:improve|get better at|level up(?: (?:in|at|on))?|brush up on|sharpen|strengthen|practice|work on) (?:my )?(\S.*)$/i;
const LEARN_INTENT_RE = /^(?:(?:i(?:'d| would)? (?:want|like|love|need) to|i(?:'m| am) (?:trying|looking|hoping) to|help me|teach me|can you (?:help me|teach me)|how (?:do i|can i|to)) )?(?:learn(?: about| how to)?|study|understand|master|pick up|dive into|explore|get into|start learning) (\S.*)$/i;
const PREPARE_INTENT_RE = /^(?:(?:i(?:'d| would)? (?:want|like|love|need) to|i(?:'m| am) (?:trying|looking|hoping) to|help me|can you help me) )?(?:prepare|prep|study) for (\S.*)$/i;
const BUILD_INTENT_RE = /^(?:(?:i(?:'d| would)? (?:want|like|love|need) to|i(?:'m| am) (?:trying|looking|hoping) to|help me|teach me|how (?:do i|can i|to)) )?(?:build|create|write) (\S.*)$/i;
const GENERAL_LEAD_IN_RE = /^(?:i(?:'d| would)? (?:want|like|love|need) to|i(?:'m| am) (?:trying|looking|hoping) to|help me with|teach me(?: about)?) (\S.*)$/i;
const CONVERSATIONAL_SENTENCE_RE = /\b(?:i|i'm|i'd|i've|my|me|we|our)\b|^(?:how|what|why|can|could|should)\b|\?$/i;

export function parseTopicIntent(rawTopic: string): ParsedTopicIntent {
  const cleaned = rawTopic.trim().replace(/\s+/g, " ").replace(/[.!]+$/g, "").trim();
  if (!cleaned) {
    return { kind: "empty", subject: "" };
  }

  const improveMatch = cleaned.match(IMPROVE_INTENT_RE);
  if (improveMatch?.[1]) {
    const subject = formatExtractedSubject(improveMatch[1]);
    if (subject) {
      return { kind: "improve", subject };
    }
  }

  const prepareMatch = cleaned.match(PREPARE_INTENT_RE);
  if (prepareMatch?.[1]) {
    const subject = formatExtractedSubject(prepareMatch[1]);
    if (subject) {
      return { kind: "prepare", subject };
    }
  }

  const buildMatch = cleaned.match(BUILD_INTENT_RE);
  if (buildMatch?.[1]) {
    const subject = formatExtractedSubject(buildMatch[1]);
    if (subject) {
      return { kind: "build", subject };
    }
  }

  const learnMatch = cleaned.match(LEARN_INTENT_RE);
  if (learnMatch?.[1]) {
    const subject = formatExtractedSubject(learnMatch[1]);
    if (subject) {
      return { kind: "learn", subject };
    }
  }

  const generalMatch = cleaned.match(GENERAL_LEAD_IN_RE);
  if (generalMatch?.[1]) {
    const subject = formatExtractedSubject(generalMatch[1]);
    if (subject && subject.length <= 55 && !/\b(?:i|i'm|i'd|my|we|our)\b/i.test(subject)) {
      return { kind: "general", subject };
    }
    return { kind: "sentence", subject: "" };
  }

  if (cleaned.length > 65 || CONVERSATIONAL_SENTENCE_RE.test(cleaned)) {
    return { kind: "sentence", subject: "" };
  }

  return { kind: "topic", subject: formatExtractedSubject(cleaned) };
}

function joinNaturalList(parts: string[]): string {
  if (parts.length === 0) {
    return "";
  }
  if (parts.length === 1) {
    return parts[0]!;
  }
  if (parts.length === 2) {
    return `${parts[0]} and ${parts[1]}`;
  }
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

export function buildInitialAssistantPrompt(
  topic: string,
  context?: { experience?: string; pace?: string; focus?: string },
): string {
  const parsed = parseTopicIntent(topic);
  const experience = context?.experience?.trim() || "";
  const pace = context?.pace?.trim() || "";
  const focus = context?.focus?.trim() || "";

  const contextParts: string[] = [];
  if (experience) {
    contextParts.push(`${experience} experience`);
  }
  if (pace) {
    contextParts.push(`${pace} per week`);
  }
  if (focus) {
    contextParts.push(`a ${focus} focus`);
  }
  const contextClause = contextParts.length > 0
    ? `, tailored for ${joinNaturalList(contextParts)}`
    : "";

  if (parsed.kind === "empty") {
    if (contextParts.length > 0) {
      return `Got it—we'll tailor this Path for ${joinNaturalList(contextParts)}. What topic or goal would you like to learn?`;
    }
    return "What topic would you like to learn? Tell me the subject and your current background so I can tailor your Path.";
  }

  let opener: string;
  switch (parsed.kind) {
    case "improve":
      opener = `Got it—let's build a Path to help you improve your ${parsed.subject}`;
      break;
    case "learn":
      opener = `Got it—let's design a Path for ${parsed.subject}`;
      break;
    case "prepare":
      opener = `Got it—let's build a Path to help you prepare for ${parsed.subject}`;
      break;
    case "build":
      opener = `Got it—let's design a Path to help you build ${parsed.subject}`;
      break;
    case "general":
      opener = `Got it—let's design a Path around ${parsed.subject}`;
      break;
    case "sentence":
      opener = "Got it—that's a clear goal to work from";
      break;
    case "topic":
    default:
      opener = `Let's design your ${parsed.subject} Path`;
      break;
  }

  let question: string;
  if (experience) {
    question = parsed.kind === "prepare"
      ? "Which areas feel most challenging right now, and what target or timeline are you working toward?"
      : "What concrete outcome or milestone do you want to reach by the end of this Path?";
  }
  else if (parsed.kind === "prepare") {
    question = "What is your current background, and what target or timeline are you working toward?";
  }
  else if (parsed.kind === "build") {
    question = "What is your current background, and what do you want the finished result to cover?";
  }
  else if (parsed.kind === "topic") {
    question = "What is your current background with it, and what do you want to be able to do once you finish?";
  }
  else {
    question = "Where are you starting from right now, and what concrete outcome do you want to reach?";
  }

  return `${opener}${contextClause}. ${question}`;
}

type DroppedUrlReason = "root-domain homepage" | "unreachable" | "invalid-url";

interface DroppedResourceEntry {
  url: string;
  reason: DroppedUrlReason;
}

interface StepVerificationReport {
  stepTitle: string;
  keptCount: number;
  droppedEntries: DroppedResourceEntry[];
}

interface VerifiedDraftCandidate {
  draftPath: DraftPath;
  verificationSummary: UrlVerificationSummary;
  stepReports: StepVerificationReport[];
  zeroResourceStepCount: number;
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
      title: ch.title,
      description: ch.description,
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

  const zeroResourceStepCount = stepReports.filter(r => r.keptCount === 0).length;
  const keptRatio = checked > 0 ? kept / checked : 0;
  const droppedRatio = checked > 0 ? dropped / checked : 0;

  return {
    draftPath: validated.data,
    verificationSummary: { checked, kept, dropped },
    stepReports,
    zeroResourceStepCount,
    keptRatio,
    droppedRatio,
  };
}

function hasVerificationQualityFailure(candidate: VerifiedDraftCandidate): boolean {
  return candidate.zeroResourceStepCount > 0 || candidate.droppedRatio > MAX_DROPPED_URL_RATIO;
}

function isBetterDraftCandidate(
  next: VerifiedDraftCandidate,
  currentBest: VerifiedDraftCandidate | null,
): boolean {
  if (!currentBest) {
    return true;
  }
  if (next.zeroResourceStepCount !== currentBest.zeroResourceStepCount) {
    return next.zeroResourceStepCount < currentBest.zeroResourceStepCount;
  }
  if (next.keptRatio !== currentBest.keptRatio) {
    return next.keptRatio > currentBest.keptRatio;
  }
  return next.verificationSummary.kept >= currentBest.verificationSummary.kept;
}

function buildVerificationRetryFeedback(candidate: VerifiedDraftCandidate): string {
  const issues: string[] = [];

  if (candidate.verificationSummary.checked > 0 && candidate.droppedRatio > MAX_DROPPED_URL_RATIO) {
    const pct = Math.round(candidate.droppedRatio * 100);
    issues.push(
      `${candidate.verificationSummary.dropped} of ${candidate.verificationSummary.checked} Resource URLs were rejected (${pct}% dropped).`,
    );
  }

  for (const report of candidate.stepReports) {
    if (report.keptCount === 0 || report.droppedEntries.length > 0) {
      if (report.droppedEntries.length > 0) {
        const droppedDesc = report.droppedEntries
          .map(entry => `${entry.url} (${entry.reason})`)
          .join(", ");
        issues.push(
          `Step "${report.stepTitle}" (${report.keptCount} valid Resources left): dropped ${droppedDesc}.`,
        );
      }
      else {
        issues.push(
          `Step "${report.stepTitle}" has 0 valid Resources. Provide at least 1 verifiable deep-linked HTTPS Resource.`,
        );
      }
    }
  }

  issues.push(
    "Replace every rejected or missing Resource with a reachable, deep-linked https:// URL (never use bare root-domain homepages except single-page interactive \"lab\" tools), and keep studyBriefMarkdown tied directly to the surviving Resources.",
  );

  return issues.join("\n");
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
    if (err.code === "AI_INVALID_OUTPUT" || err.code === "DRAFT_PATH_INVALID") {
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

  async function recoverLearnerStaleIfNeeded(learnerId?: string): Promise<number> {
    const current = now();
    const staleBefore = new Date(current.getTime() - staleGenerationMs);
    return deps.intakeRepository.recoverStaleGenerations({
      learnerId,
      staleBefore,
      errorMessage: STALE_GENERATION_ERROR_MESSAGE,
      now: current,
    });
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
      const recovered = await recoverLearnerStaleIfNeeded(learnerId);
      if (recovered > 0) {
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
    instruction?: string,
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
      let lastErr: unknown;
      let bestCandidate: VerifiedDraftCandidate | null = null;
      let retryFeedback: string | undefined;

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
              const rawDraft = await deps.ai.generateDraftPath({
                topic: intake.topic,
                messages: intake.messages.map(m => ({ role: m.role, content: m.content })),
                existingDraft: intake.draftPath,
                instruction,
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
        }
        finally {
          clearTimeout(timeoutTimer);
        }
      }

      if (!controller.signal.aborted && bestCandidate) {
        await saveDraftAndSettleQuota(bestCandidate.draftPath);
        return;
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

    const jobPromise = run().finally(() => {
      registry.delete(intake.id, entry);
    });
    entry.promise = jobPromise;
    registry.abort(intake.id, "superseded");
    registry.register(entry);
  }

  async function generateDraftForActiveIntake(
    intake: IntakeRecord,
    instruction?: string,
    signal?: AbortSignal,
    existingReservation?: AiQuotaReservation,
  ): Promise<GenerateDraftPathResult> {
    const reservation = existingReservation ?? await deps.aiQuota.reserveSlot(intake.learnerId, "draft_path");

    let draftPath: DraftPath;
    let verificationSummary: UrlVerificationSummary;
    try {
      const rawDraft = await deps.ai.generateDraftPath({
        topic: intake.topic,
        messages: intake.messages.map(m => ({ role: m.role, content: m.content })),
        existingDraft: intake.draftPath,
        instruction,
        signal,
      });

      const verified = await verifyAndValidateDraftPath(
        rawDraft,
        deps.urlReachability,
        signal,
      );
      draftPath = verified.draftPath;
      verificationSummary = verified.verificationSummary;
    }
    catch (err) {
      await deps.aiQuota.releaseSlot(reservation.eventId).catch(() => {});
      throw err;
    }

    const updated = await deps.intakeRepository.saveDraftPath(
      intake.learnerId,
      intake.id,
      draftPath,
    );
    if (!updated) {
      const current = await deps.intakeRepository.findByIdForLearner(intake.learnerId, intake.id);
      if (!current) {
        throw new NotFoundError("Intake not found");
      }
      throw new ConflictError(`Intake is already ${current.status} and cannot be modified`, {
        code: "INTAKE_NOT_ACTIVE",
      });
    }

    return {
      intake: serializeIntake(updated),
      draftPath,
      verificationSummary,
    };
  }

  return {
    shutdown: () => registry.shutdown(),
    drain: () => registry.shutdown(),
    recoverOrphanedGenerations: () => deps.intakeRepository.recoverStaleGenerations({
      errorMessage: "Draft Path generation was interrupted by a server restart. Please retry.",
      now: now(),
    }),

    async createIntake(
      learnerId: string,
      topicOrOptions?: string | CreateIntakeOptions,
    ): Promise<IntakeView> {
      const options: CreateIntakeOptions = typeof topicOrOptions === "string"
        ? { topic: topicOrOptions }
        : (topicOrOptions ?? {});
      const topic = (options.topic ?? "").trim();
      const record = await deps.intakeRepository.create({
        learnerId,
        topic,
        initialAssistantMessage: buildInitialAssistantPrompt(topic, {
          experience: options.experience,
          pace: options.pace,
          focus: options.focus,
        }),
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
        const recovered = await recoverLearnerStaleIfNeeded(learnerId);
        if (recovered > 0) {
          registry.abort(record.id, "stale");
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

    async prepareMessageStream(learnerId: string, intakeId: string, rawContent: string) {
      const content = rawContent.trim();
      const existing = await requireActiveAndIdleIntake(learnerId, intakeId);
      const shouldRefineDraft = existing.draftPath !== null;

      // Atomically reserve quotas BEFORE streaming starts so callers get a clean 429 JSON error
      // and concurrent callers cannot bypass limits.
      const chatReservation = await deps.aiQuota.reserveSlot(learnerId, "intake_chat");
      let draftReservation: AiQuotaReservation | undefined;
      if (shouldRefineDraft) {
        try {
          draftReservation = await deps.aiQuota.reserveSlot(learnerId, "draft_path");
        }
        catch (err) {
          await deps.aiQuota.releaseSlot(chatReservation.eventId).catch(() => {});
          throw err;
        }
      }

      let resolvedTopic = existing.topic;
      let userMessage: IntakeMessageRecord;
      try {
        if (!resolvedTopic) {
          resolvedTopic = content.slice(0, 160);
          await deps.intakeRepository.updateTopic(learnerId, intakeId, resolvedTopic);
        }
        userMessage = await deps.intakeRepository.appendMessage(intakeId, "user", content);
      }
      catch (err) {
        await deps.aiQuota.releaseSlot(chatReservation.eventId).catch(() => {});
        if (draftReservation) {
          await deps.aiQuota.releaseSlot(draftReservation.eventId).catch(() => {});
        }
        throw err;
      }

      const conversation = [
        ...existing.messages.map(m => ({ role: m.role, content: m.content })),
        { role: "user" as const, content: userMessage.content },
      ];

      const userTurnCount = conversation.filter(m => m.role === "user").length;
      const shouldAutoGenerateDraft = !shouldRefineDraft && userTurnCount >= AUTO_GENERATE_USER_TURN_THRESHOLD;
      const shouldGenerateDraft = shouldRefineDraft || shouldAutoGenerateDraft;
      let draftReservationConsumed = false;

      return {
        intakeId,
        learnerId,
        topic: resolvedTopic,
        existingDraft: existing.draftPath,
        conversation,
        shouldRefineDraft,
        shouldAutoGenerateDraft,
        shouldGenerateDraft,
        streamChunks: (signal?: AbortSignal) => deps.ai.streamIntakeReply({
          topic: resolvedTopic,
          messages: conversation,
          existingDraft: existing.draftPath,
          signal,
        }),
        releaseChatQuota: async () => {
          await deps.aiQuota.releaseSlot(chatReservation.eventId).catch(() => {});
        },
        releaseUnusedDraftQuota: async () => {
          if (draftReservation && !draftReservationConsumed) {
            draftReservationConsumed = true;
            await deps.aiQuota.releaseSlot(draftReservation.eventId).catch(() => {});
          }
        },
        finalizeAssistantMessage: async (assistantContent: string): Promise<IntakeView> => {
          const text = assistantContent.trim() || "Ready to generate your Draft Path whenever you are.";
          await deps.intakeRepository.appendMessage(intakeId, "assistant", text);
          const refreshed = await requireOwnedIntake(learnerId, intakeId);
          return serializeIntake(refreshed);
        },
        generateOrRefineDraft: async (signal?: AbortSignal): Promise<GenerateDraftPathResult> => {
          draftReservationConsumed = true;
          let refreshed: IntakeRecord;
          try {
            refreshed = await requireActiveIntake(learnerId, intakeId);
          }
          catch (err) {
            if (draftReservation) {
              await deps.aiQuota.releaseSlot(draftReservation.eventId).catch(() => {});
            }
            throw err;
          }
          return generateDraftForActiveIntake(
            refreshed,
            shouldRefineDraft ? content : undefined,
            signal,
            draftReservation,
          );
        },
      };
    },

    async generateDraftPath(
      learnerId: string,
      intakeId: string,
      instruction?: string,
    ): Promise<IntakeView> {
      await recoverLearnerStaleIfNeeded(learnerId);
      await requireActiveAndIdleIntake(learnerId, intakeId);

      const activeCount = await deps.intakeRepository.countActiveGenerations(learnerId);
      if (activeCount >= MAX_CONCURRENT_GENERATIONS_PER_LEARNER) {
        throw new ConflictError(
          "You already have 2 Draft Paths generating. Wait for one to finish before starting another.",
          { code: "MAX_CONCURRENT_GENERATIONS" },
        );
      }

      const reservation = await deps.aiQuota.reserveSlot(learnerId, "draft_path");
      const started = await deps.intakeRepository.startGeneration({
        learnerId,
        intakeId,
        startedAt: now(),
        maxConcurrentForLearner: MAX_CONCURRENT_GENERATIONS_PER_LEARNER,
      });

      if (!started) {
        await deps.aiQuota.releaseSlot(reservation.eventId).catch(() => {});
        await requireActiveAndIdleIntake(learnerId, intakeId);
        throw new ConflictError(
          "You already have 2 Draft Paths generating. Wait for one to finish before starting another.",
          { code: "MAX_CONCURRENT_GENERATIONS" },
        );
      }

      startBackgroundGeneration(started, reservation, instruction);
      return serializeIntake(started);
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

      return deps.intakeRepository.startPathTransaction({
        learnerId,
        intakeId,
        draftPath: validated.data,
      });
    },
  };
}
