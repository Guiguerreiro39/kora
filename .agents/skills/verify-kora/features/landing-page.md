# Feature: Landing Page (`landing-page`)

## Sub-features

- Public SSR rendering of `/` (`web/src/routes/index.tsx`, `web/src/features/landing/ui/landing-page.tsx`) when unauthenticated, returning HTTP `200` with `<title>Kora — Structured AI learning Paths</title>`, Hero `<h1>` `"Turn any topic into a Path you actually finish."`, OG/Twitter metadata, favicon/manifest links, and the inline `kora:appearance` no-FOUC script.
- Static brand and editorial illustration assets under `web/public/` (`/favicon.svg`, `/favicon.ico`, `/apple-touch-icon.png`, `/icon-192.png`, `/icon-512.png`, `/og-image.png`, `/site.webmanifest`, and 3 matched light/dark pairs `/illustrations/ledger-{architecture,study,compass}-{light,dark}.webp`).
- Generic Hero topic input (`What do you want to learn?` + `Start a Path`), 3-step `LandingStages` explainer (`#how-it-works`), hands-on generic `WorkspacePreview` Step demo (`#try-it`) with a live subject personalizer (`Personalize preview topic` defaulting to `Your Path`), 3-tab `Study Guide` / `Tutor` (interactive `"Ask for a simpler analogy"` follow-up + `Reset`) / `Quiz` (live Step Completion updating segments `3/4` -> `4/4`, `+50` Path XP `150` -> `200`, `Chapters` `1/3` -> `2/3`, weekly Streak, Chapter 2 Badge, and `Ch. 3` `Unlocked` + `Replay demo`), header `Appearance` (`System` / `Light` / `Dark`) toggle swapping light/dark editorial artwork, and closing generic topic form handing off into `/signup?redirect=/new?topic=...`.

## How to get to it (user POV)

1. Open `http://localhost:3001/` while signed out.
2. Inspect the centered Hero topic bar and architectural diagram, read the 3-step **How Kora turns a goal into a habit** explainer, then personalize the **See how a Step feels** demo with any subject, click `"Ask for a simpler analogy"` in `Tutor`, and answer the `Quiz` question (`Completing every Prerequisite Chapter before it`) to watch the ledger update.
3. Toggle `Appearance` between `Dark`, `Light`, and `System`, then type any topic into **What do you want to master next?** and submit to continue to `/signup?redirect=/new?topic=...`.

## Driving it with verify.sh

```bash
.agents/skills/verify-kora/scripts/verify.sh drive landing-page
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-landing-page/`:
- `headers.txt` and `landing.html` from `GET /` (asserted HTTP `200`, Kora Landing content with `"Turn any topic into a Path you actually finish."`, `<title>Kora — Structured AI learning Paths</title>`, OG tags, favicon links, and `kora:appearance`).
- `assets.txt`: HTTP status codes for all 13 static brand and editorial illustration assets (all asserted HTTP `200`).
- When Chrome/Chromium and `e2e` Playwright dependencies are available: `landing-light.png` and `landing-dark.png` screenshots plus `browser-check.json` verifying live topic personalization, interactive `Tutor` follow-up + `Quiz` Completion (`4/4`, `+50`, `Unlocked`), `Appearance` light/dark artwork swap, closing topic form handoff to `/signup?redirect=/new?topic=...`, and zero 4xx/console/page errors.

## Gotchas

- `index.tsx` branches on `authSessionQueryOptions` in `beforeLoad`: signed-out visitors receive the public Landing page, whereas signed-in Learners receive the authenticated app shell (`AuthenticatedLayout`) and route directly to their active Path or `EmptyPaths`.
- Interactive browser checks require Chrome/Chromium (`find_browser`) and `e2e/node_modules` (`playwright`); SSR HTML and static asset checks always run regardless of browser availability.
