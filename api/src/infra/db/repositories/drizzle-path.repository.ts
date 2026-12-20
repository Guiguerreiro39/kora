import type { AppDatabase } from "@/infra/db/client";
import type {
  ChapterRecord,
  CompletionMethod,
  CompletionRecord,
  LatestQuizAttemptRecord,
  LearnerActivityTimestamps,
  PathRecord,
  PathStatus,
  ResourceRecord,
  StepRecord,
} from "@/modules/paths/domain/types";
import type {
  AddCustomResourceInput,
  CreatePathInput,
  PathRepository,
  StepOwnership,
} from "@/modules/paths/paths.repository";
import { and, asc, desc, eq, inArray, max, ne } from "drizzle-orm";

import { ValidationError } from "@/core/errors";
import { validatePathChapterGraph } from "@/core/path-graph";
import {
  chapterPrerequisite as chapterPrerequisiteTable,
  chapter as chapterTable,
  completion as completionTable,
  path as pathTable,
  quizAttempt as quizAttemptTable,
  resource as resourceTable,
  stepNote as stepNoteTable,
  step as stepTable,
  stepTutorMessage as stepTutorMessageTable,
} from "@/infra/db/schema";

async function hydratePaths(
  db: AppDatabase,
  pathRows: Array<typeof pathTable.$inferSelect>,
): Promise<PathRecord[]> {
  if (pathRows.length === 0) {
    return [];
  }

  const pathIds = pathRows.map(row => row.id);
  const chapterRows = await db
    .select()
    .from(chapterTable)
    .where(inArray(chapterTable.pathId, pathIds))
    .orderBy(asc(chapterTable.orderIndex), asc(chapterTable.id));

  const chapterIds = chapterRows.map(row => row.id);
  const [stepRows, prerequisiteRows] = chapterIds.length > 0
    ? await Promise.all([
        db
          .select()
          .from(stepTable)
          .where(inArray(stepTable.chapterId, chapterIds))
          .orderBy(asc(stepTable.orderIndex), asc(stepTable.id)),
        db
          .select()
          .from(chapterPrerequisiteTable)
          .where(inArray(chapterPrerequisiteTable.chapterId, chapterIds)),
      ])
    : [[], []];

  const chapterOrderById = new Map(
    chapterRows.map(row => [row.id, { orderIndex: row.orderIndex, id: row.id }]),
  );
  const prerequisitesByChapter = new Map<string, string[]>();
  for (const row of prerequisiteRows) {
    const list = prerequisitesByChapter.get(row.chapterId) ?? [];
    list.push(row.prerequisiteChapterId);
    prerequisitesByChapter.set(row.chapterId, list);
  }
  for (const list of prerequisitesByChapter.values()) {
    list.sort((a, b) => {
      const aMeta = chapterOrderById.get(a);
      const bMeta = chapterOrderById.get(b);
      if (aMeta && bMeta && aMeta.orderIndex !== bMeta.orderIndex) {
        return aMeta.orderIndex - bMeta.orderIndex;
      }
      return a.localeCompare(b);
    });
  }

  const stepIds = stepRows.map(row => row.id);
  const resourceRows = stepIds.length > 0
    ? await db
        .select()
        .from(resourceTable)
        .where(inArray(resourceTable.stepId, stepIds))
        .orderBy(asc(resourceTable.orderIndex), asc(resourceTable.id))
    : [];

  const resourcesByStep = new Map<string, ResourceRecord[]>();
  for (const row of resourceRows) {
    const list = resourcesByStep.get(row.stepId) ?? [];
    list.push({
      id: row.id,
      orderIndex: row.orderIndex,
      title: row.title,
      url: row.url,
      kind: row.kind,
      ogImageUrl: row.ogImageUrl ?? null,
    });
    resourcesByStep.set(row.stepId, list);
  }

  const stepsByChapter = new Map<string, StepRecord[]>();
  for (const row of stepRows) {
    const list = stepsByChapter.get(row.chapterId) ?? [];
    list.push({
      id: row.id,
      orderIndex: row.orderIndex,
      title: row.title,
      studyBriefMarkdown: row.studyBriefMarkdown,
      studyGuideMarkdown: row.studyGuideMarkdown ?? null,
      studyGuideGeneratedAt: row.studyGuideGeneratedAt ?? null,
      xp: row.xp,
      completionMode: row.completionMode,
      resources: resourcesByStep.get(row.id) ?? [],
    });
    stepsByChapter.set(row.chapterId, list);
  }

  const chaptersByPath = new Map<string, ChapterRecord[]>();
  for (const row of chapterRows) {
    const list = chaptersByPath.get(row.pathId) ?? [];
    list.push({
      id: row.id,
      orderIndex: row.orderIndex,
      title: row.title,
      description: row.description,
      summaryMarkdown: row.summaryMarkdown,
      summaryGeneratedAt: row.summaryGeneratedAt,
      prerequisiteChapterIds: prerequisitesByChapter.get(row.id) ?? [],
      steps: stepsByChapter.get(row.id) ?? [],
    });
    chaptersByPath.set(row.pathId, list);
  }

  return pathRows.map(row => ({
    id: row.id,
    learnerId: row.learnerId,
    intakeId: row.intakeId,
    title: row.title,
    description: row.description,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    chapters: chaptersByPath.get(row.id) ?? [],
  }));
}

export function createDrizzlePathRepository(db: AppDatabase): PathRepository {
  return {
    async listByLearner(learnerId: string): Promise<PathRecord[]> {
      const pathRows = await db
        .select()
        .from(pathTable)
        .where(eq(pathTable.learnerId, learnerId))
        .orderBy(asc(pathTable.createdAt), asc(pathTable.id));

      return hydratePaths(db, pathRows);
    },

    async findByIdForLearner(learnerId: string, pathId: string): Promise<PathRecord | null> {
      const pathRows = await db
        .select()
        .from(pathTable)
        .where(and(eq(pathTable.id, pathId), eq(pathTable.learnerId, learnerId)))
        .limit(1);

      if (pathRows.length === 0) {
        return null;
      }

      const [hydrated] = await hydratePaths(db, pathRows);
      return hydrated ?? null;
    },

    async findStepForLearner(learnerId: string, stepId: string): Promise<StepOwnership | null> {
      const rows = await db
        .select({
          stepId: stepTable.id,
          chapterId: chapterTable.id,
          pathId: pathTable.id,
          learnerId: pathTable.learnerId,
          completionMode: stepTable.completionMode,
        })
        .from(stepTable)
        .innerJoin(chapterTable, eq(stepTable.chapterId, chapterTable.id))
        .innerJoin(pathTable, eq(chapterTable.pathId, pathTable.id))
        .where(and(eq(stepTable.id, stepId), eq(pathTable.learnerId, learnerId)))
        .limit(1);

      return rows[0] ?? null;
    },

    async create(input: CreatePathInput): Promise<PathRecord> {
      const pathId = input.id ?? crypto.randomUUID();
      const chapterValues: Array<typeof chapterTable.$inferInsert> = [];
      const prerequisiteValues: Array<typeof chapterPrerequisiteTable.$inferInsert> = [];
      const stepValues: Array<typeof stepTable.$inferInsert> = [];
      const resourceValues: Array<typeof resourceTable.$inferInsert> = [];

      const idByKey = new Map<string, string>();
      const preparedChapters = input.chapters.map((chapterInput) => {
        const chapterId = chapterInput.id ?? crypto.randomUUID();
        if (chapterInput.key !== undefined) {
          if (idByKey.has(chapterInput.key)) {
            throw new ValidationError(`Duplicate chapter key "${chapterInput.key}"`, {
              code: "INVALID_PATH_TOPOLOGY",
            });
          }
          idByKey.set(chapterInput.key, chapterId);
        }
        return { chapterInput, chapterId };
      });

      const hasExplicitPrerequisites = preparedChapters.some(
        ({ chapterInput }) =>
          chapterInput.prerequisiteChapterIds !== undefined
          || chapterInput.prerequisiteKeys !== undefined,
      );

      const resolvedPrerequisitesByChapterId = new Map<string, string[]>();
      if (!hasExplicitPrerequisites) {
        const sorted = [...preparedChapters].sort(
          (a, b) =>
            (a.chapterInput.orderIndex - b.chapterInput.orderIndex)
            || a.chapterId.localeCompare(b.chapterId),
        );
        for (const [index, entry] of sorted.entries()) {
          resolvedPrerequisitesByChapterId.set(
            entry.chapterId,
            index === 0 ? [] : [sorted[index - 1]!.chapterId],
          );
        }
      }
      else {
        for (const { chapterInput, chapterId } of preparedChapters) {
          const fromKeys = (chapterInput.prerequisiteKeys ?? []).map((prereqKey) => {
            const targetId = idByKey.get(prereqKey);
            if (!targetId) {
              throw new ValidationError(
                `Chapter "${chapterInput.title}" references unknown prerequisite key "${prereqKey}".`,
                { code: "INVALID_PATH_TOPOLOGY" },
              );
            }
            return targetId;
          });
          const combined = Array.from(
            new Set([...(chapterInput.prerequisiteChapterIds ?? []), ...fromKeys]),
          );
          resolvedPrerequisitesByChapterId.set(chapterId, combined);
        }
      }

      if (preparedChapters.length > 0) {
        const graphValidation = validatePathChapterGraph(
          preparedChapters.map(({ chapterInput, chapterId }) => ({
            id: chapterId,
            orderIndex: chapterInput.orderIndex,
            prerequisiteChapterIds: resolvedPrerequisitesByChapterId.get(chapterId) ?? [],
          })),
        );
        if (!graphValidation.ok) {
          throw new ValidationError(graphValidation.issue.message, {
            code: "INVALID_PATH_TOPOLOGY",
            details: graphValidation.issue,
          });
        }
      }

      for (const { chapterInput, chapterId } of preparedChapters) {
        chapterValues.push({
          id: chapterId,
          pathId,
          orderIndex: chapterInput.orderIndex,
          title: chapterInput.title,
          description: chapterInput.description,
        });

        for (const prerequisiteChapterId of resolvedPrerequisitesByChapterId.get(chapterId) ?? []) {
          prerequisiteValues.push({
            chapterId,
            prerequisiteChapterId,
          });
        }

        for (const stepInput of chapterInput.steps) {
          const stepId = stepInput.id ?? crypto.randomUUID();
          stepValues.push({
            id: stepId,
            chapterId,
            orderIndex: stepInput.orderIndex,
            title: stepInput.title,
            studyBriefMarkdown: stepInput.studyBriefMarkdown,
            xp: stepInput.xp,
            completionMode: stepInput.completionMode,
          });

          for (const res of stepInput.resources) {
            resourceValues.push({
              id: res.id ?? crypto.randomUUID(),
              stepId,
              orderIndex: res.orderIndex,
              title: res.title,
              url: res.url,
              kind: res.kind,
              ogImageUrl: res.ogImageUrl ?? null,
            });
          }
        }
      }

      await db.transaction(async (tx) => {
        await tx.insert(pathTable).values({
          id: pathId,
          learnerId: input.learnerId,
          intakeId: input.intakeId ?? null,
          title: input.title,
          description: input.description,
          status: input.status ?? "active",
        });

        if (chapterValues.length > 0) {
          await tx.insert(chapterTable).values(chapterValues);
        }
        if (prerequisiteValues.length > 0) {
          await tx.insert(chapterPrerequisiteTable).values(prerequisiteValues);
        }
        if (stepValues.length > 0) {
          await tx.insert(stepTable).values(stepValues);
        }
        if (resourceValues.length > 0) {
          await tx.insert(resourceTable).values(resourceValues);
        }
      });

      const created = await this.findByIdForLearner(input.learnerId, pathId);
      if (!created) {
        throw new Error(`Created path "${pathId}" could not be reloaded`);
      }
      return created;
    },

    async updateStatusForLearner(
      learnerId: string,
      pathId: string,
      status: PathStatus,
    ): Promise<boolean> {
      const updated = await db
        .update(pathTable)
        .set({ status, updatedAt: new Date() })
        .where(and(eq(pathTable.id, pathId), eq(pathTable.learnerId, learnerId)))
        .returning({ id: pathTable.id });
      return updated.length > 0;
    },

    async deleteForLearner(learnerId: string, pathId: string): Promise<boolean> {
      const deleted = await db
        .delete(pathTable)
        .where(and(eq(pathTable.id, pathId), eq(pathTable.learnerId, learnerId)))
        .returning({ id: pathTable.id });
      return deleted.length > 0;
    },

    async listCompletionsByLearner(learnerId: string): Promise<CompletionRecord[]> {
      const rows = await db
        .select({
          learnerId: completionTable.learnerId,
          stepId: completionTable.stepId,
          method: completionTable.method,
          completedAt: completionTable.completedAt,
        })
        .from(completionTable)
        .where(eq(completionTable.learnerId, learnerId));

      return rows;
    },

    async upsertCompletion(
      learnerId: string,
      stepId: string,
      completedAt: Date,
      method: CompletionMethod = "manual",
    ): Promise<boolean> {
      const updated = await db
        .insert(completionTable)
        .values({ learnerId, stepId, completedAt, method })
        .onConflictDoUpdate({
          target: [completionTable.learnerId, completionTable.stepId],
          set: { completedAt, method },
          setWhere: ne(completionTable.method, "quiz"),
        })
        .returning({ stepId: completionTable.stepId });

      return updated.length > 0;
    },

    async removeCompletion(learnerId: string, stepId: string): Promise<void> {
      await db
        .delete(completionTable)
        .where(
          and(
            eq(completionTable.learnerId, learnerId),
            eq(completionTable.stepId, stepId),
            ne(completionTable.method, "quiz"),
          ),
        );
    },

    async addResourceForLearner(
      learnerId: string,
      stepId: string,
      input: AddCustomResourceInput,
    ): Promise<ResourceRecord | null> {
      const ownership = await this.findStepForLearner(learnerId, stepId);
      if (!ownership) {
        return null;
      }

      const lastRows = await db
        .select({ orderIndex: resourceTable.orderIndex })
        .from(resourceTable)
        .where(eq(resourceTable.stepId, stepId))
        .orderBy(desc(resourceTable.orderIndex))
        .limit(1);

      const nextOrderIndex = lastRows.length > 0 ? lastRows[0].orderIndex + 1 : 0;
      const [inserted] = await db
        .insert(resourceTable)
        .values({
          stepId,
          orderIndex: nextOrderIndex,
          title: input.title,
          url: input.url,
          kind: input.kind,
          ogImageUrl: input.ogImageUrl ?? null,
        })
        .returning({
          id: resourceTable.id,
          orderIndex: resourceTable.orderIndex,
          title: resourceTable.title,
          url: resourceTable.url,
          kind: resourceTable.kind,
          ogImageUrl: resourceTable.ogImageUrl,
        });

      return inserted ?? null;
    },

    async deleteResourceForLearner(
      learnerId: string,
      stepId: string,
      resourceId: string,
    ): Promise<boolean> {
      const rows = await db
        .select({ id: resourceTable.id })
        .from(resourceTable)
        .innerJoin(stepTable, eq(resourceTable.stepId, stepTable.id))
        .innerJoin(chapterTable, eq(stepTable.chapterId, chapterTable.id))
        .innerJoin(pathTable, eq(chapterTable.pathId, pathTable.id))
        .where(
          and(
            eq(resourceTable.id, resourceId),
            eq(resourceTable.stepId, stepId),
            eq(pathTable.learnerId, learnerId),
          ),
        )
        .limit(1);

      if (rows.length === 0) {
        return false;
      }

      await db.delete(resourceTable).where(eq(resourceTable.id, resourceId));
      return true;
    },

    async listLearnerActivityTimestamps(learnerId: string): Promise<LearnerActivityTimestamps> {
      const [noteRows, quizRows, tutorRows, failedQuizRows] = await Promise.all([
        db
          .select({
            stepId: stepNoteTable.stepId,
            updatedAt: stepNoteTable.updatedAt,
          })
          .from(stepNoteTable)
          .where(eq(stepNoteTable.learnerId, learnerId)),
        db
          .select({
            id: quizAttemptTable.id,
            stepId: quizAttemptTable.stepId,
            scorePercent: quizAttemptTable.scorePercent,
            passed: quizAttemptTable.passed,
            createdAt: quizAttemptTable.createdAt,
          })
          .from(quizAttemptTable)
          .where(eq(quizAttemptTable.learnerId, learnerId))
          .orderBy(desc(quizAttemptTable.createdAt), desc(quizAttemptTable.id)),
        db
          .select({
            stepId: stepTutorMessageTable.stepId,
            latestAt: max(stepTutorMessageTable.createdAt),
          })
          .from(stepTutorMessageTable)
          .where(eq(stepTutorMessageTable.learnerId, learnerId))
          .groupBy(stepTutorMessageTable.stepId),
        db
          .select({
            id: quizAttemptTable.id,
            stepId: quizAttemptTable.stepId,
            scorePercent: quizAttemptTable.scorePercent,
            createdAt: quizAttemptTable.createdAt,
          })
          .from(quizAttemptTable)
          .innerJoin(stepTable, eq(quizAttemptTable.stepId, stepTable.id))
          .innerJoin(chapterTable, eq(stepTable.chapterId, chapterTable.id))
          .innerJoin(pathTable, eq(chapterTable.pathId, pathTable.id))
          .where(
            and(
              eq(quizAttemptTable.learnerId, learnerId),
              eq(quizAttemptTable.passed, false),
              eq(pathTable.learnerId, learnerId),
              eq(pathTable.status, "active"),
            ),
          )
          .orderBy(desc(quizAttemptTable.createdAt), desc(quizAttemptTable.id))
          .limit(20),
      ]);

      const toDate = (value: Date | string | null | undefined): Date | null => {
        if (!value) {
          return null;
        }
        return value instanceof Date ? value : new Date(value);
      };

      const noteUpdatedAtByStepId = new Map<string, Date>();
      for (const row of noteRows) {
        const dt = toDate(row.updatedAt);
        if (dt) {
          noteUpdatedAtByStepId.set(row.stepId, dt);
        }
      }

      const quizAttemptCreatedAtByStepId = new Map<string, Date>();
      const latestQuizAttemptByStepId = new Map<string, LatestQuizAttemptRecord>();
      for (const row of quizRows) {
        if (latestQuizAttemptByStepId.has(row.stepId)) {
          continue;
        }
        const dt = toDate(row.createdAt);
        if (dt) {
          quizAttemptCreatedAtByStepId.set(row.stepId, dt);
          latestQuizAttemptByStepId.set(row.stepId, {
            scorePercent: row.scorePercent,
            passed: row.passed,
            createdAt: dt,
          });
        }
      }

      const tutorMessageCreatedAtByStepId = new Map<string, Date>();
      for (const row of tutorRows) {
        const dt = toDate(row.latestAt);
        if (dt) {
          tutorMessageCreatedAtByStepId.set(row.stepId, dt);
        }
      }

      const failedQuizAttempts = failedQuizRows.flatMap((row) => {
        const createdAt = toDate(row.createdAt);
        if (!createdAt) {
          return [];
        }
        return [{
          id: row.id,
          stepId: row.stepId,
          scorePercent: row.scorePercent,
          createdAt,
        }];
      });

      return {
        noteUpdatedAtByStepId,
        quizAttemptCreatedAtByStepId,
        latestQuizAttemptByStepId,
        tutorMessageCreatedAtByStepId,
        failedQuizAttempts,
      };
    },
  };
}
