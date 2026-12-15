import type { IntakeBrief } from "@/core/ports/ai.port";
import type { AppDatabase } from "@/infra/db/client";
import type {
  ChapterSummaryRecord,
  ChapterSummaryRepository,
  ChapterSummarySource,
} from "@/modules/summaries/summaries.repository";
import { and, asc, eq, inArray } from "drizzle-orm";

import { IntakeBriefSchema } from "@/core/ports/ai.port";
import {
  chapter as chapterTable,
  intake as intakeTable,
  path as pathTable,
  stepNote as stepNoteTable,
  step as stepTable,
} from "@/infra/db/schema";

function parseBriefJson(raw: string | null): IntakeBrief | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    const validated = IntakeBriefSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  }
  catch {
    return null;
  }
}

export function createDrizzleChapterSummaryRepository(db: AppDatabase): ChapterSummaryRepository {
  return {
    async findSummaryForLearner(
      learnerId: string,
      chapterId: string,
    ): Promise<ChapterSummaryRecord | null> {
      const rows = await db
        .select({
          chapterId: chapterTable.id,
          summaryMarkdown: chapterTable.summaryMarkdown,
          summaryGeneratedAt: chapterTable.summaryGeneratedAt,
        })
        .from(chapterTable)
        .innerJoin(pathTable, eq(chapterTable.pathId, pathTable.id))
        .where(and(eq(chapterTable.id, chapterId), eq(pathTable.learnerId, learnerId)))
        .limit(1);

      return rows[0] ?? null;
    },

    async findChapterSourceForLearner(
      learnerId: string,
      chapterId: string,
    ): Promise<ChapterSummarySource | null> {
      const chapterRows = await db
        .select({
          chapterId: chapterTable.id,
          pathId: pathTable.id,
          pathTitle: pathTable.title,
          intakeBriefJson: intakeTable.briefJson,
          chapterTitle: chapterTable.title,
          chapterDescription: chapterTable.description,
          summaryMarkdown: chapterTable.summaryMarkdown,
          summaryGeneratedAt: chapterTable.summaryGeneratedAt,
        })
        .from(chapterTable)
        .innerJoin(pathTable, eq(chapterTable.pathId, pathTable.id))
        .leftJoin(intakeTable, eq(pathTable.intakeId, intakeTable.id))
        .where(and(eq(chapterTable.id, chapterId), eq(pathTable.learnerId, learnerId)))
        .limit(1);

      const target = chapterRows[0];
      if (!target) {
        return null;
      }

      const stepRows = await db
        .select({
          id: stepTable.id,
          orderIndex: stepTable.orderIndex,
          title: stepTable.title,
          studyBriefMarkdown: stepTable.studyBriefMarkdown,
          studyGuideMarkdown: stepTable.studyGuideMarkdown,
        })
        .from(stepTable)
        .where(eq(stepTable.chapterId, target.chapterId))
        .orderBy(asc(stepTable.orderIndex), asc(stepTable.id));

      const stepIds = stepRows.map(s => s.id);
      const noteRows = stepIds.length > 0
        ? await db
            .select({
              stepId: stepNoteTable.stepId,
              contentMarkdown: stepNoteTable.contentMarkdown,
            })
            .from(stepNoteTable)
            .where(
              and(
                eq(stepNoteTable.learnerId, learnerId),
                inArray(stepNoteTable.stepId, stepIds),
              ),
            )
        : [];

      const noteByStepId = new Map<string, string>();
      for (const note of noteRows) {
        const trimmed = note.contentMarkdown.trim();
        if (trimmed.length > 0) {
          noteByStepId.set(note.stepId, trimmed);
        }
      }

      return {
        chapterId: target.chapterId,
        pathId: target.pathId,
        pathTitle: target.pathTitle,
        intakeBrief: parseBriefJson(target.intakeBriefJson),
        chapterTitle: target.chapterTitle,
        chapterDescription: target.chapterDescription,
        summaryMarkdown: target.summaryMarkdown,
        summaryGeneratedAt: target.summaryGeneratedAt,
        steps: stepRows.map(step => ({
          id: step.id,
          orderIndex: step.orderIndex,
          title: step.title,
          studyBriefMarkdown: step.studyBriefMarkdown,
          studyGuideMarkdown: step.studyGuideMarkdown,
          noteMarkdown: noteByStepId.get(step.id) ?? null,
        })),
      };
    },

    async saveSummaryForLearner(
      learnerId: string,
      chapterId: string,
      summaryMarkdown: string,
      generatedAt: Date,
    ): Promise<ChapterSummaryRecord | null> {
      const owned = await this.findSummaryForLearner(learnerId, chapterId);
      if (!owned) {
        return null;
      }

      const updated = await db
        .update(chapterTable)
        .set({
          summaryMarkdown,
          summaryGeneratedAt: generatedAt,
        })
        .where(eq(chapterTable.id, chapterId))
        .returning({
          chapterId: chapterTable.id,
          summaryMarkdown: chapterTable.summaryMarkdown,
          summaryGeneratedAt: chapterTable.summaryGeneratedAt,
        });

      return updated[0] ?? null;
    },
  };
}
