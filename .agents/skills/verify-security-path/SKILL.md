---
name: verify-security-path
description: Drive the real Kora monorepo (Hono api on :9999 + TanStack Start web on :3001) to prove multi-user auth, Intake, Notes, Quizzes, Chapter Summaries, and Path lifecycle behavior; use before claiming a web/api change works.
---

# Verify Kora

Run the real Hono API (`http://localhost:9999`) and TanStack Start web app (`http://localhost:3001`) against a fresh SQLite database, exercise Kora's end-to-end flows, capture evidence, and tear down cleanly.

All runtime commands live in `.agents/skills/verify-security-path/scripts/verify.sh`. Run commands from the repository root.

## Current Routes

### Web routes (`web/src/routes/`)
- Public auth:
  - `/login` — Sign in (`SignInForm`, link to `/signup`)
  - `/signup` — Multi-user sign-up (`SignUpForm`, auto-captures browser IANA `timezone`, renders Invite Code field when `GET /api/auth/config` reports `inviteCodeRequired: true`)
- Authenticated app shell (`_app.tsx`, redirects unauthenticated requests to `/login?redirect=...`):
  - `/` — Landing route (redirects to the first active Path `/paths/$pathId`, or renders `EmptyPaths` with `+ New Path`)
  - `/new` — Conversational **Intake** chat + live **Draft Path** preview + resumable unfinished drafts + **Start Path**
  - `/settings` — Learner `timezone` selector, AI quota usage readout, archived **Paths** management (unarchive / permanent delete), and Sign out
  - `/paths/$pathId` — **Today** view (current unlocked Step, Chapter progress, global weekly Streak, per-Path + Total XP ledger)
  - `/paths/$pathId/plan` — **Path** view (ordered Chapters & Steps, sequential lock/completion state, on-demand streaming **Chapter Summaries**)
  - `/paths/$pathId/badges` — **Badges** view (auto-derived *First Step*, *Chapter Complete*, and *Path Complete* Badges)
  - `/paths/$pathId/notes` — Rolled-up **Notes** view grouped by Chapter and Step
  - `/paths/$pathId/intake` — Read-only record of the original **Intake** conversation for an AI-created Path
  - `/paths/$pathId/steps/$stepId` — Dedicated **Step** workspace (**Study Brief**, **Resources** add/remove, auto-saved Markdown **Note**, lazy **Quiz** / pass-to-unlock / override / manual completion)

### API surface (`api/src/modules/`)
- System: `GET /`, `GET /health`, `GET /ready`, `GET /doc`, `GET /reference`
- Public Auth: `GET /api/auth/config` (`{ inviteCodeRequired }`), Better Auth `/api/auth/*` (sign-up with optional `INVITE_CODE` + `timezone`, sign-in, sign-out, session)
- Authenticated `/api/v1/*` (strict per-`learner_id` isolation; foreign lookups return `404`):
  - Learner & quotas: `GET /api/v1/me`, `PATCH /api/v1/me` (`timezone`), `GET /api/v1/ai/quotas`
  - Intakes: `GET/POST /api/v1/intakes`, `GET /api/v1/intakes/:intakeId`, `POST /api/v1/intakes/:intakeId/messages` (SSE), `POST /api/v1/intakes/:intakeId/generate`, `POST /api/v1/intakes/:intakeId/discard`, `POST /api/v1/intakes/:intakeId/start`
  - Paths, Steps, Resources & Completions: `GET /api/v1/paths`, `GET/PATCH/DELETE /api/v1/paths/:pathId`, `GET /api/v1/paths/:pathId/steps/:stepId`, `POST /api/v1/steps/:stepId/resources`, `DELETE /api/v1/steps/:stepId/resources/:resourceId`, `PUT/DELETE /api/v1/completions/:stepId`
  - Notes: `GET/PUT /api/v1/steps/:stepId/note`, `GET /api/v1/paths/:pathId/notes`
  - Quizzes: `GET/POST /api/v1/paths/:pathId/steps/:stepId/quiz`, `POST /api/v1/paths/:pathId/steps/:stepId/quiz/attempts`
  - Chapter Summaries: `GET /api/v1/chapters/:chapterId/summary`, `POST /api/v1/chapters/:chapterId/summary` (SSE)

## Environment Variables

Key API runtime variables (`api/src/env.ts`, `.env.example`):
- Core & DB: `NODE_ENV` (`development | test | production`), `APP_NAME` (default `Kora`), `PORT` (`9999`), `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `CORS_ORIGINS`, `LOG_LEVEL`
- Auth & Seed: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `INVITE_CODE` (optional sign-up gate), `LEARNER_EMAIL` / `SEED_LEARNER_EMAIL`, `LEARNER_PASSWORD` (min 12 chars; used by `api/src/infra/db/seed.ts` to create the founding Learner and their private `Application Security` Path at 0 XP)
- AI & URL verification:
  - `AI_MODE` (`live | fake`; defaults to `fake` in `test` and `live` otherwise; **forbidden** when `NODE_ENV=production`)
  - `AI_PROVIDER` (`google`), `AI_MODEL` (`gemini-2.5-flash`), `GOOGLE_GENERATIVE_AI_API_KEY` (required only in `AI_MODE=live`)
  - `URL_REACHABILITY_TIMEOUT_MS` (`4000`), `URL_REACHABILITY_CONCURRENCY` (`6`)
- Per-Learner AI quotas:
  - `AI_QUOTA_WINDOW_MINUTES` (`1440`), `AI_QUOTA_INTAKE_CHAT_LIMIT` (`40`), `AI_QUOTA_DRAFT_PATH_LIMIT` (`10`), `AI_QUOTA_QUIZ_GENERATE_LIMIT` (`30`), `AI_QUOTA_CHAPTER_SUMMARY_LIMIT` (`20`)

## Launch

Start both `api/` and `web/` against an isolated verification database (`$STATE_DIR/verify.db`) with `AI_MODE=fake` by default (override via `VERIFY_AI_MODE=live` if testing Gemini live):

```bash
.agents/skills/verify-security-path/scripts/verify.sh launch
```

What `launch` does:
- Refuses to start if port `9999` or `3001` already answers (never double-drive; inspect with `doctor` or stop with `cleanup` first).
- Installs dependencies (`pnpm install --frozen-lockfile`) only when `api/node_modules` or `web/node_modules` is missing, honoring `COREPACK_HOME` if set.
- Deletes any prior `$STATE_DIR/verify.db*`, runs `pnpm db:migrate` and `pnpm db:seed` in `api/` (creating the founding Learner + private `Application Security` Path at 0 XP), and launches `api/` (`:9999`, `NODE_ENV=development`, `AI_MODE=fake`) and `web/` (`:3001`), recording PIDs in `$STATE_DIR/api.pid` and `$STATE_DIR/web.pid` and logs in `$STATE_DIR/api.log` and `$STATE_DIR/web.log`.
- Polls up to 60s for `GET http://localhost:9999/ready` (`"status":"ok"`) and `GET http://localhost:3001/login` (`HTTP 200`), printing log tails and exiting non-zero on timeout.

Founding seeded Learner created by `api/src/infra/db/seed.ts` (override via `VERIFY_LEARNER_EMAIL` and `VERIFY_LEARNER_PASSWORD`):

| Email                 | Password                       | Name    | Seeded Path            |
| :-------------------- | :----------------------------- | :------ | :--------------------- |
| `learner@example.com` | `verify-only-learner-password` | Learner | `Application Security` |

## Doctor

Confirm both processes and endpoints are healthy before driving flows (strictly read-only):

```bash
.agents/skills/verify-security-path/scripts/verify.sh doctor
```

Checks:
- `api.pid` is alive and `GET /health` + `GET /ready` return HTTP 200 (`ready` includes `"status":"ok"`).
- `web.pid` is alive and `GET http://localhost:3001/login` + `GET http://localhost:3001/signup` return HTTP 200.
- Exits non-zero if any check fails.

## Drive

Exercise each Kora runtime flow (see [features/README.md](./features/README.md) for the feature index):

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive login-page
.agents/skills/verify-security-path/scripts/verify.sh drive session-redirect
.agents/skills/verify-security-path/scripts/verify.sh drive auth-and-settings
.agents/skills/verify-security-path/scripts/verify.sh drive intake-and-start
.agents/skills/verify-security-path/scripts/verify.sh drive study-loop
.agents/skills/verify-security-path/scripts/verify.sh drive chapter-summary
.agents/skills/verify-security-path/scripts/verify.sh drive path-lifecycle
```

End-to-end verification checklist covered by these drives:
- **`login-page`**: Public SSR `/login` and `/signup`, plus optional headless Chrome screenshot and DOM input checks (`name="email"`, `name="password"`).
- **`session-redirect`**: Unauthenticated `GET /` redirects to `/login` (or renders `Sign in` inline).
- **`auth-and-settings`**: `GET /api/auth/config`, fresh Learner sign-up with browser IANA `timezone`, wrong-password `401`, seeded founding Learner sign-in seeing private `Application Security` Path, `PATCH /api/v1/me` timezone update, and authenticated SSR `/settings`.
- **`intake-and-start`**: Fresh Learner creates an Intake (`POST /api/v1/intakes`), streams an SSE reply (`POST /api/v1/intakes/:id/messages`), generates a Draft Path with URL reachability verification (`POST /api/v1/intakes/:id/generate`), confirms **Start Path** (`POST /api/v1/intakes/:id/start`), and verifies SSR on `/paths/$pathId`, `/plan`, `/badges`, `/notes`, `/intake`.
- **`study-loop`**: Reads Step 1 workspace, upserts a Markdown **Note** and verifies `/paths/$pathId/notes` roll-up, confirms locked Step 2 returns `409` on completion/quiz, lazily generates Step 1's **Quiz**, submits a passing **Quiz Attempt** (`100%`, `xpDelta: 50`, `newlyEarnedBadgeIds: ["first-step"]`, `streakChanged: true`), verifies sticky Quiz completion rejects `DELETE` with `409`, and confirms Step 2 is now unlocked.
- **`chapter-summary`**: Streams Chapter 1 **Chapter Summary** (`POST /api/v1/chapters/:chapterId/summary`), confirms the saved Note text is reflected in the output, verifies cached read (`GET /api/v1/chapters/:chapterId/summary`), and confirms `GET /api/v1/ai/quotas` records AI usage.
- **`path-lifecycle`**: Verifies cross-Learner isolation (`404` when the founding Learner requests the fresh Learner's Path, Step, Note, Quiz, Chapter Summary, or Intake), archives and unarchives the Path (`PATCH /api/v1/paths/:pathId`, preserving XP and Streak), and permanently deletes the temporary Path (`DELETE /api/v1/paths/:pathId`).

## Evidence

Every `drive <feature>` call writes a timestamped bundle under `$EVIDENCE_DIR/<UTC>-<feature>/`, appends a tab-separated line (`timestamp`, `feature`, `PASS|FAIL`, `path`) to `$EVIDENCE_DIR/summary.txt`, and prints the evidence directory path.

Cookie jars live in `$STATE_DIR/` (`cookies-*.txt`), are never written to `$EVIDENCE_DIR` or printed, and are deleted by `cleanup`.

Defaults (override via environment variables):
- `VERIFY_STATE_DIR` (default: `${TMPDIR:-/tmp}/verify-security-path/state`)
- `VERIFY_EVIDENCE_DIR` (default: `${TMPDIR:-/tmp}/verify-security-path/evidence`)
- `VERIFY_LEARNER_EMAIL` (default: `learner@example.com`)
- `VERIFY_LEARNER_PASSWORD` (default: `verify-only-learner-password`)
- `VERIFY_AI_MODE` (default: `fake`)
- `VERIFY_INVITE_CODE` (default: unset)

## Core Loop Playwright E2E

The full browser core-loop check lives in `e2e/core-workflow.spec.ts` and runs on both desktop (`chromium`) and mobile (`iPhone 13`) viewports against `docker-compose.e2e.yml` (`NODE_ENV=test`, `AI_MODE=fake` — deterministic offline AI + URL reachability):

```bash
export E2E_LEARNER_EMAIL=learner@example.com
export E2E_LEARNER_PASSWORD=e2e-only-learner-password
docker compose -f docker-compose.e2e.yml up -d --build --wait
pnpm --dir e2e exec playwright test
docker compose -f docker-compose.e2e.yml down -v
```

It exercises: fresh Learner sign-up -> empty state -> **Intake** chat stream + **Generate now** + **Draft Path** preview -> **Start Path** -> Step 1 **Study Brief** & auto-saved **Note** -> Step 1 **Quiz** pass (`100%`, Step 2 unlock, 50 XP, active Streak, *First Step* Badge) -> browser reload persistence -> **Chapter Summary** generation reflecting the saved Note (plus reload cache check) -> founding Learner sign-in and cross-Learner isolation.

It uses host port `E2E_WEB_PORT` (default `3000`) and keeps the API internal to the Compose network, so it does not collide with `verify.sh`'s `:9999` / `:3001`.

## Cleanup

Always stop the launched servers when finished, even after a failed drive:

```bash
.agents/skills/verify-security-path/scripts/verify.sh cleanup
```

`cleanup` sends `SIGTERM` to only the process groups recorded in `api.pid` and `web.pid`, waits up to 10s before escalating to `SIGKILL`, removes the PID files, cookie jars, and `$STATE_DIR/verify.db*`, never kills by process name, and leaves `$EVIDENCE_DIR` intact.
