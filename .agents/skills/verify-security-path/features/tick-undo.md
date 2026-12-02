# Feature: Tick, Untick and Undo (`tick-undo`)

## Sub-features

- Tick sends `PUT /api/v1/completions/{stepId}` with a JSON body (`{}`) through the web origin and returns `xpDelta: 50`.
- A `PUT` with a JSON content type and no body is a 400 `BAD_REQUEST` ("Malformed JSON"). The UI therefore always sends a body.
- Undo after a tick is a `DELETE` (`xpDelta: -50`, `completedAt: null`).
- Undo after an untick is a `PUT` with the previous `completedAt`; the stored date comes back exactly and `xpDelta` is 50.

## How to get to it (user POV)

On Home, press Mark complete (or tick a row in Then). The Step shows as just done with `+50 XP`, the ledger shows `+50` for 3 seconds, and a HUD offers Undo for 5 seconds (it pauses on hover and focus). On the Roadmap, tick or untick any row; an untick has no confirm. If the save fails the change reverts and an alert reads "Completion not saved. The Step is unticked again. Try again".

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive tick-undo
```

Artifacts in `$EVIDENCE_DIR/<UTC>-tick-undo/`: `clean.json`, `tick.json`, `empty-body.json`, `undo-tick.json`, `dated-tick.json`, `untick.json`, `undo-untick.json`, `cleanup.json`.

For the browser flow, sign in at `/login`, open `/`, press Mark complete, press Undo within 5 seconds, reload and check the Step is back to unticked and the progress bar reads the server's count.

## Gotchas

- The drive uses Step 1 (`apprentice-sql-injection`) and deletes it at the end, so it assumes a fresh seed or accepts that Step 1 ends unticked.
- Requests go through the web origin (`:3001`) with the `Origin` header, the same path the browser uses.
