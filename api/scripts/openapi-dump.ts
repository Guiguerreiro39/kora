import type { PathRepository } from "../src/modules/paths/paths.repository";

import { createApp } from "../src/app";
import { createLogger } from "../src/core/logger";
import { parseEnv } from "../src/env";
import { MemoryRateLimiterAdapter } from "../src/infra/rate-limit/memory-rate-limiter";

const stubPathRepository: PathRepository = {
  listByLearner: async () => [],
  findByIdForLearner: async () => null,
  findStepForLearner: async () => null,
  create: async () => {
    throw new Error("Not implemented");
  },
  updateStatusForLearner: async () => false,
  deleteForLearner: async () => false,
  listCompletionsByLearner: async () => [],
  upsertCompletion: async () => {},
  removeCompletion: async () => {},
  addResourceForLearner: async () => null,
  deleteResourceForLearner: async () => false,
};

const env = parseEnv({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});

const app = createApp({
  env,
  logger: createLogger(env),
  auth: {
    getSession: async () => null,
    updateProfile: async () => {
      throw new Error("Not implemented");
    },
    handler: async () => new Response("Not implemented", { status: 501 }),
  },
  rateLimiter: new MemoryRateLimiterAdapter(),
  checkDb: async () => {},
  isShuttingDown: () => false,
  pathRepository: stubPathRepository,
});

const response = await app.request("/doc");
if (!response.ok) {
  const body = await response.text();
  throw new Error(`GET /doc failed: ${response.status} ${body}`);
}

const document = await response.json();
process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
