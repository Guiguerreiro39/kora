import type { MiddlewareHandler } from "hono";

import type { AuthPort } from "@/core/ports/auth";
import type { AppBindings } from "@/core/types";
import { UnauthorizedError } from "@/core/errors";

export function requireAuth(auth: AuthPort): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const existingUser = c.get("user");
    const existingSession = c.get("session");
    if (existingUser && existingSession) {
      return next();
    }

    const res = await auth.getSession(c.req.raw.headers);
    if (!res) {
      throw new UnauthorizedError();
    }
    c.set("user", res.user);
    c.set("session", res.session);
    return next();
  };
}
