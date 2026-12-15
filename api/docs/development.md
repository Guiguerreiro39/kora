# Development guide

Onboarding workflows, Drizzle and PostgreSQL migrations, new `Feature Module` checklist, testing commands, environment variable reference, and the Release workflow for `kora-api`.

## Tooling setup

The repository targets Node.js `>= 24` and pins `pnpm@10.19.0` in [package.json](../package.json). Enable Corepack once before installing dependencies:

```sh
corepack enable
corepack prepare pnpm@10.19.0 --activate
pnpm install
```

## Local development modes

### 1. Host API + Docker PostgreSQL 17

`createContainer` wires `pg` (`drizzle-orm/node-postgres`) against PostgreSQL 17 (`postgres://` / `postgresql://`), Better Auth, Pino logging, and `MemoryRateLimiterAdapter`.

```sh
cp .env.example .env
docker compose up -d postgres
pnpm db:migrate
pnpm db:seed   # seeds the founding Learner from LEARNER_EMAIL (or SEED_LEARNER_EMAIL) + LEARNER_PASSWORD (idempotent)
pnpm dev
```

### 2. Full Docker Compose stack

Run `postgres` (`postgres:17-alpine`), one-shot `migrate` (`migrate.js && seed.js --if-configured`), and `api` (`:9999`) in containers:

```sh
docker compose up --build -d --wait
```

Stop services with `docker compose down` (add `-v` to wipe volumes).

## Drizzle and PostgreSQL 17 workflow

Per [ADR-0003](./adr/0003-database-portability-and-migrations.md) and [root ADR-0005](../../docs/adr/0005-coolify-docker-compose-and-postgres.md), `src/modules/` has zero Drizzle imports while `src/infra/db/` uses PostgreSQL 17 (`pg` / `drizzle-orm/node-postgres` for runtime and `@electric-sql/pglite` / `drizzle-orm/pglite` for `:memory:` unit tests). Schema files live in `src/infra/db/schema/` and SQL migrations live in `src/infra/db/migrations/`.

1. Edit or add tables in `src/infra/db/schema/` using `uuidPk()` and `timestamps()` from `src/infra/db/helpers.ts` (`pgTable`, `timestamptz`, native `boolean`, `text({ enum })`).
2. Generate committed SQL migrations: `pnpm db:generate`.
3. Apply migrations to `DATABASE_URL`: `pnpm db:migrate`.
4. Seed the founding Learner from `LEARNER_EMAIL` (or `SEED_LEARNER_EMAIL`) and `LEARNER_PASSWORD`: `pnpm db:seed`. The script is idempotent (skips if the Learner already exists), supports `--if-configured` in Compose init containers, and fails fast when invoked without `--if-configured` and either variable is unset.

## New Feature Module checklist

Follow the vertical-slice layout when adding `src/modules/<feature>/`:

1. Define pure `@hono/zod-openapi` DTOs in `<feature>.schema.ts` (use `z.uuid()` and `z.iso.datetime()`).
2. Define domain interfaces and the repository `Port` in `<feature>.repository.ts` without Drizzle imports.
3. Implement orchestration in `<feature>.service.ts` accepting narrowed `PlatformDeps` fields plus `<Feature>Repository`.
4. Declare OpenAPI routes in `<feature>.routes.ts` using `createRoute`, `AUTH_SECURITY` from `src/core/openapi.ts`, and `createErrorResponses(...)`.
5. Implement handlers in `<feature>.handlers.ts` using `AppRouteHandler<typeof route>`.
6. Assemble `create<Feature>Module(deps)` in `<feature>.index.ts`, wrapping any `.use(...)` chains with `$()`. `requireAuth` is already applied to all of `/api/v1` in `src/app.ts`, so new modules need no auth middleware.
7. Add the Drizzle table in `src/infra/db/schema/<feature>.ts`, export it in `src/infra/db/schema/index.ts`, implement `src/infra/db/repositories/drizzle-<feature>.repository.ts`, and run `pnpm db:generate && pnpm db:migrate`.
8. Mount the module under `/api/v1` in `src/app.ts` and expose the repository on `Container` in `src/infra/container.ts`.
9. Add a repository `Contract Suite` in `tests/contracts/` and behavioral tests in `<feature>.test.ts` using `createTestApp` from `tests/helpers/test-app.ts`.

## Testing and verification

| Command              | Scope                                    | Notes                                                                                                                     |
| -------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`          | Unit project (`src/**/*.test.ts`)        | Runs in parallel (`fileParallelism: true`) with isolated `:memory:` PGlite + `migrateDatabase` and zero external services |
| `pnpm test:watch`    | Unit project in watch mode               | Re-runs unit specs on edit                                                                                                |
| `pnpm test:coverage` | Unit project with V8 coverage            | Writes `text` and `lcov` reports                                                                                          |
| `pnpm typecheck`     | TypeScript check (`tsc --noEmit`)        | Verifies strict types including `AppType` RPC inference                                                                   |
| `pnpm lint`          | ESLint (`eslint .`)                      | Enforces formatting, sorted imports, `no-process-env`, and kebab-case filenames                                           |
| `pnpm build`         | Production build (`tsconfig.build.json`) | Emits `dist/` excluding `*.test.ts`                                                                                       |

Key testing utilities and patterns ([ADR-0011](./adr/0011-testing-strategy-and-contract-suites.md)):

- **`createTestApp(overrides?)` (`tests/helpers/test-app.ts`).** Builds the real `createApp(container)` over `:memory:` PGlite and returns `{ app, client, container, env, seedUser, cleanup }`. `seedUser` signs up a Learner through a server-side `allowSignUp: true` Better Auth instance and returns its session cookie.
- **`Contract Suite`s (`tests/contracts/`).** `defineRateLimiterContract` verifies `RateLimiterPort` adapters in `pnpm test`.
- **Migration drift check.** CI runs `pnpm db:generate` and asserts `git diff --exit-code src/infra/db/migrations` and no untracked migration files.

## Environment variable reference

All 29 environment variables validated by `EnvSchema` in [src/env.ts](../src/env.ts):

### Core and HTTP

| Variable       | Type / values                                                | Default                                                   | Notes                                                    |
| -------------- | ------------------------------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------- |
| `NODE_ENV`     | `development \| test \| production`                          | `development`                                             | Enables strict production checks when `production`       |
| `APP_NAME`     | Non-empty string                                             | `Kora`                                                    | Exposed on `GET /`, `/doc`, and Scalar `/reference`      |
| `PORT`         | Integer `0..65535`                                           | `9999`                                                    | API HTTP listening port                                  |
| `LOG_LEVEL`    | `fatal \| error \| warn \| info \| debug \| trace \| silent` | `debug` (`dev`), `silent` (`test`), `info` (`prod`)       | Pino log threshold                                       |
| `CORS_ORIGINS` | Comma-separated `http(s)://` origins or `string[]`           | `["http://localhost:3000"]` (`dev`/`test`), `[]` (`prod`) | Normalized to origin; feeds Better Auth `trustedOrigins` |
| `TRUST_PROXY`  | Boolean (`true/1`, `false/0`)                                | `false` (`true` in Coolify Compose)                       | Reads `X-Forwarded-For` and `X-Real-IP` when `true`      |

### Database

| Variable       | Type / values                               | Default                                                                                 | Notes                                                      |
| -------------- | ------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `DATABASE_URL` | `:memory:` or `postgres://`/`postgresql://` | `:memory:` (`test`), `postgresql://kora:kora@localhost:5432/kora` (`dev`), req (`prod`) | `:memory:` runs `@electric-sql/pglite`; URLs use `pg` Pool |

### Authentication and seeding

| Variable             | Type / values                      | Default                                                   | Notes                                                               |
| -------------------- | ---------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET` | Non-empty string                   | `"secret"` (`dev`/`test`), required (`prod`)              | In `production`, must be `>= 32` chars and not `"secret"`           |
| `BETTER_AUTH_URL`    | `http://` or `https://` origin URL | `http://localhost:9999` (`dev`/`test`), required (`prod`) | Base URL for Better Auth                                            |
| `INVITE_CODE`        | Non-empty string                   | Unset                                                     | Optional invite code gating public sign-up (`GET /api/auth/config`) |
| `LEARNER_EMAIL`      | Valid email address                | Unset                                                     | Founding Learner email for `pnpm db:seed` / `seed.js`               |
| `SEED_LEARNER_EMAIL` | Valid email address                | Unset                                                     | Optional override taking precedence over `LEARNER_EMAIL`            |
| `LEARNER_PASSWORD`   | String (`>= 12` chars)             | Unset                                                     | Founding Learner password for `pnpm db:seed` / `seed.js`            |

### Rate limiting

| Variable             | Type / values | Default                                 | Notes                                 |
| -------------------- | ------------- | --------------------------------------- | ------------------------------------- |
| `RATE_LIMIT_ENABLED` | Boolean       | `false` (`test`), `true` (`dev`/`prod`) | Toggles `RateLimiterPort` middlewares |

### AI, URL verification, and quotas

| Variable                         | Type / values    | Default                                | Notes                                                            |
| -------------------------------- | ---------------- | -------------------------------------- | ---------------------------------------------------------------- |
| `AI_PROVIDER`                    | `google`         | `google`                               | Generative AI provider                                           |
| `AI_MODEL_FAST`                  | Non-empty string | `gemini-3.5-flash-lite`                | Fast model identifier used for Intake chat and Chapter Summaries |
| `AI_MODEL_STRONG`                | Non-empty string | `gemini-4-hydrogen`                    | Strong model identifier used for Draft Path and Quiz generation  |
| `AI_MODE`                        | `live \| fake`   | `fake` (`test`), `live` (`dev`/`prod`) | `fake` is rejected when `NODE_ENV=production`                    |
| `GOOGLE_GENERATIVE_AI_API_KEY`   | Non-empty string | Unset                                  | Server-side Gemini API key (required for live AI routes)         |
| `URL_REACHABILITY_TIMEOUT_MS`    | Positive integer | `4000`                                 | Per-URL reachability check timeout during Path drafting          |
| `URL_REACHABILITY_CONCURRENCY`   | Integer `1..20`  | `6`                                    | Max concurrent URL reachability checks                           |
| `AI_QUOTA_WINDOW_MINUTES`        | Positive integer | `1440`                                 | Rolling window size for per-Learner AI quotas                    |
| `AI_QUOTA_INTAKE_CHAT_LIMIT`     | Positive integer | `60`                                   | Max Intake chat messages per window                              |
| `AI_QUOTA_DRAFT_PATH_LIMIT`      | Positive integer | `10`                                   | Max Draft Path generations per window                            |
| `AI_QUOTA_QUIZ_GENERATE_LIMIT`   | Positive integer | `30`                                   | Max Quiz generations per window                                  |
| `AI_QUOTA_CHAPTER_SUMMARY_LIMIT` | Positive integer | `20`                                   | Max Chapter Summary generations per window                       |

### Readiness and graceful shutdown

| Variable                  | Type / values    | Default | Notes                                                   |
| ------------------------- | ---------------- | ------- | ------------------------------------------------------- |
| `READINESS_TIMEOUT_MS`    | Positive integer | `2000`  | Timeout for the DB probe on `/ready`                    |
| `SHUTDOWN_TIMEOUT_MS`     | Positive integer | `10000` | Hard deadline for `SIGINT`/`SIGTERM` shutdown           |
| `SHUTDOWN_DRAIN_DELAY_MS` | Integer `>= 0`   | `0`     | Delay after `/ready` turns `503` before closing sockets |

## Releases and git governance (ADR-0013)

A **Release** is a published semver of a Kora package (`kora-api` or `kora-web`): the component version, its notes, and its container image. A **Release PR** proposes the next Release and waits for a human to merge it.

### Commits and local hooks

[Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) apply locally and on pull request titles. `pnpm install` runs the `prepare` script, which installs Lefthook when `.git` is present.

- `pre-commit` runs `eslint --fix` on staged JS and TS files and re-stages the fixes.
- `commit-msg` runs Commitlint (`commitlint.config.mjs`). Types are `feat`, `fix`, `perf`, `refactor`, `docs`, `style`, `test`, `build`, `ci`, `chore`, and `revert`. The subject starts with a lowercase letter. The header is at most 100 characters.
- `pre-push` runs `scripts/check-branch-push.sh`, which blocks a direct push to `main` or `master`.

Repository admins can bypass the local push guard:

```bash
ALLOW_DIRECT_MAIN_PUSH=1 git push
```

### Pull request titles

`.github/workflows/pr-title.yml` checks the same types and lowercase subject. Squash-merge so the pull request title is the commit that lands on `main`. That commit is what the next Release reads. `feat` bumps the minor, `fix` bumps the patch, and a breaking change bumps the major. Other types show up as notes on a Release that one of those commits already opened. `chore` stays out of `CHANGELOG.md`.

### Release-Please

A push to `main` runs `.github/workflows/release.yml`. Release-Please runs as a multi-package workspace configured in `release-please-config.json` (`api` as `kora-api` and `web` as `kora-web`, with `include-component-in-tag: true`) and opens or updates a Release PR against `main`. Component versions are tracked in `.release-please-manifest.json`, matching `api/package.json` and `web/package.json`.

Merging the Release PR creates component-scoped tags (`api-vX.Y.Z`, `web-vX.Y.Z`), opens GitHub Releases, and triggers `publish-api` and `publish-web` to build and push `ghcr.io/guiguerreiro39/kora-api` and `ghcr.io/guiguerreiro39/kora-web` (tagged with version, component tag, and `latest`), followed by `deploy` (`.github/workflows/deploy.yml`). Both packages set `"private": true`, so this pipeline does not publish to npm.

### Renovate

`renovate.json5` groups Hono, Drizzle, AWS SDK, and the lint and commit tools into `chore(deps)` pull requests, and automerges devDependency minor and patch updates when CI passes. Install the Renovate GitHub App on the repository before those settings take effect.
