import type { BatchItem } from "drizzle-orm/batch";
import type { AppDatabase } from "@/infra/db/client";
import type {
  ChapterRecord,
  CompletionMethod,
  CompletionRecord,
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
import { and, asc, desc, eq, inArray } from "drizzle-orm";

import {
  chapter as chapterTable,
  completion as completionTable,
  path as pathTable,
  resource as resourceTable,
  step as stepTable,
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
  const stepRows = chapterIds.length > 0
    ? await db
        .select()
        .from(stepTable)
        .where(inArray(stepTable.chapterId, chapterIds))
        .orderBy(asc(stepTable.orderIndex), asc(stepTable.id))
    : [];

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
      const stepValues: Array<typeof stepTable.$inferInsert> = [];
      const resourceValues: Array<typeof resourceTable.$inferInsert> = [];

      for (const chapterInput of input.chapters) {
        const chapterId = chapterInput.id ?? crypto.randomUUID();
        chapterValues.push({
          id: chapterId,
          pathId,
          orderIndex: chapterInput.orderIndex,
          title: chapterInput.title,
          description: chapterInput.description,
        });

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

      const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
        db.insert(pathTable).values({
          id: pathId,
          learnerId: input.learnerId,
          intakeId: input.intakeId ?? null,
          title: input.title,
          description: input.description,
          status: input.status ?? "active",
        }),
      ];

      if (chapterValues.length > 0) {
        statements.push(db.insert(chapterTable).values(chapterValues));
      }
      if (stepValues.length > 0) {
        statements.push(db.insert(stepTable).values(stepValues));
      }
      if (resourceValues.length > 0) {
        statements.push(db.insert(resourceTable).values(resourceValues));
      }

      await db.batch(statements);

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
    ): Promise<void> {
      await db
        .insert(completionTable)
        .values({ learnerId, stepId, completedAt, method })
        .onConflictDoUpdate({
          target: [completionTable.learnerId, completionTable.stepId],
          set: { completedAt, method },
        });
    },

    async removeCompletion(learnerId: string, stepId: string): Promise<void> {
      await db
        .delete(completionTable)
        .where(and(eq(completionTable.learnerId, learnerId), eq(completionTable.stepId, stepId)));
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
  };
}
