import type { DraftPath } from "@/core/ports/ai.port";
import type { AppDatabase } from "@/infra/db/client";
import type {
  CreateIntakeInput,
  IntakeMessageRecord,
  IntakeMessageRole,
  IntakeRecord,
  IntakeRepository,
  IntakeStatus,
  StartPathTransactionInput,
  StartPathTransactionResult,
} from "@/modules/intakes/intakes.repository";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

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

interface PgErrorLike {
  code?: unknown;
  constraint?: unknown;
  message?: unknown;
  cause?: unknown;
}

function isUniqueIntakeConstraintError(err: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = err;

  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const obj = current as PgErrorLike;
    if (
      obj.code === "23505"
      && (obj.constraint === "path_intake_id_unique_idx"
        || (typeof obj.message === "string" && obj.message.includes("path_intake_id_unique_idx")))
    ) {
      return true;
    }
    if (typeof obj.message === "string" && obj.message.includes("path_intake_id_unique_idx")) {
      return true;
    }
    current = obj.cause;
  }

  return false;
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

      await db.transaction(async (tx) => {
        await tx.insert(intakeTable).values({
          id: intakeId,
          learnerId: input.learnerId,
          topic: input.topic,
          status: "in_progress",
          draftPathJson: null,
        });
        await tx.insert(intakeMessageTable).values({
          id: messageId,
          intakeId,
          role: "assistant",
          content: input.initialAssistantMessage,
          orderIndex: 0,
        });
      });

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
      const nowIso = now.toISOString();
      const messageId = crypto.randomUUID();

      const insertResult = await db.execute<{ order_index: number }>(sql`
        INSERT INTO intake_message (id, intake_id, role, content, order_index, created_at)
        SELECT
          ${messageId}::text,
          id,
          ${role}::text,
          ${content}::text,
          COALESCE((SELECT MAX(order_index) FROM intake_message WHERE intake_id = ${intakeId}::text), -1) + 1,
          ${nowIso}::timestamptz
        FROM intake
        WHERE id = ${intakeId}::text AND status = 'in_progress'
        RETURNING order_index
      `);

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

    async discard(learnerId: string, intakeId: string): Promise<IntakeRecord | null> {
      const updatedRows = await db
        .update(intakeTable)
        .set({
          status: "discarded",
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
            });
          });
        });
      });

      try {
        await db.transaction(async (tx) => {
          // Atomically claim the active Intake before inserting the Path so concurrent callers
          // cannot create duplicate Paths for the same Intake.
          const claimed = await tx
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
            const [existing] = await tx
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

          await tx.insert(pathTable).values({
            id: pathId,
            learnerId: input.learnerId,
            intakeId: input.intakeId,
            title: input.draftPath.title,
            description: input.draftPath.description,
            status: "active",
          });

          if (chapterValues.length > 0) {
            await tx.insert(chapterTable).values(chapterValues);
          }
          if (stepValues.length > 0) {
            await tx.insert(stepTable).values(stepValues);
          }
          if (resourceValues.length > 0) {
            await tx.insert(resourceTable).values(resourceValues);
          }
        });
      }
      catch (err) {
        if (isUniqueIntakeConstraintError(err)) {
          throw new ConflictError("Cannot start a Path from a completed Intake", {
            code: "INTAKE_NOT_ACTIVE",
          });
        }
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
