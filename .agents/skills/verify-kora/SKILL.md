---
name: verify-kora
description: Drive the real Kora monorepo (Hono api on :9999 + TanStack Start web on :3001) to prove Landing, multi-user auth, Intake, Notes, Quizzes, Chapter Summaries, and Path lifecycle behavior; use before claiming a web/api change works.
---

# Verify Kora

Run the real Hono API (`http://localhost:9999`) and TanStack Start web app (`http://localhost:3001`) against a fresh ephemeral PostgreSQL 17 database, exercise Kora's end-to-end flows, capture evidence, and tear down cleanly.

All runtime commands live in `.agents/skills/verify-kora/scripts/verify.sh`. Run commands from the repository root.

## Current Routes

### Web routes (`web/src/routes/`)
- Public routes & auth:
  - `/` (unauthenticated) — Public Kora Landing page (`LandingPage`, SSR HTTP `200`, `<title>Kora — Structured AI learning Paths</title>`, Hero `<h1>` `"Turn any topic into a Path you actually finish."`, generic Hero topic bar, OG/Twitter metadata, 13 static favicon/manifest/illustration assets including `ledger-{architecture,study,compass}-{light,dark}.webp`, 3-step `LandingStages` explainer `#how-it-works`, generic hands-on `WorkspacePreview` Step demo `#try-it` with live topic personalizer and `Study Guide`/`Tutor`/`Quiz` tabs, `Appearance` toggle, and closing generic topic form handing off to `/signup?redirect=/new?topic=...`)
  - `/login` — Sign in (`SignInForm` with `onBlur` validation, focus-first-invalid on submit, show/hide password toggle `aria-label="Show password"`, `spellCheck={false}` on email, link to `/signup`, clickable **Wordmark** returning to `/`)
  - `/signup` — Multi-user sign-up (`SignUpForm`, auto-captures browser IANA `timezone`, show/hide password toggle, preserves `redirect` such as `/new?topic=...`, renders Invite Code field with `spellCheck={false}` when `GET /api/auth/config` reports `inviteCodeRequired: true`)
- Root document (`__root.tsx`):
  - Synchronous inline `<head>` script (`APPEARANCE_INIT_SCRIPT`) reading `localStorage["kora:appearance"]` to set `data-theme`, `<meta name="color-scheme">`, and `<meta name="theme-color">` (`#ffffff` / `#0a0a0a`) before first paint (zero dark-mode FOUC)
  - `<MotionConfig reducedMotion="user">` + `<LazyMotion features={domMax} strict>`
- Authenticated app shell (`_app.tsx` redirects unauthenticated requests on `/new`, `/settings`, `/paths/*` to `/login?redirect=...`, while `/` branches on session via `index.tsx`):
  - Skip-to-main-content link (`#main-content`), desktop sidebar + mobile `Switch Path` sheet displaying active **Paths** and **Drafts** (`Clarifying` / `Generating` / `Ready` / `Failed` status indicators for all `in_progress` Intakes driven by 3s conditional polling while any draft is generating), off-screen HUD notifications (`"Draft Path ready: <Title>"` with `"Review"` action; `"Draft Path failed: <Title>"` with `"View"` action), global `⌘K` / `Ctrl+K` **Quick Switcher** Radix Dialog (`Open Quick Switcher` trigger in sidebar & mobile header; filters active Paths, Drafts, current Path Chapters/Steps, destinations, and Appearance; ignores shortcuts while typing in inputs), and 44px mobile `Switch Path` slide-down sheet (`[data-slot="mobile-path-sheet"]`)
  - `/` (authenticated) — Routes directly to the first active Path `/paths/$pathId`, or renders `EmptyPaths` with `+ New Path` and starter topic chips linking to `/new?topic=...`
  - `/new` (`?intakeId=`, `?topic=`) — Guided 3-stage **Intake** (`Topic & goals` → `Clarify` → `Review Draft Path`), starter topic chips + optional Experience/Pace/Focus context chips (sent on `POST /api/v1/intakes` requiring non-empty `topic` and returning `messages: []` + seeded `brief`), auto-streamed Turn 1 AI opener (`POST /api/v1/intakes/:intakeId/opener`), viewport-locked Stage 2 **Clarify** workspace (`[data-slot="clarify-layout"]` with `data-viewport-lock="always"`: contained `overscroll-contain` scrollable conversation rendering Kora replies as Markdown with smart auto-scroll + `"Jump to latest"` pill, inline `[data-slot="intake-ready-cta"]`, and auto-resizing pinned composer on the left; bottom-anchored `mt-auto` scrollable 240px live read-only **Intake Brief** (`IntakeBriefPanel`, showing `Horizon`, `Depth`, up to 25 `inScope`/`outOfScope` items, updating via SSE `brief` events) & `Generate Draft Path` rail on `1120px+`, or top-aligned `"Brief & actions"` Radix Sheet on `<1120px`; explicit convergence via `brief.readyToGenerate` promoting inline `[data-slot="intake-ready-cta"]` + primary `Generate Draft Path` button — no turn-4 silent auto-trigger), `1.5s` active-screen polling transitioning to dedicated async `DraftPathGeneratingView` (`"a few minutes"` + 4-stage multi-pass pipeline `planning_blueprint` / `expanding_chapters` / `verifying_resources` / `repairing_chapters` + live `generationProgress` blueprint outline with `draftTitle` & per-Chapter statuses, `sourcesFound`, `Verified A / B links`, Pass 1 retry & Pass 3b repair explanations, continuous elapsed timer from `generationStartedAt`, and compact **Intake Brief** recap beside/below), prominent **Draft Path** preview (adaptive: 720px collapsible accordions for linear topologies or full-width Sugiyama **Skill-Tree** `DraftSkillTreePreview` + mobile tier list with `"Refine this Chapter"` prefill and incremental `New`/`Rewired`/`Updated` diff markers for branching DAGs; editable Stage 3 header shows only `Discard draft` while read-only header retains `View conversation` + count and `Start a new Intake`) with sticky footer (`Refine with chat` Radix Sheet with quick-revision chips, `Regenerate`, and **Start Path**; Stage 3 Q&A grounded in Draft Path without regeneration, conversational revision via `request_draft_revision`, and direct quick-revision / topology chips including `"Go deeper (more Chapters & Steps)"` and `"Make it more compact"` calling `POST /api/v1/intakes/:intakeId/generate` with optional `structurePreference`; preserves existing Draft Path under `DraftPathRefiningBanner` with live stage, Chapter counts, `A / B links`, and repair counts while updates run), `DraftGenerationFailedBanner` retry, and resumable unfinished drafts
  - `/settings` — Persisted 3-way **Appearance** (`System` / `Light` / `Dark`), searchable keyboard-accessible **Timezone** `role="combobox"` + `Use browser timezone` shortcut + `"Timezone saved"` HUD confirmation, AI quota usage readout (delayed skeleton), archived **Paths** management (unarchive / permanent delete via Radix `AlertDialog`, delayed skeleton), and Sign out
  - `/paths/$pathId` (`?chapter=`, `?just=`) — **Today** view (`PathTabs` with sliding `layoutId` underline + `⋯` `Path actions` Radix DropdownMenu with immediate Archive + 5s `"Path archived"` Undo HUD and permanent Delete `AlertDialog`, unified zero-completion and active Today layout with focal `--accent-wash` Next Step surface + `Start Step 1` / `Study Step` & `Skip quiz` actions, `Also unlocked` sibling Branch strip & `?chapter=` focus pivot driven by `activeFrontiers`, `Up next` queue, Chapter progress, global weekly Streak, per-Path + Total XP ledger, Path Complete recap with `Start new Path` & `Review Chapter Summaries`)
  - `/paths/$pathId/plan` (`?open=`, `?chapter=`) — **Path** view (adaptive: linear ordered Chapters & Steps with smooth `grid-template-rows` disclosures & `?open=id1,id2`, OR Variant A interactive top-down Sugiyama **Skill-Tree** canvas + responsive `Chapter inspector` — wide `1120px+` viewport-locked `data-viewport-lock="wide"` split with `340px` `overflow-x-hidden` inspector and `contained` `StepRow`s, full-width stacked inspector at `768px–1119px`, and collapsed mobile tier branch-list at `<768px` — for branching DAG Paths; strict AND unlocking via `prerequisiteChapterIds` with upstream-untick completion preservation `"Saved"`, compact hairline **Chapter Summary** trigger rows — upgraded to a single `--accent-wash` completion prompt on 100%-complete Chapters and hidden on unreached Chapters via API `409` — opening the centered `reading` modal `max-w-3xl` for lazy load / live SSE streaming with background stream continuity on mid-stream close and `Regenerate` in the sticky modal header, delayed skeleton)
  - `/paths/$pathId/badges` — **Badges** view (auto-derived *First Step*, *Chapter Complete*, and *Path Complete* Badges, delayed skeleton, actionable empty CTA to Step 1)
  - `/paths/$pathId/notes` — Rolled-up **Notes** view grouped by Chapter and Step with collapsible Note accordions (most recently updated Note expanded by default, `Expand all`/`Collapse all` toggle, inset `bg-paper-2` Markdown bodies, delayed skeleton, actionable empty CTA to current Step `?tab=notes`)
  - `/paths/$pathId/intake` — Read-only viewport-locked **Original Intake** (`[data-slot="original-intake-layout"]` with `data-viewport-lock="always"`): contained `overscroll-contain` scrollable conversation transcript starting at message 1 (`autoScroll={false}`, Kora Markdown rendered vs plain-text Learner replies) (`[data-slot="original-intake-transcript"]`) beside an independent scrollable 240px right rail (`Intake context summary` with Original prompt, Status, Created date, Message count, and persisted **Intake Brief** (`IntakeBriefPanel`) with starter selections, Goal, Baseline, In/Out of scope, Constraints, and Preferred formats) on `1120px+` or `"Intake details"` Radix Sheet on `<1120px` (delayed skeleton)
  - `/paths/$pathId/steps/$stepId` (`?tab=study|tutor|notes|quiz`) — Progressive **Step** workspace (suppresses `PathTabs` and `Path actions`; sticky Breadcrumb with `Back to Path: <Title>`, concise `Chapter Title · Step X of Y` counter, XP/status, desktop `Quick action` shortcut on incomplete unlocked Steps, Prev/Next + `[` / `]` shortcuts suppressed in all editable elements; **Variant A Companion Rail Switcher**: desktop `1120px+` split 640px reading spine + full-height sticky 320px `Tutor | Notes` rail (`wide:h-[calc(100dvh-5rem)]`) with accent indicator dot + `Reset`, keeping both mounted with zero height jump; `<1120px` URL-synced `?tab=study|tutor|notes|quiz` sub-tabs labeled `Complete` on manual Steps, with `data-viewport-lock="compact"` locking `tutor` and `notes` above the bottom tab bar while `study` and `quiz` keep document scroll; prerequisite lock banner listing missing Prerequisite Chapters; **Study Brief**, compact inline **Study Guide** trigger row (`Generate Study Guide` / `Open Study Guide`) opening the centered `reading` modal (`max-w-3xl`) for live SSE streaming or cached reading (`Generated <Date>`, `Regenerate` in sticky header, background SSE continuity on mid-stream close, GFM tables, `Quick Self-Check` `Ask Tutor` & `Take the Quiz` handoffs auto-closing the modal without stacked overlays); **Resources** disclosure expanded by default even when a Study Guide exists + `+ Add Resource` video/OG previews and optimistic 5s Undo HUD; **Step Tutor** with `overscroll-contain` thread, bottom-pinned composer with compact icon-only send button (`28×28px` desktop / `44×44px` mobile), tailored starter chips, & client-side `Append to Notes`; full-height auto-saved Markdown **Note** with Write/Preview; unified **Quiz** & Completion section + focused **Step Quiz Runner** Sheet with `chapterTransition` fork/merge/path-complete CTAs)

### API surface (`api/src/modules/`)
- System: `GET /`, `GET /health`, `GET /ready`, `GET /doc`, `GET /reference`
- Public Auth: `GET /api/auth/config` (`{ inviteCodeRequired }`), Better Auth `/api/auth/*` (sign-up with optional `INVITE_CODE` + `timezone`, sign-in, sign-out, session)
- Authenticated `/api/v1/*` (strict per-`learner_id` isolation; foreign lookups return `404`):
  - Learner & quotas: `GET /api/v1/me`, `PATCH /api/v1/me` (`timezone`), `GET /api/v1/ai/quotas`
  - Intakes (`intake` table stores persisted `briefJson` with `horizon`/`depth` and up to 25 `inScope`/`outOfScope` items alongside `draftPathJson` supporting up to 20 Chapters, 30 Steps/Chapter, 1–3 roots, and width `<= 4`, plus `generationProgressJson` for live multi-pass telemetry): `GET/POST /api/v1/intakes` (`POST` requires non-empty `topic` plus optional `experience`/`pace`/`focus` and returns `201` with `messages: []` and seeded `brief`), `GET/POST` support `DraftChapter.key` & `prerequisiteKeys` plus `brief.structurePreference`, `GET /api/v1/intakes/:intakeId` (exposes typed nullable `generationProgress`: `draftTitle`, `sourcesFound`, `totalUrls`, `verifiedUrls`, `keptUrls`, `droppedUrls`, `blueprintRetryReason`, `repairingChapterCount`, `repairReason`, `chapters`, `updatedAt`), `POST /api/v1/intakes/:intakeId/opener` (idempotent SSE Turn 1 opener streaming `chunk`, `brief`, `done`), `POST /api/v1/intakes/:intakeId/messages` (SSE streaming `chunk`, `brief`, `done`: Stage 2 live `brief` updates + explicit convergence via `trigger_draft_generation` with no turn-4 silent auto-trigger; Stage 3 grounded Q&A with no regeneration vs. `request_draft_revision`), `POST /api/v1/intakes/:intakeId/generate` (accepts optional `instruction` & `structurePreference: "linear" | "branching"`, returns `202 Accepted` for initial generation, Stage 3 quick-revision / topology chips, or `Regenerate`, tracking `generationStatus`, `generationStage`, `generationChaptersCompleted`, `generationChaptersTotal`, `generationProgress`, `generationAttempts`, `generationError`, `generationStartedAt`; multi-pass blueprint + parallel Chapter expansion + URL verification/repair), `POST /api/v1/intakes/:intakeId/discard` (aborts active generation & refunds quota), `POST /api/v1/intakes/:intakeId/start` (persists `chapter_prerequisite` DAG edges)
  - Paths, Steps, Resources & Completions: `GET /api/v1/paths` (`openBranchCount`), `GET/PATCH/DELETE /api/v1/paths/:pathId` (`activeFrontiers`, per-Chapter `prerequisiteChapterIds` & `lockState`), `GET /api/v1/paths/:pathId/steps/:stepId` (`StepDetailView` exposes `studyGuideMarkdown`, `studyGuideGeneratedAt`, `chapter.prerequisites`, and `chapterTransition`), `POST /api/v1/steps/:stepId/resources` (auto-tags YouTube/Vimeo as `kind: "video"` + best-effort 3s bounded `ogImageUrl` extraction), `DELETE /api/v1/steps/:stepId/resources/:resourceId`, `PUT/DELETE /api/v1/completions/:stepId` (`ResourceView` and `DraftResource` expose nullable `ogImageUrl`)
  - Step Learning (`study_guide` & `step_tutor`): `POST /api/v1/paths/:pathId/steps/:stepId/study-guide` (SSE single-slot cached Study Guide with `409 STEP_LOCKED` / `409 STUDY_GUIDE_GENERATING` guard), `GET/POST/DELETE /api/v1/paths/:pathId/steps/:stepId/tutor/messages` (SSE Step-scoped quiz-isolated Tutor with `409 STEP_LOCKED`)
  - Notes: `GET/PUT /api/v1/steps/:stepId/note`, `GET /api/v1/paths/:pathId/notes`
  - Quizzes (6–8 scenario questions calibrated to `IntakeBrief` and Study Guide): `GET/POST /api/v1/paths/:pathId/steps/:stepId/quiz`, `POST /api/v1/paths/:pathId/steps/:stepId/quiz/attempts`
  - Chapter Summaries (`strongModel`, grounded in generated Study Guides + Study Briefs + Notes + `IntakeBrief`): `GET/POST /api/v1/chapters/:chapterId/summary`, `POST /api/v1/chapters/:chapterId/summary` (SSE)

## Environment Variables

Key API runtime variables (`api/src/env.ts`, `.env.example`):
- Core & DB: `NODE_ENV` (`development | test | production`), `APP_NAME` (default `Kora`), `PORT` (`9999`), `DATABASE_URL` (`postgresql://...` or `:memory:` for unit tests), `CORS_ORIGINS`, `LOG_LEVEL`, `TRUST_PROXY`
- Auth & Seed: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `INVITE_CODE` (optional sign-up gate), `LEARNER_EMAIL` / `SEED_LEARNER_EMAIL`, `LEARNER_PASSWORD` (min 12 chars; used by `api/src/infra/db/seed.ts` to create the founding Learner and their private `Application Security` Path at 0 XP)
- AI & URL verification:
  - `AI_MODE` (`live | fake`; defaults to `fake` in `test` and `live` otherwise; **forbidden** when `NODE_ENV=production`)
  - `AI_PROVIDER` (`google`), `AI_MODEL_FAST` (`gemini-3.5-flash-lite`), `AI_MODEL_STRONG` (`gemini-4-hydrogen`), `GOOGLE_GENERATIVE_AI_API_KEY` (required only in `AI_MODE=live`)
  - `URL_REACHABILITY_TIMEOUT_MS` (`4000`), `URL_REACHABILITY_CONCURRENCY` (`6`)
- Per-Learner AI quotas:
  - `AI_QUOTA_WINDOW_MINUTES` (`1440`), `AI_QUOTA_INTAKE_CHAT_LIMIT` (`120`), `AI_QUOTA_DRAFT_PATH_LIMIT` (`10`), `AI_QUOTA_QUIZ_GENERATE_LIMIT` (`30`), `AI_QUOTA_CHAPTER_SUMMARY_LIMIT` (`20`), `AI_QUOTA_STUDY_GUIDE_LIMIT` (`30`), `AI_QUOTA_STEP_TUTOR_LIMIT` (`100`)

## Launch

Start both `api/` and `web/` against an isolated ephemeral PostgreSQL 17 container (`kora-verify-pg` on `127.0.0.1:55432`, or `VERIFY_DATABASE_URL` if set) with `AI_MODE=fake` by default (override via `VERIFY_AI_MODE=live` if testing Gemini live):

```bash
.agents/skills/verify-kora/scripts/verify.sh launch
```

What `launch` does:
- Refuses to start if port `9999` or `3001` already answers (never double-drive; inspect with `doctor` or stop with `cleanup` first).
- Installs dependencies (`pnpm install --frozen-lockfile`) only when `api/node_modules` or `web/node_modules` is missing, honoring `COREPACK_HOME` if set.
- Starts a fresh `postgres:17-alpine` container (`kora-verify-pg` mapped to `127.0.0.1:55432`, recorded in `$STATE_DIR/pg.container`) unless `VERIFY_DATABASE_URL` is set, waits for `pg_isready`, runs `pnpm db:migrate` and `pnpm db:seed` in `api/` (creating the founding Learner + private `Application Security` Path at 0 XP), and launches `api/` (`:9999`, `NODE_ENV=development`, `AI_MODE=fake`) and `web/` (`:3001`), recording PIDs in `$STATE_DIR/api.pid` and `$STATE_DIR/web.pid` and logs in `$STATE_DIR/api.log` and `$STATE_DIR/web.log`.
- Polls up to 60s for `GET http://localhost:9999/ready` (`"status":"ok"`) and `GET http://localhost:3001/login` (`HTTP 200`), printing log tails and exiting non-zero on timeout.

Founding seeded Learner created by `api/src/infra/db/seed.ts` (override via `VERIFY_LEARNER_EMAIL` and `VERIFY_LEARNER_PASSWORD`):

| Email                 | Password                       | Name    | Seeded Path            |
| :-------------------- | :----------------------------- | :------ | :--------------------- |
| `learner@example.com` | `verify-only-learner-password` | Learner | `Application Security` |

## Doctor

Confirm both processes and endpoints are healthy before driving flows (strictly read-only):

```bash
.agents/skills/verify-kora/scripts/verify.sh doctor
```

Checks:
- `api.pid` is alive and `GET /health` + `GET /ready` return HTTP 200 (`ready` includes `"status":"ok"`).
- `web.pid` is alive and `GET http://localhost:3001/login` + `GET http://localhost:3001/signup` return HTTP 200.
- Exits non-zero if any check fails.

## Drive

Exercise each Kora runtime flow (see [features/README.md](./features/README.md) for the feature index):

```bash
.agents/skills/verify-kora/scripts/verify.sh drive landing-page
.agents/skills/verify-kora/scripts/verify.sh drive login-page
.agents/skills/verify-kora/scripts/verify.sh drive session-redirect
.agents/skills/verify-kora/scripts/verify.sh drive auth-and-settings
.agents/skills/verify-kora/scripts/verify.sh drive intake-and-start
.agents/skills/verify-kora/scripts/verify.sh drive study-loop
.agents/skills/verify-kora/scripts/verify.sh drive chapter-summary
.agents/skills/verify-kora/scripts/verify.sh drive path-lifecycle
.agents/skills/verify-kora/scripts/verify.sh drive branching-paths
```

End-to-end verification checklist covered by these drives:
- **`landing-page`**: Unauthenticated SSR `GET /` (`200` with `"Turn any topic into a Path you actually finish."`, `<title>Kora — Structured AI learning Paths</title>`, and OG/favicon tags), HTTP `200` for all 13 static brand & illustration assets (`ledger-{architecture,study,compass}-{light,dark}.webp`), and interactive browser verification of live topic personalization, interactive `Tutor` follow-up + `Quiz` Completion (`4/4`, `+50`, `Unlocked`), `Appearance` light/dark artwork swap, and closing topic form handoff into `/signup?redirect=/new?topic=...`.
- **`login-page`**: Public SSR `/login` (with inline `kora:appearance` no-FOUC init script) and `/signup`, plus optional headless Chrome screenshot and DOM input checks (`name="email"`, `name="password"`, `Show password` toggle).
- **`session-redirect`**: Unauthenticated `GET /` serves Landing (`200`), unauthenticated `/new`, `/settings`, and `/paths/<id>` redirect to `/login?redirect=...`, and authenticated `GET /` routes directly into the app.
- **`auth-and-settings`**: `GET /api/auth/config`, fresh Learner sign-up with browser IANA `timezone`, wrong-password `401`, seeded founding Learner sign-in seeing private `Application Security` Path, `PATCH /api/v1/me` timezone update, and authenticated SSR `/settings` (Appearance & Timezone).
- **`intake-and-start`**: Fresh Learner confirms empty-topic `422` validation, creates an Intake with non-empty `topic` + Step 1 context preferences (`POST /api/v1/intakes` returning `201` with `messages: []` and seeded `brief` including `horizon`/`depth` keys), streams the Turn 1 AI opener (`POST /api/v1/intakes/:id/opener` emitting `chunk`, `brief`, `done`) and verifies a repeat `/opener` call is idempotent (`messages` length stays `1`), streams 4 Stage 2 scoping replies (`POST /api/v1/intakes/:id/messages` updating `brief` via SSE `brief` events without auto-generating at turn 4 so `generationStatus === "idle"` and `draftPath === null`), checks `GET /api/v1/ai/quotas` (`intake_chat` limit `120` or configured `AI_QUOTA_INTAKE_CHAT_LIMIT`), verifies `/doc` OpenAPI contract exposes `IntakeGenerationProgress` (`draftTitle`, `chapters`, `sourcesFound`, `totalUrls`, `verifiedUrls`, `keptUrls`, `droppedUrls`), enqueues async Draft Path generation (`POST /api/v1/intakes/:id/generate` returning `202` with `generationStatus: "generating"` and `generationStage` / `generationChaptersCompleted` / `generationChaptersTotal` / `generationProgress` fields), polls `GET /api/v1/intakes/:id` and `GET /api/v1/intakes?status=in_progress` until `generationStatus === "idle"`, `generationStage === null`, `generationProgress === null`, and `hasDraftPath === true` (verifying `ogImageUrl` fields), verifies Stage 3 Q&A via `/messages` keeps `generationStatus: "idle"` without regenerating, confirms **Start Path** (`POST /api/v1/intakes/:id/start`), verifies manual `+ Add Resource` YouTube auto-tagging (`kind: "video"`) + `ogImageUrl: null` fallback, and verifies SSR on `/new?topic=...`, `/new?intakeId=...`, `/paths/$pathId`, `/plan` (including `?open=<chapterId>`), `/badges`, `/notes`, `/intake`, and `/steps/$stepId?tab=tutor|notes|quiz`.
- **`study-loop`**: Reads Step 1 workspace, upserts a Markdown **Note** and verifies `/paths/$pathId/notes` roll-up, confirms locked Step 2 returns `409` on completion/quiz/study-guide/tutor endpoints, generates and regenerates an on-demand Step 1 **Study Guide** (`POST .../study-guide`), runs a persisted Step 1 **Tutor** turn + `DELETE` reset without altering Study Guide or Note, verifies `study_guide` (`30`) and `step_tutor` (`100`) usage in `GET /api/v1/ai/quotas`, lazily generates Step 1's 6–8 question **Quiz**, submits a passing **Quiz Attempt** (`100%`, `xpDelta: 50`, `newlyEarnedBadgeIds: ["first-step"]`, `streakChanged: true`), verifies sticky Quiz completion rejects `DELETE` with `409`, and confirms Step 2 is now unlocked.
- **`chapter-summary`**: Confirms unreached Chapter 2 returns `409` (`CHAPTER_NOT_REACHED`), streams and regenerates reached Chapter 1 **Chapter Summary** (`POST /api/v1/chapters/:chapterId/summary`), confirms the saved Note text is reflected in the output, verifies cached read (`GET /api/v1/chapters/:chapterId/summary`) and `summaryGeneratedAt` on `GET /api/v1/paths/:pathId`, and confirms `GET /api/v1/ai/quotas` records `chapter_summary` AI usage.
- **`path-lifecycle`**: Verifies cross-Learner isolation (`404` when the founding Learner requests the fresh Learner's Path, Step, Tutor thread, Note, Quiz, Chapter Summary, or Intake), archives and unarchives the Path (`PATCH /api/v1/paths/:pathId`, preserving XP and Streak), and permanently deletes the temporary Path (`DELETE /api/v1/paths/:pathId`).
- **`branching-paths`**: Verifies the founding Learner's seeded `Application Security` Path has linear `prerequisiteChapterIds` backfill; then creates a fresh Learner branching Intake (`"Application Security Engineering"`), verifies diamond DAG `prerequisiteKeys`, tests `structurePreference: "linear"` flattening and `structurePreference: "branching"` restoration, starts the Path, completes root Step 1 via override (`openBranchCount: 2`, `activeFrontiers.length: 2`, `chapterTransition.kind === "fork"`), verifies SSR on `/paths/$pathId/plan` and `?chapter=`, completes both branches + Capstone, verifies upstream-untick re-locks Capstone while preserving its Completion, and cleans up the temporary Path.

## Evidence

Every `drive <feature>` call writes a timestamped bundle under `$EVIDENCE_DIR/<UTC>-<feature>/`, appends a tab-separated line (`timestamp`, `feature`, `PASS|FAIL`, `path`) to `$EVIDENCE_DIR/summary.txt`, and prints the evidence directory path.

Cookie jars live in `$STATE_DIR/` (`cookies-*.txt`), are never written to `$EVIDENCE_DIR` or printed, and are deleted by `cleanup`.

Defaults (override via environment variables):
- `VERIFY_STATE_DIR` (default: `${TMPDIR:-/tmp}/verify-kora/state`)
- `VERIFY_EVIDENCE_DIR` (default: `${TMPDIR:-/tmp}/verify-kora/evidence`)
- `VERIFY_LEARNER_EMAIL` (default: `learner@example.com`)
- `VERIFY_LEARNER_PASSWORD` (default: `verify-only-learner-password`)
- `VERIFY_AI_MODE` (default: `fake`)
- `VERIFY_INVITE_CODE` (default: unset)
- `VERIFY_DATABASE_URL` (default: unset; launches ephemeral `postgres:17-alpine` container)
- `VERIFY_PG_CONTAINER` (default: `kora-verify-pg`)
- `VERIFY_PG_PORT` (default: `55432`)

## Core Loop Playwright E2E

The full browser core-loop check lives in `e2e/core-workflow.spec.ts` and runs on both desktop (`chromium`) and mobile (`iPhone 13`) viewports against `docker-compose.e2e.yml` (`NODE_ENV=test`, `AI_MODE=fake` — deterministic offline AI + URL reachability):

```bash
export E2E_LEARNER_EMAIL=learner@example.com
export E2E_LEARNER_PASSWORD=e2e-only-learner-password
docker compose -f docker-compose.e2e.yml up -d --build --wait
pnpm --dir e2e exec playwright test
docker compose -f docker-compose.e2e.yml down -v
```

It exercises:
1. Fresh Learner sign-up (with password visibility toggle) -> empty state starter chips (`/new?topic=...`) -> guided 3-stage **Intake** (Stage 1 context chips sent on `POST /api/v1/intakes` returning `messages: []` + auto-streamed Turn 1 opener via `POST /api/v1/intakes/:id/opener` -> Clarifying Intake immediately surfaces under **Drafts** (`data-status="clarifying"`) in sidebar / mobile switcher and resumes `/new?intakeId=<id>` -> viewport-locked Stage 2 Clarify with zero outer document scroll, bottom-anchored Clarify right rail on desktop (`>=1120px`) aligned near bottom and scrolling cleanly without top clipping on overflow, Markdown Kora replies vs plain-text Learner replies, and live read-only **Intake Brief** in desktop right rail or top-aligned mobile `"Brief & actions"` sheet updating across 4 Stage 2 turns with zero turn-4 silent auto-trigger -> explicit convergence via `readyToGenerate` promoting inline `[data-slot="intake-ready-cta"]` & `Generate Draft Path` button above pinned composer -> async `202` `Generate Draft Path` showing `DraftPathGeneratingView` with live polled multi-pass transitions (`planning_blueprint`, `expanding_chapters`, `verifying_resources`, `repairing_chapters`), blueprint outline (`draftTitle` + per-Chapter status & Step counts), `sourcesFound` & `Verified A / B links`, and **Intake Brief** recap -> navigating away to `/settings` while generating -> observing **Drafts** status transition in sidebar / mobile sheet and bottom HUD `"Draft Path ready"` `"Review"` notification -> clicking `"Review"` back to collapsible **Draft Path** preview with editable header omitting `"Refine with chat"` while sticky footer retains plain `"Refine with chat"` -> Stage 3 `Refine with chat` Sheet (`"Go deeper (more Chapters & Steps)"` & `"Make it more compact"` quick-revision chips, Q&A grounded in Draft Path with zero regeneration, + explicit Stage 3 revision via `request_draft_revision` / quick-revision chip) -> **Start Path**) -> unified **Today** (`Start Step 1`) -> progressive **Step Workspace** (full-height desktop `Tutor | Notes` rail with bottom-pinned composer & zero height jump when switching tabs; `<1120px` compact viewport-locked `Tutor`/`Notes` tabs above bottom tab bar; sticky `<Chapter Title> · Step X of Y` breadcrumb; compact inline **Study Guide** trigger row opening centered `reading` modal `max-w-3xl` for live SSE streaming + mid-stream close/reopen continuity + `Regenerate` in sticky modal header + GFM table + `Quick Self-Check` `Ask Tutor` & `Take the Quiz` handoffs auto-closing modal without stacked overlays; **Resources** remaining expanded by default even with Study Guide present + optimistic removal + 5s Undo HUD + `+ Add Resource` YouTube click-to-load player + `og:image` preview; **Step Tutor** with compact `28×28px` desktop Send icon button + `Append to Notes` + `Reset`; full-height auto-saved Markdown **Note**) -> focused **Step Quiz Runner** sheet (grounded in Study Guide, 6–8 questions one per screen, mid-attempt `"Resume Quiz (1/6)"`, keyboard shortcuts `1–4`/`Enter`/`←` on desktop and tap navigation on mobile, pass review -> `"Continue to Next Step"` unlocking Step 2, 50 XP, active Streak, *First Step* Badge) -> browser reload persistence -> **Path** view URL-synced expanded Chapters (`?open=`) & **Chapter Summary** compact trigger row / single merged completion prompt row opening centered `reading` modal gated to reached Chapters reflecting the saved Note (plus reload cache check) -> viewport-locked **Original Intake** (`/paths/$pathId/intake`) displaying persisted **Intake Brief** in top-aligned desktop right rail or mobile `"Intake details"` sheet alongside the contained scrollable transcript with zero outer document scroll -> Settings **AI usage** verifying `Study Guides` (`.../30`) and `Tutor messages` (`.../100`) rows, with zero failed API responses, console errors, or page errors.
2. Mobile 44px `Switch Path` slide-down sheet, explicit chat generation confirmation (`"Looks good, go ahead"`), global `⌘K` / `Ctrl+K` **Quick Switcher** (including input-focus shortcut suppression), Settings searchable **Timezone** combobox + `"Timezone saved"` HUD + reload persistence, persisted 3-way **Appearance** (`Dark` / `Light`) with zero dark-mode FOUC verified at `DOMContentLoaded`, `⋯` **Path actions** menu (immediate Archive + 5s `"Path archived"` Undo HUD + permanent Delete `AlertDialog`), and `prefers-reduced-motion: reduce` CSS transition collapse with zero console/page errors.
3. Founding Learner sign-in and cross-Learner isolation.
4. Full Branching Paths workflow (`Application Security Engineering` -> Stage 3 adaptive `DraftSkillTreePreview`, `"Refine this Chapter"` prefill, `"Add a parallel Branch covering Cloud Threat Modeling"`, `"View changes"` incremental diff banner -> root Quiz pass `"Choose next Branch"` -> Variant A Skill-Tree canvas/inspector with zero horizontal/outer overflow at `>=1120px`, full-width stacked `Chapter inspector` at `768px–1119px`, and collapsed mobile tier branch-list at `<768px` -> Today `Also unlocked` strip & `?chapter=` focus pivot with reload persistence -> parallel completion & Capstone unlock -> upstream untick re-locking Capstone while preserving its Completion `"Saved"` -> final completion to `"Path complete"`).

It uses host port `E2E_WEB_PORT` (default `3000`) and keeps the API internal to the Compose network, so it does not collide with `verify.sh`'s `:9999` / `:3001`. When Playwright's bundled Chromium is absent locally, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` (e.g. `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` on macOS).

## Cleanup

Always stop the launched servers when finished, even after a failed drive:

```bash
.agents/skills/verify-kora/scripts/verify.sh cleanup
```

`cleanup` sends `SIGTERM` to only the process groups recorded in `api.pid` and `web.pid`, waits up to 10s before escalating to `SIGKILL`, stops and removes the ephemeral PostgreSQL container recorded in `pg.container`, removes the PID files and cookie jars, never kills by process name, and leaves `$EVIDENCE_DIR` intact.
