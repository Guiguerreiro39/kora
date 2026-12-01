import type { Roadmap } from "../src/modules/progress/domain/roadmap";
import type { CompletionRepository } from "../src/modules/progress/progress.repository";

import { createApp } from "../src/app";
import { createLogger } from "../src/core/logger";
import { parseEnv } from "../src/env";
import { MemoryRateLimiterAdapter } from "../src/infra/rate-limit/memory-rate-limiter";

const stubRoadmap = { phases: [], badges: [] } as Roadmap;

const stubCompletionRepository: CompletionRepository = {
  list: async () => [],
  upsert: async () => {},
  remove: async () => {},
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
  roadmap: stubRoadmap,
  completionRepository: stubCompletionRepository,
});

const response = await app.request("/doc");
if (!response.ok) {
  const body = await response.text();
  throw new Error(`GET /doc failed: ${response.status} ${body}`);
}

const document = await response.json();
process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
