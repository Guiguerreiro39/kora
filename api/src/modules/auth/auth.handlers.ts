import type { getAuthConfigRoute, getMeRoute, patchMeRoute } from "./auth.routes";
import type { MeDto } from "./auth.schema";
import type { AuthUser } from "@/core/ports/auth";
import type { AppRouteHandler, PlatformDeps } from "@/core/types";
import type { Env } from "@/env";

export interface AuthModuleDeps {
  auth: PlatformDeps["auth"];
}

export interface PublicAuthModuleDeps {
  env: Pick<Env, "INVITE_CODE">;
}

function formatMe(user: AuthUser): MeDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    image: user.image,
    timezone: user.timezone,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function createPublicAuthHandlers(deps: PublicAuthModuleDeps) {
  const getAuthConfig: AppRouteHandler<typeof getAuthConfigRoute> = (c) => {
    return c.json({
      inviteCodeRequired: Boolean(deps.env.INVITE_CODE),
    }, 200);
  };

  return {
    getAuthConfig,
  };
}

export function createAuthHandlers(deps: AuthModuleDeps) {
  const getMe: AppRouteHandler<typeof getMeRoute> = (c) => {
    return c.json(formatMe(c.get("user")), 200);
  };

  const patchMe: AppRouteHandler<typeof patchMeRoute> = async (c) => {
    const body = c.req.valid("json");
    const updated = await deps.auth.updateProfile(c.req.raw.headers, body);
    return c.json(formatMe(updated), 200);
  };

  return {
    getMe,
    patchMe,
  };
}
