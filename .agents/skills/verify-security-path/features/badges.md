# Feature: Badges page (`badges`)

## Sub-features

- A signed-in `GET /badges` returns 200 inside the app shell.
- A fresh seed's `GET /api/v1/progress` lists 8 Badges in file order (First Step, Learned the attacks, Proved it, BSCP passed, First report, First write-up, Got the title, Kept going), none earned, with Phase 1 at 0/28 and every `ruleLabel` starting "Unlocks when you complete".
- The first Completion returns `newlyEarnedBadgeIds: ["first-step"]`, earns First Step, and moves Phase 1 to 1/28. A second PUT earns nothing new and keeps the same date.
- Unticking that Step revokes First Step.

## How to get to it (user POV)

Badges in the sidebar or the tab bar. The page reads "N of 8 earned.", then an Earned list (closed ring, name, description, date in burp) and a Locked list (ring with a burp arc at real progress, a numeral or glyph, the rule, and `8/28` or "Phase 2"). With none earned it shows "No Badges yet" above the Locked list. The sidebar count and the Home ledger row read `earned/8`.

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive badges
```

Artifacts in `$EVIDENCE_DIR/<UTC>-badges/`: `badges-page.html`, `progress-before.json`, `first-tick.json`, `second-tick.json`, `undo.json`.

## Gotchas

- The drive uses Step 1 on a fresh (or cleaned) seed and unticks it at the end. It does not seed history, so it never shows 8/28; the mockup screenshots seed eight Completions.
- Requests go through the web origin (`:3001`) with the `Origin` header. `/badges` renders its list in the browser, so the HTML check proves the route, not the list.
