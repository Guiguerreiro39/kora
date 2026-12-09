import type { PlatformDeps } from "@/core/types";
import { $ } from "@hono/zod-openapi";

import { createAiQuotaService, getQuotaConfigFromEnv } from "@/core/ai-quota";
import { createRouter } from "@/core/http";
import { createStepLearningHandlers } from "./step-learning.handlers";
import {
  deleteStepTutorMessagesRoute,
  getStepTutorMessagesRoute,
  postStepTutorMessageRoute,
  postStudyGuideRoute,
} from "./step-learning.routes";
import { createStepLearningService } from "./step-learning.service";

export type StepLearningModuleDeps = Pick<
  PlatformDeps,
  | "env"
  | "pathRepository"
  | "stepLearningRepository"
  | "intakeRepository"
  | "noteRepository"
  | "quizRepository"
  | "aiQuotaRepository"
  | "ai"
>;

export function createStepLearningModule(deps: StepLearningModuleDeps) {
  const aiQuota = createAiQuotaService(deps.aiQuotaRepository, getQuotaConfigFromEnv(deps.env));
  const stepLearningService = createStepLearningService({
    pathRepository: deps.pathRepository,
    stepLearningRepository: deps.stepLearningRepository,
    intakeRepository: deps.intakeRepository,
    noteRepository: deps.noteRepository,
    quizRepository: deps.quizRepository,
    ai: deps.ai,
    aiQuota,
  });
  const handlers = createStepLearningHandlers({ stepLearningService });

  return $(
    createRouter()
      .openapi(postStudyGuideRoute, handlers.postStudyGuide)
      .openapi(getStepTutorMessagesRoute, handlers.getStepTutorMessages)
      .openapi(postStepTutorMessageRoute, handlers.postStepTutorMessage)
      .openapi(deleteStepTutorMessagesRoute, handlers.deleteStepTutorMessages),
  );
}
