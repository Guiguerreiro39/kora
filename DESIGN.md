# Security Path design system

Design for the MVP in `docs/prd.md`. Vocabulary follows `GLOSSARY.md`: Roadmap, Phase, Step, Resource, Completion, XP, Badge, Streak. Mockups live in `design/mockups/` (HTML source in `design/mockups/src/`, PNGs next to it). The tokens below match `design/mockups/src/tokens.css` exactly.

## Principles

1. **Next Step first.** Every screen answers "what do I do now?" in one glance. The current Phase and next Step sit above everything else, and the Resource links are one tap away.
2. **Calm, then a small win.** The UI stays neutral and quiet. Accent color marks progress and the next action. Green appears only for something just earned. Celebrations are short and never block the next Step.
3. **Phone in one hand.** Mobile-first, 44px targets, primary actions in thumb reach, no hover-only information.

## Tokens

### Color

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FAFAFA` | `#09090B` | Page background |
| `--surface` | `#FFFFFF` | `#111113` | Cards, sheets, nav bars |
| `--surface-2` | `#F4F4F5` | `#18181B` | Hover, selected nav, skeletons, locked Badge glyph |
| `--border` | `#E4E4E7` | `#27272A` | 1px card borders, dividers |
| `--border-strong` | `#D4D4D8` | `#3F3F46` | Secondary button border, dashed locked glyph |
| `--control-border` | `#8A8A93` | `#71717A` | Checkbox and input borders (meets 3:1) |
| `--text` | `#18181B` | `#FAFAFA` | Primary text |
| `--text-muted` | `#52525B` | `#A1A1AA` | Secondary text, completed Step titles |
| `--text-subtle` | `#6B6B74` | `#8E8E98` | Meta, captions, XP tags |
| `--accent` | `#4F46E5` | `#818CF8` | Primary button, progress fill, checked box, focus ring |
| `--accent-hover` | `#4338CA` | `#A5B4FC` | Primary button hover |
| `--accent-fg` | `#FFFFFF` | `#09090B` | Text on accent |
| `--accent-subtle` | `#EEF2FF` | `#1E1B4B` | Next Step row, earned Badge glyph |
| `--accent-subtle-fg` | `#4338CA` | `#A5B4FC` | Text on accent-subtle |
| `--success` | `#15803D` | `#4ADE80` | XP just gained, Streak kept, gain segment of a bar |
| `--success-subtle` | `#F0FDF4` | `#052E16` | Just-completed strip |
| `--danger` | `#B91C1C` | `#F87171` | Errors |
| `--danger-subtle` | `#FEF2F2` | `#2A1215` | Error background |
| `--warning` | `#A16207` | `#FACC15` | Streak icon, Streak at risk |
| `--warning-subtle` | `#FEFCE8` | `#2A2208` | Streak-at-risk chip |
| `--track` | `#E4E4E7` | `#27272A` | Progress bar track |
| `--overlay` | `rgb(9 9 11 / .40)` | `rgb(0 0 0 / .60)` | Modal scrim |

One accent (indigo). Success green is reserved for "just earned". Warning amber is used only for the Streak.

### Type

Font: **Geist** (fallback Inter, then system UI). Numbers use `font-variant-numeric: tabular-nums`. Mono (Geist Mono) appears only in the Resource site initials.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `xs` | 12 / 16 | 500 | Eyebrows (uppercase, +0.06em), XP tags, captions |
| `sm` | 13 / 18 | 400–600 | Meta, buttons, chips, card titles |
| `base` | 15 / 22 | 400–500 | Body, Step titles |
| `lg` | 17 / 24 | 600 | Badge glyph numerals |
| `xl` | 20 / 28 | 600, -0.01em | Mobile page title, Next Step title |
| `2xl` | 24 / 32 | 600, -0.02em | Desktop page title, stat values, Badge-unlocked title |
| `3xl` | 32 / 40 | 600 | Reserved for display numbers |

Inputs use 16px so iOS doesn't zoom.

### Spacing, radius, shadow

- Spacing (4px base): `1`=4, `2`=8, `3`=12, `4`=16, `5`=20, `6`=24, `8`=32, `10`=40, `12`=48, `16`=64. Mobile page padding is 16 and card padding 16. Desktop page padding is 32 and card padding 20. The gap between cards is 16 on mobile and 20 on desktop.
- Radius: `sm` 4 (checkbox, skeleton), `md` 6 (buttons, inputs, Resource rows), `lg` 8 (cards, Badge glyph), `xl` 12 (sheet, dialog), `full` (chips, bars).
- Shadow (light): `sm` `0 1px 2px rgb(0 0 0/.04)` on cards. `md` `0 1px 2px rgb(0 0 0/.04), 0 4px 12px -2px rgb(0 0 0/.08)` on popovers. `lg` `0 16px 40px -8px rgb(0 0 0/.18), 0 2px 6px rgb(0 0 0/.06)` on the dialog and toast. In dark mode, borders do the work and shadows go darker (`.4`, `.5`, `.7`).

### Motion

| Token | Value |
|---|---|
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` |
| `--dur-fast` | 120ms (hover, press, checkbox fill) |
| `--dur-base` | 200ms (toast in/out, sheet fade) |
| `--dur-slow` | 400ms (progress bar growth) |
| `--dur-celebrate` | 600ms (XP float, Badge reveal) |

**Step Completion sequence** (≈ 900ms total, never blocks input):
1. 0ms: the checkbox fills with accent and the check draws in (`dur-fast`, `ease-out`).
2. 80ms: a `+50 XP` label in success green rises 8px and fades out (`dur-celebrate`). The XP counter counts up over 400ms.
3. 120ms: the Phase bar and Roadmap bar grow (`dur-slow`, `ease-out`). The new segment is green for 1.2s, then turns accent.
4. 200ms: the just-completed strip and toast enter (opacity 0→1, translateY 8→0, `dur-base`). The toast stays 6s and carries **Undo** (PRD story 7).
5. If it's the first Completion of the week, the Streak chip shows "This week counted" and the number ticks up.

**Badge unlock** runs after step 3, only when a Badge triggers. The scrim fades in (`dur-base`). The sheet slides up on mobile, and the dialog scales 0.96→1 on desktop (`dur-celebrate`, `ease-out`). The Badge glyph halo (6px accent ring at 8% alpha) pulses once from 0 to 1 opacity. No confetti, no sound, no looping animation.

**Reduced motion** (`prefers-reduced-motion: reduce`): no translate, scale, count-up or pulse. Bars and counters jump to their final values. Toast, strip and dialog cross-fade over 150ms. Skeleton shimmer stops and stays as flat blocks.

### CSS variables (paste-ready)

```css
:root {
  color-scheme: light;
  --bg: #FAFAFA; --surface: #FFFFFF; --surface-2: #F4F4F5;
  --border: #E4E4E7; --border-strong: #D4D4D8; --control-border: #8A8A93;
  --text: #18181B; --text-muted: #52525B; --text-subtle: #6B6B74;
  --accent: #4F46E5; --accent-hover: #4338CA; --accent-fg: #FFFFFF;
  --accent-subtle: #EEF2FF; --accent-subtle-fg: #4338CA;
  --success: #15803D; --success-subtle: #F0FDF4;
  --danger: #B91C1C; --danger-subtle: #FEF2F2;
  --warning: #A16207; --warning-subtle: #FEFCE8;
  --track: #E4E4E7; --overlay: rgb(9 9 11 / 0.40);
  --focus-ring: 0 0 0 2px var(--bg), 0 0 0 4px var(--accent);

  --font-sans: "Geist", "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-mono: "Geist Mono", ui-monospace, "SFMono-Regular", Menlo, monospace;
  --text-xs: 12px; --lh-xs: 16px; --text-sm: 13px; --lh-sm: 18px;
  --text-base: 15px; --lh-base: 22px; --text-lg: 17px; --lh-lg: 24px;
  --text-xl: 20px; --lh-xl: 28px; --text-2xl: 24px; --lh-2xl: 32px; --text-3xl: 32px; --lh-3xl: 40px;

  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 20px;
  --space-6: 24px; --space-8: 32px; --space-10: 40px; --space-12: 48px; --space-16: 64px;
  --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 12px; --radius-full: 9999px;

  --shadow-sm: 0 1px 2px rgb(0 0 0 / 0.04);
  --shadow-md: 0 1px 2px rgb(0 0 0 / 0.04), 0 4px 12px -2px rgb(0 0 0 / 0.08);
  --shadow-lg: 0 16px 40px -8px rgb(0 0 0 / 0.18), 0 2px 6px rgb(0 0 0 / 0.06);

  --ease-out: cubic-bezier(0.16, 1, 0.3, 1); --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --dur-fast: 120ms; --dur-base: 200ms; --dur-slow: 400ms; --dur-celebrate: 600ms;

  --sidebar-w: 240px; --bottomnav-h: 64px; --content-max: 1040px; --hit: 44px;
}
[data-theme="dark"] {
  color-scheme: dark;
  --bg: #09090B; --surface: #111113; --surface-2: #18181B;
  --border: #27272A; --border-strong: #3F3F46; --control-border: #71717A;
  --text: #FAFAFA; --text-muted: #A1A1AA; --text-subtle: #8E8E98;
  --accent: #818CF8; --accent-hover: #A5B4FC; --accent-fg: #09090B;
  --accent-subtle: #1E1B4B; --accent-subtle-fg: #A5B4FC;
  --success: #4ADE80; --success-subtle: #052E16;
  --danger: #F87171; --danger-subtle: #2A1215;
  --warning: #FACC15; --warning-subtle: #2A2208;
  --track: #27272A; --overlay: rgb(0 0 0 / 0.60);
  --shadow-sm: 0 1px 2px rgb(0 0 0 / 0.4);
  --shadow-md: 0 4px 12px -2px rgb(0 0 0 / 0.5);
  --shadow-lg: 0 16px 40px -8px rgb(0 0 0 / 0.7);
}
```

Dark mode follows `prefers-color-scheme` by default. Set `data-theme` on `<html>` only if a toggle is ever added. A toggle isn't in the MVP, because settings are out of scope.

### Tailwind theme (v4, `@theme inline` over the variables above)

```css
@import "tailwindcss";
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

@theme inline {
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-surface-2: var(--surface-2);
  --color-border: var(--border);
  --color-border-strong: var(--border-strong);
  --color-control-border: var(--control-border);
  --color-fg: var(--text);
  --color-fg-muted: var(--text-muted);
  --color-fg-subtle: var(--text-subtle);
  --color-accent: var(--accent);
  --color-accent-hover: var(--accent-hover);
  --color-accent-fg: var(--accent-fg);
  --color-accent-subtle: var(--accent-subtle);
  --color-accent-subtle-fg: var(--accent-subtle-fg);
  --color-success: var(--success);
  --color-success-subtle: var(--success-subtle);
  --color-danger: var(--danger);
  --color-danger-subtle: var(--danger-subtle);
  --color-warning: var(--warning);
  --color-warning-subtle: var(--warning-subtle);
  --color-track: var(--track);

  --font-sans: var(--font-sans);
  --font-mono: var(--font-mono);
  --text-xs: 12px;   --text-xs--line-height: 16px;
  --text-sm: 13px;   --text-sm--line-height: 18px;
  --text-base: 15px; --text-base--line-height: 22px;
  --text-lg: 17px;   --text-lg--line-height: 24px;
  --text-xl: 20px;   --text-xl--line-height: 28px;
  --text-2xl: 24px;  --text-2xl--line-height: 32px;
  --text-3xl: 32px;  --text-3xl--line-height: 40px;

  --spacing: 4px;
  --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 12px;
  --shadow-sm: var(--shadow-sm); --shadow-md: var(--shadow-md); --shadow-lg: var(--shadow-lg);
  --ease-out: var(--ease-out); --ease-in-out: var(--ease-in-out);
  --breakpoint-md: 768px; --breakpoint-lg: 1024px; --breakpoint-xl: 1200px;
}
```

With `--spacing: 4px`, `p-4` = 16px, `gap-5` = 20px, and so on, which matches the spacing scale. Colors read as `bg-surface`, `text-fg-muted`, `border-border`, `bg-accent`.

## Components

Reference implementation: `design/mockups/src/ui.css`. Every interactive element has a `:focus-visible` ring (`--focus-ring`: 2px bg gap plus 2px accent).

**Button.** Variants: `primary` (accent), `secondary` (surface with border-strong), `ghost` (transparent, muted text), `icon` (44×44, needs `aria-label`). Sizes: `md` 36px high, used on desktop only inside dense rows. `lg` 44px high, the default on mobile and for the main action. States: hover (accent-hover or surface-2), focus-visible ring, pressed (no transform), disabled (50% opacity, `not-allowed`), loading (label stays, a 14px spinner replaces the icon, `aria-busy`). One primary button per view.

**Input / Select.** 40px high (44px on touch via padding), 16px text, 1px `control-border`, radius md. Focus: accent border plus a 3px accent ring at 25% alpha. Error: danger border with a message below in `sm` danger, linked by `aria-describedby`. Disabled: surface-2 fill. The MVP has no forms (no settings or editor), so these exist only for consistency. Don't add forms to fill them.

**Card.** Surface, 1px border, radius lg, shadow sm, padding 16/20. Header: an `sm` 600 title on the left, optional `sm` muted link on the right (44px hit area). There are no nested cards. Inside a card, use dividers.

**List (Step list).** A `ul` of Step rows divided by 1px borders. No tables in the MVP. If history ever needs one, use the same row style with `sm` text and tabular numbers.

**Step row with checkbox.** 44×44 hit target wrapping a 20px box (radius sm, 1.5px `control-border`). Then the title (`base` 500), meta (`sm` subtle: "Completed 19 Nov" or "Next Step", plus the Resource count), and an XP tag on the right. States:
- `todo`: empty box.
- `current`: accent-subtle row background, accent box border, a "Next Step" tag, Resources expanded.
- `done`: accent box with a white check and a muted title. Tapping it again unticks (story 7) with no confirmation, and the toast offers Undo for both directions.
- `saving`: the box keeps its new state, with the label in `aria-busy`.
- `error`: the box reverts and an inline danger alert sits under the row with Retry.
Uses `role="checkbox"` and `aria-checked`. Label: `Tick off “<Step>”` or `Untick “<Step>”`.

**Resource row.** 44px minimum height, 1px border, radius md. Site initials in a 24px mono tile, then the title (`sm` 500) and domain (`xs` subtle), then an external-link icon. It always opens in a new tab (`target="_blank" rel="noopener"`) with a screen-reader hint "(opens in a new tab)" (story 5). A Step with no Resources shows "No Resources for this Step." in `sm` subtle.

**Progress bar.** Track `--track`, fill `--accent`, fully rounded. Heights: `sm` 4 (Phase rows, Badge tiles), `md` 6 (overall), `lg` 8 (current Phase on Home). Always paired with a text label ("6 of 15 Steps · 40%") and `role="progressbar"` with `aria-valuenow`. Gain variant: the segment just added shows in `--success` for 1.2s. Progress counts Steps, not XP (see open questions).

**XP chip / Streak chip.** 28px pill, 1px border, `sm` 500 tabular. XP: bolt icon in accent with "350 XP". Streak: flame icon in warning with "4 wk" (mobile top bar) or "4 weeks". Status variants: `success` ("This week counted"), `warning` ("No Completion this week yet"), `accent` (earned date on a Badge). The chips are display-only, not buttons.

**Stat.** A card with an `sm` muted label and icon, a `2xl` 600 tabular value, and an `xs` subtle note ("Longest 4 weeks"). XP and Streak sit side by side.

**Badge tile.** A card with a 48px glyph (radius lg), name (`base` 600), description, and footer.
- `earned`: accent-subtle glyph, border tinted 35% accent, a chip reading "Earned 2 Nov 2026".
- `locked`: surface-2 glyph with a dashed border-strong outline, a lock dot at the bottom right, and a description starting "Unlock:" followed by the exact rule. Phase Badges show "6 of 15 Steps" with a bar. Milestone Badges name the Step that unlocks them.
Phase Badges use the Phase number as the glyph. Milestone Badges use an icon. Locked tiles keep full-contrast text, because the rule has to stay readable. Grid: 2 columns on mobile, 3 at 768px, 4 at 1200px.

**Toast.** Inverted (bg `--text`, fg `--bg`), radius lg, shadow lg, max width 420. It sits above the bottom nav on mobile and bottom-right on desktop. The content is the XP gained, a title, a one-line summary and an action (Undo, 44px). `role="status"` inside an `aria-live="polite"` region. It shows 6s and pauses on hover or focus. Show one at a time; a new one replaces the old.

**Modal / Sheet.** Mobile: a bottom sheet with a grabber, top radius xl, actions stacked full width with the primary on top. Desktop (768px and up): a centered 420px dialog, radius xl, actions side by side. `role="dialog"`, `aria-modal`, labelled by its title. Focus goes to the primary action and returns to the ticked checkbox on close. Esc, the scrim and the × close it. Used only for the Badge unlock.

**Navigation.** Three destinations: Home, Roadmap, Badges.
- Mobile (under 768px): a sticky 56px top bar (brand plus XP and Streak chips, blurred `bg` at 88%) and a fixed 64px bottom nav. The active tab gets an accent icon and `text` label, inactive tabs use `text-subtle`. Respects `safe-area-inset-bottom`.
- Desktop (768px and up): a 240px sidebar with the brand, nav items (36px, the active one on surface-2), and a footer card with XP, Streak, longest Streak and the Roadmap bar.
Both use `aria-current="page"`.

**Segmented control.** Badge filter (All, Earned, Locked). 32px buttons in a surface-2 track. The active button gets surface and shadow sm, with `aria-pressed`.

**Empty / loading / error** (see `06-states-*.png`):
- Loading: skeleton blocks in surface-2 that keep the real layout's shapes, a 1.4s shimmer (off under reduced motion), `aria-busy="true"` and the screen-reader text "Loading your Roadmap". Skeletons only appear after 300ms, to avoid a flash.
- Empty Home (no Completions): "Start with Step 1" plus the first Step's Resource as the primary button and a note that the first Completion earns the First Step Badge.
- Empty Badges: "No Badges yet". The locked tiles still render below.
- Empty Step Resources: a one-line note.
- Error, load failed: a danger icon, "Couldn’t load your Roadmap", "Your Completions are safe", and a Try again button.
- Error, tick failed: the optimistic tick reverts, an inline alert reads "Completion not saved", and a Retry button follows. No toast.

## Layout and breakpoints

| Name | Min width | Layout |
|---|---|---|
| base | 0 | One column, 16px gutters, top bar plus bottom nav, content padded 64px above the nav |
| `md` | 768px | Sidebar (240px) plus content, 32px padding, content max 1040px |
| `lg` | 1024px | Home splits into a main column and a 320px side column (stats, Streak, Roadmap, latest Badge) |
| `xl` | 1200px | Badge grid goes to 4 columns |

The Roadmap list caps at 800px wide, so rows stay readable. Mockups are captured at 390×844 (mobile) and 1440×900 (desktop).

## Accessibility

Contrast, measured with WCAG 2.x relative luminance:

| Pair | Light | Dark | Needed |
|---|---|---|---|
| text on bg / surface | 16.97 / 17.72 | 19.06 / 18.07 | 4.5 |
| text-muted on surface / surface-2 | 7.73 / 7.03 | 7.36 / 6.91 | 4.5 |
| text-subtle on bg / surface / surface-2 | 5.05 / 5.28 / 4.80 | 6.13 / 5.81 / 5.46 | 4.5 |
| accent-fg on accent (primary button) | 6.29 | 6.67 | 4.5 |
| accent text on surface | 6.29 | 6.32 | 4.5 |
| accent-subtle-fg on accent-subtle | 7.07 | 8.02 | 4.5 |
| success on surface / success-subtle | 5.02 / 4.79 | 10.82 / 8.55 | 4.5 |
| warning on warning-subtle | 4.76 | 10.30 | 4.5 |
| danger on surface / danger-subtle | 6.47 / 5.91 | 6.82 / 6.35 | 4.5 |
| toast text / secondary text (72%) | 16.97 / 9.24 | 19.06 / 8.21 | 4.5 |
| progress fill on track | 4.96 | 4.99 | 3 (non-text) |
| control-border (checkbox, input) on surface | 3.42 | 3.90 | 3 (non-text) |
| focus ring (accent) on bg | 6.02 | 6.67 | 3 (non-text) |

Rules:
- Hit targets are at least 44×44 for checkboxes, bottom nav, icon buttons, Resource rows, `lg` buttons and the toast action. Desktop `md` buttons are 36px high but at least 44px wide, inside a 44px row.
- Focus: `:focus-visible` only, with a 2px accent ring offset by 2px. Never remove outlines without this replacement.
- State is never shown by color alone. Done Steps have a check, locked Badges have a lock and the word "Unlock:", and the Streak at risk has text.
- Live regions: the toast is `polite`, and the Badge dialog moves focus. XP changes are announced once ("Step complete. +50 XP. 400 XP total.").
- Reduced motion is honored as described in Motion.
- Resource links name the destination and say they open in a new tab.
- The Phase disclosure on the Roadmap uses a button with `aria-expanded`. Headings follow page title, then section (Phase name, card titles).

## Screens

| # | Screen | Mockups | PRD flow / stories |
|---|---|---|---|
| 01 | Home | `01-home-{mobile,desktop}.png`, `01-home-dark-{mobile,desktop}.png` | Core workflow "open the app, see the current Phase and next Step, open its Resource". Stories 3, 4, 10, 11, 12, 13, 15 |
| 02 | Roadmap | `02-roadmap-{mobile,desktop}.png` | Whole plan as ordered Phases and Steps with Resources. Stories 1, 2, 4, 5, 6, 7, 8, 11, 12 |
| 03 | Step complete | `03-step-complete-{mobile,desktop}.png` | "Tick it off, see XP, progress, streak". Stories 6, 7, 9, 13, 14 |
| 04 | Badge unlocked | `04-badge-unlocked-{mobile,desktop}.png` | "...and any new badge". Stories 17, 19 |
| 05 | Badges | `05-badges-{mobile,desktop}.png` | Earned and locked with unlock rules. Stories 16, 17, 18, 20, 21 |
| 06 | States | `06-states-{mobile,desktop}.png` | Loading, empty and error reference for the screens above |

Mockup data is the real plan from the security path Page, split into 35 Steps (Phase 1: 15, Phase 2: 9, Phase 3: 8, Phase 4: 3). It shows 6 Phase 1 Steps done, 350 XP and a 4-week Streak. Screen 04 is a later moment: the last Phase 1 Step is ticked. Step XP values and Badge names are placeholders until the Roadmap file sets them (see the PR's open questions).

Not designed, on purpose (PRD non-goals): leaderboards, sharing, settings, Roadmap editor, reminders, notes, time logging.
