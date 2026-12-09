import type { PlatformDeps } from "@/core/types";
import { createAiQuotaService, getQuotaConfigFromEnv } from "@/core/ai-quota";
import { createRouter } from "@/core/http";
import { createIntakesHandlers } from "./intakes.handlers";
import {
  createIntakeRoute,
  discardIntakeRoute,
  generateDraftPathRoute,
  getAiQuotasRoute,
  getIntakeRoute,
  listIntakesRoute,
  postIntakeMessageRoute,
  postIntakeOpenerRoute,
  startPathFromIntakeRoute,
} from "./intakes.routes";
import { createIntakeService } from "./intakes.service";

export type IntakesModuleDeps = Pick<
  PlatformDeps,
  "env" | "logger" | "intakeRepository" | "aiQuotaRepository" | "ai" | "urlReachability" | "intakeGenerationRegistry" | "intakeGenerationOptions"
>;

export function createIntakesModule(deps: IntakesModuleDeps) {
  const aiQuota = createAiQuotaService(
    deps.aiQuotaRepository,
    getQuotaConfigFromEnv(deps.env),
  );
  const intakeService = createIntakeService({
    intakeRepository: deps.intakeRepository,
    ai: deps.ai,
    urlReachability: deps.urlReachability,
    aiQuota,
    generationRegistry: deps.intakeGenerationRegistry,
    logger: deps.logger,
    ...deps.intakeGenerationOptions,
  });
  const handlers = createIntakesHandlers({ intakeService, aiQuota });

  return createRouter()
    .openapi(getAiQuotasRoute, handlers.getAiQuotas)
    .openapi(listIntakesRoute, handlers.listIntakes)
    .openapi(createIntakeRoute, handlers.createIntake)
    .openapi(getIntakeRoute, handlers.getIntake)
    .openapi(postIntakeOpenerRoute, handlers.postIntakeOpener)
    .openapi(postIntakeMessageRoute, handlers.postIntakeMessage)
    .openapi(generateDraftPathRoute, handlers.generateDraftPath)
    .openapi(discardIntakeRoute, handlers.discardIntake)
    .openapi(startPathFromIntakeRoute, handlers.startPathFromIntake);
}
