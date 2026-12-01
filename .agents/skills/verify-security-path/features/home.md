# Feature: Home (`home`)

## Sub-features

- Authenticated `GET http://localhost:9999/api/v1/progress` after email sign-in.
- Fresh seed has no Completions, so Home is the empty state: current Step is `apprentice-sql-injection`, totals are `0` XP and `0` done.
- The signed-in shell at `GET http://localhost:3001/` stays on `/` (no redirect to `/login`).

## How to get to it (user POV)

1. Sign in at `http://localhost:3001/login` as the seeded Learner.
2. Land on `/`. With no Completions, Home reads **Start with Step 1: Apprentice labs: SQL injection** and a go link to the first Resource.
3. After Completions exist, Home shows the current Phase, segmented bar, next Step, Then list, and Totals ledger from `1120px`.

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive home
```

Run this against a freshly launched verify database (no Completions). Artifacts in `$EVIDENCE_DIR/<UTC>-home/`:

- `progress.json`: `GET http://localhost:9999/api/v1/progress` with the session cookie (asserted HTTP 200, `totals.done` and `totals.xp` are `0`, `current.stepId` is `apprentice-sql-injection`).

## Gotchas

- `launch` seeds a Learner with no Completions. Inserting completion rows for mid-Roadmap screenshots changes this fixture; run `home` before mutating the verify database.
- Home body copy is client-rendered from `useGetApiV1Progress`. SSR `GET /` may only include the app shell, so this drive asserts the progress payload rather than the hydrated empty-state heading.
