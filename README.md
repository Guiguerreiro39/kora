<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/kora-banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/kora-banner-light.svg" />
  <img alt="Kora — Structured AI learning Paths" src="./docs/assets/kora-banner-light.svg" width="640" />
</picture>

# Kora

Multi-user AI learning tracker that turns any topic into a structured **Path** with **Study Guides**, **Tutor** coaching, **Notes**, **Quizzes**, **Chapter Summaries**, and calm game mechanics (**XP**, **Badges**, and weekly **Streaks**) so **Learners** keep studying.

## Core Platform

- **Intake & Draft Paths**: Clarify goals, baseline, horizon, and scope in an adaptive AI **Intake** conversation to generate an asynchronous **Draft Path** (linear **Chapters** or branching **Prerequisites** and parallel **Branches**) with verified external **Resources**.
- **Step Workspace**: Each **Step** pairs an upfront **Study Brief** with an on-demand streaming **Study Guide**, a **Quiz**-isolated **Step** **Tutor**, Markdown **Notes**, and curated **Resources**.
- **Quizzes & Chapter Summaries**: Verify conceptual understanding through calibrated multiple-choice **Quiz** attempts (**Quiz Attempts**) or manual check-off on hands-on **Steps**, and distill finished **Chapters** into an AI-synthesized **Chapter Summary**.
- **Ledger & Progress**: Every **Completion** awards **XP**, updates segmented **Chapter** progress, unlocks **Path**-scoped **Badges**, and sustains a Monday-to-Sunday weekly **Streak** in the **Learner**'s personal timezone.

## Requirements

- Node >=24
- pnpm 10.19 via Corepack (`corepack enable`; each project pins it in `packageManager`)
- Docker and Docker Compose (for local PostgreSQL 17 and E2E)

## Layout

- `api/`: Hono OpenAPI backend (`kora-api`, independent pnpm project)
- `web/`: TanStack Start frontend (`kora-web`, independent pnpm project)
- `e2e/`: Playwright end-to-end suite (`kora-e2e`, independent pnpm project)
- `tools/flow-studio/`: Standalone dev-only formal flow studio (`kora-flow-studio`, excluded from production Docker images) for `tla-ts` / TLA+ model checking, interactive simulation, and graph visualization
- `docs/`: Architecture Decision Records (`docs/adr/`), deployment runbook, agent guides, and archived v1 snapshots (`docs/archive/`)
- `docker-compose.coolify.yml`: Production Coolify Compose stack (`migrate`, `api`, `web`)
- `docker-compose.e2e.yml`: Playwright E2E stack backed by PostgreSQL 17 (`AI_MODE=fake`)
- [GLOSSARY.md](./GLOSSARY.md): Canonical Kora product and domain vocabulary
- [DESIGN.md](./DESIGN.md): Canonical hairline ledger design system
- [docs/flow-studio-guide.md](./docs/flow-studio-guide.md): Plain-English guide to viewing, simulating, and creating flows in Kora Flow Studio
- [docs/deploy.md](./docs/deploy.md): One-time Coolify/PostgreSQL 17 setup, GHCR cutover, and release operations

## Run Locally

Start PostgreSQL 17 and the API first (with optional founding AppSec sample **Path** seeding via `LEARNER_EMAIL` / `LEARNER_PASSWORD`):

```sh
cd api && cp .env.example .env && pnpm install && docker compose up -d postgres && pnpm db:migrate && pnpm db:seed && pnpm dev
```

Serves `http://localhost:9999`, with `/health`, `/ready`, `/doc` (OpenAPI JSON), and `/reference`.

Then start the web app:

```sh
cd web && pnpm install && pnpm dev
```

Serves `http://localhost:3001` and proxies `/api` to `:9999`.

## Verification Gates

- `api/`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
- `web/`: `pnpm typecheck && pnpm biome ci . && pnpm test && pnpm build`
- `e2e/`: `docker compose -f docker-compose.e2e.yml up -d --build --wait` then `pnpm --dir e2e exec playwright test`, with `E2E_LEARNER_EMAIL` and `E2E_LEARNER_PASSWORD` set (any password of 12+ characters) and `docker compose -f docker-compose.e2e.yml down -v` afterwards
- `tools/flow-studio/`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm check:models` (start locally with `pnpm --dir tools/flow-studio dev`)

## Deploy

Production runs on a self-hosted `linux/amd64` VM with **Coolify v4+** and a standalone Coolify-managed **PostgreSQL 17** database using [docker-compose.coolify.yml](./docker-compose.coolify.yml). Coolify exposes `web` (`:3000`) over HTTPS and `web` proxies `/api/*` internally to `http://api:9999`. The one-time setup, GHCR/Coolify cutover, and full procedure are in [docs/deploy.md](./docs/deploy.md).

Env and secret names used in production:

| Service(s) | Name | Kind | Value |
|---|---|---|---|
| `migrate`, `api` | `DATABASE_URL` | Coolify secret | Internal PostgreSQL 17 URI (`postgresql://...`) |
| `migrate`, `api` | `BETTER_AUTH_SECRET` | Coolify secret | 32+ random bytes |
| `migrate`, `api` | `BETTER_AUTH_URL` | Coolify env | `https://<domain>` (public origin) |
| `migrate`, `api` | `CORS_ORIGINS` | Coolify env | `https://<domain>` |
| `migrate`, `api` | `GOOGLE_GENERATIVE_AI_API_KEY` | Coolify secret | Google Gemini API key |
| `migrate`, `api` | `INVITE_CODE` | Coolify secret | Optional sign-up invite code gate |
| `migrate` only | `LEARNER_EMAIL`, `SEED_LEARNER_EMAIL`, `LEARNER_PASSWORD` | Coolify secrets (initial) | Founding **Learner** login (removable after first deploy) |
| `web` | `API_INTERNAL_URL` | Compose env | `http://api:9999` |
| `web` | `NODE_ENV`, `PORT`, `HOST` | Compose env | `production`, `3000`, `0.0.0.0` |
| repo | `COOLIFY_WEBHOOK_URL` | GitHub Actions secret | Coolify resource deploy webhook URL |
| repo | `COOLIFY_TOKEN` | GitHub Actions secret | Deploy-scoped Coolify API token |

A merged change reaches production when Release-Please cuts a release, the Release workflow pushes new `linux/amd64` GHCR images (`ghcr.io/guiguerreiro39/kora-api` and `ghcr.io/guiguerreiro39/kora-web` tagged `:X.Y.Z` and `:latest`), and Deploy triggers Coolify via `POST` webhook. You can also run the Deploy workflow by hand.

## Git Hooks

- Run `cd api && pnpm install` before your first commit. It installs Lefthook and the `commitlint` binary that the `commit-msg` hook runs from `api/`.
- Commit messages must follow Conventional Commits, and direct pushes to `main` are blocked.
