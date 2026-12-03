import type {
  deleteCompletionRoute,
  deletePathRoute,
  getPathRoute,
  listPathsRoute,
  patchPathRoute,
  putCompletionRoute,
} from "./paths.routes";
import type { AppRouteHandler, PlatformDeps } from "@/core/types";
import { ValidationError } from "@/core/errors";
import { createPathsService } from "./paths.service";

export interface PathsModuleDeps {
  pathRepository: PlatformDeps["pathRepository"];
}

export function createPathsHandlers(deps: PathsModuleDeps) {
  const service = createPathsService({
    pathRepository: deps.pathRepository,
  });

  const listPaths: AppRouteHandler<typeof listPathsRoute> = async (c) => {
    const user = c.get("user");
    const { status } = c.req.valid("query");
    const list = await service.listPaths(user.id, new Date(), user.timezone, status ?? "active");
    return c.json(list, 200);
  };

  const getPath: AppRouteHandler<typeof getPathRoute> = async (c) => {
    const user = c.get("user");
    const { pathId } = c.req.valid("param");
    const view = await service.getPath(user.id, pathId, new Date(), user.timezone);
    return c.json(view, 200);
  };

  const patchPath: AppRouteHandler<typeof patchPathRoute> = async (c) => {
    const user = c.get("user");
    const { pathId } = c.req.valid("param");
    const body = c.req.valid("json");
    if (body.status === undefined) {
      throw new ValidationError("At least one field must be provided");
    }
    const view = await service.updatePathStatus(
      user.id,
      pathId,
      body.status,
      new Date(),
      user.timezone,
    );
    return c.json(view, 200);
  };

  const deletePath: AppRouteHandler<typeof deletePathRoute> = async (c) => {
    const user = c.get("user");
    const { pathId } = c.req.valid("param");
    const result = await service.deletePath(user.id, pathId, new Date(), user.timezone);
    return c.json(result, 200);
  };

  const putCompletion: AppRouteHandler<typeof putCompletionRoute> = async (c) => {
    const user = c.get("user");
    const { stepId } = c.req.valid("param");
    const body = c.req.valid("json");
    const completedAt = body.completedAt !== undefined ? new Date(body.completedAt) : undefined;
    const result = await service.tickStep(user.id, stepId, new Date(), completedAt, user.timezone);
    return c.json(result, 200);
  };

  const deleteCompletion: AppRouteHandler<typeof deleteCompletionRoute> = async (c) => {
    const user = c.get("user");
    const { stepId } = c.req.valid("param");
    const result = await service.untickStep(user.id, stepId, new Date(), user.timezone);
    return c.json(result, 200);
  };

  return {
    listPaths,
    getPath,
    patchPath,
    deletePath,
    putCompletion,
    deleteCompletion,
  };
}
