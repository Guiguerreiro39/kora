# Kora API

Hono OpenAPI backend built with Zod OpenAPI, Better Auth, and Drizzle ORM on PostgreSQL 17 with swappable infrastructure adapters.

## Prerequisites

- Node.js `>= 24` (`engines.node` in [package.json](./package.json))
- `pnpm@10.19.0` via Corepack (`corepack enable && corepack prepare pnpm@10.19.0 --activate`)
- Docker and Docker Compose (for local PostgreSQL 17 and full-stack Compose runs)

## Included stack

- HTTP and OpenAPI 3.0.0: [hono](https://hono.dev/) and [@hono/zod-openapi](https://github.com/honojs/middleware/tree/main/packages/zod-openapi) with typed RPC `AppType`
- API reference UI: [@scalar/hono-api-reference](https://github.com/scalar/scalar/tree/main/packages/hono-api-reference) combining `/doc` and Better Auth schemas
- Authentication: [better-auth](https://www.better-auth.com/) behind `AuthPort`
- Database and migrations: [drizzle-orm](https://orm.drizzle.team/) with `pg` (`drizzle-orm/node-postgres`) for PostgreSQL 17, `@electric-sql/pglite` (`drizzle-orm/pglite`) for isolated `:memory:` unit tests, and SQL migrations
- Rate limiting: `hono-rate-limiter` behind `RateLimiterPort` with an in-memory adapter
- Observability: `pino`, `hono-pino`, and W3C `traceparent` context
- Quality tooling: [vitest](https://vitest.dev/), `typescript`, and [@antfu/eslint-config](https://github.com/antfu/eslint-config)

## Quick start

### Host API + Docker PostgreSQL 17

```sh
cp .env.example .env
pnpm install
docker compose up -d postgres
pnpm db:migrate
pnpm db:seed   # seeds the founding Learner from LEARNER_EMAIL (or SEED_LEARNER_EMAIL) + LEARNER_PASSWORD
pnpm dev
```

The API listens on `http://localhost:9999` and serves Scalar docs at `http://localhost:9999/reference`.

### Docker Compose (full stack)

```sh
docker compose up --build -d --wait
```

This starts `postgres` (`postgres:17-alpine`), one-shot `migrate` (running `migrate.js` and `seed.js --if-configured`), and `api` on `http://localhost:9999`.
Set `LEARNER_EMAIL` (or `SEED_LEARNER_EMAIL`) and `LEARNER_PASSWORD` when you want `migrate` to seed the founding Learner; when both are unset, `seed.js --if-configured` skips cleanly.

## Scripts

| Script               | Purpose                                                     |
| -------------------- | ----------------------------------------------------------- |
| `pnpm dev`           | Run API server in watch mode (`src/index.ts`)               |
| `pnpm start`         | Run compiled API server (`dist/src/index.js`)               |
| `pnpm typecheck`     | Run TypeScript compiler check (`tsc --noEmit`)              |
| `pnpm lint`          | Run ESLint across the repository                            |
| `pnpm lint:fix`      | Run ESLint with auto-fix                                    |
| `pnpm test`          | Run parallel unit tests (`src/**/*.test.ts`)                |
| `pnpm test:watch`    | Run unit tests in watch mode                                |
| `pnpm test:coverage` | Run unit tests with V8 coverage report                      |
| `pnpm build`         | Build production bundle via `tsconfig.build.json`           |
| `pnpm db:generate`   | Generate Drizzle SQL migrations from `src/infra/db/schema/` |
| `pnpm db:migrate`    | Apply SQL migrations to `DATABASE_URL`                      |
| `pnpm db:seed`       | Seed the Learner from `LEARNER_EMAIL`/`LEARNER_PASSWORD`    |

## Endpoint groups

| Group           | Endpoints                                                          | Notes                                                                    |
| --------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| System and docs | `GET /`, `GET /health`, `GET /ready`, `GET /doc`, `GET /reference` | Service metadata, liveness/readiness probes, OpenAPI spec, and Scalar UI |
| Better Auth     | `/api/auth/*`                                                      | Sign-in, sign-up (optional `INVITE_CODE`), sign-out, session, OpenAPI    |
| Domain API      | `/api/v1/*`                                                        | Authenticated Learner profile, Paths, Steps, Notes, Quizzes, Intakes     |

## Documentation

- [Architecture](./docs/architecture.md): system map, layer rules, middleware pipeline, lifecycle drain, and `Port` to `Adapter` matrix
- [Development](./docs/development.md): local dev modes, Drizzle and PostgreSQL 17 migration workflow, new module checklist, env var reference, and Releases
- [Glossary](./GLOSSARY.md): canonical project vocabulary
- [Architecture Decision Records](./docs/adr/): `ADR-0001` through `ADR-0013` (and root [ADR-0005](../docs/adr/0005-coolify-docker-compose-and-postgres.md))
