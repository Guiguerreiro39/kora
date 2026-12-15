# Feature: Landing Page (`landing-page`)

## Sub-features

- Public SSR rendering of `/` (`web/src/routes/index.tsx`, `web/src/features/landing/ui/landing-page.tsx`) when unauthenticated, returning HTTP `200` with `<title>Kora — Structured AI learning Paths</title>`, OG/Twitter metadata, favicon/manifest links, and the inline `kora:appearance` no-FOUC script.
- Static brand and editorial illustration assets under `web/public/` (`/favicon.svg`, `/favicon.ico`, `/apple-touch-icon.png`, `/icon-192.png`, `/icon-512.png`, `/og-image.png`, `/site.webmanifest`, and `/illustrations/ledger-{architecture,compass}-{light,dark}.webp`).
- Interactive 4-topic sample workspace preview (`WorkspacePreview`), `Study Guide` / `Tutor` / `Quiz` tool tab switching, header `Appearance` (`System` / `Light` / `Dark`) toggle swapping light/dark editorial artwork, and starter-topic handoff links into `/signup?redirect=/new?topic=...`.

## How to get to it (user POV)

1. Open `http://localhost:3001/` while signed out.
2. Inspect the hero, switch between the 4 sample Path topics (`Web Application Security`, `Rust Systems Programming`, `Kubernetes & Cloud Infrastructure`, `SQL & Database Internals`) and `Study Guide` / `Tutor` / `Quiz` tabs.
3. Toggle `Appearance` between `Dark`, `Light`, and `System`, then click a starter-topic chip under **Pick a topic to start** to continue to `/signup?redirect=/new?topic=...`.

## Driving it with verify.sh

```bash
.agents/skills/verify-kora/scripts/verify.sh drive landing-page
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-landing-page/`:
- `headers.txt` and `landing.html` from `GET /` (asserted HTTP `200`, Kora Landing content, `<title>Kora — Structured AI learning Paths</title>`, OG tags, favicon links, and `kora:appearance`).
- `assets.txt`: HTTP status codes for all 11 static brand and editorial illustration assets (all asserted HTTP `200`).
- When Chrome/Chromium and `e2e` Playwright dependencies are available: `landing-light.png` and `landing-dark.png` screenshots plus `browser-check.json` verifying 4-topic preview switching, `Study Guide` / `Tutor` / `Quiz` tab switching, `Appearance` light/dark swap, starter-topic handoff to `/signup?redirect=/new?topic=...`, and zero 4xx/console/page errors.

## Gotchas

- `index.tsx` branches on `authSessionQueryOptions` in `beforeLoad`: signed-out visitors receive the public Landing page, whereas signed-in Learners receive the authenticated app shell (`AuthenticatedLayout`) and route directly to their active Path or `EmptyPaths`.
- Interactive browser checks require Chrome/Chromium (`find_browser`) and `e2e/node_modules` (`playwright`); SSR HTML and static asset checks always run regardless of browser availability.
