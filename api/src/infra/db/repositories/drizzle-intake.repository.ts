import type { BatchItem } from "drizzle-orm/batch";
import type { DraftPath } from "@/core/ports/ai.port";
import type { AppDatabase } from "@/infra/db/client";
import type {
  CreateIntakeInput,
  IntakeMessageRecord,
  IntakeMessageRole,
  IntakeRecord,
  IntakeRepository,
  IntakeStatus,
  RecoverStaleGenerationsInput,
  StartGenerationInput,
  StartPathTransactionInput,
  StartPathTransactionResult,
} from "@/modules/intakes/intakes.repository";
import { and, asc, count, desc, eq, inArray, isNull, lte, or } from "drizzle-orm";

import { ConflictError, NotFoundError } from "@/core/errors";
import { DraftPathSchema } from "@/core/ports/ai.port";
import {
  chapter as chapterTable,
  intakeMessage as intakeMessageTable,
  intake as intakeTable,
  path as pathTable,
  resource as resourceTable,
  step as stepTable,
} from "@/infra/db/schema";

function isUniqueIntakeConstraintError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const msg = `${err.message} ${err.cause instanceof Error ? err.cause.message : ""}`;
  return msg.includes("UNIQUE constraint failed") && msg.includes("path.intake_id");
}

function parseDraftPathJson(raw: string | null): DraftPath | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    const validated = DraftPathSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  }
  catch {
    return null;
  }
}

async function hydrateIntakes(
  db: AppDatabase,
  rows: Array<typeof intakeTable.$inferSelect>,
): Promise<IntakeRecord[]> {
  if (rows.length === 0) {
    return [];
  }

  const intakeIds = rows.map(row => row.id);
  const messageRows = await db
    .select()
    .from(intakeMessageTable)
    .where(inArray(intakeMessageTable.intakeId, intakeIds))
    .orderBy(asc(intakeMessageTable.orderIndex), asc(intakeMessageTable.createdAt));

  const messagesByIntake = new Map<string, IntakeMessageRecord[]>();
  for (const msg of messageRows) {
    const list = messagesByIntake.get(msg.intakeId) ?? [];
    list.push({
      id: msg.id,
      intakeId: msg.intakeId,
      role: msg.role,
      content: msg.content,
      orderIndex: msg.orderIndex,
      createdAt: msg.createdAt,
    });
    messagesByIntake.set(msg.intakeId, list);
  }

  return rows.map(row => ({
    id: row.id,
    learnerId: row.learnerId,
    topic: row.topic,
    status: row.status,
    draftPath: parseDraftPathJson(row.draftPathJson),
    generationStatus: row.generationStatus,
    generationAttempts: row.generationAttempts,
    generationError: row.generationError ?? null,
    generationStartedAt: row.generationStartedAt ?? null,
    messages: messagesByIntake.get(row.id) ?? [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}

export function createDrizzleIntakeRepository(db: AppDatabase): IntakeRepository {
  return {
    async create(input: CreateIntakeInput): Promise<IntakeRecord> {
      const intakeId = crypto.randomUUID();
      const messageId = crypto.randomUUID();

      await db.batch([
        db.insert(intakeTable).values({
          id: intakeId,
          learnerId: input.learnerId,
          topic: input.topic,
          status: "in_progress",
          draftPathJson: null,
        }),
        db.insert(intakeMessageTable).values({
          id: messageId,
          intakeId,
          role: "assistant",
          content: input.initialAssistantMessage,
          orderIndex: 0,
        }),
      ]);

      const created = await this.findByIdForLearner(input.learnerId, intakeId);
      if (!created) {
        throw new Error(`Created intake "${intakeId}" could not be reloaded`);
      }
      return created;
    },

    async findByIdForLearner(learnerId: string, intakeId: string): Promise<IntakeRecord | null> {
      const rows = await db
        .select()
        .from(intakeTable)
        .where(and(eq(intakeTable.id, intakeId), eq(intakeTable.learnerId, learnerId)))
        .limit(1);

      if (rows.length === 0) {
        return null;
      }

      const [hydrated] = await hydrateIntakes(db, rows);
      return hydrated ?? null;
    },

    async listByLearner(learnerId: string, status?: IntakeStatus): Promise<IntakeRecord[]> {
      const whereClause = status
        ? and(eq(intakeTable.learnerId, learnerId), eq(intakeTable.status, status))
        : eq(intakeTable.learnerId, learnerId);

      const rows = await db
        .select()
        .from(intakeTable)
        .where(whereClause)
        .orderBy(desc(intakeTable.updatedAt), desc(intakeTable.id));

      return hydrateIntakes(db, rows);
    },

    async updateTopic(learnerId: string, intakeId: string, topic: string): Promise<void> {
      await db
        .update(intakeTable)
        .set({ topic, updatedAt: new Date() })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.learnerId, learnerId),
          eq(intakeTable.status, "in_progress"),
        ));
    },

    async appendMessage(
      intakeId: string,
      role: IntakeMessageRole,
      content: string,
    ): Promise<IntakeMessageRecord> {
      const now = new Date();
      const messageId = crypto.randomUUID();

      const insertResult = await db.$client.execute({
        sql: `INSERT INTO intake_message (id, intake_id, role, content, order_index, created_at)
SELECT ?, id, ?, ?, COALESCE((SELECT MAX(order_index) FROM intake_message WHERE intake_id = ?), -1) + 1, ?
FROM intake
WHERE id = ? AND status = 'in_progress'
RETURNING order_index`,
        args: [messageId, role, content, intakeId, now.getTime(), intakeId],
      });

      const insertedRow = insertResult.rows[0];
      if (!insertedRow) {
        const [existing] = await db
          .select({ status: intakeTable.status })
          .from(intakeTable)
          .where(eq(intakeTable.id, intakeId))
          .limit(1);

        if (!existing) {
          throw new NotFoundError("Intake not found");
        }
        throw new ConflictError(`Intake is already ${existing.status} and cannot be modified`, {
          code: "INTAKE_NOT_ACTIVE",
        });
      }

      const nextOrderIndex = Number(insertedRow.order_index);

      await db
        .update(intakeTable)
        .set({ updatedAt: now })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.status, "in_progress"),
        ));

      return {
        id: messageId,
        intakeId,
        role,
        content,
        orderIndex: nextOrderIndex,
        createdAt: now,
      };
    },

    async saveDraftPath(
      learnerId: string,
      intakeId: string,
      draftPath: DraftPath,
    ): Promise<IntakeRecord | null> {
      const updatedRows = await db
        .update(intakeTable)
        .set({
          draftPathJson: JSON.stringify(draftPath),
          updatedAt: new Date(),
        })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.learnerId, learnerId),
          eq(intakeTable.status, "in_progress"),
        ))
        .returning({ id: intakeTable.id });

      if (updatedRows.length === 0) {
        return null;
      }

      return this.findByIdForLearner(learnerId, intakeId);
    },

    async startGeneration(input: StartGenerationInput): Promise<IntakeRecord | null> {
      const startedMs = input.startedAt.getTime();
      const result = await db.$client.execute({
        sql: `UPDATE intake
SET generation_status = 'generating',
    generation_attempts = 1,
    generation_error = NULL,
    generation_started_at = ?,
    updated_at = ?
WHERE id = ?
  AND learner_id = ?
  AND status = 'in_progress'
  AND generation_status != 'generating'
  AND (
    SELECT COUNT(*)
    FROM intake
    WHERE learner_id = ?
      AND status = 'in_progress'
      AND generation_status = 'generating'
  ) < ?
RETURNING id`,
        args: [
          startedMs,
          startedMs,
          input.intakeId,
          input.learnerId,
          input.learnerId,
          input.maxConcurrentForLearner,
        ],
      });

      if (result.rows.length === 0) {
        return null;
      }

      const started = await this.findByIdForLearner(input.learnerId, input.intakeId);
      if (!started || started.status !== "in_progress" || started.generationStatus !== "generating") {
        return null;
      }
      return started;
    },

    async updateGenerationAttempt(intakeId: string, attempts: number): Promise<void> {
      await db
        .update(intakeTable)
        .set({
          generationAttempts: attempts,
          updatedAt: new Date(),
        })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.status, "in_progress"),
          eq(intakeTable.generationStatus, "generating"),
        ));
    },

    async completeGeneration(
      learnerId: string,
      intakeId: string,
      draftPath: DraftPath,
    ): Promise<IntakeRecord | null> {
      const updatedRows = await db
        .update(intakeTable)
        .set({
          draftPathJson: JSON.stringify(draftPath),
          generationStatus: "idle",
          generationError: null,
          generationStartedAt: null,
          updatedAt: new Date(),
        })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.learnerId, learnerId),
          eq(intakeTable.status, "in_progress"),
          eq(intakeTable.generationStatus, "generating"),
        ))
        .returning({ id: intakeTable.id });

      if (updatedRows.length === 0) {
        return null;
      }

      return this.findByIdForLearner(learnerId, intakeId);
    },

    async failGeneration(
      learnerId: string,
      intakeId: string,
      errorMessage: string,
    ): Promise<IntakeRecord | null> {
      const updatedRows = await db
        .update(intakeTable)
        .set({
          generationStatus: "failed",
          generationError: errorMessage,
          generationStartedAt: null,
          updatedAt: new Date(),
        })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.learnerId, learnerId),
          eq(intakeTable.status, "in_progress"),
          eq(intakeTable.generationStatus, "generating"),
        ))
        .returning({ id: intakeTable.id });

      if (updatedRows.length === 0) {
        return null;
      }

      return this.findByIdForLearner(learnerId, intakeId);
    },

    async countActiveGenerations(learnerId: string): Promise<number> {
      const [row] = await db
        .select({ total: count() })
        .from(intakeTable)
        .where(and(
          eq(intakeTable.learnerId, learnerId),
          eq(intakeTable.status, "in_progress"),
          eq(intakeTable.generationStatus, "generating"),
        ));

      return Number(row?.total ?? 0);
    },

    async recoverStaleGenerations(input: RecoverStaleGenerationsInput): Promise<string[]> {
      const conditions = [eq(intakeTable.generationStatus, "generating")];
      if (input.learnerId) {
        conditions.push(eq(intakeTable.learnerId, input.learnerId));
      }
      if (input.staleBefore) {
        const staleCondition = or(
          isNull(intakeTable.generationStartedAt),
          lte(intakeTable.generationStartedAt, input.staleBefore),
        );
        if (staleCondition) {
          conditions.push(staleCondition);
        }
      }

      const updatedRows = await db
        .update(intakeTable)
        .set({
          generationStatus: "failed",
          generationError: input.errorMessage,
          generationStartedAt: null,
          updatedAt: input.now ?? new Date(),
        })
        .where(and(...conditions))
        .returning({ id: intakeTable.id });

      return updatedRows.map(row => row.id);
    },

    async discard(learnerId: string, intakeId: string): Promise<IntakeRecord | null> {
      const updatedRows = await db
        .update(intakeTable)
        .set({
          status: "discarded",
          generationStatus: "idle",
          generationStartedAt: null,
          updatedAt: new Date(),
        })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.learnerId, learnerId),
          eq(intakeTable.status, "in_progress"),
        ))
        .returning({ id: intakeTable.id });

      if (updatedRows.length === 0) {
        return null;
      }

      return this.findByIdForLearner(learnerId, intakeId);
    },

    async startPathTransaction(
      input: StartPathTransactionInput,
    ): Promise<StartPathTransactionResult> {
      const pathId = crypto.randomUUID();
      const chapterValues: Array<typeof chapterTable.$inferInsert> = [];
      const stepValues: Array<typeof stepTable.$inferInsert> = [];
      const resourceValues: Array<typeof resourceTable.$inferInsert> = [];

      input.draftPath.chapters.forEach((chapterInput, chapterIdx) => {
        const chapterId = crypto.randomUUID();
        chapterValues.push({
          id: chapterId,
          pathId,
          orderIndex: chapterIdx,
          title: chapterInput.title,
          description: chapterInput.description,
        });

        chapterInput.steps.forEach((stepInput, stepIdx) => {
          const stepId = crypto.randomUUID();
          stepValues.push({
            id: stepId,
            chapterId,
            orderIndex: stepIdx,
            title: stepInput.title,
            studyBriefMarkdown: stepInput.studyBriefMarkdown,
            xp: stepInput.xp,
            completionMode: stepInput.completionMode,
          });

          stepInput.resources.forEach((resourceInput, resourceIdx) => {
            resourceValues.push({
              id: crypto.randomUUID(),
              stepId,
              orderIndex: resourceIdx,
              title: resourceInput.title,
              url: resourceInput.url,
              kind: resourceInput.kind,
              ogImageUrl: resourceInput.ogImageUrl ?? null,
            });
          });
        });
      });

      // Atomically claim the active Intake before inserting the Path so concurrent callers
      // cannot create duplicate Paths for the same Intake.
      const claimed = await db
        .update(intakeTable)
        .set({
          status: "completed",
          draftPathJson: JSON.stringify(input.draftPath),
          updatedAt: new Date(),
        })
        .where(and(
          eq(intakeTable.id, input.intakeId),
          eq(intakeTable.learnerId, input.learnerId),
          eq(intakeTable.status, "in_progress"),
        ))
        .returning({ id: intakeTable.id });

      if (claimed.length === 0) {
        const [existing] = await db
          .select({
            id: intakeTable.id,
            status: intakeTable.status,
          })
          .from(intakeTable)
          .where(and(
            eq(intakeTable.id, input.intakeId),
            eq(intakeTable.learnerId, input.learnerId),
          ))
          .limit(1);

        if (!existing) {
          throw new NotFoundError("Intake not found");
        }
        throw new ConflictError(`Cannot start a Path from a ${existing.status} Intake`, {
          code: "INTAKE_NOT_ACTIVE",
        });
      }

      const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
        db.insert(pathTable).values({
          id: pathId,
          learnerId: input.learnerId,
          intakeId: input.intakeId,
          title: input.draftPath.title,
          description: input.draftPath.description,
          status: "active",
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

      try {
        await db.batch(statements);
      }
      catch (err) {
        if (isUniqueIntakeConstraintError(err)) {
          throw new ConflictError("Cannot start a Path from a completed Intake", {
            code: "INTAKE_NOT_ACTIVE",
          });
        }
        // Compensate the claim if Path creation failed unexpectedly
        await db
          .update(intakeTable)
          .set({ status: "in_progress", updatedAt: new Date() })
          .where(and(
            eq(intakeTable.id, input.intakeId),
            eq(intakeTable.learnerId, input.learnerId),
            eq(intakeTable.status, "completed"),
          ))
          .catch(() => {});
        throw err;
      }

      return {
        pathId,
        intakeId: input.intakeId,
        title: input.draftPath.title,
        description: input.draftPath.description,
      };
    },
  };
}
