# Kora design system (v2)

Design for the MVP in `docs/prd.md`. The vocabulary follows `GLOSSARY.md`: Roadmap, Phase, Step, Resource, Completion, XP, Badge, Streak. Mockup source is in `design/mockups/src/` and the PNGs sit next to it in `design/mockups/`. Everything below matches `design/mockups/src/tokens.css` exactly.

v2 replaces v1 completely: indigo, Geist, zinc, green XP, a bottom sheet and rounded cards everywhere are all gone. The Linear/Vercel look (dense, calm, neutral, 1px rules, near-black dark mode) is intentional and stays.

## Principles

1. **A ledger, not a game board.** Every number is real, aligned and set in mono. Gamification shows up as filled segments, filled weeks and closed rings, never as mascots, confetti or big-number heroes.
2. **One accent, one meaning.** Burp orange marks progress and the next action, and nothing else. Errors have their own red, and nothing else gets colour.
3. **Rules, not boxes.** Hairlines, alignment and type weight group content. Surfaces have no cards and no shadows. The only exceptions are the HUD and the Badge-unlock band.

## Tokens

### Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#FFFFFF` | `#0A0A0A` | Page |
| `--paper-2` | `#FAFAFA` | `#121212` | Sidebar, hover |
| `--ink` | `#171717` | `#EDEDED` | Text, the strong rule above the Next Step |
| `--graphite` | `#5E5E5E` | `#A0A0A0` | Secondary text |
| `--pencil` | `#6B6B6B` | `#8F8F8F` | Meta, Step numbers, XP values in lists |
| `--rule` | `#E8E8E8` | `#262626` | Hairlines, empty segments, empty weeks |
| `--rule-strong` | `#8A8A8A` | `#737373` | Checkbox and input borders (3:1 or better) |
| `--accent` | `#C4460F` | `#E8825A` | The accent: filled segments and weeks, checked boxes, the primary button, XP just gained, focus |
| `--accent-hover` | `#A83B0B` | `#F0956E` | Primary button hover |
| `--on-accent` | `#FFFFFF` | `#0A0A0A` | Text on the accent |
| `--accent-wash` | `#FFF4EE` | `#24130B` | Current Step row, Badge-unlock band |
| `--alarm` | `#B42318` | `#F97066` | Errors only |
| `--alarm-wash` | `#FEF3F2` | `#2A1210` | Error background |
| `--hud` / `--on-hud` | `#171717` / `#FFFFFF` | `#EDEDED` / `#0A0A0A` | The HUD is inverted in each theme |
| `--hud-accent` | `#FF8F5E` | `#A83B0B` | XP figure inside the HUD |

Why orange: the plan is lived in Burp Suite and the PortSwigger Academy, and Burp's orange is the colour of that work. It's darkened to `#C4460F` so it passes AA as text and as a button fill. It isn't the brand `#FF6633` and it isn't the terracotta `#D97757`. In dark mode it's desaturated to `#E8825A`, so it doesn't read as an acid accent on near-black.

### Type

- **Switzer** (Fontshare, Indian Type Foundry) is the UI and heading face, at 400, 500 and 600. It's a Swiss neo-grotesk, tighter and with more character than Inter or Geist. Headings are 600 with -0.02em tracking (-0.01em at 15–19px).
- **JetBrains Mono** 500 is for numbers only: XP, counts (`8/28`), Step numbers (`09`), dates, and the Streak count. Units and words next to a number stay in Switzer ("**4** weeks").
- Load them from `https://api.fontshare.com/v2/css?f[]=switzer@400,500,600&display=swap` and Google Fonts `JetBrains+Mono:wght@500`. Self-host both in the app; the Switzer ITF Free Font License allows it.

| Token | Size / line height | Use |
|---|---|---|
| `--fs-12` | 12 / 16 | Step numbers, XP in lists, tab labels, week legend (smallest size anywhere) |
| `--fs-13` | 13 / 18 | Meta, Resource domains, ledger, notes, desktop buttons |
| `--fs-15` | 15 / 22 | Body, Step titles, section headings (600) |
| `--fs-18` | 19 / 26 | Next Step title, Phase names, unlock title |
| `--fs-22` | 24 / 30 | Page title on mobile |
| `--fs-28` | 30 / 36 | Page title from 768px |

The ratio is about 1.25 between heading steps. Paragraphs use `text-wrap: pretty` and headings use `balance`. There's no uppercase, and no label sits above a heading.

### Spacing, radius, elevation

- Spacing (4px base): `--s-1` 4, `--s-2` 8, `--s-3` 12, `--s-4` 16, `--s-5` 20, `--s-6` 24, `--s-8` 32, `--s-10` 40, `--s-12` 48, `--s-16` 64. Mobile gutters are 16; desktop uses 32 page padding and a 48 gap between the column and the ledger. Sections are 32 apart.
- Radius: `--radius` 6px, for buttons, inputs, the current-Step row and the desktop unlock band. Checkboxes are 4px. Segments and weeks are 1–2px, so they read as marks, not pills. The HUD is fully rounded. Page surfaces have no radius.
- Elevation: none on surfaces. `--hud-shadow` (`0 8px 24px -6px rgb(0 0 0 / .28)`, or `.7` in dark) applies to the HUD only.

### Motion

| Token | Value | Use |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Everything |
| `--t-press` | 120ms | Checkbox fill, button background |
| `--t-ui` | 200ms | HUD in and out |
| `--t-fill` | 360ms | New segment and week fill |
| `--t-ring` | 700ms | Badge ring closing |

**Completion sequence** (it answers the tap and never blocks input):
1. 0ms: the box fills with burp (`--t-press`).
2. 60ms: the matching Phase segment fills, growing from 25% height (`--t-fill`). If this is the week's first Completion, this week's square fills at the same time.
3. 60ms: the ledger XP value swaps to the new total with a burp `+50` beside it for 3s. There's no count-up.
4. 120ms: the HUD rises 6px and fades in (`--t-ui`), stays 5s, and pauses while it's hovered or focused. Undo reverses all of the above (PRD story 7).

**Badge unlock**: after step 2, the unlock band slides open at the top of Home (height 0 to auto over 200ms) while the ring's last 7% closes (`--t-ring`). That's all: no confetti, no modal, no sound.

**Reduced motion**: no transforms and no ring sweep. Segment, week, ring and HUD appear in their final state with a 120ms opacity fade. Skeletons are always static, with no shimmer in either mode.

### CSS variables (paste-ready)

```css
/* Kora design tokens. Source of truth: DESIGN.md. */
:root {
  color-scheme: light;
  --paper: #FFFFFF;
  --paper-2: #FAFAFA;      /* sidebar, hover */
  --ink: #171717;
  --graphite: #5E5E5E;     /* secondary text */
  --pencil: #6B6B6B;       /* tertiary text, meta */
  --rule: #E8E8E8;         /* hairlines, empty segments */
  --rule-strong: #8A8A8A;  /* checkbox and input borders (3:1) */
  --accent: #C4460F;       /* the one accent */
  --accent-hover: #A83B0B;
  --on-accent: #FFFFFF;
  --accent-wash: #FFF4EE;  /* current Step row, unlock band */
  --alarm: #B42318;
  --alarm-wash: #FEF3F2;
  --hud: #171717;
  --on-hud: #FFFFFF;
  --hud-accent: #FF8F5E;

  --font-ui: "Switzer", "Helvetica Neue", Arial, sans-serif;
  --font-num: "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, monospace;
  --fs-12: 12px; --lh-12: 16px;
  --fs-13: 13px; --lh-13: 18px;
  --fs-15: 15px; --lh-15: 22px;
  --fs-18: 19px; --lh-18: 26px;
  --fs-22: 24px; --lh-22: 30px;
  --fs-28: 30px; --lh-28: 36px;

  --s-1: 4px; --s-2: 8px; --s-3: 12px; --s-4: 16px; --s-5: 20px; --s-6: 24px; --s-8: 32px; --s-10: 40px; --s-12: 48px; --s-16: 64px;
  --radius: 6px;
  --hud-shadow: 0 8px 24px -6px rgb(0 0 0 / 0.28);
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --t-press: 120ms; --t-ui: 200ms; --t-fill: 360ms; --t-ring: 700ms;
  --hit: 44px; --sidebar: 220px; --column: 640px; --ledger: 240px; --tabbar: 60px;
}
[data-theme="dark"] {
  color-scheme: dark;
  --paper: #0A0A0A;
  --paper-2: #121212;
  --ink: #EDEDED;
  --graphite: #A0A0A0;
  --pencil: #8F8F8F;
  --rule: #262626;
  --rule-strong: #737373;
  --accent: #E8825A;
  --accent-hover: #F0956E;
  --on-accent: #0A0A0A;
  --accent-wash: #24130B;
  --alarm: #F97066;
  --alarm-wash: #2A1210;
  --hud: #EDEDED;
  --on-hud: #0A0A0A;
  --hud-accent: #A83B0B;
  --hud-shadow: 0 8px 24px -6px rgb(0 0 0 / 0.7);
}
```

Dark mode follows `prefers-color-scheme` by default. Set `data-theme` on `<html>` only if a toggle is ever added. The MVP has no toggle, because settings are out of scope.

### Tailwind theme (v4)

```css
@import "tailwindcss";
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

@theme inline {
  --color-paper: var(--paper);
  --color-paper-2: var(--paper-2);
  --color-ink: var(--ink);
  --color-graphite: var(--graphite);
  --color-pencil: var(--pencil);
  --color-rule: var(--rule);
  --color-rule-strong: var(--rule-strong);
  --color-accent: var(--accent);
  --color-accent-hover: var(--accent-hover);
  --color-on-accent: var(--on-accent);
  --color-accent-wash: var(--accent-wash);
  --color-alarm: var(--alarm);
  --color-alarm-wash: var(--alarm-wash);
  --color-hud: var(--hud);
  --color-on-hud: var(--on-hud);
  --color-hud-accent: var(--hud-accent);

  --font-sans: var(--font-ui);
  --font-mono: var(--font-num);
  --text-xs: 12px;   --text-xs--line-height: 16px;
  --text-sm: 13px;   --text-sm--line-height: 18px;
  --text-base: 15px; --text-base--line-height: 22px;
  --text-lg: 19px;   --text-lg--line-height: 26px;
  --text-xl: 24px;   --text-xl--line-height: 30px;
  --text-2xl: 30px;  --text-2xl--line-height: 36px;

  --spacing: 4px;
  --radius-md: 6px;
  --shadow-hud: var(--hud-shadow);
  --ease-out: var(--ease-out);
  --breakpoint-md: 768px;
  --breakpoint-wide: 1120px;
}
```

These read as `bg-paper`, `text-graphite`, `border-rule`, `bg-burp text-on-burp` and `font-mono tabular-nums`. Don't add Tailwind's default `shadow-*` or `rounded-xl` to surfaces.

## Components

The reference implementation is `design/mockups/src/ui.css`. Focus is always `outline: 2px solid var(--burp); outline-offset: 2px`, shown with `:focus-visible` only. Selection, the caret and scrollbars are themed from the palette.

**Button.** Variants: `go` (burp fill, the one primary action per view: Mark complete), `line` (1px rule-strong outline: See Badges, Reload), `text` (graphite, underlined on hover: Try again, Undo). Height is 44px on mobile (full width for the main action) and 36px from 768px. States: hover (darker fill or paper-2), focus-visible outline, disabled (45% opacity, `not-allowed`), busy (the label stays, `aria-busy`, no spinner under 300ms). Labels name the action. There are no arrow glyphs.

**Input / select.** 44px high, 16px text, 1px `rule-strong`, radius 6. Focus uses the burp outline. Errors show alarm text under the field, linked by `aria-describedby`. The MVP has no forms; this is here only for consistency.

**List row (Step).** A grid of `44px | 28px | 1fr | auto`: checkbox, mono Step number, title with an optional 13px meta line, then mono XP right-aligned. Rows are divided by a 1px rule. States:
- `todo`: empty box.
- `cur`: burp-wash row (radius 6, bleeding 12px past the column), burp box border, burp number and XP, "Next Step, 1 Resource" meta, and Resources open inline.
- `done`: burp box, title in graphite at 400 weight, and "Done 19 Nov" in mono.
- `just`: the done style with `+50 XP` in burp. It stays above the Next Step until the page is left.
- `error`: the box reverts and an alarm strip sits under the row (see States).
The checkbox is `role="checkbox"` with `aria-checked` and the label `Tick off “<Step>”` or `Untick “<Step>”`. Unticking doesn't ask for confirmation; the HUD offers Undo instead.

**Resource line.** 44px minimum height between hairlines. The title is 15/500 and the domain is 13 pencil underneath, with a 14px arrow-out icon on the right. It always opens a new tab (`target="_blank" rel="noopener"`, plus the screen-reader text "(opens in a new tab)"). A Step with none shows "No Resources for this Step." in pencil.

**Segmented progress (Phase).** One segment per Step with a 3px gap and 8px height (4px and 2px gap in collapsed Phases). Segments are `rule` or `burp`. The count (`8/28`, mono) always sits beside it. `role="progressbar"` with `aria-valuenow` and `aria-valuemax` set to the Step count. The overall Roadmap uses a plain 4px bar instead, because 48 segments would be noise.

**Week strip (Streak).** 12 squares from oldest to this week, 3px gap, radius 2. A filled square is a week with a Completion. This week is outlined in burp until it counts, then fills. The legend underneath reads "12 weeks ago" and "This week". It has `role="img"` with a sentence label ("Last 12 weeks; 4 in a row, this week not yet"). A note below says when the week closes (Sunday 23:59, Lisbon time).

**Ledger (desktop totals).** A 240px key/value list from 1120px: XP, Streak, Longest Streak, Roadmap `8/48`, Badges `1/8`. Each pair is split by a hairline, with the value right-aligned. The week strip sits underneath. Below 1120px the same facts appear in the column as a Streak section and a Roadmap section, and XP moves into the top bar. There's never a two-up big-number row.

**Badge ring.** A 40px SVG ring with a 3px stroke and a numeral (Phase Badges) or line glyph (milestones) inside.
- `earned`: closed burp ring with a burp glyph.
- `locked`: rule ring plus a burp arc at real progress (8/28 draws 29%), with the glyph in graphite.
The 64px version is used in the unlock band. In the list, each row has the name (600), the unlock rule ("Unlocks when you complete…"), and on the right either the mono progress or date, or "Phase 2".

**HUD.** A one-line inverted pill, bottom centre: check icon, "Step 7 done", `+50 XP` in hud-accent, "Streak 5 weeks" if the Streak changed, and an **Undo** button (44px). It's `role="status"` inside an `aria-live="polite"` region, shows one at a time, and is the only shadowed element.

**Badge-unlock band.** Inline at the top of Home, not a modal: burp-wash, a 64px ring, the title "Badge earned: <name>", one sentence, and one `line` button (See Badges). It's full-bleed on mobile and radius 6 inside the column on desktop. It's dismissed when the Learner leaves Home or ticks another Step, and it's announced politely.

**Navigation.** Three destinations: Home, Roadmap, Badges.
- Mobile (under 768px): a 52px top bar with the wordmark and mono XP, and a 60px bottom tab bar (icon plus 12px label, burp icon when active, `aria-current="page"`, safe-area inset).
- Desktop: a 220px paper-2 sidebar with the wordmark and text items (34px). The active item has an ink label and burp icon, and Roadmap and Badges carry mono counts (`8/48`, `1/8`).

**Phase section (Roadmap).** A 1px ink rule on top, then the mono Phase number with the Phase name (19/600), the mono count on the right, months and XP total underneath, and the segmented bar. The current Phase is open. Later Phases are collapsed, with a "Show 9 Steps" disclosure (`aria-expanded`, 44px).

**States** (`06-states-*.png`):
- Loading: static skeleton bars in the shapes of the real layout (title, sub-line, segments, rows). They appear only after 300ms, with `aria-busy` and the screen-reader text "Loading your Roadmap". No shimmer.
- Empty Home: "Start with Step 1: Apprentice labs: SQL injection", one line on what the first Completion earns, and its Resource as the `go` button.
- Empty Badges: "No Badges yet". The locked list still renders.
- Load error: "Couldn’t load your Roadmap", "Your Completions are saved", and a Reload button.
- Tick error: the row reverts, then an alarm strip reads "**Completion not saved.** The Step is unticked again." with Try again.
- No Resources: one pencil line.

## Layout and breakpoints

| Range | Layout |
|---|---|
| under 768px | One column, 16px gutters, top bar plus bottom tabs, 40px clear above the tabs. Main actions are full width |
| 768px and up | 220px sidebar plus a column of at most 640px, 32px padding. The Streak and Roadmap sections stay in the column |
| 1120px and up | Column (640) plus a 240px sticky ledger, 48px gap. The Streak and Roadmap sections move into the ledger |

Everything is left-aligned. Numbers are right-aligned in mono columns. The Roadmap column is the same 640px, so long Step titles wrap rather than stretch.

## Accessibility

Contrast, measured with WCAG 2.x relative luminance:

| Pair | Light | Dark | Needed |
|---|---|---|---|
| ink on paper | 17.93 | 16.91 | 4.5 |
| ink on paper-2 (sidebar) | 17.18 | 16.00 | 4.5 |
| graphite on paper | 6.48 | 7.57 | 4.5 |
| pencil on paper / paper-2 | 5.33 / 5.11 | 6.12 / 5.79 | 4.5 |
| graphite on burp-wash | 6.00 | 6.85 | 4.5 |
| burp text on paper | 4.96 | 7.33 | 4.5 |
| burp text on burp-wash | 4.59 | 6.63 | 4.5 |
| on-burp on burp (button) | 4.96 | 7.33 | 4.5 |
| on-hud on hud | 17.93 | 16.91 | 4.5 |
| hud-accent on hud | 7.98 | 5.44 | 4.5 |
| alarm on alarm-wash | 6.05 | 6.32 | 4.5 |
| filled segment vs empty segment | 4.05 | 5.60 | 3 (non-text) |
| rule-strong (checkbox) on paper | 3.45 | 4.18 | 3 (non-text) |
| focus outline on paper | 4.96 | 7.33 | 3 (non-text) |

Progress is never shown by colour alone: every segment bar and week strip has a mono count or a sentence next to it.

- Hit targets are at least 44×44 for checkboxes, tabs, Resource lines, Phase disclosures, mobile buttons and HUD Undo. Desktop buttons are 36px high inside rows of 44px or more.
- No text is under 12px, including the tab labels.
- Live regions: the HUD and unlock band are `polite`. Focus doesn't move on a Completion; it stays on the ticked box.
- `prefers-reduced-motion` is honoured as described in Motion. There are no infinite animations anywhere.
- Headings run page title (h1), then Next Step, sections and Phases (h2). The ledger is an `aside` labelled "Totals".

## Screens

| # | Screen | Mockups | PRD flow / stories |
|---|---|---|---|
| 01 | Home | `01-home-{mobile,desktop}.png`, `01-home-dark-{mobile,desktop}.png` | "Open the app, see the current Phase and the next Step, open its Resource". Stories 3, 4, 5, 10–13, 15 |
| 02 | Roadmap | `02-roadmap-{mobile,desktop}.png` | Ordered Phases and Steps with Resources, done, current and upcoming. Stories 1, 2, 4–8, 11, 12 |
| 03 | Step complete | `03-step-complete-{mobile,desktop}.png` | "Tick it off, see XP, progress, streak". Stories 6, 7, 9, 13, 14 |
| 04 | Badge unlocked | `04-badge-unlocked-{mobile,desktop}.png` | "...and any new badge" (the last Phase 1 Step ticked). Stories 17, 19 |
| 05 | Badges | `05-badges-{mobile,desktop}.png` | Earned and locked, with the unlock rule and progress. Stories 16–18, 20, 21 |
| 06 | States | `06-states-{mobile,desktop}.png` | Loading, empty and error for the screens above |

Mockup data is the real plan from the security path Page, split into 48 Steps: 28 in Phase 1, 9 in Phase 2, 8 in Phase 3 and 3 in Phase 4. Phase 1 has 14 Apprentice lab Steps (one per Web Security Academy topic: SQL injection, Authentication, Path traversal, OS command injection, Business logic vulnerabilities, Information disclosure, Access control, File upload vulnerabilities, SSRF, XXE injection, XSS, CSRF, Clickjacking, CORS), then 9 Practitioner lab Steps and 5 other Steps. Phase XP totals are 1,400, 900, 600 and 350, so 3,250 in all. The mockups show 8 Steps done, 400 XP and a 4-week Streak. Past dates and the Streak in screen 04 are illustrative. XP values follow the agreed seed scale, and Guilherme sets the real ones in the Roadmap file.

Not designed, on purpose (PRD non-goals): leaderboards, sharing, settings, a Roadmap editor, reminders, notes and time logging.

## Banned patterns

Don't use these unless a brief explicitly asks for one. They read as default AI UI.

- Inter as the only or default font
- Purple-to-blue gradients
- Gradient text on headlines
- Cards nested inside cards
- The same radius and soft shadow on every surface
- A small all-caps label above a heading (kicker or eyebrow)
- A rounded icon tile above a heading (this includes initials tiles for Resources and numerals in rounded squares for Badges)
- A big-number stats row as the default hero (XP / Streak side by side)
- A "→" tacked onto buttons or links
- Glassmorphism
- The landing-page formula of hero, three cards and a call-to-action
- For this product specifically: yellow callout banners, centred celebration modals with icon, title, chips and two stacked buttons, uniform pill chips, meta strings joined with middle dots, and looping shimmer

### Intentional exceptions (this product)

- **Monospace for numbers** (JetBrains Mono for XP, counts, Step numbers, dates). It's measurement data, never labels or prose.
- **Tabular numbers** on every count.
- **The Linear/Vercel near-neutral palette with a near-black dark page** (`#0A0A0A`). It's Guilherme's chosen look, and it overrides frontend-design's near-black warning. The dark accent is desaturated so the result isn't the "near-black plus acid accent" default.
- **Hairline rules as the main structure**. They're intentional by brief, offset by a sans face, rounded controls and no newspaper columns.
- **One tinted band** (the Badge unlock) and **one shadow** (the HUD). Both mark the only two moments that should stand out.

`npx impeccable detect` passes on every mockup with no ignores, so none are recorded.

## References

The Linear/Vercel look is intentional. References were used for one idea each. No screen copies a whole layout.

| Screen | Reference | Borrowed | Not borrowed |
|---|---|---|---|
| Home | Things, https://culturedcode.com/things/ | A calm single list, items that stay in place when checked, generous line spacing | Its blue, its app icons, its heading-with-icon pattern |
| Home | Linear, https://linear.app/ and https://linear.app/now/how-we-redesigned-the-linear-ui | Row density, a quiet sidebar with counts, a properties ledger on the right | The dark marketing surfaces and gradient hero |
| Roadmap | Exercism Python track, https://exercism.org/tracks/python | An ordered track with discrete progress (one segment per Step) | Its purple, illustrated exercise icons, and cards with chevrons |
| Roadmap | Linear project view (same Linear links) | Section header with count on the right, collapsed groups | Status icons and the issue-ID column |
| Step complete | Apple Close Your Rings, https://www.apple.com/watch/close-your-rings/ | Progress that closes towards a goal, used for the Phase segments and Badge rings | Three neon rings, black stage, fitness colours |
| Step complete | Raycast, https://www.raycast.com/ | A compact one-line HUD confirmation with a single action | Its gradients and glow |
| Step complete | Duolingo streak research, https://blog.duolingo.com/how-duolingo-streak-builds-habit/ | The streak logic: a visible run, a clear cut-off, one session is enough | The flame mascot, yellow and cartoon checkmarks |
| Badges | GitHub contributions, https://docs.github.com/en/account-and-profile/concepts/contributions-on-your-profile | Square-per-period history, used for the 12-week Streak strip | The green scale and a year-long grid |
| Badges | Vercel Geist, https://vercel.com/geist/colors and https://vercel.com/font | A neutral gray ramp discipline and tabular mono numerals | Geist itself (v1 used it everywhere) |

The reference screenshots are kept off-repo.

## Resolved with PO

Answered on PR #2, 30 Nov 2026:

1. **XP per Step** is set per Step in the Roadmap file, by hand. The seed scale is 25 for a small action, 50 for a lab topic, 100 for a big deliverable, and 250 for BSCP and CWES.
2. **Badge names** stay as in the mockups: First Step, Learned the attacks, Proved it, Got the title, Kept going, BSCP passed, First report and First write-up.
3. **Phase 4** counts toward overall progress and has a Badge. If it isn't needed, it's deleted from the Roadmap file.
4. **Unticking** silently revokes a Badge whose condition no longer holds. Undo is the safety net, and there's no confirm dialog.
5. **Apprentice labs** are split by topic: one Step per Web Security Academy topic, each one or two sessions.
