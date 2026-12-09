import type { AppDatabase } from "@/infra/db/client";
import type {
  AppendTutorMessageInput,
  SavedStudyGuideRecord,
  StepLearningRepository,
  StepTutorMessageRecord,
} from "@/modules/step-learning/step-learning.repository";
import { and, asc, desc, eq, sql } from "drizzle-orm";

import {
  chapter as chapterTable,
  path as pathTable,
  step as stepTable,
  stepTutorMessage as stepTutorMessageTable,
} from "@/infra/db/schema";

function mapTutorMessageRow(
  row: typeof stepTutorMessageTable.$inferSelect,
): StepTutorMessageRecord {
  return {
    id: row.id,
    learnerId: row.learnerId,
    stepId: row.stepId,
    role: row.role,
    content: row.content,
    orderIndex: row.orderIndex,
    createdAt: row.createdAt,
  };
}

export function createDrizzleStepLearningRepository(db: AppDatabase): StepLearningRepository {
  return {
    async saveStudyGuideForLearner(
      learnerId: string,
      pathId: string,
      stepId: string,
      studyGuideMarkdown: string,
      generatedAt: Date,
    ): Promise<SavedStudyGuideRecord | null> {
      const rows = await db
        .select({ id: stepTable.id })
        .from(stepTable)
        .innerJoin(chapterTable, eq(stepTable.chapterId, chapterTable.id))
        .innerJoin(pathTable, eq(chapterTable.pathId, pathTable.id))
        .where(
          and(
            eq(stepTable.id, stepId),
            eq(chapterTable.pathId, pathId),
            eq(pathTable.learnerId, learnerId),
          ),
        )
        .limit(1);

      if (rows.length === 0) {
        return null;
      }

      const [updated] = await db
        .update(stepTable)
        .set({
          studyGuideMarkdown,
          studyGuideGeneratedAt: generatedAt,
        })
        .where(eq(stepTable.id, stepId))
        .returning({
          stepId: stepTable.id,
          studyGuideMarkdown: stepTable.studyGuideMarkdown,
          studyGuideGeneratedAt: stepTable.studyGuideGeneratedAt,
        });

      if (!updated || updated.studyGuideMarkdown === null || !updated.studyGuideGeneratedAt) {
        return null;
      }

      return {
        stepId: updated.stepId,
        studyGuideMarkdown: updated.studyGuideMarkdown,
        studyGuideGeneratedAt: updated.studyGuideGeneratedAt,
      };
    },

    async listTutorMessages(
      learnerId: string,
      stepId: string,
    ): Promise<StepTutorMessageRecord[]> {
      const rows = await db
        .select()
        .from(stepTutorMessageTable)
        .where(
          and(
            eq(stepTutorMessageTable.learnerId, learnerId),
            eq(stepTutorMessageTable.stepId, stepId),
          ),
        )
        .orderBy(
          asc(stepTutorMessageTable.orderIndex),
          asc(stepTutorMessageTable.createdAt),
          asc(stepTutorMessageTable.id),
        );

      return rows.map(mapTutorMessageRow);
    },

    async appendTutorMessages(
      learnerId: string,
      stepId: string,
      messages: readonly AppendTutorMessageInput[],
    ): Promise<StepTutorMessageRecord[]> {
      if (messages.length === 0) {
        return [];
      }

      const lockKey = `step-tutor:${learnerId}:${stepId}`;
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}::text, 0))`,
        );

        const lastRows = await tx
          .select({ orderIndex: stepTutorMessageTable.orderIndex })
          .from(stepTutorMessageTable)
          .where(
            and(
              eq(stepTutorMessageTable.learnerId, learnerId),
              eq(stepTutorMessageTable.stepId, stepId),
            ),
          )
          .orderBy(desc(stepTutorMessageTable.orderIndex))
          .limit(1);

        const baseOrder = lastRows[0] ? lastRows[0].orderIndex + 1 : 0;
        const inserted = await tx
          .insert(stepTutorMessageTable)
          .values(
            messages.map((msg, idx) => ({
              learnerId,
              stepId,
              role: msg.role,
              content: msg.content,
              orderIndex: baseOrder + idx,
              createdAt: msg.createdAt ?? new Date(),
            })),
          )
          .returning();

        return inserted.map(mapTutorMessageRow);
      });
    },

    async deleteTutorMessages(learnerId: string, stepId: string): Promise<number> {
      const deleted = await db
        .delete(stepTutorMessageTable)
        .where(
          and(
            eq(stepTutorMessageTable.learnerId, learnerId),
            eq(stepTutorMessageTable.stepId, stepId),
          ),
        )
        .returning({ id: stepTutorMessageTable.id });

      return deleted.length;
    },
  };
}
