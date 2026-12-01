import type { ProgressModuleDeps } from "./progress.handlers";
import { $ } from "@hono/zod-openapi";

import { createRouter } from "@/core/http";
import { createProgressHandlers } from "./progress.handlers";
import { getProgressRoute } from "./progress.routes";

export function createProgressModule(deps: ProgressModuleDeps) {
  const handlers = createProgressHandlers(deps);

  return $(
    createRouter()
      .openapi(getProgressRoute, handlers.getProgress),
  );
}
