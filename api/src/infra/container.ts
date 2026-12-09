import type { Logger } from "pino";

import type { IntakeGenerationRegistry } from "@/core/intake-generation-registry";
import type { PlatformDeps } from "@/core/types";
import type { Env } from "@/env";
import type { AppAuth } from "@/infra/auth";
import type { AppDatabase, DbClient } from "@/infra/db/client";
import { createIntakeGenerationRegistry } from "@/core/intake-generation-registry";
import { createLogger } from "@/core/logger";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
import { createFakeUrlReachabilityAdapter } from "@/infra/ai/fake-url-reachability.adapter";
import { createGeminiAiAdapter } from "@/infra/ai/gemini-ai.adapter";
import { createHttpUrlReachabilityAdapter } from "@/infra/ai/http-url-reachability.adapter";
import { createAuthAdapter } from "@/infra/auth";
import { createDb } from "@/infra/db/client";
import { createDrizzleAiQuotaRepository } from "@/infra/db/repositories/drizzle-ai-quota.repository";
import { createDrizzleChapterSummaryRepository } from "@/infra/db/repositories/drizzle-chapter-summary.repository";
import { createDrizzleIntakeRepository } from "@/infra/db/repositories/drizzle-intake.repository";
import { createDrizzleNoteRepository } from "@/infra/db/repositories/drizzle-note.repository";
import { createDrizzlePathRepository } from "@/infra/db/repositories/drizzle-path.repository";
import { createDrizzleQuizRepository } from "@/infra/db/repositories/drizzle-quiz.repository";
import { createDrizzleStepLearningRepository } from "@/infra/db/repositories/drizzle-step-learning.repository";
import { MemoryRateLimiterAdapter } from "@/infra/rate-limit/memory-rate-limiter";

export interface Container extends PlatformDeps {
  db: AppDatabase;
  client: DbClient;
  betterAuth: AppAuth;
  intakeGenerationRegistry: IntakeGenerationRegistry;
  isShuttingDown: () => boolean;
  markShuttingDown: () => void;
  close: () => Promise<void>;
}

export interface ContainerCloseStep {
  name: string;
  close: () => Promise<void> | void;
}

export async function executeCloseSteps(
  steps: readonly ContainerCloseStep[],
  logger: Pick<Logger, "warn">,
): Promise<void> {
  for (const step of steps) {
    try {
      await step.close();
    }
    catch (err) {
      logger.warn({ err, step: step.name }, "Container teardown step failed");
    }
  }
}

export function createContainer(env: Env): Container {
  const logger = createLogger(env);
  const { db, client, ping, close: closeDb } = createDb(env);
  const { auth: betterAuth, port: auth } = createAuthAdapter(env, db);
  const pathRepository = createDrizzlePathRepository(db);
  const noteRepository = createDrizzleNoteRepository(db);
  const chapterSummaryRepository = createDrizzleChapterSummaryRepository(db);
  const intakeRepository = createDrizzleIntakeRepository(db);
  const quizRepository = createDrizzleQuizRepository(db);
  const stepLearningRepository = createDrizzleStepLearningRepository(db);
  const aiQuotaRepository = createDrizzleAiQuotaRepository(db);
  const ai = env.AI_MODE === "fake"
    ? createFakeAiAdapter()
    : createGeminiAiAdapter({
        apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
        fastModel: env.AI_MODEL_FAST,
        strongModel: env.AI_MODEL_STRONG,
      });
  const urlReachability = env.AI_MODE === "fake"
    ? createFakeUrlReachabilityAdapter()
    : createHttpUrlReachabilityAdapter({
        timeoutMs: env.URL_REACHABILITY_TIMEOUT_MS,
        concurrency: env.URL_REACHABILITY_CONCURRENCY,
      });
  let shuttingDown = false;
  let closePromise: Promise<void> | null = null;

  const rateLimiter = new MemoryRateLimiterAdapter();
  const intakeGenerationRegistry = createIntakeGenerationRegistry();

  const markShuttingDown = () => {
    shuttingDown = true;
  };

  return {
    env,
    logger,
    auth,
    rateLimiter,
    betterAuth,
    pathRepository,
    noteRepository,
    chapterSummaryRepository,
    intakeRepository,
    quizRepository,
    stepLearningRepository,
    aiQuotaRepository,
    ai,
    urlReachability,
    intakeGenerationRegistry,
    db,
    client,
    checkDb: ping,
    isShuttingDown: () => shuttingDown,
    markShuttingDown,
    close: () => {
      if (closePromise) {
        return closePromise;
      }

      shuttingDown = true;
      const steps: ContainerCloseStep[] = [
        { name: "intakeGenerations", close: () => intakeGenerationRegistry.shutdown() },
        { name: "rateLimiter", close: () => rateLimiter.close() },
        { name: "db", close: () => closeDb() },
      ];

      closePromise = executeCloseSteps(steps, logger);
      return closePromise;
    },
  };
}
