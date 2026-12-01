import type { OpenAPIHono, RouteConfig, RouteHandler } from "@hono/zod-openapi";
import type { Schema } from "hono";
import type { PinoLogger } from "hono-pino";
import type { Logger } from "pino";

import type { AuthPort, AuthSession, AuthUser } from "@/core/ports/auth";
import type { RateLimiterPort } from "@/core/ports/rate-limit";
import type { Env } from "@/env";
import type { Roadmap } from "@/modules/progress/domain/roadmap";
import type { CompletionRepository } from "@/modules/progress/progress.repository";

export interface PlatformDeps {
  env: Env;
  logger: Logger;
  auth: AuthPort;
  rateLimiter: RateLimiterPort;
  roadmap: Roadmap;
  completionRepository: CompletionRepository;
  checkDb: () => Promise<void>;
  isShuttingDown?: () => boolean;
}

export interface AppBindings {
  Variables: {
    requestId: string;
    logger: PinoLogger;
    user: AuthUser;
    session: AuthSession;
  };
}

// eslint-disable-next-line ts/no-empty-object-type
export type AppOpenAPI<S extends Schema = {}> = OpenAPIHono<AppBindings, S>;
export type AppRouteHandler<R extends RouteConfig> = RouteHandler<R, AppBindings>;
