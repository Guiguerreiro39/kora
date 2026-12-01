import type { getProgressRoute } from "./progress.routes";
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
    const view = await service.get(new Date());
    return c.json(view, 200);
  };

  return {
    getProgress,
  };
}
