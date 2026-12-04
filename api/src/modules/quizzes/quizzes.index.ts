import type { PlatformDeps } from "@/core/types";
import { createAiQuotaService, getQuotaConfigFromEnv } from "@/core/ai-quota";
import { createRouter } from "@/core/http";
import { createQuizzesHandlers } from "./quizzes.handlers";
import {
  getStepQuizRoute,
  requestStepQuizRoute,
  submitQuizAttemptRoute,
} from "./quizzes.routes";
import { createQuizzesService } from "./quizzes.service";

export type QuizzesModuleDeps = Pick<
  PlatformDeps,
  "env" | "pathRepository" | "quizRepository" | "aiQuotaRepository" | "ai"
>;

export function createQuizzesModule(deps: QuizzesModuleDeps) {
  const aiQuota = createAiQuotaService(
    deps.aiQuotaRepository,
    getQuotaConfigFromEnv(deps.env),
  );
  const service = createQuizzesService({
    pathRepository: deps.pathRepository,
    quizRepository: deps.quizRepository,
    ai: deps.ai,
    aiQuota,
  });
  const handlers = createQuizzesHandlers(service);

  return createRouter()
    .openapi(getStepQuizRoute, handlers.getStepQuiz)
    .openapi(requestStepQuizRoute, handlers.requestStepQuiz)
    .openapi(submitQuizAttemptRoute, handlers.submitQuizAttempt);
}
