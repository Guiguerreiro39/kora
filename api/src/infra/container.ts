import type { Client } from "@libsql/client";
import type { Logger } from "pino";

import type { PlatformDeps } from "@/core/types";
import type { Env } from "@/env";
import type { AppAuth } from "@/infra/auth";
import type { AppDatabase } from "@/infra/db/client";
import type { Roadmap } from "@/modules/progress/domain/roadmap";
import { createLogger } from "@/core/logger";
import { createAuthAdapter } from "@/infra/auth";
import { createDb } from "@/infra/db/client";
import { MemoryRateLimiterAdapter } from "@/infra/rate-limit/memory-rate-limiter";
import { loadRoadmap } from "@/modules/progress/domain/roadmap";

export interface Container extends PlatformDeps {
  db: AppDatabase;
  client: Client;
  betterAuth: AppAuth;
  roadmap: Roadmap;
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
  const roadmap = loadRoadmap(env.ROADMAP_PATH);
  const logger = createLogger(env);
  const { db, client, ping, close: closeDb } = createDb(env);
  const { auth: betterAuth, port: auth } = createAuthAdapter(env, db);
  let shuttingDown = false;
  let closePromise: Promise<void> | null = null;

  const rateLimiter = new MemoryRateLimiterAdapter();

  const markShuttingDown = () => {
    shuttingDown = true;
  };

  return {
    env,
    logger,
    auth,
    rateLimiter,
    betterAuth,
    roadmap,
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
        { name: "rateLimiter", close: () => rateLimiter.close() },
        { name: "db", close: () => closeDb() },
      ];

      closePromise = executeCloseSteps(steps, logger);
      return closePromise;
    },
  };
}
