# Agent guide

## Agent skills

### Issue tracker

Issues and specs live as GitHub Issues in `Guiguerreiro39/security-path` (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical 1:1 triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` at repo root; ADRs per project in `api/docs/adr/` and `web/docs/adr/`). See `docs/agents/domain.md`.

## Repo layout

- `api/` and `web/` are independent pnpm projects, each with its own lockfile, linter, and `Dockerfile` (no pnpm workspace).
- Run `pnpm` inside a project folder (`api/` or `web/`), not at the repo root.
- `api/` owns the OpenAPI contract at `/doc`. When the API changes, resync `web/openapi.json` and generated hooks in the same PR with `pnpm sync:api` in `web/` while `api/` is running on `:9999`.
- Each project's own `AGENTS.md` (`api/AGENTS.md`, `web/AGENTS.md`) holds its engineering guardrails.

## Verification gates

- `api/`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
- `web/`: `pnpm typecheck && pnpm biome ci . && pnpm test && pnpm build`
