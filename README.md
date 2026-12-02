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

## Git hooks

- Run `cd api && pnpm install` before your first commit. It installs Lefthook and the `commitlint` binary that the `commit-msg` hook runs from `api/`.
- Commit messages must follow Conventional Commits, and direct pushes to `main` are blocked.
