import type { PlatformDeps } from "@/core/types";
import { $ } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { timeout } from "hono/timeout";

import { requireAuth } from "@/core/auth/middlewares";
import { createErrorHandler, notFoundHandler, PayloadTooLargeError } from "@/core/errors";
import { createRouter } from "@/core/http";
import { createHttpLogger } from "@/core/logger";
import { traceContext } from "@/core/observability/trace";
import { createOpenAPIDocumentConfig, registerOpenAPISecuritySchemes } from "@/core/openapi";
import { createApiRateLimiter, createAuthRateLimiter } from "@/core/rate-limit";
import { createAuthModule, createPublicAuthModule } from "@/modules/auth/auth.index";
import { createIntakesModule } from "@/modules/intakes/intakes.index";
import { createNotesModule } from "@/modules/notes/notes.index";
import { createPathsModule } from "@/modules/paths/paths.index";
import { createQuizzesModule } from "@/modules/quizzes/quizzes.index";
import { createStepLearningModule } from "@/modules/step-learning/step-learning.index";
import { createSummariesModule } from "@/modules/summaries/summaries.index";
import { createSystemModule } from "@/modules/system/system.index";

const DEFAULT_BODY_LIMIT_BYTES = 1024 * 1024;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const AI_GENERATE_TIMEOUT_MS = 120_000;

const STREAMING_PATH_PATTERNS = [
  /^\/api\/v1\/intakes\/[^/]+\/messages$/,
  /^\/api\/v1\/intakes\/[^/]+\/opener$/,
  /^\/api\/v1\/chapters\/[^/]+\/summary$/,
  /^\/api\/v1\/paths\/[^/]+\/steps\/[^/]+\/study-guide$/,
  /^\/api\/v1\/paths\/[^/]+\/steps\/[^/]+\/tutor\/messages$/,
];
const EXTENDED_TIMEOUT_PATH_PATTERNS = [
  /^\/api\/v1\/intakes\/[^/]+\/generate$/,
  /^\/api\/v1\/paths\/[^/]+\/steps\/[^/]+\/quiz$/,
];

const defaultBodyLimit = bodyLimit({
  maxSize: DEFAULT_BODY_LIMIT_BYTES,
  onError: () => {
    throw new PayloadTooLargeError("Request body exceeds 1 MB limit");
  },
});

const defaultTimeout = timeout(
  DEFAULT_REQUEST_TIMEOUT_MS,
  () => new HTTPException(408, { message: "Request timeout" }),
);

const aiGenerateTimeout = timeout(
  AI_GENERATE_TIMEOUT_MS,
  () => new HTTPException(408, { message: "AI generation timeout" }),
);

const defaultSecureHeaders = secureHeaders();
const referenceSecureHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com"],
    fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
    imgSrc: ["'self'", "data:", "https:"],
    connectSrc: ["'self'"],
  },
});

export function createApp(deps: PlatformDeps) {
  const base = $(
    createRouter()
      .use("*", requestId())
      .use("*", traceContext())
      .use("*", createHttpLogger(deps.logger))
      .use("*", cors({ origin: deps.env.CORS_ORIGINS, credentials: true }))
      .use("*", async (c, next) => {
        if (c.req.path === "/reference") {
          return referenceSecureHeaders(c, next);
        }
        return defaultSecureHeaders(c, next);
      })
      .use("*", defaultBodyLimit)
      .use("*", async (c, next) => {
        if (STREAMING_PATH_PATTERNS.some(pattern => pattern.test(c.req.path))) {
          return next();
        }
        if (EXTENDED_TIMEOUT_PATH_PATTERNS.some(pattern => pattern.test(c.req.path))) {
          return aiGenerateTimeout(c, next);
        }
        return defaultTimeout(c, next);
      }),
  )
    .notFound(notFoundHandler)
    .onError(createErrorHandler(deps.logger));

  registerOpenAPISecuritySchemes(base);

  const referenceSources = [{ url: "/doc", title: "API" }];
  if (deps.env.NODE_ENV !== "production") {
    referenceSources.push({ url: "/api/auth/open-api/generate-schema", title: "Auth" });
  }

  const withDocsAndAuth = $(
    base
      .doc("/doc", () => createOpenAPIDocumentConfig(deps.env.APP_NAME))
      .get(
        "/reference",
        Scalar({
          pageTitle: deps.env.APP_NAME,
          theme: "kepler",
          layout: "classic",
          sources: referenceSources,
        }),
      )
      .use("/api/auth/*", createAuthRateLimiter(deps))
      .route("/api/auth", createPublicAuthModule(deps))
      .on(["POST", "GET"], "/api/auth/*", c => deps.auth.handler(c.req.raw)),
  );

  const apiV1 = $(
    createRouter()
      .use("*", createApiRateLimiter(deps))
      .use("*", requireAuth(deps.auth)),
  )
    .route("/", createAuthModule(deps))
    .route("/", createPathsModule(deps))
    .route("/", createNotesModule(deps))
    .route("/", createSummariesModule(deps))
    .route("/", createIntakesModule(deps))
    .route("/", createQuizzesModule(deps))
    .route("/", createStepLearningModule(deps));

  return withDocsAndAuth
    .route("/", createSystemModule(deps))
    .route("/api/v1", apiV1);
}

export type AppType = ReturnType<typeof createApp>;
