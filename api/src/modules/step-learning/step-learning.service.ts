import type { StepLearningRepository, StepTutorMessageRecord } from "./step-learning.repository";
import type {
  ResetStepTutorResultDto,
  StepTutorMessageViewDto,
  StepTutorThreadViewDto,
  StudyGuideResultDto,
} from "./step-learning.schema";
import type { AiQuotaReservation, AiQuotaService } from "@/core/ai-quota";
import type { AiPort } from "@/core/ports/ai.port";
import type { IntakeRepository } from "@/modules/intakes/intakes.repository";
import type { NoteRepository } from "@/modules/notes/notes.repository";
import type { ChapterRecord, PathRecord, StepRecord } from "@/modules/paths/domain/types";
import type { PathRepository } from "@/modules/paths/paths.repository";
import type { QuizRepository } from "@/modules/quizzes/quizzes.repository";
import { ConflictError, NotFoundError, ServiceUnavailableError } from "@/core/errors";
import { derivePathProgress } from "@/modules/paths/domain/derive";

export interface StepLearningServiceDeps {
  pathRepository: PathRepository;
  stepLearningRepository: StepLearningRepository;
  intakeRepository: IntakeRepository;
  noteRepository: NoteRepository;
  quizRepository: QuizRepository;
  ai: AiPort;
  aiQuota: AiQuotaService;
  clock?: () => Date;
}

export interface PreparedStudyGuideStream {
  streamChunks: (signal?: AbortSignal) => AsyncIterable<string>;
  finalizeStudyGuide: (rawMarkdown: string) => Promise<StudyGuideResultDto>;
  releaseQuota: () => Promise<void>;
  releaseLock: () => void;
}

export interface PreparedTutorStream {
  streamChunks: (signal?: AbortSignal) => AsyncIterable<string>;
  finalizeTurn: (rawReply: string) => Promise<{
    userMessage: StepTutorMessageViewDto;
    assistantMessage: StepTutorMessageViewDto;
    messages: StepTutorMessageViewDto[];
  }>;
  releaseQuota: () => Promise<void>;
}

interface ResolvedOwnedStep {
  path: PathRecord;
  chapter: ChapterRecord;
  step: StepRecord;
  locked: boolean;
  completedChapterStepTitles: string[];
}

function serializeTutorMessage(record: StepTutorMessageRecord): StepTutorMessageViewDto {
  return {
    id: record.id,
    role: record.role,
    content: record.content,
    orderIndex: record.orderIndex,
    createdAt: record.createdAt.toISOString(),
  };
}

export function createStepLearningService(deps: StepLearningServiceDeps) {
  const now = deps.clock ?? (() => new Date());
  const activeStudyGuideStreams = new Set<string>();

  async function resolveOwnedStep(
    learnerId: string,
    pathId: string,
    stepId: string,
  ): Promise<ResolvedOwnedStep> {
    const [allPaths, completions] = await Promise.all([
      deps.pathRepository.listByLearner(learnerId),
      deps.pathRepository.listCompletionsByLearner(learnerId),
    ]);

    const path = allPaths.find(entry => entry.id === pathId);
    if (!path) {
      throw new NotFoundError(`Unknown path "${pathId}"`);
    }

    const chapter = path.chapters.find(entry => entry.steps.some(s => s.id === stepId));
    const step = chapter?.steps.find(entry => entry.id === stepId);
    if (!chapter || !step) {
      throw new NotFoundError(`Unknown step "${stepId}"`);
    }

    const view = derivePathProgress(path, allPaths, completions, now());
    const stepView = view.chapters.flatMap(ch => ch.steps).find(s => s.id === stepId);
    const completionSet = new Set(completions.map(c => c.stepId));
    const completedChapterStepTitles = chapter.steps
      .filter(s => s.id !== stepId && completionSet.has(s.id))
      .map(s => s.title);

    return {
      path,
      chapter,
      step,
      locked: stepView?.lockState === "locked",
      completedChapterStepTitles,
    };
  }

  async function loadIntakeBrief(learnerId: string, intakeId: string | null | undefined) {
    if (!intakeId) {
      return null;
    }
    const intake = await deps.intakeRepository.findByIdForLearner(learnerId, intakeId);
    return intake?.brief ?? null;
  }

  return {
    async prepareStudyGuideStream(
      learnerId: string,
      pathId: string,
      stepId: string,
    ): Promise<PreparedStudyGuideStream> {
      const { path, chapter, step, locked } = await resolveOwnedStep(learnerId, pathId, stepId);

      if (locked) {
        throw new ConflictError(
          "Step is locked. Complete earlier Steps in order before generating a Study Guide.",
          { code: "STEP_LOCKED" },
        );
      }

      const lockKey = `${learnerId}:${stepId}`;
      if (activeStudyGuideStreams.has(lockKey)) {
        throw new ConflictError(
          "Study Guide generation is already in progress for this Step.",
          { code: "STUDY_GUIDE_GENERATING" },
        );
      }
      activeStudyGuideStreams.add(lockKey);

      let lockReleased = false;
      const releaseLock = () => {
        if (!lockReleased) {
          lockReleased = true;
          activeStudyGuideStreams.delete(lockKey);
        }
      };

      let reservation: AiQuotaReservation | null = null;
      try {
        reservation = await deps.aiQuota.reserveSlot(learnerId, "study_guide");
        const intakeBrief = await loadIntakeBrief(learnerId, path.intakeId);
        const activeReservation = reservation;

        const resources = step.resources.map(res => ({
          title: res.title,
          url: res.url,
          kind: res.kind,
        }));

        return {
          releaseLock,
          releaseQuota: async () => {
            await deps.aiQuota.releaseSlot(activeReservation.eventId).catch(() => {});
          },
          streamChunks: (signal?: AbortSignal) => deps.ai.streamStudyGuide({
            pathTitle: path.title,
            pathDescription: path.description,
            intakeBrief,
            chapterTitle: chapter.title,
            chapterDescription: chapter.description,
            stepTitle: step.title,
            stepXp: step.xp,
            studyBriefMarkdown: step.studyBriefMarkdown,
            completionMode: step.completionMode,
            resources,
            signal,
          }),
          finalizeStudyGuide: async (rawMarkdown: string): Promise<StudyGuideResultDto> => {
            const trimmed = rawMarkdown.trim();
            if (!trimmed) {
              throw new ServiceUnavailableError("AI returned an empty Study Guide. Please try again.", {
                code: "AI_EMPTY_OUTPUT",
              });
            }

            const saved = await deps.stepLearningRepository.saveStudyGuideForLearner(
              learnerId,
              pathId,
              stepId,
              trimmed,
              now(),
            );
            if (!saved) {
              throw new NotFoundError(`Unknown step "${stepId}"`);
            }

            return {
              stepId: saved.stepId,
              studyGuideMarkdown: saved.studyGuideMarkdown,
              studyGuideGeneratedAt: saved.studyGuideGeneratedAt.toISOString(),
            };
          },
        };
      }
      catch (err) {
        if (reservation) {
          await deps.aiQuota.releaseSlot(reservation.eventId).catch(() => {});
        }
        releaseLock();
        throw err;
      }
    },

    async listTutorMessages(
      learnerId: string,
      pathId: string,
      stepId: string,
    ): Promise<StepTutorThreadViewDto> {
      await resolveOwnedStep(learnerId, pathId, stepId);
      const messages = await deps.stepLearningRepository.listTutorMessages(learnerId, stepId);
      return {
        stepId,
        messages: messages.map(serializeTutorMessage),
      };
    },

    async prepareTutorStream(
      learnerId: string,
      pathId: string,
      stepId: string,
      content: string,
    ): Promise<PreparedTutorStream> {
      const { path, chapter, step, locked, completedChapterStepTitles } = await resolveOwnedStep(
        learnerId,
        pathId,
        stepId,
      );

      if (locked) {
        throw new ConflictError(
          "Step is locked. Complete earlier Steps in order before messaging the Tutor.",
          { code: "STEP_LOCKED" },
        );
      }

      const trimmedContent = content.trim();
      const reservation = await deps.aiQuota.reserveSlot(learnerId, "step_tutor");

      try {
        const [intakeBrief, noteResult, quizStatus, existingMessages] = await Promise.all([
          loadIntakeBrief(learnerId, path.intakeId),
          deps.noteRepository.findStepNoteForLearner(learnerId, stepId),
          deps.quizRepository.getQuizStatusSummaryForStep(learnerId, stepId),
          deps.stepLearningRepository.listTutorMessages(learnerId, stepId),
        ]);

        const conversation = [
          ...existingMessages.map(msg => ({ role: msg.role, content: msg.content })),
          { role: "user" as const, content: trimmedContent },
        ];
        const resources = step.resources.map(res => ({
          title: res.title,
          url: res.url,
          kind: res.kind,
        }));
        const noteMarkdown = noteResult.exists ? (noteResult.note?.contentMarkdown ?? null) : null;

        return {
          releaseQuota: async () => {
            await deps.aiQuota.releaseSlot(reservation.eventId).catch(() => {});
          },
          streamChunks: (signal?: AbortSignal) => deps.ai.streamStepTutorReply({
            pathTitle: path.title,
            pathDescription: path.description,
            intakeBrief,
            chapterTitle: chapter.title,
            chapterDescription: chapter.description,
            completedChapterStepTitles,
            stepTitle: step.title,
            studyBriefMarkdown: step.studyBriefMarkdown,
            studyGuideMarkdown: step.studyGuideMarkdown ?? null,
            completionMode: step.completionMode,
            resources,
            noteMarkdown,
            quizStatus,
            messages: conversation,
            signal,
          }),
          finalizeTurn: async (rawReply: string) => {
            const trimmedReply = rawReply.trim();
            if (!trimmedReply) {
              throw new ServiceUnavailableError("AI returned an empty Tutor reply. Please try again.", {
                code: "AI_EMPTY_OUTPUT",
              });
            }

            const userTimestamp = now();
            const assistantTimestamp = new Date(userTimestamp.getTime() + 1);
            const inserted = await deps.stepLearningRepository.appendTutorMessages(
              learnerId,
              stepId,
              [
                { role: "user", content: trimmedContent, createdAt: userTimestamp },
                { role: "assistant", content: trimmedReply, createdAt: assistantTimestamp },
              ],
            );

            if (inserted.length < 2) {
              throw new Error("Failed to persist Tutor conversation turn");
            }

            const fullThread = await deps.stepLearningRepository.listTutorMessages(learnerId, stepId);
            return {
              userMessage: serializeTutorMessage(inserted[0]!),
              assistantMessage: serializeTutorMessage(inserted[1]!),
              messages: fullThread.map(serializeTutorMessage),
            };
          },
        };
      }
      catch (err) {
        await deps.aiQuota.releaseSlot(reservation.eventId).catch(() => {});
        throw err;
      }
    },

    async resetTutorMessages(
      learnerId: string,
      pathId: string,
      stepId: string,
    ): Promise<ResetStepTutorResultDto> {
      const { locked } = await resolveOwnedStep(learnerId, pathId, stepId);
      if (locked) {
        throw new ConflictError(
          "Step is locked. Complete earlier Steps in order before resetting Tutor history.",
          { code: "STEP_LOCKED" },
        );
      }

      const deletedCount = await deps.stepLearningRepository.deleteTutorMessages(learnerId, stepId);
      return {
        stepId,
        deletedCount,
      };
    },
  };
}
