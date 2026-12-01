# Architecture

This document maps the runtime structure of `hono-open-api-starter` to its source modules and Architecture Decision Records (`ADR-0001` through `ADR-0013`). Consult [docs/adr/](./adr/) for decision rationale and [GLOSSARY.md](../GLOSSARY.md) for canonical terms.

## Three-layer dependency rule

Source code under `src/` obeys `src/modules/ -> src/core/ <- src/infra/` ([ADR-0001](./adr/0001-feature-module-and-ports-architecture.md)).

- **`Core` (`src/core/`).** Driver-agnostic HTTP kernel (`createRouter`, `AppBindings`, `PlatformDeps`), env-agnostic helpers, `AppError` taxonomy (`src/core/errors.ts`), Pino logger (`src/core/logger.ts`), OpenAPI security config (`src/core/openapi.ts`), rate-limit policies (`src/core/rate-limit.ts`), auth guards and RBAC statements (`src/core/auth/`), W3C trace context (`src/core/observability/`), process lifecycle (`src/core/lifecycle.ts`), and `Port` interfaces (`src/core/ports/`). `Core` never imports from `src/infra/` or `src/modules/`.
- **`Infra` (`src/infra/`).** Concrete `Adapter` implementations for auth (`src/infra/auth/`), Drizzle SQLite/libSQL database, migrations, and seed (`src/infra/db/`), in-memory rate limiting (`src/infra/rate-limit/`), and `createContainer(env)` (`src/infra/container.ts`).
- **`Feature Module`s (`src/modules/`).** Isolated vertical slices (`system`, `auth`) owning `<feature>.routes.ts`, `<feature>.handlers.ts`, `<feature>.schema.ts`, optional `<feature>.service.ts`, `<feature>.repository.ts`, and `<feature>.test.ts`. Modules depend only on `src/core/`, `@/env` types, and their own files. They accept narrowed `Deps` subsets of `PlatformDeps` and never import `src/infra/` drivers or internals of sibling modules.

## Composition root, startup, and sequential drain

All runtime wiring happens in side-effect-free `Composition Root` factories ([ADR-0001](./adr/0001-feature-module-and-ports-architecture.md), [ADR-0010](./adr/0010-graceful-shutdown-and-lifecycle.md)):

- `createContainer(env)` in `src/infra/container.ts` constructs `PlatformDeps` and lifecycle hooks (`isShuttingDown`, `markShuttingDown`, `close()`).
- `createApp(deps)` in `src/app.ts` builds the Hono application without import-time side effects, wraps chained `.use()`, `.on()`, and `.get()` calls with `$()`, uses `AUTH_SECURITY` from `src/core/openapi.ts`, mounts `/doc`, `/reference`, `/api/auth/*`, `system`, and `/api/v1` modules, and exports `AppType` for `hc<AppType>` and `testClient(app)`.
- `startApiRuntime` in `src/index.ts` builds `createApp(container)`, starts `@hono/node-server`, and wires `createProcessLifecycle`.

Process lifecycle and shutdown (`src/core/lifecycle.ts`) follow a strict sequential drain order ([ADR-0010](./adr/0010-graceful-shutdown-and-lifecycle.md)):

1. On `SIGINT` or `SIGTERM`, `createProcessLifecycle` marks shutdown active and races teardown against an unref'd `SHUTDOWN_TIMEOUT_MS` timer. A second signal forces `process.exit(1)` immediately.
2. **API drain (`src/index.ts`).** `container.markShuttingDown()` flips `GET /ready` to `503 unhealthy` -> sleep `SHUTDOWN_DRAIN_DELAY_MS` if `> 0` -> `server.close()` and `server.closeIdleConnections?.()` -> `container.close()`. On timeout, `server.closeAllConnections?.()` runs before exiting with code `1`.
3. **`Container.close()` teardown order.** `executeCloseSteps` tears down `rateLimiter` -> `db`, isolating each step in `try/catch` so one failure never skips subsequent steps.
4. **Fatal errors.** `uncaughtException` and `unhandledRejection` log `fatal` and exit with code `1`.

## Global middleware pipeline and HTTP conventions

`createApp(deps)` registers global middlewares in order before mounting routes ([ADR-0002](./adr/0002-http-api-and-error-conventions.md), [ADR-0007](./adr/0007-observability-metrics-health-and-tracing.md)):

1. `requestId()` (`hono/request-id`): propagates or generates `X-Request-Id`.
2. `traceContext()` (`src/core/observability/trace.ts`): parses inbound W3C `traceparent` or mints new `traceId` and `spanId` inside `AsyncLocalStorage`.
3. `createHttpLogger(deps.logger)` (`hono-pino`): logs compact request/response bindings (`debug` for `<400` probes, `warn` for `4xx`, `error` for `5xx`) with secret redaction.
4. `cors({ origin: deps.env.CORS_ORIGINS, credentials: true })`.
5. `secureHeaders`: applies default Hono security headers globally, and switches to a dedicated Scalar CSP policy on `/reference` allowing `https://cdn.jsdelivr.net`, `https://fonts.googleapis.com`, `https://fonts.gstatic.com`, and `'unsafe-inline'`.
6. `bodyLimit`: enforces a `1 MB` limit globally.
7. `timeout`: enforces a `30s` request timeout globally.

Route-group rate limiters (`src/core/rate-limit.ts`, [ADR-0005](./adr/0005-redis-caching-and-rate-limiting.md)) sit on `/api/auth/*` and `/api/v1/*`:

| Scope                                                           | Limit         | Bucket key                            | Exempt or skipped                                                                              |
| --------------------------------------------------------------- | ------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Auth mutations (`POST` sign-in, sign-up, password reset/change) | `10 req/min`  | `ip:<clientIp>` (`TRUST_PROXY`-aware) | Exempt paths (`/health`, `/ready`, `/doc`, `/reference`, `/api/auth/open-api/generate-schema`) |
| Other `/api/auth/*` requests                                    | `100 req/min` | `ip:<clientIp>`                       | Exempt paths                                                                                   |
| General `/api/v1/*` routes                                      | `100 req/min` | `user:<id>` or `ip:<clientIp>`        | Exempt paths                                                                                   |

Conventions enforced by `src/core/errors.ts`:

- **Error envelope.** `notFoundHandler`, `defaultHook` (`422`), and `createErrorHandler` return `{ error: { code, message, requestId, details? } }` for `AppError` subclasses (`BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `RequestTimeoutError`, `ConflictError`, `PayloadTooLargeError`, `ValidationError`, `RateLimitError`, `ServiceUnavailableError`). Wire `500` responses omit internal error messages and stack traces.
- **Resource payloads.** `POST` creations return `201 Created` with an unwrapped entity; empty `PATCH {}` payloads fail Zod refinement with `422`.

## Core Port to Adapter matrix

| Contract (`Core`)                                  | `test` (`NODE_ENV=test`)                                           | `development`              | `production`               |
| -------------------------------------------------- | ------------------------------------------------------------------ | -------------------------- | -------------------------- |
| `AuthPort` (`src/core/ports/auth.ts`)              | `createAuthAdapter` (`src/infra/auth/`)                            | `createAuthAdapter`        | `createAuthAdapter`        |
| `RateLimiterPort` (`src/core/ports/rate-limit.ts`) | `MemoryRateLimiterAdapter` (`RATE_LIMIT_ENABLED=false` by default) | `MemoryRateLimiterAdapter` | `MemoryRateLimiterAdapter` |

Database clients (`src/infra/db/client.ts`, [ADR-0003](./adr/0003-database-portability-and-migrations.md)) enable `PRAGMA journal_mode = WAL` and `PRAGMA busy_timeout = 5000` on local `file:` URLs, enable `PRAGMA foreign_keys = ON`, use `casing: "snake_case"` with UUIDv4 `text` primary keys and `timestamp_ms` columns, and normalize SQLite/PostgreSQL constraint failures through `normalizeDbError` (`src/infra/db/errors.ts`).

## Auth and RBAC

Better Auth (`admin`, `bearer`, `openAPI({ disableDefaultReference: true })`, `experimental: { joins: true }`) is wrapped behind `AuthPort` in `src/infra/auth/index.ts` ([ADR-0004](./adr/0004-auth-rbac-and-user-api.md)). Stateless `cookieCache` and Better Auth's internal `rateLimit` are disabled so bans and role updates take effect immediately and `RateLimiterPort` enforces uniform limits.

- `/api/auth/*` forwards `c.req.raw` directly to `deps.auth.handler(...)`.
- `/reference` configures Scalar with `sources: [{ url: "/doc", title: "API" }, { url: "/api/auth/open-api/generate-schema", title: "Auth" }]`.
- `src/modules/auth/` exposes `GET /api/v1/me` and `PATCH /api/v1/me` (`name`, `image` via `AuthPort.updateProfile`).
- `src/core/auth/middlewares.ts` exports `requireAuth` (`401` unauthenticated, `403` when `user.banned` is true), `requireRole`, and `requirePermission`.
- `src/core/auth/permissions.ts` defines `RBAC_STATEMENTS` and `ROLE_STATEMENTS` (`user`, `admin`).

## Observability

- **Probes (`src/modules/system/`, [ADR-0007](./adr/0007-observability-metrics-health-and-tracing.md)).** `GET /health` returns liveness `{ status: "ok", timestamp }`; `GET /ready` probes the database bounded by `READINESS_TIMEOUT_MS` (`503 unhealthy` on DB error or shutdown).
- **Trace correlation (`src/core/observability/trace.ts`, `src/core/logger.ts`).** `traceContext()` populates `AsyncLocalStorage`, and `createLogger` injects `trace_id` and `span_id` via Pino `mixin()`.
