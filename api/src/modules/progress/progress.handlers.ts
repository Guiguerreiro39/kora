import type {
  deleteCompletionRoute,
  getProgressRoute,
  putCompletionRoute,
} from "./progress.routes";
import type { AppRouteHandler, PlatformDeps } from "@/core/types";
import { createProgressService } from "./progress.service";

export interface ProgressModuleDeps {
  roadmap: PlatformDeps["roadmap"];
  completionRepository: PlatformDeps["completionRepository"];
}

export function createProgressHandlers(deps: ProgressModuleDeps) {
  const service = createProgressService({
    roadmap: deps.roadmap,
    completions: deps.completionRepository,
  });

  const getProgress: AppRouteHandler<typeof getProgressRoute> = async (c) => {
    const view = await service.get(new Date(), c.get("user").timezone);
    return c.json(view, 200);
  };

  const putCompletion: AppRouteHandler<typeof putCompletionRoute> = async (c) => {
    const { stepId } = c.req.valid("param");
    const body = c.req.valid("json");
    const completedAt = body.completedAt !== undefined ? new Date(body.completedAt) : undefined;
    const result = await service.tick(stepId, new Date(), completedAt, c.get("user").timezone);
    return c.json(result, 200);
  };

  const deleteCompletion: AppRouteHandler<typeof deleteCompletionRoute> = async (c) => {
    const { stepId } = c.req.valid("param");
    const result = await service.untick(stepId, new Date(), c.get("user").timezone);
    return c.json(result, 200);
  };

  return {
    getProgress,
    putCompletion,
    deleteCompletion,
  };
}
