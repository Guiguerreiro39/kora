import type { ChapterSummaryRecord, ChapterSummaryRepository } from "./summaries.repository";
import type { ChapterSummaryViewDto } from "./summaries.schema";
import type { AiQuotaService } from "@/core/ai-quota";
import type { AiPort } from "@/core/ports/ai.port";
import type { PathRepository } from "@/modules/paths/paths.repository";
import { ConflictError, NotFoundError, ServiceUnavailableError } from "@/core/errors";
import { derivePathProgress } from "@/modules/paths/domain/derive";

export interface ChapterSummaryServiceDeps {
  chapterSummaryRepository: ChapterSummaryRepository;
  pathRepository?: PathRepository;
  ai: AiPort;
  aiQuota: AiQuotaService;
  clock?: () => Date;
}

export type PreparedChapterSummaryStream
  = | {
    cached: true;
    summary: ChapterSummaryViewDto;
  }
  | {
    cached: false;
    streamChunks: (signal?: AbortSignal) => AsyncIterable<string>;
    finalizeSummary: (markdown: string) => Promise<ChapterSummaryViewDto>;
    releaseQuota: () => Promise<void>;
  };

function serializeSummary(record: ChapterSummaryRecord): ChapterSummaryViewDto {
  return {
    chapterId: record.chapterId,
    summaryMarkdown: record.summaryMarkdown,
    summaryGeneratedAt: record.summaryGeneratedAt ? record.summaryGeneratedAt.toISOString() : null,
  };
}

export function createChapterSummaryService(deps: ChapterSummaryServiceDeps) {
  const now = deps.clock ?? (() => new Date());

  return {
    async getChapterSummary(learnerId: string, chapterId: string): Promise<ChapterSummaryViewDto> {
      const record = await deps.chapterSummaryRepository.findSummaryForLearner(learnerId, chapterId);
      if (!record) {
        throw new NotFoundError("Chapter not found");
      }
      return serializeSummary(record);
    },

    async prepareSummaryStream(
      learnerId: string,
      chapterId: string,
      options: { regenerate?: boolean } = {},
    ): Promise<PreparedChapterSummaryStream> {
      const source = await deps.chapterSummaryRepository.findChapterSourceForLearner(learnerId, chapterId);
      if (!source) {
        throw new NotFoundError("Chapter not found");
      }

      const regenerate = options.regenerate === true;
      const hasCachedSummary = source.summaryMarkdown !== null && source.summaryMarkdown.trim().length > 0;

      if (hasCachedSummary && !regenerate) {
        return {
          cached: true,
          summary: {
            chapterId: source.chapterId,
            summaryMarkdown: source.summaryMarkdown,
            summaryGeneratedAt: source.summaryGeneratedAt ? source.summaryGeneratedAt.toISOString() : null,
          },
        };
      }

      if (!hasCachedSummary && deps.pathRepository) {
        const [path, completions] = await Promise.all([
          deps.pathRepository.findByIdForLearner(learnerId, source.pathId),
          deps.pathRepository.listCompletionsByLearner(learnerId),
        ]);
        if (path) {
          const view = derivePathProgress(path, [path], completions, now());
          const targetChapter = view.chapters.find(chapter => chapter.id === chapterId);
          const reached = targetChapter
            ? (
                targetChapter.isCurrent
                || targetChapter.done > 0
                || targetChapter.steps.some(
                  step => step.lockState === "unlocked" || step.completedAt !== null,
                )
              )
            : false;

          if (!reached) {
            throw new ConflictError(
              "Reach this Chapter first by unlocking at least one Step before generating a Chapter Summary.",
              { code: "CHAPTER_NOT_REACHED" },
            );
          }
        }
      }

      // Atomically reserve per-Learner chapter_summary quota BEFORE starting SSE stream so callers
      // receive a clean 429 JSON error and failed streams before output can release the slot.
      const reservation = await deps.aiQuota.reserveSlot(learnerId, "chapter_summary");

      const aiSteps = source.steps.map(step => ({
        title: step.title,
        studyBriefMarkdown: step.studyBriefMarkdown,
        noteMarkdown: step.noteMarkdown,
      }));

      return {
        cached: false,
        streamChunks: (signal?: AbortSignal) => deps.ai.streamChapterSummary({
          pathTitle: source.pathTitle,
          chapterTitle: source.chapterTitle,
          chapterDescription: source.chapterDescription,
          steps: aiSteps,
          signal,
        }),
        releaseQuota: async () => {
          await deps.aiQuota.releaseSlot(reservation.eventId).catch(() => {});
        },
        finalizeSummary: async (rawMarkdown: string): Promise<ChapterSummaryViewDto> => {
          const trimmed = rawMarkdown.trim();
          if (!trimmed) {
            throw new ServiceUnavailableError("AI returned an empty Chapter Summary. Please try again.", {
              code: "AI_EMPTY_OUTPUT",
            });
          }

          const saved = await deps.chapterSummaryRepository.saveSummaryForLearner(
            learnerId,
            chapterId,
            trimmed,
            now(),
          );
          if (!saved) {
            throw new NotFoundError("Chapter not found");
          }

          return serializeSummary(saved);
        },
      };
    },
  };
}
