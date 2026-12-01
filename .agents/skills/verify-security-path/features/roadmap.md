# Feature: Roadmap (`roadmap`)

## Sub-features

- Authenticated `GET http://localhost:3001/roadmap` after email sign-in stays on the Roadmap page (app shell, no login bounce).
- `GET http://localhost:9999/api/v1/progress` returns four Phases with totals 28, 9, 8 and 3 (48 Steps in all).

## How to get to it (user POV)

1. Sign in at `http://localhost:3001/login` as the seeded Learner.
2. Open **Roadmap**. The page title is Roadmap, with "4 Phases, 48 Steps, 12 to 15 months." and an overall 8/48 (or 0/48 on a fresh seed) bar.
3. Phase 1 is open when it is current; later Phases stay collapsed behind "Show N Steps".

## Driving it with verify.sh

```bash
.agents/skills/verify-security-path/scripts/verify.sh drive roadmap
```

Artifacts in `$EVIDENCE_DIR/<UTC>-roadmap/`:

- `roadmap.html`: `GET http://localhost:3001/roadmap` with the session cookie (asserted HTTP 200, contains the Security Path wordmark).
- `progress.json`: `GET http://localhost:9999/api/v1/progress` (asserted HTTP 200, four Phases totalling 28, 9, 8 and 3 Steps).

## Gotchas

- Roadmap body copy is client-rendered from `useGetApiV1Progress`. SSR `GET /roadmap` may only include the app shell, so this drive asserts the shell plus the progress payload rather than the hydrated Phase headings.
- A fresh launch has no Completions (0/48). Mid-Roadmap screenshots insert completion rows; run this drive either before or after that, as Phase totals do not depend on Completions.
