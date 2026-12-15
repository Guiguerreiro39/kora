# Feature: Landing Page (`landing-page`)

## Sub-features

- Public SSR rendering of `/` (`web/src/routes/index.tsx`, `web/src/features/landing/ui/landing-page.tsx`) when unauthenticated, returning HTTP `200` with `<title>Kora — Structured AI learning Paths</title>`, Hero `<h1>` `"Turn any deep topic into a Path you actually finish."`, OG/Twitter metadata, favicon/manifest links, and the inline `kora:appearance` no-FOUC script.
- Static brand and editorial illustration assets under `web/public/` (`/favicon.svg`, `/favicon.ico`, `/apple-touch-icon.png`, `/icon-192.png`, `/icon-512.png`, `/og-image.png`, `/site.webmanifest`, and 3 matched light/dark pairs `/illustrations/ledger-{architecture,study,compass}-{light,dark}.webp`).
- Interactive 4-stage `LandingStages` walkthrough (`#how-it-works`), hands-on 4-topic `WorkspacePreview` sandbox (`#workspace`) with clickable parallel Branches, `Study Guide` / `Tutor` (interactive follow-up replies) / `Quiz` (live Step Completion updating segments, `+50` Path XP, weekly Streak, Badge, and dependent Chapter unlock) / `Notes` (editable `Write` / `Preview` Markdown) tabs, header `Appearance` (`System` / `Light` / `Dark`) toggle swapping light/dark editorial artwork, and hairline starter-topic handoff links into `/signup?redirect=/new?topic=...`.

## How to get to it (user POV)

1. Open `http://localhost:3001/` while signed out.
2. Inspect the centered Hero and architectural diagram, step through the 4 stages in **From a rough topic to verified mastery**, then interact with the 4 sample Path topics (`Web Application Security`, `Rust Systems Programming`, `Kubernetes & Cloud Infrastructure`, `SQL & Database Internals`), click a `Tutor` follow-up prompt, and answer a `Quiz` question to watch the ledger update.
3. Toggle `Appearance` between `Dark`, `Light`, and `System`, then click a starter-topic row under **Pick a topic you have been putting off** to continue to `/signup?redirect=/new?topic=...`.

## Driving it with verify.sh

```bash
.agents/skills/verify-kora/scripts/verify.sh drive landing-page
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-landing-page/`:
- `headers.txt` and `landing.html` from `GET /` (asserted HTTP `200`, Kora Landing content with `"Turn any deep topic into a Path you actually finish."`, `<title>Kora — Structured AI learning Paths</title>`, OG tags, favicon links, and `kora:appearance`).
- `assets.txt`: HTTP status codes for all 13 static brand and editorial illustration assets (all asserted HTTP `200`).
- When Chrome/Chromium and `e2e` Playwright dependencies are available: `landing-light.png` and `landing-dark.png` screenshots plus `browser-check.json` verifying 4-topic preview switching, interactive `Tutor` follow-up + `Quiz` Completion (`6/6`, `+50`), `Appearance` light/dark artwork swap, starter-topic handoff to `/signup?redirect=/new?topic=...`, and zero 4xx/console/page errors.

## Gotchas

- `index.tsx` branches on `authSessionQueryOptions` in `beforeLoad`: signed-out visitors receive the public Landing page, whereas signed-in Learners receive the authenticated app shell (`AuthenticatedLayout`) and route directly to their active Path or `EmptyPaths`.
- Interactive browser checks require Chrome/Chromium (`find_browser`) and `e2e/node_modules` (`playwright`); SSR HTML and static asset checks always run regardless of browser availability.
