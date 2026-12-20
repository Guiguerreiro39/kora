import type { IntakeGenerationProgress } from "@/core/intake-generation-progress";
import type { DraftPath, IntakeBrief, IntakeBriefPatch } from "@/core/ports/ai.port";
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
  UpdateGenerationProgressInput,
} from "@/modules/intakes/intakes.repository";
import { and, asc, count, desc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";

import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import { IntakeGenerationProgressSchema } from "@/core/intake-generation-progress";
import { validateDraftPathTopology } from "@/core/path-graph";
import {
  createSeededIntakeBrief,
  IntakeBriefSchema,
  mergeIntakeBrief,
  parseStoredDraftPath,
} from "@/core/ports/ai.port";
import {
  chapterPrerequisite as chapterPrerequisiteTable,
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

function parseDraftPathJson(raw: string | null): DraftPath | null {
  if (!raw) {
    return null;
  }
  try {
    return parseStoredDraftPath(JSON.parse(raw));
  }
  catch {
    return null;
  }
}

function parseGenerationProgressJson(raw: string | null): IntakeGenerationProgress | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    const validated = IntakeGenerationProgressSchema.safeParse(parsed);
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
    brief: parseBriefJson(row.briefJson),
    draftPath: parseDraftPathJson(row.draftPathJson),
    generationStatus: row.generationStatus,
    generationStage: row.generationStage ?? null,
    generationChaptersCompleted: row.generationChaptersCompleted ?? null,
    generationChaptersTotal: row.generationChaptersTotal ?? null,
    generationProgress: parseGenerationProgressJson(row.generationProgressJson),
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

      await db.insert(intakeTable).values({
        id: intakeId,
        learnerId: input.learnerId,
        topic: input.topic,
        status: "in_progress",
        briefJson: JSON.stringify(input.brief),
        draftPathJson: null,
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

    async updateBrief(learnerId: string, intakeId: string, brief: IntakeBrief): Promise<IntakeRecord | null> {
      const updatedRows = await db
        .update(intakeTable)
        .set({
          briefJson: JSON.stringify(brief),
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

    async patchBrief(
      learnerId: string,
      intakeId: string,
      patch: IntakeBriefPatch,
    ): Promise<IntakeRecord | null> {
      const now = new Date();
      const nowIso = now.toISOString();

      const updated = await db.transaction(async (tx) => {
        const lockResult = await tx.execute<{ brief_json: string | null; status: IntakeStatus }>(
          sql`SELECT brief_json, status FROM intake WHERE id = ${intakeId}::text AND learner_id = ${learnerId}::text FOR UPDATE`,
        );

        const locked = lockResult.rows[0];
        if (!locked || locked.status !== "in_progress") {
          return false;
        }

        const currentBrief = parseBriefJson(locked.brief_json) ?? createSeededIntakeBrief();
        const mergedBrief = mergeIntakeBrief(currentBrief, patch);

        await tx.execute(sql`
          UPDATE intake
          SET brief_json = ${JSON.stringify(mergedBrief)}::text,
              updated_at = ${nowIso}::timestamptz
          WHERE id = ${intakeId}::text
            AND learner_id = ${learnerId}::text
            AND status = 'in_progress'
        `);

        return true;
      });

      if (!updated) {
        return null;
      }

      return this.findByIdForLearner(learnerId, intakeId);
    },

    async appendMessage(
      intakeId: string,
      role: IntakeMessageRole,
      content: string,
    ): Promise<IntakeMessageRecord> {
      const [inserted] = await this.appendMessages(intakeId, [{ role, content }]);
      if (!inserted) {
        throw new Error("Expected appendMessages to insert one message");
      }
      return inserted;
    },

    async appendMessages(
      intakeId: string,
      messages: ReadonlyArray<{ role: IntakeMessageRole; content: string }>,
    ): Promise<IntakeMessageRecord[]> {
      if (messages.length === 0) {
        return [];
      }

      const now = new Date();
      const nowIso = now.toISOString();

      return db.transaction(async (tx) => {
        const lockResult = await tx.execute<{ status: IntakeStatus }>(
          sql`SELECT status FROM intake WHERE id = ${intakeId}::text FOR UPDATE`,
        );

        const locked = lockResult.rows[0];
        if (!locked) {
          throw new NotFoundError("Intake not found");
        }
        if (locked.status !== "in_progress") {
          throw new ConflictError(`Intake is already ${locked.status} and cannot be modified`, {
            code: "INTAKE_NOT_ACTIVE",
          });
        }

        const maxResult = await tx.execute<{ max_index: number | null }>(sql`
          SELECT MAX(order_index) AS max_index
          FROM intake_message
          WHERE intake_id = ${intakeId}::text
        `);

        let nextOrderIndex = maxResult.rows[0]?.max_index !== null && maxResult.rows[0]?.max_index !== undefined
          ? Number(maxResult.rows[0].max_index) + 1
          : 0;

        const inserted: IntakeMessageRecord[] = [];
        for (const msg of messages) {
          const messageId = crypto.randomUUID();
          const orderIndex = nextOrderIndex;
          nextOrderIndex += 1;

          await tx.execute(sql`
            INSERT INTO intake_message (id, intake_id, role, content, order_index, created_at)
            VALUES (
              ${messageId}::text,
              ${intakeId}::text,
              ${msg.role}::text,
              ${msg.content}::text,
              ${orderIndex}::integer,
              ${nowIso}::timestamptz
            )
          `);

          inserted.push({
            id: messageId,
            intakeId,
            role: msg.role,
            content: msg.content,
            orderIndex,
            createdAt: now,
          });
        }

        await tx
          .update(intakeTable)
          .set({ updatedAt: now })
          .where(eq(intakeTable.id, intakeId));

        return inserted;
      });
    },

    async appendOpenerMessageIfEmpty(
      intakeId: string,
      content: string,
    ): Promise<IntakeMessageRecord | null> {
      const now = new Date();
      const nowIso = now.toISOString();
      const messageId = crypto.randomUUID();

      return db.transaction(async (tx) => {
        const lockResult = await tx.execute<{ status: IntakeStatus }>(
          sql`SELECT status FROM intake WHERE id = ${intakeId}::text FOR UPDATE`,
        );

        const locked = lockResult.rows[0];
        if (!locked) {
          throw new NotFoundError("Intake not found");
        }
        if (locked.status !== "in_progress") {
          throw new ConflictError(`Intake is already ${locked.status} and cannot be modified`, {
            code: "INTAKE_NOT_ACTIVE",
          });
        }

        const existingResult = await tx.execute<{ id: string }>(
          sql`SELECT id FROM intake_message WHERE intake_id = ${intakeId}::text LIMIT 1`,
        );
        if (existingResult.rows.length > 0) {
          return null;
        }

        await tx.execute(sql`
          INSERT INTO intake_message (id, intake_id, role, content, order_index, created_at)
          VALUES (
            ${messageId}::text,
            ${intakeId}::text,
            'assistant',
            ${content}::text,
            0,
            ${nowIso}::timestamptz
          )
        `);

        await tx
          .update(intakeTable)
          .set({ updatedAt: now })
          .where(eq(intakeTable.id, intakeId));

        return {
          id: messageId,
          intakeId,
          role: "assistant" as const,
          content,
          orderIndex: 0,
          createdAt: now,
        };
      });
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
      const briefJson = input.brief !== undefined ? JSON.stringify(input.brief) : null;
      const claimed = await db.transaction(async (tx) => {
        // Serialize concurrent generation starts for the same Learner so the
        // active-generation count check and startedAt ordering cannot race under MVCC.
        await tx.execute(sql`SELECT id FROM "user" WHERE id = ${input.learnerId}::text FOR UPDATE`);

        const startedAt = input.getStartedAt ? input.getStartedAt() : (input.startedAt ?? new Date());
        const startedIso = startedAt.toISOString();

        const result = await tx.execute<{ id: string }>(sql`
          UPDATE intake
          SET generation_status = 'generating',
              generation_stage = 'planning_blueprint',
              generation_chapters_completed = NULL,
              generation_chapters_total = NULL,
              generation_progress_json = NULL,
              generation_attempts = 1,
              generation_error = NULL,
              generation_started_at = ${startedIso}::timestamptz,
              brief_json = COALESCE(${briefJson}::text, brief_json),
              updated_at = ${startedIso}::timestamptz
          WHERE id = ${input.intakeId}::text
            AND learner_id = ${input.learnerId}::text
            AND status = 'in_progress'
            AND generation_status != 'generating'
            AND (
              SELECT COUNT(*)
              FROM intake
              WHERE learner_id = ${input.learnerId}::text
                AND status = 'in_progress'
                AND generation_status = 'generating'
            ) < ${input.maxConcurrentForLearner}::integer
          RETURNING id
        `);

        return result.rows.length > 0;
      });

      if (!claimed) {
        return null;
      }

      const started = await this.findByIdForLearner(input.learnerId, input.intakeId);
      if (!started || started.status !== "in_progress" || started.generationStatus !== "generating") {
        return null;
      }
      return started;
    },

    async updateGenerationAttempt(
      intakeId: string,
      attempts: number,
      progress: IntakeGenerationProgress | null | undefined,
      expectedStartedAt: Date,
    ): Promise<void> {
      await db
        .update(intakeTable)
        .set({
          generationAttempts: attempts,
          ...(progress !== undefined
            ? { generationProgressJson: progress ? JSON.stringify(progress) : null }
            : {}),
          updatedAt: new Date(),
        })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.status, "in_progress"),
          eq(intakeTable.generationStatus, "generating"),
          eq(intakeTable.generationStartedAt, expectedStartedAt),
        ));
    },

    async updateGenerationProgress(
      intakeId: string,
      progress: UpdateGenerationProgressInput,
    ): Promise<void> {
      await db
        .update(intakeTable)
        .set({
          generationStage: progress.stage,
          generationChaptersCompleted: progress.chaptersCompleted,
          generationChaptersTotal: progress.chaptersTotal,
          ...(progress.progress !== undefined
            ? { generationProgressJson: progress.progress ? JSON.stringify(progress.progress) : null }
            : {}),
          updatedAt: new Date(),
        })
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.status, "in_progress"),
          eq(intakeTable.generationStatus, "generating"),
          eq(intakeTable.generationStartedAt, progress.expectedStartedAt),
        ));
    },

    async isGenerationRunActive(intakeId: string, expectedStartedAt: Date): Promise<boolean> {
      const rows = await db
        .select({ id: intakeTable.id })
        .from(intakeTable)
        .where(and(
          eq(intakeTable.id, intakeId),
          eq(intakeTable.status, "in_progress"),
          eq(intakeTable.generationStatus, "generating"),
          eq(intakeTable.generationStartedAt, expectedStartedAt),
        ))
        .limit(1);

      return rows.length > 0;
    },

    async completeGeneration(
      learnerId: string,
      intakeId: string,
      draftPath: DraftPath,
      expectedStartedAt?: Date,
    ): Promise<IntakeRecord | null> {
      const conditions = [
        eq(intakeTable.id, intakeId),
        eq(intakeTable.learnerId, learnerId),
        eq(intakeTable.status, "in_progress"),
        eq(intakeTable.generationStatus, "generating"),
      ];
      if (expectedStartedAt) {
        conditions.push(eq(intakeTable.generationStartedAt, expectedStartedAt));
      }

      const updatedRows = await db
        .update(intakeTable)
        .set({
          draftPathJson: JSON.stringify(draftPath),
          generationStatus: "idle",
          generationStage: null,
          generationChaptersCompleted: null,
          generationChaptersTotal: null,
          generationProgressJson: null,
          generationError: null,
          generationStartedAt: null,
          updatedAt: new Date(),
        })
        .where(and(...conditions))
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
      expectedStartedAt?: Date,
    ): Promise<IntakeRecord | null> {
      const conditions = [
        eq(intakeTable.id, intakeId),
        eq(intakeTable.learnerId, learnerId),
        eq(intakeTable.status, "in_progress"),
        eq(intakeTable.generationStatus, "generating"),
      ];
      if (expectedStartedAt) {
        conditions.push(eq(intakeTable.generationStartedAt, expectedStartedAt));
      }

      const updatedRows = await db
        .update(intakeTable)
        .set({
          generationStatus: "failed",
          generationStage: null,
          generationChaptersCompleted: null,
          generationChaptersTotal: null,
          generationProgressJson: null,
          generationError: errorMessage,
          generationStartedAt: null,
          updatedAt: new Date(),
        })
        .where(and(...conditions))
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
      const conditions = [
        eq(intakeTable.status, "in_progress"),
        eq(intakeTable.generationStatus, "generating"),
      ];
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
          generationStage: null,
          generationChaptersCompleted: null,
          generationChaptersTotal: null,
          generationProgressJson: null,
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
          generationStage: null,
          generationChaptersCompleted: null,
          generationChaptersTotal: null,
          generationProgressJson: null,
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
      const topology = validateDraftPathTopology(input.draftPath.chapters);
      if (!topology.ok) {
        throw new ValidationError(topology.issue.message, {
          code: "DRAFT_PATH_TOPOLOGY_INVALID",
          details: topology.issue,
        });
      }

      const chapterValues: Array<typeof chapterTable.$inferInsert> = [];
      const chapterPrerequisiteValues: Array<typeof chapterPrerequisiteTable.$inferInsert> = [];
      const stepValues: Array<typeof stepTable.$inferInsert> = [];
      const resourceValues: Array<typeof resourceTable.$inferInsert> = [];

      const chapterIdByKey = new Map<string, string>();
      const preparedChapters = input.draftPath.chapters.map((chapterInput, chapterIdx) => {
        const chapterId = crypto.randomUUID();
        chapterIdByKey.set(chapterInput.key, chapterId);
        return { chapterInput, chapterIdx, chapterId };
      });

      for (const { chapterInput, chapterIdx, chapterId } of preparedChapters) {
        chapterValues.push({
          id: chapterId,
          pathId,
          orderIndex: chapterIdx,
          title: chapterInput.title,
          description: chapterInput.description,
        });

        for (const prereqKey of new Set(chapterInput.prerequisiteKeys)) {
          const prerequisiteChapterId = chapterIdByKey.get(prereqKey);
          if (!prerequisiteChapterId) {
            throw new ValidationError(
              `Chapter "${chapterInput.title}" references unknown prerequisite key "${prereqKey}".`,
              { code: "DRAFT_PATH_TOPOLOGY_INVALID" },
            );
          }
          chapterPrerequisiteValues.push({
            chapterId,
            prerequisiteChapterId,
          });
        }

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
      }

      try {
        await db.transaction(async (tx) => {
          // Atomically claim the active, idle Intake before inserting the Path so concurrent
          // callers cannot create duplicate Paths or complete an Intake mid-generation.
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
              ne(intakeTable.generationStatus, "generating"),
            ))
            .returning({ id: intakeTable.id });

          if (claimed.length === 0) {
            const [existing] = await tx
              .select({
                id: intakeTable.id,
                status: intakeTable.status,
                generationStatus: intakeTable.generationStatus,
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
            if (existing.status === "in_progress" && existing.generationStatus === "generating") {
              throw new ConflictError("Draft Path generation is currently in progress", {
                code: "GENERATION_IN_PROGRESS",
              });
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
          if (chapterPrerequisiteValues.length > 0) {
            await tx.insert(chapterPrerequisiteTable).values(chapterPrerequisiteValues);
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
