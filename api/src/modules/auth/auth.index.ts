import type { AuthModuleDeps, PublicAuthModuleDeps } from "./auth.handlers";
import { $ } from "@hono/zod-openapi";

import { createRouter } from "@/core/http";
import { createAuthHandlers, createPublicAuthHandlers } from "./auth.handlers";
import { getAuthConfigRoute, getMeRoute, patchMeRoute } from "./auth.routes";

export function createPublicAuthModule(deps: PublicAuthModuleDeps) {
  const handlers = createPublicAuthHandlers(deps);

  return $(
    createRouter()
      .openapi(getAuthConfigRoute, handlers.getAuthConfig),
  );
}

export function createAuthModule(deps: AuthModuleDeps) {
  const handlers = createAuthHandlers(deps);

  return $(
    createRouter()
      .openapi(getMeRoute, handlers.getMe)
      .openapi(patchMeRoute, handlers.patchMe),
  );
}
