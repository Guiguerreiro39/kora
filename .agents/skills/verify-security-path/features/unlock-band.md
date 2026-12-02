# Feature: Badge-unlock band (`unlock-band`)

## Sub-features

- A signed-in `GET /` returns 200 inside the app shell.
- Ticking the last open Phase 1 Step returns `newlyEarnedBadgeIds: ["learned-the-attacks"]`, Phase 1 is 28/28, and `current` moves to Phase 2 ("Prove it"). This is the response the band is built from.
- Unticking that Step (Undo in the HUD) locks "Learned the attacks" again and returns no new Badges.
- With every Phase 1 Step and every Phase 2 Step except "Pass the BSCP exam" done, ticking "Pass the BSCP exam" returns `["proved-it", "bscp-passed"]` in file order. Unticking it locks both.
- The drive removes every Completion it made, even when a check fails, and fails if anything is left behind.

## How to get to it (user POV)

On Home, tick the last Step of a Phase (or a milestone Step). A burp-wash band opens at the top: a 64px ring, "Badge earned: <name>", one sentence, and a `line` button "See Badges". Several Badges stack in one band under a single button. It closes when the Learner leaves Home, ticks another Step, or presses Undo.

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive unlock-band
```

Artifacts in `$EVIDENCE_DIR/<UTC>-unlock-band/`: `home.html`, `progress-before.json`, `last-p1-tick.json`, `undo-p1.json`, `two-badges-tick.json`, `progress-after.json`.

## Gotchas

- Needs a freshly launched seed (0 Completions); it stops with a message otherwise. Run `verify.sh launch` again after anything that ticked Steps.
- The drive checks the API response the band is built from. The band itself renders in the browser, so the screenshots in `design/screenshots/25/` and the Home component tests cover how it looks and closes.
- It makes about 85 requests and the API allows 100 a minute per user, so wait a minute before running it again or before another drive (a 429 fails with a hint).
- Requests go through the web origin (`:3001`) with the `Origin` header.
