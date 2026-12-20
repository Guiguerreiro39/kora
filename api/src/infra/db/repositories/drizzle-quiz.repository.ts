import type { GeneratedQuizQuestion } from "@/core/ports/ai.port";
import type { AppDatabase } from "@/infra/db/client";
import type {
  CreateStepQuizInput,
  QuizAttemptRecord,
  QuizRepository,
  RecordQuizAttemptInput,
  RecordQuizAttemptOutput,
  StepQuizRecord,
} from "@/modules/quizzes/quizzes.repository";
import { and, count, desc, eq, ne } from "drizzle-orm";

import { StoredQuizQuestionsSchema } from "@/core/ports/ai.port";
import {
  completion as completionTable,
  quizAttempt as quizAttemptTable,
  stepQuiz as stepQuizTable,
} from "@/infra/db/schema";

function parseQuestionsJson(raw: string): GeneratedQuizQuestion[] {
  const parsed: unknown = JSON.parse(raw);
  return StoredQuizQuestionsSchema.parse(parsed);
}

function parseAnswersJson(raw: string): number[][] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.map(entry => (Array.isArray(entry) ? entry.map(Number) : []));
}

function mapQuizRow(row: typeof stepQuizTable.$inferSelect): StepQuizRecord {
  return {
    id: row.id,
    stepId: row.stepId,
    learnerId: row.learnerId,
    version: row.version,
    questions: parseQuestionsJson(row.questionsJson),
    createdAt: row.createdAt,
  };
}

function mapAttemptRow(row: typeof quizAttemptTable.$inferSelect): QuizAttemptRecord {
  return {
    id: row.id,
    quizId: row.quizId,
    stepId: row.stepId,
    learnerId: row.learnerId,
    answers: parseAnswersJson(row.answersJson),
    scorePercent: row.scorePercent,
    passed: row.passed,
    createdAt: row.createdAt,
  };
}

export function createDrizzleQuizRepository(db: AppDatabase): QuizRepository {
  return {
    async findLatestQuizForStep(learnerId: string, stepId: string): Promise<StepQuizRecord | null> {
      const rows = await db
        .select()
        .from(stepQuizTable)
        .where(and(eq(stepQuizTable.learnerId, learnerId), eq(stepQuizTable.stepId, stepId)))
        .orderBy(desc(stepQuizTable.version))
        .limit(1);

      const row = rows[0];
      return row ? mapQuizRow(row) : null;
    },

    async findQuizByIdForLearner(
      learnerId: string,
      stepId: string,
      quizId: string,
    ): Promise<StepQuizRecord | null> {
      const rows = await db
        .select()
        .from(stepQuizTable)
        .where(
          and(
            eq(stepQuizTable.id, quizId),
            eq(stepQuizTable.stepId, stepId),
            eq(stepQuizTable.learnerId, learnerId),
          ),
        )
        .limit(1);

      const row = rows[0];
      return row ? mapQuizRow(row) : null;
    },

    async createQuiz(input: CreateStepQuizInput): Promise<StepQuizRecord> {
      const [inserted] = await db
        .insert(stepQuizTable)
        .values({
          learnerId: input.learnerId,
          stepId: input.stepId,
          version: input.version,
          questionsJson: JSON.stringify(input.questions),
        })
        .returning();

      if (!inserted) {
        throw new Error("Failed to insert step_quiz record");
      }

      return mapQuizRow(inserted);
    },

    async findLatestAttemptForQuiz(
      learnerId: string,
      quizId: string,
    ): Promise<QuizAttemptRecord | null> {
      const rows = await db
        .select()
        .from(quizAttemptTable)
        .where(and(eq(quizAttemptTable.learnerId, learnerId), eq(quizAttemptTable.quizId, quizId)))
        .orderBy(desc(quizAttemptTable.createdAt), desc(quizAttemptTable.id))
        .limit(1);

      const row = rows[0];
      return row ? mapAttemptRow(row) : null;
    },

    async countAttemptsForStep(learnerId: string, stepId: string): Promise<number> {
      const rows = await db
        .select({ total: count() })
        .from(quizAttemptTable)
        .where(and(eq(quizAttemptTable.learnerId, learnerId), eq(quizAttemptTable.stepId, stepId)));

      return Number(rows[0]?.total ?? 0);
    },

    async getQuizStatusSummaryForStep(learnerId: string, stepId: string) {
      const attempts = await db
        .select({
          scorePercent: quizAttemptTable.scorePercent,
          passed: quizAttemptTable.passed,
        })
        .from(quizAttemptTable)
        .where(and(eq(quizAttemptTable.learnerId, learnerId), eq(quizAttemptTable.stepId, stepId)));

      if (attempts.length === 0) {
        return {
          attemptCount: 0,
          passed: false,
          bestScorePercent: null,
        };
      }

      let passed = false;
      let bestScorePercent = attempts[0]!.scorePercent;
      for (const attempt of attempts) {
        if (attempt.passed) {
          passed = true;
        }
        if (attempt.scorePercent > bestScorePercent) {
          bestScorePercent = attempt.scorePercent;
        }
      }

      return {
        attemptCount: attempts.length,
        passed,
        bestScorePercent,
      };
    },

    async recordAttemptAndOptionalCompletion(
      input: RecordQuizAttemptInput,
    ): Promise<RecordQuizAttemptOutput> {
      const attemptValues = {
        learnerId: input.learnerId,
        stepId: input.stepId,
        quizId: input.quizId,
        answersJson: JSON.stringify(input.answers),
        scorePercent: input.scorePercent,
        passed: input.passed,
        createdAt: input.createdAt,
      };

      if (input.recordStickyCompletion) {
        const { attemptRow, completionRecorded } = await db.transaction(async (tx) => {
          const [insertedAttempt] = await tx
            .insert(quizAttemptTable)
            .values(attemptValues)
            .returning();

          if (!insertedAttempt) {
            throw new Error("Failed to record quiz attempt");
          }

          const insertedCompletions = await tx
            .insert(completionTable)
            .values({
              learnerId: input.learnerId,
              stepId: input.stepId,
              method: "quiz",
              completedAt: input.createdAt,
            })
            .onConflictDoUpdate({
              target: [completionTable.learnerId, completionTable.stepId],
              set: {
                method: "quiz",
                completedAt: input.createdAt,
              },
              setWhere: ne(completionTable.method, "quiz"),
            })
            .returning({ stepId: completionTable.stepId });

          return {
            attemptRow: insertedAttempt,
            completionRecorded: insertedCompletions.length > 0,
          };
        });

        return {
          attempt: mapAttemptRow(attemptRow),
          completionRecorded,
        };
      }

      const [attemptRow] = await db
        .insert(quizAttemptTable)
        .values(attemptValues)
        .returning();

      if (!attemptRow) {
        throw new Error("Failed to record quiz attempt");
      }

      return {
        attempt: mapAttemptRow(attemptRow),
        completionRecorded: false,
      };
    },
  };
}
