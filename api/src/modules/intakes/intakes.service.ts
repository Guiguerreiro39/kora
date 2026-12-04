import type {
  IntakeMessageRecord,
  IntakeRecord,
  IntakeRepository,
  IntakeStatus,
  StartPathTransactionResult,
} from "./intakes.repository";
import type { AiQuotaReservation, AiQuotaService } from "@/core/ai-quota";
import type { AiPort, DraftPath, RawDraftPath } from "@/core/ports/ai.port";
import type { UrlReachabilityPort } from "@/core/ports/url-reachability.port";
import { ConflictError, NotFoundError, ServiceUnavailableError, ValidationError } from "@/core/errors";
import { DraftPathSchema } from "@/core/ports/ai.port";

const AUTO_GENERATE_USER_TURN_THRESHOLD = 4;

export interface IntakeServiceDeps {
  intakeRepository: IntakeRepository;
  ai: AiPort;
  urlReachability: UrlReachabilityPort;
  aiQuota: AiQuotaService;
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
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function buildInitialAssistantPrompt(topic: string): string {
  const cleaned = topic.trim();
  if (!cleaned) {
    return "What topic would you like to learn? Tell me the subject and your current background so I can tailor your Path.";
  }
  return `Let's design your ${cleaned} Path. What is your current background or experience level with ${cleaned}, and what do you want to be able to do once you finish?`;
}

async function verifyAndValidateDraftPath(
  rawDraft: RawDraftPath,
  urlReachability: UrlReachabilityPort,
  signal?: AbortSignal,
): Promise<{ draftPath: DraftPath; verificationSummary: UrlVerificationSummary }> {
  const allUrls: string[] = [];
  for (const ch of rawDraft.chapters) {
    for (const step of ch.steps) {
      for (const res of step.resources) {
        allUrls.push(res.url);
      }
    }
  }

  const checkedMap = await urlReachability.checkUrls(allUrls, { signal });
  let checked = 0;
  let kept = 0;
  let dropped = 0;

  const filteredCandidate = {
    title: rawDraft.title,
    description: rawDraft.description,
    chapters: rawDraft.chapters.map(ch => ({
      title: ch.title,
      description: ch.description,
      steps: ch.steps.map(step => ({
        title: step.title,
        studyBriefMarkdown: step.studyBriefMarkdown,
        xp: step.xp,
        completionMode: step.completionMode,
        resources: step.resources.filter((res) => {
          checked += 1;
          const result = checkedMap.get(res.url);
          if (result?.reachable) {
            kept += 1;
            return true;
          }
          dropped += 1;
          return false;
        }).slice(0, 8),
      })),
    })),
  };

  const validated = DraftPathSchema.safeParse(filteredCandidate);
  if (!validated.success) {
    throw new ServiceUnavailableError("Generated Draft Path failed validation. Please try again.", {
      code: "DRAFT_PATH_INVALID",
      details: validated.error.issues,
    });
  }

  return {
    draftPath: validated.data,
    verificationSummary: { checked, kept, dropped },
  };
}

export function createIntakeService(deps: IntakeServiceDeps) {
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
    async createIntake(learnerId: string, rawTopic?: string): Promise<IntakeView> {
      const topic = (rawTopic ?? "").trim();
      const record = await deps.intakeRepository.create({
        learnerId,
        topic,
        initialAssistantMessage: buildInitialAssistantPrompt(topic),
      });
      return serializeIntake(record);
    },

    async listIntakes(
      learnerId: string,
      statusFilter: IntakeStatus | "all" = "in_progress",
    ): Promise<IntakeListView> {
      const records = await deps.intakeRepository.listByLearner(
        learnerId,
        statusFilter === "all" ? undefined : statusFilter,
      );
      return {
        intakes: records.map(serializeIntakeSummary),
      };
    },

    async getIntake(learnerId: string, intakeId: string): Promise<IntakeView> {
      const record = await requireOwnedIntake(learnerId, intakeId);
      return serializeIntake(record);
    },

    async discardIntake(learnerId: string, intakeId: string): Promise<IntakeView> {
      await requireActiveIntake(learnerId, intakeId);
      const discarded = await deps.intakeRepository.discard(learnerId, intakeId);
      if (!discarded) {
        const current = await requireOwnedIntake(learnerId, intakeId);
        throw new ConflictError(`Intake is already ${current.status} and cannot be modified`, {
          code: "INTAKE_NOT_ACTIVE",
        });
      }
      return serializeIntake(discarded);
    },

    async prepareMessageStream(learnerId: string, intakeId: string, rawContent: string) {
      const content = rawContent.trim();
      const existing = await requireActiveIntake(learnerId, intakeId);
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
      signal?: AbortSignal,
    ): Promise<GenerateDraftPathResult> {
      const existing = await requireActiveIntake(learnerId, intakeId);
      return generateDraftForActiveIntake(existing, instruction, signal);
    },

    async startPath(learnerId: string, intakeId: string): Promise<StartPathTransactionResult> {
      const existing = await requireActiveIntake(learnerId, intakeId);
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
