# Agent guide

## Agent skills

Configured at the repo root. See [../AGENTS.md](../AGENTS.md).

## Engineering guardrails

- **Layer boundaries (`src/modules/` -> `src/core/` <- `src/infra/`).** `Core` and `Feature Module`s depend only on `Port` interfaces and narrowed `PlatformDeps` subsets, never concrete `Infra` drivers or another module's internals.

- **Side-effect-free composition.** Keep `createApp(deps)` in `src/app.ts` and `parseEnv(overrides?)` in `src/env.ts` free of import-time side effects, and keep `process.env` reads isolated to `src/env.ts`.

- **Typed RPC inference.** Wrap chained `.use()`, `.on()`, and `.get()` calls with `$()` and share `AUTH_SECURITY` from `src/core/openapi.ts` so `AppType` stays intact.

- **Uniform errors and payloads.** Throw `AppError` subclasses from `src/core/errors.ts` (`{ error: { code, message, requestId, details? } }`), return `201` on resource creation, and reject empty `PATCH {}` with `422`.

- **Auth & isolation.** Multi-user email/password auth via Better Auth cookie sessions (`/api/auth/*`) with optional `INVITE_CODE` sign-up gating (`GET /api/auth/config`) and IANA `timezone` on the Learner profile; `/api/v1/*` is guarded by `requireAuth` in `src/app.ts`, and every Path, Chapter, Step, Resource, Note, Quiz, Chapter Summary, Completion, and Intake query enforces strict `learner_id` ownership (returning `404` on foreign lookups).

- **Ports and fallbacks.** Consume `AuthPort`, `RateLimiterPort`, `AiPort`, and `UrlReachabilityPort` through `PlatformDeps` so zero-dependency / fake adapters (`AI_MODE=fake`, forbidden when `NODE_ENV=production`) work deterministically in `development`, `test`, and E2E Compose.

- **Database and migrations.** Keep Drizzle tables and queries inside `src/infra/db/` (`casing: "snake_case"`, `.returning({ id })`, committed SQL migrations via `pnpm db:generate` and `pnpm db:migrate`).

- **File naming and style.** Name source and doc files in `kebab-case` (except `README.md` and root uppercase docs).

- **Behavior-only testing.** Test through `createTestApp(overrides?)` (`:memory:` PGlite + `migrateDatabase`), `testClient(app)`, `app.request`, and `tests/contracts/` `Contract Suite`s. Avoid internal `vi.mock()` patching.

- **Verification gates.** Before reporting done, pass `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` (plus `pnpm db:generate && git diff --exit-code src/infra/db/migrations` after schema edits).

## Context pointers

- `CODING_STANDARDS.md`: consult during code review or `/interrogate` for persisted-JSON evolution, bounded concurrency, quota/lock lifecycle, optimistic run-identity DB writes, and metric reconciliation rules.
- `GLOSSARY.md`: consult when naming modules, ports, adapters, repositories, or test suites.
- `docs/architecture.md`: consult when editing middlewares, `Container` lifecycle drains, `Port` to `Adapter` bindings, or observability.
- `docs/development.md`: consult when adding environment variables, running Drizzle or Compose workflows, scaffolding a `Feature Module`, or cutting a Release.
- `docs/adr/` and `../docs/adr/`: consult before changing architectural boundaries, HTTP conventions, DB portability, auth, Redis, queues, observability, SSE, storage, shutdown, testing, CI/Docker, release pipeline, or async Draft Path generation (`ADR-0001` through `ADR-0014`).
