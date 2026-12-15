# Kora Verification Features

Index of runtime feature flows driven by `.agents/skills/verify-security-path/scripts/verify.sh`.

| Feature | Command | What it proves |
| :-- | :-- | :-- |
| `login-page` | `verify.sh drive login-page` | Public SSR `/login` (with `kora:appearance` no-FOUC init script) and `/signup` render forms; optional headless Chrome screenshot and DOM check (`name="email"`, `name="password"`, `Show password` toggle) |
| `session-redirect` | `verify.sh drive session-redirect` | Unauthenticated `GET /` redirects to `/login` (or renders `Sign in` inline) |
| `auth-and-settings` | `verify.sh drive auth-and-settings` | `GET /api/auth/config`, multi-user sign-up with `timezone`, wrong-password `401`, seeded Learner sign-in with private `Application Security` Path, `PATCH /api/v1/me` timezone update, SSR `/settings` |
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
