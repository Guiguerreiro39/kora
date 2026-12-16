import type { PathsModuleDeps } from "./paths.handlers";
import { $ } from "@hono/zod-openapi";

import { createRouter } from "@/core/http";
import { createPathsHandlers } from "./paths.handlers";
import {
  createStepResourceRoute,
  deleteCompletionRoute,
  deletePathRoute,
  deleteStepResourceRoute,
  getHomeRoute,
  getPathRoute,
  getStepRoute,
  listPathsRoute,
  patchPathRoute,
  putCompletionRoute,
} from "./paths.routes";

export function createPathsModule(deps: PathsModuleDeps) {
  const handlers = createPathsHandlers(deps);

  return $(
    createRouter()
      .openapi(getHomeRoute, handlers.getHome)
      .openapi(listPathsRoute, handlers.listPaths)
      .openapi(getPathRoute, handlers.getPath)
      .openapi(patchPathRoute, handlers.patchPath)
      .openapi(deletePathRoute, handlers.deletePath)
      .openapi(getStepRoute, handlers.getStep)
      .openapi(createStepResourceRoute, handlers.createStepResource)
      .openapi(deleteStepResourceRoute, handlers.deleteStepResource)
      .openapi(putCompletionRoute, handlers.putCompletion)
      .openapi(deleteCompletionRoute, handlers.deleteCompletion),
  );
}
