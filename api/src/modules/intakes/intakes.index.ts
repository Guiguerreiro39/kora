import type { PlatformDeps } from "@/core/types";
import { createAiQuotaService, getQuotaConfigFromEnv } from "@/core/ai-quota";
import { createRouter } from "@/core/http";
import { createIntakesHandlers } from "./intakes.handlers";
import {
  createIntakeRoute,
  generateDraftPathRoute,
  getAiQuotasRoute,
  getIntakeRoute,
  postIntakeMessageRoute,
  startPathFromIntakeRoute,
} from "./intakes.routes";
import { createIntakeService } from "./intakes.service";

export type IntakesModuleDeps = Pick<
  PlatformDeps,
  "env" | "intakeRepository" | "aiQuotaRepository" | "ai" | "urlReachability"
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
  });
  const handlers = createIntakesHandlers({ intakeService, aiQuota });

  return createRouter()
    .openapi(getAiQuotasRoute, handlers.getAiQuotas)
    .openapi(createIntakeRoute, handlers.createIntake)
    .openapi(getIntakeRoute, handlers.getIntake)
    .openapi(postIntakeMessageRoute, handlers.postIntakeMessage)
    .openapi(generateDraftPathRoute, handlers.generateDraftPath)
    .openapi(startPathFromIntakeRoute, handlers.startPathFromIntake);
}
