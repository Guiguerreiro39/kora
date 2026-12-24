# Agent guide

## Agent skills

### Issue tracker

Issues and specs live as GitHub Issues in `Guiguerreiro39/kora` (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical 1:1 triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` at repo root; cross-cutting ADRs in `docs/adr/` and project ADRs in `api/docs/adr/` and `web/docs/adr/`). See `docs/agents/domain.md`.

## Repo layout

- `api/`, `web/`, `e2e/`, and `tools/flow-studio/` (dev-only formal flow studio, excluded from production Docker images) are independent pnpm projects, each with its own lockfile (no pnpm workspace). `api/` and `web/` also have their own linter and `Dockerfile`. `e2e/` holds the Playwright core-loop check.
- Run `pnpm` inside a project folder (`api/`, `web/`, `e2e/`, or `tools/flow-studio/`), not at the repo root. In offline/sandboxed shells where Corepack blocks `pnpm`, invoke `npm run <script>` or `./node_modules/.bin/<tool>` inside the project folder. Start Kora Flow Studio locally with `pnpm --dir tools/flow-studio dev` (binds runner strictly to `127.0.0.1:4310`).
- `api/` owns the OpenAPI contract at `/doc`. When the API changes, resync `web/openapi.json` and generated hooks in the same PR either port-free (`(cd api && pnpm --silent openapi:dump) > web/openapi.json && (cd web && pnpm generate:api)`) or via `pnpm sync:api` in `web/` while `api/` runs on `:9999`.
- Each project's own `AGENTS.md` (`api/AGENTS.md`, `web/AGENTS.md`) holds its engineering guardrails.
- Create or remove isolated ticket and `/interrogate` worktrees with `scripts/worktree.sh` (`add <branch> [base]`, `detach <slug> [base]`, `rm <slug>...`), which creates `.worktrees/<slug>` and symlinks `api/`, `web/`, `e2e/`, and `tools/flow-studio/` `node_modules`.

## Formal models (human-gated)

- Formal model files (`*.tla.ts`, `*.machine.ts`, `*.view.mjs`, `*.tla`, and `*/model/*.cfg`, excluding `tools/flow-studio/tests/` and `node_modules/`) are **human-gated**.
- Feature-work agents must **not** edit them without first asking the user in chat and explaining why a model change is needed.
- Antigravity's `.agents/hooks.json` enforces `force_ask` on edits to these files (and guard scripts/configs), and `lefthook.yml` blocks commits touching them unless `ALLOW_MODEL_EDIT=1` is set after explicit user approval.

## Verification gates

- `api/`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build` (use `--maxWorkers=3` when running parallel worktrees; prepend `DATABASE_URL=:memory:` for `drizzle-kit generate` if local `api/.env` has a stale DB URL)
- `web/`: `pnpm typecheck && pnpm biome ci --error-on-warnings . && pnpm test && pnpm build` (inside a sandbox without loopback sockets, run `pnpm test:unit` sandboxed and `pnpm test:server` unsandboxed)
- `e2e/`: `pnpm --dir e2e typecheck`; full run via `docker compose -f docker-compose.e2e.yml up -d --build --wait` then `pnpm --dir e2e exec playwright test` (or `./e2e/node_modules/.bin/playwright test -c e2e/playwright.config.ts` from repo root to avoid scanning `.worktrees/`), with `E2E_LEARNER_EMAIL` and `E2E_LEARNER_PASSWORD` (12+ chars) set and `docker compose -f docker-compose.e2e.yml down -v` afterwards
- `tools/flow-studio/`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm check:models` (start locally with `pnpm --dir tools/flow-studio dev`)
