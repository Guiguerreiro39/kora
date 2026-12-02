# Agent guide

## Agent skills

### Issue tracker

Issues and specs live as GitHub Issues in `Guiguerreiro39/security-path` (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical 1:1 triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` at repo root; ADRs per project in `api/docs/adr/` and `web/docs/adr/`). See `docs/agents/domain.md`.

## Repo layout

- `api/`, `web/`, and `e2e/` are independent pnpm projects, each with its own lockfile (no pnpm workspace). `api/` and `web/` also have their own linter and `Dockerfile`. `e2e/` holds the Playwright core-loop check.
- Run `pnpm` inside a project folder (`api/`, `web/`, or `e2e/`), not at the repo root.
- `api/` owns the OpenAPI contract at `/doc`. When the API changes, resync `web/openapi.json` and generated hooks in the same PR with `pnpm sync:api` in `web/` while `api/` is running on `:9999`.
- Each project's own `AGENTS.md` (`api/AGENTS.md`, `web/AGENTS.md`) holds its engineering guardrails.

## Verification gates

- `api/`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
- `web/`: `pnpm typecheck && pnpm biome ci . && pnpm test && pnpm build`
- `e2e/`: `docker compose -f docker-compose.e2e.yml up -d --build --wait` then `pnpm --dir e2e exec playwright test`, with `E2E_LEARNER_EMAIL` and `E2E_LEARNER_PASSWORD` set (any password of 12+ characters) and `docker compose -f docker-compose.e2e.yml down -v` afterwards
