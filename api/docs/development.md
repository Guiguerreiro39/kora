# Development guide

Onboarding workflows, Drizzle and PostgreSQL migrations, new `Feature Module` checklist, testing commands, environment variable reference, and the Release workflow for `hono-open-api-starter`.

## Tooling setup

The repository targets Node.js `>= 24` and pins `pnpm@10.19.0` in [package.json](../package.json). Enable Corepack once before installing dependencies:

```sh
corepack enable
corepack prepare pnpm@10.19.0 --activate
pnpm install
```

## Local development modes

### 1. Host only (zero external services)

`createContainer` wires libSQL/Drizzle (`file:dev.db`), Better Auth, Pino logging, and `MemoryRateLimiterAdapter`.

```sh
cp .env.example .env
pnpm db:migrate
pnpm db:seed   # seeds the single Learner from LEARNER_EMAIL/LEARNER_PASSWORD (idempotent)
pnpm dev
```

### 2. Full Docker Compose stack

Run one-shot `migrate` and `api` (`:9999`) in containers:

```sh
docker compose up --build -d --wait
```

Stop services with `docker compose down` (add `-v` to wipe volumes).

## Drizzle workflow and PostgreSQL cutover

Schema files live in `src/infra/db/schema/` and SQL migrations live in `src/infra/db/migrations/`.

1. Edit or add tables in `src/infra/db/schema/` using `uuidPk()` and `timestamps()` from `src/infra/db/helpers.ts`.
2. Generate committed SQL migrations: `pnpm db:generate`.
3. Apply migrations to `DATABASE_URL`: `pnpm db:migrate`.
4. Seed the single Learner from `LEARNER_EMAIL` and `LEARNER_PASSWORD`: `pnpm db:seed`. The script is idempotent (skips if the Learner already exists) and fails fast when either variable is unset.

### PostgreSQL cutover path

Per [ADR-0003](./adr/0003-database-portability-and-migrations.md), `src/modules/` has zero Drizzle imports so switching from SQLite/libSQL to PostgreSQL stays isolated to `src/infra/`:

1. Replace `@libsql/client` with a PostgreSQL driver (`pg` or `postgres`) and update `src/infra/db/client.ts`, `src/infra/db/migrate.ts`, and `drizzle.config.ts` (`dialect: "postgresql"`).
2. Convert `src/infra/db/helpers.ts` and `src/infra/db/schema/*.ts` from `sqliteTable` to `pgTable` (`uuid` / `text`, `timestamp({ withTimezone: true, mode: "date" })`, and `boolean`), keeping `casing: "snake_case"` and `.returning({ id })`.
3. Update `drizzleAdapter(db, { provider: "pg", schema })` in `src/infra/auth/index.ts`.
4. Reset `src/infra/db/migrations/` and run `pnpm db:generate` to emit a clean PostgreSQL baseline (`normalizeDbError` in `src/infra/db/errors.ts` already maps PostgreSQL codes `23505`, `23503`, `23502`, and `23514`).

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
| `pnpm test`          | Unit project (`src/**/*.test.ts`)        | Runs in parallel (`fileParallelism: true`) with isolated `:memory:` libSQL + `migrateDatabase` and zero external services |
| `pnpm test:watch`    | Unit project in watch mode               | Re-runs unit specs on edit                                                                                                |
| `pnpm test:coverage` | Unit project with V8 coverage            | Writes `text` and `lcov` reports                                                                                          |
| `pnpm typecheck`     | TypeScript check (`tsc --noEmit`)        | Verifies strict types including `AppType` RPC inference                                                                   |
| `pnpm lint`          | ESLint (`eslint .`)                      | Enforces formatting, sorted imports, `no-process-env`, and kebab-case filenames                                           |
| `pnpm build`         | Production build (`tsconfig.build.json`) | Emits `dist/` excluding `*.test.ts`                                                                                       |

Key testing utilities and patterns ([ADR-0011](./adr/0011-testing-strategy-and-contract-suites.md)):

- **`createTestApp(overrides?)` (`tests/helpers/test-app.ts`).** Builds the real `createApp(container)` over `:memory:` libSQL and returns `{ app, client, container, env, seedUser, cleanup }`. `seedUser` signs up a Learner through a server-side `allowSignUp: true` Better Auth instance and returns its session cookie.
- **`Contract Suite`s (`tests/contracts/`).** `defineRateLimiterContract` verifies `RateLimiterPort` adapters in `pnpm test`.
- **Migration drift check.** CI runs `pnpm db:generate` and asserts `git diff --exit-code src/infra/db/migrations` and no untracked migration files.

## Environment variable reference

All 17 environment variables validated by `EnvSchema` in [src/env.ts](../src/env.ts):

### Core and HTTP

| Variable       | Type / values                                                | Default                                                   | Notes                                                    |
| -------------- | ------------------------------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------- |
| `NODE_ENV`     | `development \| test \| production`                          | `development`                                             | Enables strict production checks when `production`       |
| `APP_NAME`     | Non-empty string                                             | `Security Path`                                           | Exposed on `GET /`, `/doc`, and Scalar `/reference`      |
| `PORT`         | Integer `0..65535`                                           | `9999`                                                    | API HTTP listening port                                  |
| `LOG_LEVEL`    | `fatal \| error \| warn \| info \| debug \| trace \| silent` | `debug` (`dev`), `silent` (`test`), `info` (`prod`)       | Pino log threshold                                       |
| `CORS_ORIGINS` | Comma-separated `http(s)://` origins or `string[]`           | `["http://localhost:3000"]` (`dev`/`test`), `[]` (`prod`) | Normalized to origin; feeds Better Auth `trustedOrigins` |
| `TRUST_PROXY`  | Boolean (`true/1`, `false/0`)                                | `false`                                                   | Reads `X-Forwarded-For` and `X-Real-IP` when `true`      |

### Database

| Variable              | Type / values                                           | Default                                                       | Notes                                                        |
| --------------------- | ------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------ |
| `DATABASE_URL`        | `:memory:` or `file:`, `libsql:`, `http:`, `https:` URL | `:memory:` (`test`), `file:dev.db` (`dev`), required (`prod`) | Local `file:` enables WAL and `busy_timeout = 5000`          |
| `DATABASE_AUTH_TOKEN` | Non-empty string                                        | Unset                                                         | Required in `production` for `libsql://` and `https://` URLs |

### Authentication

| Variable             | Type / values                      | Default                                                   | Notes                                                     |
| -------------------- | ---------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| `BETTER_AUTH_SECRET` | Non-empty string                   | `"secret"` (`dev`/`test`), required (`prod`)              | In `production`, must be `>= 32` chars and not `"secret"` |
| `BETTER_AUTH_URL`    | `http://` or `https://` origin URL | `http://localhost:9999` (`dev`/`test`), required (`prod`) | Base URL for Better Auth                                  |
| `LEARNER_EMAIL`      | Valid email address                | Unset                                                     | Required by `pnpm db:seed` to create the single Learner   |
| `LEARNER_PASSWORD`   | String (`>= 12` chars)             | Unset                                                     | Required by `pnpm db:seed` to create the single Learner   |

### Rate limiting

| Variable             | Type / values | Default                                 | Notes                                 |
| -------------------- | ------------- | --------------------------------------- | ------------------------------------- |
| `RATE_LIMIT_ENABLED` | Boolean       | `false` (`test`), `true` (`dev`/`prod`) | Toggles `RateLimiterPort` middlewares |

### Roadmap

| Variable       | Type / values                           | Default          | Notes                                                                                            |
| -------------- | --------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------ |
| `ROADMAP_PATH` | File path (relative to the process cwd) | `./roadmap.json` | Authored Roadmap; validated by `parseRoadmap` at boot, an invalid file stops the api with exit 1 |

Step ids are permanent keys for Completions: never change a Step id, and move removed Step ids from `active` to `retired` in `api/roadmap.lock.json` instead of deleting them. See [docs/roadmap-editing.md](../../docs/roadmap-editing.md) for the full Roadmap editing and redeploy rules.

### Readiness and graceful shutdown

| Variable                  | Type / values    | Default | Notes                                                   |
| ------------------------- | ---------------- | ------- | ------------------------------------------------------- |
| `READINESS_TIMEOUT_MS`    | Positive integer | `2000`  | Timeout for the DB probe on `/ready`                    |
| `SHUTDOWN_TIMEOUT_MS`     | Positive integer | `10000` | Hard deadline for `SIGINT`/`SIGTERM` shutdown           |
| `SHUTDOWN_DRAIN_DELAY_MS` | Integer `>= 0`   | `0`     | Delay after `/ready` turns `503` before closing sockets |

## Releases and git governance (ADR-0013)

A **Release** is a published semver of this template: the version, its notes, and one container image. A **Release PR** proposes the next Release and waits for a human to merge it.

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

`.github/workflows/pr-title.yml` checks the same types and lowercase subject. Squash-merge so the pull request title is the commit that lands on `master`. That commit is what the next Release reads. `feat` bumps the minor, `fix` bumps the patch, and a breaking change bumps the major. Other types show up as notes on a Release that one of those commits already opened. `chore` stays out of `CHANGELOG.md`.

### Release-Please

A push to `master` or `main` runs `.github/workflows/release.yml`. Release-Please opens or updates one Release PR, titled `chore(master): release X.Y.Z` while the default branch is `master`. The manifest in `.release-please-manifest.json` starts at `1.0.0`, matching `package.json`.

Merging the Release PR tags `vX.Y.Z`, opens the GitHub Release, and publishes one multi-arch image (`linux/amd64`, `linux/arm64`) to `ghcr.io/<owner>/<repo>` with tags `X.Y.Z`, `X.Y`, `latest`, and `sha-<short>`, plus SLSA build provenance. The CI `docker` job still only smoke-builds. The package is `"private": true`, so this pipeline does not publish to npm.

### Renovate

`renovate.json5` groups Hono, Drizzle, AWS SDK, and the lint and commit tools into `chore(deps)` pull requests, and automerges devDependency minor and patch updates when CI passes. Install the Renovate GitHub App on the repository before those settings take effect.
