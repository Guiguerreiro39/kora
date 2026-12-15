<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/kora-banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/kora-banner-light.svg" />
  <img alt="Kora — Structured AI learning Paths" src="./docs/assets/kora-banner-light.svg" width="640" />
</picture>

# security-path

Personal gamified tracker for the frontend to AppSec path

## Requirements

- Node >=24
- pnpm 10.19 via corepack (`corepack enable`; each project pins it in `packageManager`)
- Docker and Docker Compose (for local PostgreSQL 17 and E2E)

## Layout

- `api/`: Hono OpenAPI backend (independent pnpm project)
- `web/`: TanStack Start frontend (independent pnpm project)
- `e2e/`: Playwright check of the core loop (independent pnpm project)
- `docs/`: PRD, architecture, ADRs, and agent docs
- `docker-compose.coolify.yml`: production Coolify Compose stack (`migrate`, `api`, `web`)
- `docker-compose.e2e.yml`: Playwright E2E stack backed by PostgreSQL 17
- [docs/roadmap-editing.md](./docs/roadmap-editing.md): rules for editing `api/roadmap.json` and `api/roadmap.lock.json`
- [docs/deploy.md](./docs/deploy.md): one-time Coolify and PostgreSQL 17 setup, and how a release reaches production

## Run locally

Start PostgreSQL 17 and the API first:

```sh
cd api && pnpm install && docker compose up -d postgres && pnpm db:migrate && pnpm db:seed && pnpm dev
```

Serves `http://localhost:9999`, with `/health`, `/doc` (OpenAPI JSON), and `/reference`.

Then start the web app:

```sh
cd web && pnpm install && pnpm dev
```

Serves `http://localhost:3001` and proxies `/api` to `:9999`.

## Checks

- `api/`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
- `web/`: `pnpm typecheck && pnpm biome ci . && pnpm test && pnpm build`
- `e2e/`: `docker compose -f docker-compose.e2e.yml up -d --build --wait` then `pnpm --dir e2e exec playwright test`, with `E2E_LEARNER_EMAIL` and `E2E_LEARNER_PASSWORD` set (any password of 12+ characters) and `docker compose -f docker-compose.e2e.yml down -v` afterwards

## Deploy

Production runs on a self-hosted `linux/amd64` VM with **Coolify v4+** and a standalone Coolify-managed **PostgreSQL 17** database using [docker-compose.coolify.yml](./docker-compose.coolify.yml). Coolify exposes `web` (`:3000`) over HTTPS and `web` proxies `/api/*` internally to `http://api:9999`. The one-time setup and full procedure are in [docs/deploy.md](./docs/deploy.md).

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

A merged change reaches production when release-please cuts a release, the Release workflow pushes new `linux/amd64` GHCR images (`:X.Y.Z` and `:latest`), and Deploy triggers Coolify via `POST` webhook. You can also run the Deploy workflow by hand.

## Git hooks

- Run `cd api && pnpm install` before your first commit. It installs Lefthook and the `commitlint` binary that the `commit-msg` hook runs from `api/`.
- Commit messages must follow Conventional Commits, and direct pushes to `main` are blocked.
