# security-path

Personal gamified tracker for the frontend to AppSec path

## Requirements

- Node >=24
- pnpm 10.19 via corepack (`corepack enable`; each project pins it in `packageManager`)

## Layout

- `api/`: Hono OpenAPI backend (independent pnpm project)
- `web/`: TanStack Start frontend (independent pnpm project)
- `e2e/`: Playwright check of the core loop (independent pnpm project)
- `docs/`: PRD, architecture, and agent docs
- [docs/roadmap-editing.md](./docs/roadmap-editing.md): rules for editing `api/roadmap.json` and `api/roadmap.lock.json`
- [docs/deploy.md](./docs/deploy.md): one-time Fly.io and Turso setup, and how a release reaches production

## Run locally

Start the API first:

```sh
cd api && pnpm install && pnpm dev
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

Production runs on Fly.io in region `mad`, as two apps (`security-path-api` and `security-path-web`) in front of a Turso libSQL database. You create the accounts, apps, database, and secrets, then run the first deploy. The one-time commands and the full procedure are in [docs/deploy.md](./docs/deploy.md).

Env and secret names used in production:

| App | Name | Kind | Value |
|---|---|---|---|
| api | `DATABASE_URL` | Fly secret | `libsql://<db>-<org>.turso.io` |
| api | `DATABASE_AUTH_TOKEN` | Fly secret | Turso DB token |
| api | `BETTER_AUTH_SECRET` | Fly secret | 32+ random bytes |
| api | `BETTER_AUTH_URL` | fly.toml env | `https://<web host>` (public origin) |
| api | `CORS_ORIGINS` | fly.toml env | `https://<web host>` |
| api | `LEARNER_EMAIL`, `LEARNER_PASSWORD` | Fly secrets | Your login (seed only) |
| api | `NODE_ENV`, `PORT` | fly.toml env | `production`, `9999` |
| web | `API_INTERNAL_URL` | fly.toml env | `http://security-path-api.internal:9999` |
| web | `NODE_ENV`, `PORT` | fly.toml env | `production`, `3000` |
| repo | `FLY_API_TOKEN` | GitHub Actions secret | Org-scoped Fly token (you create it) |

A merged `api/roadmap.json` change reaches production when release-please cuts an api release, the Release workflow pushes a new GHCR image, and Deploy ships that image to Fly. You can also run the Deploy workflow by hand.

## Git hooks

- Run `cd api && pnpm install` before your first commit. It installs Lefthook and the `commitlint` binary that the `commit-msg` hook runs from `api/`.
- Commit messages must follow Conventional Commits, and direct pushes to `main` are blocked.
