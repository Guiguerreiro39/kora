# Feature: Landing Page (`landing-page`)

## Sub-features

- Public dark-only SSR rendering of `/` (`web/src/routes/index.tsx`, `web/src/features/landing/ui/landing-page.tsx`) when unauthenticated, returning HTTP `200` with `[data-slot="landing-page"][data-theme="dark"]`, `<title>Kora — Structured AI learning Paths</title>`, Hero `<h1>` `"Turn any topic into a Path you actually finish."`, OG/Twitter metadata, favicon/manifest links, the inline `kora:appearance` no-FOUC script, and zero Appearance picker radios on `/`.
- Static brand and editorial illustration assets under `web/public/` (`/favicon.svg`, `/favicon.ico`, `/apple-touch-icon.png`, `/icon-192.png`, `/icon-512.png`, `/og-image.png`, `/site.webmanifest`, and 3 matched light/dark pairs `/illustrations/ledger-{architecture,study,compass}-{light,dark}.webp`).
- Single-row sticky header (`Wordmark`, `#how-it-works` / `#try-it` / `#why-kora`, `Sign in`, `Create account`), direct Hero `Create account` CTA (`/signup`) above the interactive animated `HeroBranchingPath` 4-node diamond Skill-Tree simulation (`[data-slot="hero-branching-path"]`, parallel `Branch` fork & strict-AND `Prerequisite` merge with clickable nodes, `Start`/`Fork`/`Branch A`/`Merge`/`Complete` controls, `Pause`/`Play` toggle, and `prefers-reduced-motion` support), 3-step `LandingStages` explainer (`#how-it-works`), streamlined hands-on generic `WorkspacePreview` Step demo (`#try-it`, `"Your Path"`, zero text inputs) with 3-tab `Study Guide` / `Tutor` (interactive `"Ask for a simpler analogy"` follow-up + `Reset`) / `Quiz` (live Step Completion updating segments `3/4` -> `4/4`, `+50` Path XP `150` -> `200`, `Chapters` `1/3` -> `2/3`, weekly Streak, Chapter 2 Badge, and `Ch. 3` `Unlocked` + `Replay demo`), `#why-kora` editorial bands with lazy-loaded dark animated illustrations (`/illustrations/ledger-study-dark.webp` and `/illustrations/ledger-compass-dark.webp` + SVG overlays), and closing `"Ready to finish what you start?"` band with a direct `Create account` CTA linking to `/signup`.

## How to get to it (user POV)

1. Open `http://localhost:3001/` while signed out.
2. Confirm the dark-only surface (no Appearance radio picker in the header) and interact with the Hero branching Path simulation (e.g. click `Merge` to see `"Both Branches finished (2/2). Capstone Chapter unlocks."` or toggle `Pause`/`Play`), read the 3-step **How Kora turns a goal into a habit** explainer, then try **See how a Step feels** by clicking `"Ask for a simpler analogy"` in `Tutor` and answering the `Quiz` question (`Completing every Prerequisite Chapter before it`) to watch the ledger update.
3. Inspect the animated dark editorial illustrations in **Built to keep you studying past week one**, then click **Create account** to continue directly to `/signup`.

## Driving it with verify.sh

```bash
.agents/skills/verify-kora/scripts/verify.sh drive landing-page
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-landing-page/`:
- `headers.txt` and `landing.html` from `GET /` (asserted HTTP `200`, `[data-slot="landing-page"]`, `data-theme="dark"`, `[data-slot="hero-branching-path"]`, `"Turn any topic into a Path you actually finish."`, `<title>Kora — Structured AI learning Paths</title>`, OG tags, favicon links, and `kora:appearance`).
- `assets.txt`: HTTP status codes for all 13 static brand and editorial illustration assets (all asserted HTTP `200`).
- When Chrome/Chromium and `e2e` Playwright dependencies are available: `landing-dark.png` screenshot plus `browser-check.json` verifying dark-only `[data-slot="landing-page"][data-theme="dark"]`, zero Appearance picker radios on `/`, visible & interactive `[data-slot="hero-branching-path"]` (`Merge` stage click -> `"Both Branches finished (2/2). Capstone Chapter unlocks."`), interactive `Tutor` follow-up + `Quiz` Completion (`4/4`, `+50`, `Unlocked`), visible dark animated editorial illustrations in `#why-kora`, `Create account` click routing to `/signup`, and zero 4xx/console/page errors.

## Gotchas

- `index.tsx` branches on `authSessionQueryOptions` in `beforeLoad`: signed-out visitors receive the public dark-only Landing page, whereas signed-in Learners receive the authenticated app shell (`AuthenticatedLayout`) and route directly to their active Path or `EmptyPaths`.
- Interactive browser checks require Chrome/Chromium (`find_browser`) and `e2e/node_modules` (`playwright`); SSR HTML and static asset checks always run regardless of browser availability.
