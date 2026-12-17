# Feature: Learner Home (`home`)

## Sub-features

- Dedicated Home aggregation API (`GET /api/v1/home`): requires session auth (`401` when unauthenticated) and returns cross-Path `totals`, global `streak`, `continueStudying`, `allActivePathsComplete`, recency-sorted `paths`, `attention` (`failedQuizzes`, `pendingChapterSummaries`), `closestBadge`, and deduplicated 5-item `recentActivity`.
- Zero-active-Path Home (`LearnerHomeZeroPaths`): personalized greeting (`Welcome, <First name>` / `Start your first Path`, or `Welcome back, <First name>` when archived Paths exist), Tier 1 `DraftingFrame` (`accentRule`, `draftingGrid`, `animate`) direct inline `"What do you want to learn?"` topic form (`Start Intake` → `/new?intakeId=...`) with zero hardcoded starter topic chips on `/` or `/new`, `"Customize pace & level first"` link, live **Drafts** list, and 3-step `"How Kora works"` overview (or preserved global **Ledger** + `"View archived Paths"` link when archived Paths exist).
- Active-Path Home (`LearnerHomePage`): permanent `/` dashboard with personalized greeting + weekly cadence line, Tier 2 `DraftingFrame` (`tone="accent-wash"`, `border-accent/35`, 4 corner marks, no duplicate 3-segment bar) **Continue studying** focal band (or Tier 1 `All active Paths complete` recap), Tier 3 conditional **Needs attention** queue (live Drafts, failed Quiz retries, pending Chapter Summaries), activity-sorted **Your Paths** progress list, deduplicated **Recent activity** timeline, and sticky right **Ledger** (`1120px+`, inline `< 1120px`) with 12-week `WeekStrip` and closest unearned `BadgeRing`.
- App Shell navigation & atmosphere: Dark-default first paint (`data-theme="dark"`, `theme-color="#0a0a0a"`), clipped `[data-slot="app-canvas-backdrop"]` (`.kora-app-canvas-glow` + `.kora-app-canvas-grid`), desktop sidebar **Home** and active **Path** `--accent-wash` + `border-accent/35` active states, and mobile bottom tab bar (`Home | Today | Path | Settings` inside a Path; `Home | New Path | Settings` outside a Path) with a `2px` `--accent` top indicator (`[data-slot="mobile-tab-indicator"]`).

## How to get to it (user POV)

1. Sign up as a fresh Learner and land on `http://localhost:3001/` — zero-Path Home greets you by name with `"What do you want to learn?"`, `"How Kora works"`, and zero hardcoded starter topic buttons (also absent on `/new`).
2. Enter a topic directly in the inline composer on `/` and click `Start Intake` — Kora creates the Intake and opens `/new?intakeId=...` immediately.
3. Once you have one or more active Paths, navigate to `/` via the desktop sidebar `Home` link, the mobile bottom tab bar `Home` tab, or `⌘K` Quick Switcher — Kora stays on `/` and displays `Continue studying`, `Needs attention`, `Your Paths`, `Recent activity`, and your `Ledger`.

## Driving it with verify.sh

```bash
.agents/skills/verify-kora/scripts/verify.sh drive home
```

Artifacts written to `$EVIDENCE_DIR/<UTC>-home/`:
- `home-unauth.txt`: Unauthenticated `GET /api/v1/home` returning `401`.
- `home-zero-paths.json`: Fresh 0-Path Learner `GET /api/v1/home` (`activePathCount: 0`, `continueStudying: null`, `paths: []`).
- `home-multi-path.json`: Multi-Path active Learner `GET /api/v1/home` proving recency-sorted `paths` (2 active Paths), `continueStudying`, `recentActivity`, `closestBadge`, `totals`, and `streak`.
- When Chrome/Chromium is available: `home-browser.json`, `home-zero-dark.png`, `home-desktop.png`, `home-desktop-light.png`, and `home-mobile.png` proving Dark-default first paint (`data-theme="dark"`, `#0a0a0a`, empty `localStorage`), `[data-slot="app-canvas-backdrop"]`, Tier 1/2 `DraftingFrame` marks, 0-Path inline Intake start & Stage 2 Clarify viewport-lock integrity, starter-topic chip removal on `/` and `/new`, Quick Switcher inset corner marks + Light / explicit `System` persistence, multi-Path returning-Learner Home (`Continue studying`, `Needs attention`, `Your Paths`, `Recent activity`, `Ledger`), desktop sidebar `Home` navigation, and mobile bottom tab bar (`[data-slot="mobile-tab-indicator"]`, `Home` first inside and outside a Path) with zero horizontal overflow.

## Gotchas

- `drive home` signs up its own disposable Learner so it never mutates `FLOW_STATE_FILE` or collides with `intake-and-start` / `study-loop` / `path-lifecycle`.
- Keep `AI_MODE=fake` (default) so Draft Path generation finishes deterministically within seconds.
