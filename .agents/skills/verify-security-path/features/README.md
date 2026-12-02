# Security Path Verification Features

Index of runtime feature flows driven by `.agents/skills/verify-security-path/scripts/verify.sh`.

| Feature                              | Command                         | What it proves                                                                      |
| :----------------------------------- | :------------------------------ | :---------------------------------------------------------------------------------- |
| [login-page](./login-page.md)        | `verify.sh drive login-page`    | `/login` SSR renders `Sign in` and hydrated DOM exposes email/password inputs       |
| [session-redirect](./session-redirect.md) | `verify.sh drive session-redirect` | Unauthenticated `GET /` redirects to `/login` (or renders `Sign in` inline)         |
| [sign-in](./sign-in.md)              | `verify.sh drive sign-in`       | Credential sign-in sets session cookie, unlocks SSR `/`, and authenticates `/api/v1/me` |
| [home](./home.md)                 | `verify.sh drive home`          | Fresh seed: signed-in progress is empty and current is Step 1           |
| [roadmap](./roadmap.md)             | `verify.sh drive roadmap`       | Signed-in `/roadmap` stays in the shell; progress has 4 Phases (28/9/8/3) |
| [completions](./completions.md)       | `verify.sh drive completions`   | Tick and untick a Step: 401, 404, PUT x2, future 422, DELETE x2 |
| [tick-undo](./tick-undo.md)           | `verify.sh drive tick-undo`     | Tick, Undo after tick, and Undo after untick restore the exact `completedAt`, via the web origin |
| [streak](./streak.md)                | `verify.sh drive streak`        | Fresh seed: 12 weeks, Monday 00:00 Lisbon close, first tick sets thisWeekCounted and streakChanged |
| [badges](./badges.md)                | `verify.sh drive badges`        | `/badges` is served; 8 Badges in file order, 0 earned on a fresh seed; the first tick earns First Step and Phase 1 shows 1/28; untick revokes |
| [unlock-band](./unlock-band.md)      | `verify.sh drive unlock-band`   | The last Phase 1 tick returns `newlyEarnedBadgeIds` `[learned-the-attacks]` and Home moves to Phase 2; Undo locks it again; the BSCP tick unlocks Proved it and BSCP passed in file order |

## Seeded Learner

Created by `api/src/infra/db/seed.ts` from `LEARNER_EMAIL` and `LEARNER_PASSWORD` during `verify.sh launch` (override via `VERIFY_LEARNER_EMAIL` and `VERIFY_LEARNER_PASSWORD`):

| Email                 | Password                       | Name    |
| :-------------------- | :----------------------------- | :------ |
| `learner@example.com` | `verify-only-learner-password` | Learner |
