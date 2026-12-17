# Kora Verification Features

Index of runtime feature flows driven by `.agents/skills/verify-kora/scripts/verify.sh`.

| Feature | Command | What it proves |
| :-- | :-- | :-- |
| `landing-page` | `verify.sh drive landing-page` | Unauthenticated SSR `GET /` (`200` with `<title>Kora — Structured AI learning Paths</title>` + OG/favicon metadata), all 11 static brand & illustration assets (`200`), and interactive 4-topic preview, `Study Guide`/`Tutor`/`Quiz` tabs, `Appearance` toggle, and starter-topic `/signup?redirect=/new?topic=...` handoff |
| `login-page` | `verify.sh drive login-page` | Public SSR `/login` (Dark-default `data-theme="dark"`, `theme-color="#0a0a0a"`, `color-scheme="dark"`, shared `DraftingFrame`, and `kora:appearance` no-FOUC init script) and `/signup` render forms; optional headless Chrome screenshot and DOM check (`name="email"`, `name="password"`, `Show password` toggle) |
| `session-redirect` | `verify.sh drive session-redirect` | Unauthenticated `GET /` serves Landing (`200`), unauthenticated `/new`, `/settings`, and `/paths/<id>` redirect to `/login?redirect=...`, and authenticated `GET /` stays on `/` rendering permanent **Home** (while `/login` redirects authenticated sessions to `/`) |
| `home` | `verify.sh drive home` | `GET /api/v1/home` (`401` unauthenticated, 0-Path first-run, multi-Path active Learner), Dark-default first paint (`data-theme="dark"`, `#0a0a0a`), `[data-slot="app-canvas-backdrop"]`, Tier 1/2 `DraftingFrame` rendering, 0-Path inline Intake start on `/` with hardcoded starter topics absent on `/` and `/new` and intact Stage 2 Clarify viewport lock, Light + explicit `System` switching via Quick Switcher, and desktop + mobile returning-Learner **Home** (`Continue studying`, `Needs attention`, `Your Paths`, `Recent activity`, `Ledger`, active mobile tab indicator, zero overflow) |
| `auth-and-settings` | `verify.sh drive auth-and-settings` | `GET /api/auth/config`, multi-user sign-up with `timezone`, wrong-password `401`, seeded Learner sign-in with private `Application Security` Path, `PATCH /api/v1/me` timezone update, SSR `/settings` (Dark-default SSR & Appearance section) |
| `intake-and-start` | `verify.sh drive intake-and-start` | Validate non-empty `topic` (`422`), create Intake with `messages: []` + seeded `brief` (`horizon`/`depth` keys), stream idempotent Turn 1 `/opener`, stream 4 Stage 2 `/messages` updating `brief` without turn-4 auto-generate, verify `intake_chat` quota (`120`), verify OpenAPI `IntakeGenerationProgress` contract (`draftTitle`, `chapters`, `sourcesFound`, `totalUrls`, `verifiedUrls`, `keptUrls`, `droppedUrls`), enqueue async `202` Draft Path generation + poll until ready (`generationStatus` / `generationStage` / `generationProgress` / `ogImageUrl` / Chapter `key` & `prerequisiteKeys`), verify Stage 3 Q&A stays `idle`, confirm **Start Path**, verify `+ Add Resource` YouTube auto-tagging (`kind: "video"`) + `ogImageUrl: null` fallback, SSR `/new?topic=...`, `/new?intakeId=...`, `/paths/$pathId/*`, `/plan?open=...`, `/steps/$stepId?tab=notes` |
| `study-loop` | `verify.sh drive study-loop` | Step 1 Study Brief + Note upsert + Path Notes roll-up, locked Step 2 `409`, on-demand Study Guide stream + regenerate + Step Tutor turn/reset, lazy 6–8 question Quiz generation + passing submission (`100%`, +50 XP, *First Step* Badge, active Streak), sticky Quiz `409` on delete, Step 2 unlocked, `chapterTransition` derivation |
| `chapter-summary` | `verify.sh drive chapter-summary` | Unreached Chapter 2 `409` gate, stream & regenerate reached Chapter 1 Summary reflecting the saved Note, cached `GET` summary read, `summaryGeneratedAt` on Path view, and `/api/v1/ai/quotas` usage tracking |
| `path-lifecycle` | `verify.sh drive path-lifecycle` | Cross-Learner isolation (`404` on foreign Path/Step/Note/Quiz/Summary/Intake), Path archive/unarchive preserving XP/Streak, and permanent Path delete |
| `branching-paths` | `verify.sh drive branching-paths` | Seeded linear `prerequisiteChapterIds` backfill, branching Intake (`structurePreference: "linear"` / `"branching"`), strict AND unlocking (`activeFrontiers`, `openBranchCount: 2`, `chapterTransition.kind == "fork"`), SSR `/plan` & `?chapter=` pivot, upstream-untick re-locking Capstone while preserving its Completion |

## Seeded Founding Learner

Created by `api/src/infra/db/seed.ts` from `LEARNER_EMAIL` and `LEARNER_PASSWORD` during `verify.sh launch` (override via `VERIFY_LEARNER_EMAIL` and `VERIFY_LEARNER_PASSWORD`):

| Email | Password | Name | Seeded Path |
| :-- | :-- | :-- | :-- |
| `learner@example.com` | `verify-only-learner-password` | Learner | `Application Security` (0 XP) |
