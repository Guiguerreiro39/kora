# Feature: Weekly Streak (`streak`)

## Sub-features

- A fresh seed's `GET /api/v1/progress` has 12 week squares, `thisWeekCounted: false`, and `weekClosesAt` equal to Monday 00:00 in Europe/Lisbon.
- The first Completion of the week returns `streakChanged: true`, sets `thisWeekCounted`, and fills this week's square.
- A second PUT of the same Step returns `streakChanged: false` and leaves the Streak view unchanged.

## How to get to it (user POV)

On Home, the desktop ledger shows Streak, Longest Streak and Last 12 weeks. Below 1120px a Streak section in the column shows the strip and a note that the week closes Sunday 23:59, Lisbon time. The first tick of the week fills this week's square, the note becomes "This week counts.", and the HUD adds "Streak N weeks".

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive streak
```

Artifacts in `$EVIDENCE_DIR/<UTC>-streak/`: `progress-before.json`, `first-tick.json`, `second-tick.json`, `cleanup.json`.

## Gotchas

- The drive uses Step 1 on a fresh (or cleaned) seed, not the mockup's 4-week history. Mockup screenshots seed Completions in the previous four Lisbon weeks and tick Step 9.
- Requests go through the web origin (`:3001`) with the `Origin` header.
