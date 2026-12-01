import type { Client } from "@libsql/client";
import type { Logger } from "pino";

import type { PlatformDeps } from "@/core/types";
import type { Env } from "@/env";
import type { AppAuth } from "@/infra/auth";
import type { AppDatabase } from "@/infra/db/client";
import { createLogger } from "@/core/logger";
import { createAuthAdapter } from "@/infra/auth";
import { createDb } from "@/infra/db/client";
import { MemoryRateLimiterAdapter } from "@/infra/rate-limit/memory-rate-limiter";

export interface Container extends PlatformDeps {
  db: AppDatabase;
  client: Client;
  betterAuth: AppAuth;
  isShuttingDown: () => boolean;
  shutdownSignal: AbortSignal;
  markShuttingDown: () => void;
  abortShutdown: () => void;
  forceDisconnect: () => void;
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
  const shutdownController = new AbortController();
  let shuttingDown = false;
  let closePromise: Promise<void> | null = null;

  const rateLimiter = new MemoryRateLimiterAdapter();

  const markShuttingDown = () => {
    shuttingDown = true;
  };

  const abortShutdown = () => {
    shuttingDown = true;
    if (!shutdownController.signal.aborted) {
      shutdownController.abort();
    }
  };

  const forceDisconnect = () => {
    abortShutdown();
  };

  return {
    env,
    logger,
    auth,
    rateLimiter,
    betterAuth,
    db,
    client,
    checkDb: ping,
    isShuttingDown: () => shuttingDown || shutdownController.signal.aborted,
    shutdownSignal: shutdownController.signal,
    markShuttingDown,
    abortShutdown,
    forceDisconnect,
    close: () => {
      if (closePromise) {
        return closePromise;
      }

      abortShutdown();
      const steps: ContainerCloseStep[] = [
        { name: "rateLimiter", close: () => rateLimiter.close() },
        { name: "db", close: () => closeDb() },
      ];

      closePromise = executeCloseSteps(steps, logger);
      return closePromise;
    },
  };
}
