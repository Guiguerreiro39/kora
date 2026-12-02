# Feature: Completions (`completions`)

## Sub-features

- Unauthenticated `PUT /api/v1/completions/{stepId}` returns 401.
- Authenticated PUT or DELETE of an unknown `stepId` returns 404.
- On a fresh seed, PUT of Step 1 (`apprentice-sql-injection`) returns 200, `xpDelta: 50`, and totals 50 / 1/48. A second PUT returns `xpDelta: 0` and keeps `completedAt`.
- The first PUT reports `streakChanged: true`, `streak.current` 1, `thisWeekCounted: true` and a 12-week strip whose last week is counted. The second PUT reports `streakChanged: false`.
- The first PUT lists `newlyEarnedBadgeIds: ["first-step"]` and `first-step.earnedAt` equals the Step's `completedAt`. The second PUT lists none.
- PUT with a future `completedAt` returns 422. PUT with a `completedAt` before 2020-01-01 returns 422.
- DELETE of that Step returns `xpDelta: -50`, empty totals, `streakChanged: true` and `streak.current` 0. A second DELETE is a 200 no-op (`xpDelta: 0`).

## How to get to it (user POV)

The Learner ticks and unticks a Step. The UI for that lands in a later ticket; this drive exercises the API directly.

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive completions
```

Artifacts in `$EVIDENCE_DIR/<UTC>-completions/`: `unauth.json`, `unknown.json`, `put-1.json`, `put-2.json`, `future.json`, `too-old.json`, `delete-1.json`, `delete-2.json`.

## Gotchas

- A fresh launch has no Completions, so this drive ticks Step 1 rather than mockup Step 9. The same responses on the mockup state are covered by unit/route tests and the PR curl transcript.
- Cookie jars stay in `$VERIFY_STATE_DIR` and are not copied into evidence.
