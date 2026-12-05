import type { PlatformDeps } from "@/core/types";
import { $ } from "@hono/zod-openapi";

import { createAiQuotaService, getQuotaConfigFromEnv } from "@/core/ai-quota";
import { createRouter } from "@/core/http";
import { createSummariesHandlers } from "./summaries.handlers";
import { getChapterSummaryRoute, postChapterSummaryRoute } from "./summaries.routes";
import { createChapterSummaryService } from "./summaries.service";

export type SummariesModuleDeps = Pick<
  PlatformDeps,
  "env" | "chapterSummaryRepository" | "pathRepository" | "aiQuotaRepository" | "ai"
>;

export function createSummariesModule(deps: SummariesModuleDeps) {
  const aiQuota = createAiQuotaService(
    deps.aiQuotaRepository,
    getQuotaConfigFromEnv(deps.env),
  );
  const summaryService = createChapterSummaryService({
    chapterSummaryRepository: deps.chapterSummaryRepository,
    pathRepository: deps.pathRepository,
    ai: deps.ai,
    aiQuota,
  });
  const handlers = createSummariesHandlers({ summaryService });

  return $(
    createRouter()
      .openapi(getChapterSummaryRoute, handlers.getChapterSummary)
      .openapi(postChapterSummaryRoute, handlers.postChapterSummary),
  );
}
