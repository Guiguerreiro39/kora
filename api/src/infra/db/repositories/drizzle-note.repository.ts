import type { AppDatabase } from "@/infra/db/client";
import type {
  DeleteStepNoteResult,
  FindStepNoteResult,
  NoteRepository,
  PathNoteItemRecord,
  PathNotesChapterRecord,
  PathNotesRecord,
  UpsertStepNoteResult,
} from "@/modules/notes/notes.repository";
import { and, asc, eq, inArray } from "drizzle-orm";

import {
  chapter as chapterTable,
  path as pathTable,
  stepNote as stepNoteTable,
  step as stepTable,
} from "@/infra/db/schema";

export function createDrizzleNoteRepository(db: AppDatabase): NoteRepository {
  async function stepExistsForLearner(learnerId: string, stepId: string): Promise<boolean> {
    const rows = await db
      .select({ id: stepTable.id })
      .from(stepTable)
      .innerJoin(chapterTable, eq(stepTable.chapterId, chapterTable.id))
      .innerJoin(pathTable, eq(chapterTable.pathId, pathTable.id))
      .where(and(eq(stepTable.id, stepId), eq(pathTable.learnerId, learnerId)))
      .limit(1);

    return rows.length > 0;
  }

  return {
    async findStepNoteForLearner(learnerId: string, stepId: string): Promise<FindStepNoteResult> {
      const exists = await stepExistsForLearner(learnerId, stepId);
      if (!exists) {
        return { exists: false };
      }

      const rows = await db
        .select({
          stepId: stepNoteTable.stepId,
          contentMarkdown: stepNoteTable.contentMarkdown,
          updatedAt: stepNoteTable.updatedAt,
        })
        .from(stepNoteTable)
        .where(and(eq(stepNoteTable.learnerId, learnerId), eq(stepNoteTable.stepId, stepId)))
        .limit(1);

      return {
        exists: true,
        note: rows[0] ?? null,
      };
    },

    async upsertStepNoteForLearner(
      learnerId: string,
      stepId: string,
      contentMarkdown: string,
      updatedAt: Date,
    ): Promise<UpsertStepNoteResult> {
      const exists = await stepExistsForLearner(learnerId, stepId);
      if (!exists) {
        return { exists: false };
      }

      await db
        .insert(stepNoteTable)
        .values({ learnerId, stepId, contentMarkdown, updatedAt })
        .onConflictDoUpdate({
          target: [stepNoteTable.learnerId, stepNoteTable.stepId],
          set: { contentMarkdown, updatedAt },
        });

      return {
        exists: true,
        note: {
          stepId,
          contentMarkdown,
          updatedAt,
        },
      };
    },

    async deleteStepNoteForLearner(learnerId: string, stepId: string): Promise<DeleteStepNoteResult> {
      const exists = await stepExistsForLearner(learnerId, stepId);
      if (!exists) {
        return { exists: false };
      }

      await db
        .delete(stepNoteTable)
        .where(and(eq(stepNoteTable.learnerId, learnerId), eq(stepNoteTable.stepId, stepId)));

      return { exists: true };
    },

    async findPathNotesForLearner(learnerId: string, pathId: string): Promise<PathNotesRecord | null> {
      const pathRows = await db
        .select({
          id: pathTable.id,
          title: pathTable.title,
        })
        .from(pathTable)
        .where(and(eq(pathTable.id, pathId), eq(pathTable.learnerId, learnerId)))
        .limit(1);

      const targetPath = pathRows[0];
      if (!targetPath) {
        return null;
      }

      const chapterRows = await db
        .select({
          id: chapterTable.id,
          orderIndex: chapterTable.orderIndex,
          title: chapterTable.title,
        })
        .from(chapterTable)
        .where(eq(chapterTable.pathId, targetPath.id))
        .orderBy(asc(chapterTable.orderIndex), asc(chapterTable.id));

      if (chapterRows.length === 0) {
        return { path: targetPath, chapters: [] };
      }

      const chapterIds = chapterRows.map(row => row.id);
      const stepRows = await db
        .select({
          id: stepTable.id,
          chapterId: stepTable.chapterId,
          orderIndex: stepTable.orderIndex,
          title: stepTable.title,
        })
        .from(stepTable)
        .where(inArray(stepTable.chapterId, chapterIds))
        .orderBy(asc(stepTable.orderIndex), asc(stepTable.id));

      if (stepRows.length === 0) {
        return { path: targetPath, chapters: [] };
      }

      const stepIds = stepRows.map(row => row.id);
      const noteRows = await db
        .select({
          stepId: stepNoteTable.stepId,
          contentMarkdown: stepNoteTable.contentMarkdown,
          updatedAt: stepNoteTable.updatedAt,
        })
        .from(stepNoteTable)
        .where(
          and(
            eq(stepNoteTable.learnerId, learnerId),
            inArray(stepNoteTable.stepId, stepIds),
          ),
        );

      const noteByStepId = new Map<string, { contentMarkdown: string; updatedAt: Date }>();
      for (const row of noteRows) {
        if (row.contentMarkdown.trim().length > 0) {
          noteByStepId.set(row.stepId, {
            contentMarkdown: row.contentMarkdown,
            updatedAt: row.updatedAt,
          });
        }
      }

      const stepsByChapterId = new Map<string, typeof stepRows>();
      for (const row of stepRows) {
        const list = stepsByChapterId.get(row.chapterId) ?? [];
        list.push(row);
        stepsByChapterId.set(row.chapterId, list);
      }

      const chapters: PathNotesChapterRecord[] = [];
      for (const [chapterIndex, chapterRow] of chapterRows.entries()) {
        const chapterSteps = stepsByChapterId.get(chapterRow.id) ?? [];
        const notes: PathNoteItemRecord[] = [];

        for (const [stepIndex, stepRow] of chapterSteps.entries()) {
          const note = noteByStepId.get(stepRow.id);
          if (note) {
            notes.push({
              stepId: stepRow.id,
              stepNumber: stepIndex + 1,
              stepOrderIndex: stepRow.orderIndex,
              stepTitle: stepRow.title,
              contentMarkdown: note.contentMarkdown,
              updatedAt: note.updatedAt,
            });
          }
        }

        if (notes.length > 0) {
          chapters.push({
            id: chapterRow.id,
            number: chapterIndex + 1,
            orderIndex: chapterRow.orderIndex,
            title: chapterRow.title,
            notes,
          });
        }
      }

      return {
        path: targetPath,
        chapters,
      };
    },
  };
}
