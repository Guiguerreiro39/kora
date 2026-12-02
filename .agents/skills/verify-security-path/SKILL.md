---
name: verify-security-path
description: Drive the real Security Path monorepo (Hono api on :9999 + TanStack Start web on :3001) to prove auth-shell behavior; use before claiming a web/api change works.
---

# Verify Security Path

Run the real Hono API (`http://localhost:9999`) and TanStack Start web app (`http://localhost:3001`) against a fresh SQLite database, exercise the auth-shell flows, capture evidence, and tear down cleanly.

All runtime commands live in `.agents/skills/verify-security-path/scripts/verify.sh`. Run commands from the repository root.

## Launch

Start both `api/` and `web/` against an isolated verification database (`$STATE_DIR/verify.db`):

```bash
.agents/skills/verify-security-path/scripts/verify.sh launch
```

What `launch` does:
- Refuses to start if port `9999` or `3001` already answers (never double-drive; inspect with `doctor` or stop with `cleanup` first).
- Installs dependencies (`pnpm install --frozen-lockfile`) only when `api/node_modules` or `web/node_modules` is missing, honoring `COREPACK_HOME` if set.
- Deletes any prior `$STATE_DIR/verify.db*`, runs `pnpm db:migrate` and `pnpm db:seed` in `api/`, and launches `api/` (`:9999`) and `web/` (`:3001`) in their own process groups (`setsid nohup`), recording PIDs in `$STATE_DIR/api.pid` and `$STATE_DIR/web.pid` and logs in `$STATE_DIR/api.log` and `$STATE_DIR/web.log`.
- Polls up to 60s for `GET http://localhost:9999/ready` (`"status":"ok"`) and `GET http://localhost:3001/login` (`HTTP 200`), printing log tails and exiting non-zero on timeout.

Seeded Learner created by `api/src/infra/db/seed.ts` (override via `VERIFY_LEARNER_EMAIL` and `VERIFY_LEARNER_PASSWORD`):

| Email                 | Password                       | Name    |
| :-------------------- | :----------------------------- | :------ |
| `learner@example.com` | `verify-only-learner-password` | Learner |

## Doctor

Confirm both processes and endpoints are healthy before driving flows (strictly read-only):

```bash
.agents/skills/verify-security-path/scripts/verify.sh doctor
```

Checks:
- `api.pid` is alive, port `9999` listener belongs to the API process group (via `ss -ltnp` when available; skipped with a note otherwise), and `GET /health` + `GET /ready` return HTTP 200 (`ready` includes `"status":"ok"`).
- `web.pid` is alive and `GET http://localhost:3001/login` returns HTTP 200.
- Exits non-zero if any check fails.

## Drive

Exercise each feature flow (see [features/README.md](./features/README.md) for per-feature checklists and gotchas):

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive login-page
.agents/skills/verify-security-path/scripts/verify.sh drive session-redirect
.agents/skills/verify-security-path/scripts/verify.sh drive sign-in
.agents/skills/verify-security-path/scripts/verify.sh drive home
.agents/skills/verify-security-path/scripts/verify.sh drive roadmap
.agents/skills/verify-security-path/scripts/verify.sh drive completions
.agents/skills/verify-security-path/scripts/verify.sh drive tick-undo
.agents/skills/verify-security-path/scripts/verify.sh drive streak
.agents/skills/verify-security-path/scripts/verify.sh drive badges
.agents/skills/verify-security-path/scripts/verify.sh drive unlock-band
```

Feature guides:
- [features/login-page.md](./features/login-page.md) — SSR `/login` HTML check plus headless Chrome/Chromium screenshot and DOM form assertions when available.
- [features/session-redirect.md](./features/session-redirect.md) — Unauthenticated `GET /` redirect to `/login` (or inline login SSR).
- [features/sign-in.md](./features/sign-in.md) — Better Auth email sign-in via Vite proxy, authenticated SSR `GET /`, and `GET http://localhost:9999/api/v1/me`.
- [features/home.md](./features/home.md) — Signed-in `GET /api/v1/progress` on a fresh seed is the empty Home (Step 1 current, 0 Completions).
- [features/roadmap.md](./features/roadmap.md) — Signed-in `GET /roadmap` stays in the app shell; progress has four Phases (28, 9, 8, 3).
- [features/completions.md](./features/completions.md) — Tick and untick a Step: 401 without a session, 404 for an unknown id, idempotent PUT/DELETE, and 422 for a future completedAt.
- [features/tick-undo.md](./features/tick-undo.md) — Tick, untick and Undo from the UI's side: a JSON body on PUT, DELETE to undo a tick, PUT with the previous completedAt to undo an untick.
- [features/streak.md](./features/streak.md) — Weekly Streak: 12 weeks, Monday 00:00 Lisbon close, first tick of the week sets thisWeekCounted and streakChanged.
- [features/badges.md](./features/badges.md) — Badges page: eight Badges in file order, none earned on a fresh seed, the first tick earns First Step and moves Phase 1 to 1/28, and an untick revokes it.
- [features/unlock-band.md](./features/unlock-band.md) — Badge-unlock band: the last Phase 1 tick returns `newlyEarnedBadgeIds: ["learned-the-attacks"]` and moves Home to Phase 2, Undo locks it again, and the BSCP tick unlocks two Badges in file order.

## Evidence

Every `drive <feature>` call writes a timestamped bundle under `$EVIDENCE_DIR/<UTC>-<feature>/`, appends a tab-separated line (`timestamp`, `feature`, `PASS|FAIL`, `path`) to `$EVIDENCE_DIR/summary.txt`, and prints the evidence directory path.

- `login-page`: `headers.txt`, `login.html`, and (when Chrome/Chromium is on `PATH`) `login.png` + `login.dom.html`.
- `session-redirect`: `result.txt` (`<http_code> <redirect_url>`), `root.html`, and `analysis.txt`.
- `sign-in`: `sign-in.json` (`"token"` redacted to `"<redacted>"`), `dashboard.html`, `me.json`, `sign-in-wrong-password.json`, and `sign-up.json`. The curl cookie jar lives in `$STATE_DIR/cookies.txt` (never written to `$EVIDENCE_DIR` and never printed).

Defaults (override via environment variables):
- `VERIFY_STATE_DIR` (default: `${TMPDIR:-/tmp}/verify-security-path/state`)
- `VERIFY_EVIDENCE_DIR` (default: `${TMPDIR:-/tmp}/verify-security-path/evidence`)
- `VERIFY_LEARNER_EMAIL` (default: `learner@example.com`)
- `VERIFY_LEARNER_PASSWORD` (default: `verify-only-learner-password`)

## Core loop e2e

The PRD's single browser check of the core loop (sign in, Next Step 1, tick, HUD, `1/48`, reload, untick) lives in `e2e/`. It runs in CI on pull requests as the `e2e` job, and can be run locally with `E2E_LEARNER_EMAIL` and `E2E_LEARNER_PASSWORD` set (any password of 12+ characters):

```bash
docker compose -f docker-compose.e2e.yml up -d --build --wait
pnpm --dir e2e exec playwright test
docker compose -f docker-compose.e2e.yml down -v
```

It uses host port `E2E_WEB_PORT` (default `3000`) and keeps the API internal to the Compose network, so it does not collide with `verify.sh`'s `:9999` / `:3001`. It is a complement to `verify.sh drive` and does not replace it.

## Cleanup

Always stop the launched servers when finished, even after a failed drive:

```bash
.agents/skills/verify-security-path/scripts/verify.sh cleanup
```

`cleanup` sends `SIGTERM` to only the process groups recorded in `api.pid` and `web.pid`, waits up to 10s before escalating to `SIGKILL`, removes the PID files, `$STATE_DIR/cookies.txt`, and `$STATE_DIR/verify.db*`, never kills by process name, and leaves `$EVIDENCE_DIR` intact.

## Helpers

All subcommands of `.agents/skills/verify-security-path/scripts/verify.sh`:

```bash
# Start fresh api (:9999) + web (:3001) with migrated and seeded SQLite DB
.agents/skills/verify-security-path/scripts/verify.sh launch

# Read-only health and process-group diagnostics
.agents/skills/verify-security-path/scripts/verify.sh doctor

# Drive individual auth-shell features and collect evidence
.agents/skills/verify-security-path/scripts/verify.sh drive login-page
.agents/skills/verify-security-path/scripts/verify.sh drive session-redirect
.agents/skills/verify-security-path/scripts/verify.sh drive sign-in

# Stop recorded process groups and remove pid + verify.db files (preserves evidence)
.agents/skills/verify-security-path/scripts/verify.sh cleanup
```

Optional environment overrides:

```bash
VERIFY_STATE_DIR=/tmp/my-state \
VERIFY_EVIDENCE_DIR=/tmp/my-evidence \
COREPACK_HOME="${COREPACK_HOME:-}" \
  .agents/skills/verify-security-path/scripts/verify.sh launch
```
