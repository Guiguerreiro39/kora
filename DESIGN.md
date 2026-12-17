# Kora design system (v3)

Canonical visual and interaction specification for Kora, a multi-user learning tracker. All vocabulary follows `GLOSSARY.md`: **Path**, **Chapter**, **Step**, **Study Brief**, **Resource**, **Intake**, **Draft Path**, **Note**, **Quiz**, **Quiz Attempt**, **Chapter Summary**, **Completion**, **Learner**, **XP**, **Badge**, and **Streak**.

The design unifies Kora's signed-in workspace with the dark-first architectural drafting aesthetic established on Landing and Auth while preserving hairline-ledger ergonomics for sustained daily study: near-black dark mode by default (with Light and System selectable), 1px rules, self-hosted `Switzer` + `JetBrains Mono`, a single burnt-orange accent, 6px control radius, a restrained top-anchored drafting atmosphere, and disciplined 3-tier framing. Soft drop-shadows on cards, rounded-xl tiles, bright gradient shimmers, and celebration modals stay permanently banned.

## Principles

1. **A ledger, not a game board.** Every number is real, aligned, and set in tabular mono. Progress shows up as filled Chapter segments, filled Streak weeks, and closed Badge rings—never as mascots, confetti, or big-number hero rows.
2. **One accent, one meaning.** Burnt orange (`--accent`) marks progress, the active selection, focus, and the single primary action per view. Errors have their own red (`--alarm`), and nothing else gets colour.
3. **Hairline ledger, disciplined framing.** Rules, alignment, and type weight remain the primary structure across lists, queues, rails, and long-form prose. Architectural framing is governed by a strict 3-tier hierarchy via the shared `DraftingFrame` primitive (never nested cards, never drop shadows):
   - **Tier 1 — Full signature frame** (1px `--rule` hairline border, 4 corner `+` registration marks, 3-segment top accent rule, optional clipped soft drafting-grid interior and subtle reduced-motion-safe entrance): reserved for onboarding, milestone recaps, generation, and actionable empty states (zero-active-Path **Home** topic composer, `All active Paths complete`, **Path** Complete recap, `/new` Stage 1 setup, `DraftPathGeneratingView`, empty **Badges**, empty **Path** **Notes**).
   - **Tier 2 — Focal blueprint frame** (1px hairline border + 4 corner `+` registration marks, no decorative 3-segment bar): reserved for focal action/structural canvases and centered overlays (`Continue studying` and `NextStep` in `--accent-wash` + `border-accent-border` so no decorative bar competes with real `SegmentedProgress`; branching Skill-Tree DAG viewports in `SkillTreePathView` and `DraftSkillTreePreview` with soft drafting-grid interior; and centered `dialog`/`reading` modals with inset corner marks, while slide-over `sheet` dialogs and `AlertDialog` confirmations stay unornamented).
   - **Tier 3 — Open hairline ledger** (unboxed, 1px `--rule` dividers, zero corner marks): all everyday lists, queues, rails, reading prose, and compact mobile panes (`Needs attention`, `Your Paths`, `Recent activity`, `How Kora works`, live `Drafts`, `Ledger` rails, `StepRow`, `ResourceLine`, `ThenList`, 640px **Step** Workspace reading spine, populated **Notes** accordions, populated **Badges**, Settings sections, and `< 1120px` `Tutor`/`Notes` tabs).
   The only elevated shadow is the bottom HUD pill (`--hud-shadow`); the only tinted surfaces are `--accent-wash` (active sidebar destinations, Home `Continue studying`, `NextStep`, current `StepRow`, selected Quiz option, Badge-unlock band) and `--alarm-wash` (inline errors).
4. **Progressive disclosure over walls of text.** Secondary controls, Path lifecycle actions, and long study details open on demand via smooth hairline disclosures, menus, or focused sheets so every screen stays calm and scannable.

## Tokens

### Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#FFFFFF` | `#0A0A0A` | Page background, dialog/sheet surface |
| `--paper-2` | `#FAFAFA` | `#121212` | Sidebar, subtle row/button hover |
| `--ink` | `#171717` | `#EDEDED` | Primary text, strong rules |
| `--graphite` | `#5E5E5E` | `#A0A0A0` | Secondary text |
| `--pencil` | `#6B6B6B` | `#8F8F8F` | Meta, Step numbers, XP values in lists, Resource domains |
| `--rule` | `#E8E8E8` | `#262626` | Hairlines, empty Chapter segments, empty Streak weeks, skeleton bars, spinner tracks |
| `--rule-strong` | `#8A8A8A` | `#737373` | Checkbox, input, button outline, and overlay borders (3:1 or better) |
| `--accent` | `#C4460F` | `#E8825A` | The accent: filled segments and weeks, checked boxes, primary button, XP just gained, active indicators, focus |
| `--accent-hover` | `#A83B0B` | `#F0956E` | Primary button hover |
| `--on-accent` | `#FFFFFF` | `#0A0A0A` | Text on the accent |
| `--accent-wash` | `#FFF4EE` | `#24130B` | Active sidebar destinations, Home `Continue studying` band, `NextStep`, current `StepRow`, selected Quiz option, Badge-unlock band, text selection |
| `--accent-border` | `#D3744B` | `#94543C` | Hairline border on `--accent-wash` focal frames, active sidebar destinations, and Badge-unlock band (3:1 or better against `--paper`, `--paper-2`, and `--accent-wash`) |
| `--alarm` | `#B42318` | `#F97066` | Errors and permanent destructive confirmations only |
| `--alarm-wash` | `#FEF3F2` | `#2A1210` | Error background |
| `--hud` / `--on-hud` | `#171717` / `#FFFFFF` | `#EDEDED` / `#0A0A0A` | The bottom HUD pill is inverted in each theme |
| `--hud-accent` | `#FF8F5E` | `#A83B0B` | XP figure or highlight inside the HUD |
| `--canvas-glow-peak` / `--canvas-glow-mid` | `4%` / `1.5%` | `6%` / `2%` | Top-anchored `--accent` radial glow calibration inside `.kora-app-canvas-glow` |
| `--canvas-grid-alpha` | `42%` | `56%` | Masked 48px `--rule` drafting-grid mix inside `.kora-app-canvas-grid` |

Why burnt orange: `#C4460F` passes WCAG AA both as text on `#FFFFFF` and as a fill behind `#FFFFFF`. In dark mode it desaturates to `#E8825A` so it reads warm and restrained rather than acid on `#0A0A0A`.

### Appearance & Dark Mode

Kora defaults unset browsers to **Dark** so transitioning from the dark Landing and Auth pages into the signed-in workspace has zero white flash. Learners can choose between **Dark** (default), **Light**, and **System** in Settings and the Quick Switcher (`⌘K`).

- All three modes (`"dark"`, `"light"`, and `"system"`) persist explicitly in `localStorage` under `kora:appearance`. Saving `"system"` writes `"system"` rather than removing the key so explicit OS-following never reverts to the Dark default on reload. Missing or invalid stored values fall back to `"dark"`.
- Root SSR (`web/src/routes/__root.tsx`) emits `<html data-theme="dark">`, `<meta name="color-scheme" content="dark">`, and `<meta name="theme-color" content="#0a0a0a">`.
- A synchronous inline `<head>` script (`APPEARANCE_INIT_SCRIPT`) runs before first paint and immediately updates `data-theme`, `<meta name="color-scheme">`, and `<meta name="theme-color">` (`#ffffff` in light, `#0a0a0a` in dark) whenever `"light"` or `"system"` is stored.
- For `"system"`, `data-theme` is deleted and `color-scheme` is set to `"light dark"` so `:root` (Light) and `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` (Dark) track the OS live. Live changes listen to both `matchMedia("(prefers-color-scheme: dark)")` and cross-tab `window` `storage` events.
- Public Landing (`/`) and Auth (`/login`, `/signup`) stay strictly dark-only (`data-dark-only="true"`, `data-theme="dark"`, `color-scheme="dark"`, `theme-color="#0a0a0a"`) regardless of the Learner's saved signed-in Appearance preference, without mutating `localStorage`, and immediately restore the Learner's saved Appearance upon entering signed-in routes.

### App-Canvas Drafting Atmosphere

Signed-in routes inherit a subtle top-anchored drafting atmosphere mounted once inside `AppShell`'s main content region (`[data-slot="app-canvas-backdrop"]`, `aria-hidden="true"`, `pointer-events-none`, `absolute inset-x-0 top-0 z-0 h-[340px] max-h-full overflow-hidden`) beneath `[data-slot="app-shell-inner"]`:

- `.kora-app-canvas-glow`: top-anchored radial `--accent` wash (`ellipse 76% 88% at 50% 0%`) calibrated at `6%` peak / `2%` mid in Dark and `4%` peak / `1.5%` mid in Light, fading cleanly to transparent well above long-form study prose.
- `.kora-app-canvas-grid`: masked 48px `--rule` drafting grid (`56%` mix in Dark, `42%` in Light, `mask-image: radial-gradient(ellipse 86% 96% at 50% 0%, black 16%, transparent 88%)`) dissolving into solid `--paper` below the header band.
- Because the backdrop is non-flow (`position: absolute`) and clipped inside `[data-slot="app-shell-main"]` (`relative overflow-x-clip`), it adds zero horizontal overflow and zero scroll height on `:has([data-viewport-lock])` routes (`always`, `wide`, `compact`).

### Type

- **Switzer** (Indian Type Foundry, self-hosted at `/fonts/switzer-{400,500,600}.woff2`) is the UI and heading face. Primary `h1` page titles use 600 weight with tighter editorial tracking (`-0.025em`, tightening to `-0.03em` from `768px` to match Landing and Auth); section and dialog headings (`15–19px`) use `-0.01em`.
- **JetBrains Mono** 500 (self-hosted at `/fonts/jetbrains-mono-500.woff2`) is strictly for measurement numbers: XP, counts (`8/28`), Step numbers (`09`), dates, quota ratios, and Streak counts. Units and words beside a number stay in Switzer ("**4** weeks").

| Token | Size / line height | Use |
|---|---|---|
| `--fs-12` | 12 / 16 | Step numbers, XP in lists, tab labels, week legend, keyboard hints (smallest size anywhere) |
| `--fs-13` | 13 / 18 | Meta, Resource domains, ledger, Note metadata, desktop buttons, menu items |
| `--fs-15` | 15 / 22 | Body, Study Brief prose, Step titles, section headings (600) |
| `--fs-18` | 19 / 26 | Next Step title, Chapter names, unlock title, dialog titles |
| `--fs-22` | 24 / 30 | Page title on mobile |
| `--fs-28` | 30 / 36 | Page title from 768px |

Paragraphs use `text-wrap: pretty` and headings use `text-wrap: balance`. There are no small all-caps kickers or eyebrows above headings.

### Spacing, radius, elevation

- **Spacing (4px base):** `--s-1` 4, `--s-2` 8, `--s-3` 12, `--s-4` 16, `--s-5` 20, `--s-6` 24, `--s-8` 32, `--s-10` 40, `--s-12` 48, `--s-16` 64. Mobile gutters are 16px; desktop uses 32px page padding and a 48px gap between the main column and side rail/ledger.
- **Radius:** `--radius` 6px (`rounded-md`) for buttons, inputs, dialogs, dropdown menus, current-Step rows, and desktop unlock bands. Checkboxes are `4px`. Chapter segments and Streak weeks are `1–2px`. The HUD pill is `rounded-full`. Page sections have no radius. `rounded-xl` is forbidden.
- **Elevation:** None on surfaces, dialogs, or menus (framed with 1px `--rule-strong` borders on `--paper`). `--hud-shadow` (`0 8px 24px -6px rgb(0 0 0 / 0.28)`, or `0.7` in dark) applies to the bottom HUD pill only. Tailwind default `shadow-sm`/`md`/`lg`/`xl`/`2xl` are forbidden.

### Motion & Interaction

| Token | Value | Use |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | All CSS and `motion` transitions |
| `--t-press` | `120ms` | Button hover/press, checkbox fill, row hover, Resource arrow nudge |
| `--t-ui` | `200ms` | Disclosures, overlays, tab indicator slides, HUD enter/exit, Quiz step transitions |
| `--t-fill` | `360ms` | New Chapter segment and Streak week fill |
| `--t-ring` | `700ms` | Badge ring closing |

**Motion architecture:**
- **Pure CSS transitions** handle micro-interactions: button color/border/scale (`active:scale-[0.985]`), interactive row hover tint (`--paper-2`), Resource external-link micro-nudge (`translate(1px, -1px)`), and smooth `grid-template-rows` disclosures (`0fr` ↔ `1fr` over `--t-ui`). Always list transitioned properties explicitly—never `transition: all`.
- **Selective `motion`** (`LazyMotion` with `domMax` + `<MotionConfig reducedMotion="user">` mounted at `__root.tsx`, using `m` imports only and shared `KORA_EASE_OUT = [0.22, 1, 0.36, 1]` from `src/shared/ui/drafting-frame.tsx`) handles layout-aware, presence, and milestone entrance transitions only: `AnimatePresence` on the bottom HUD pill, sliding `layoutId` active underlines on Path tabs / Step sub-tabs / Companion rail / Note Write-Preview, directional Question slide/fade inside the Quiz Runner, and gentle fade-and-rise entrances (`opacity: 0.92, y: 12` → `1, 0` over `0.42s`, disabled under reduced motion) on Tier 1 milestone/onboarding `DraftingFrame` surfaces. Everyday route switches remain instant and unblocked.
- **Touch & browser chrome:** Global `touch-action: manipulation` and `-webkit-tap-highlight-color: transparent` on interactive controls; `caret-color: var(--accent)` and themed `::selection` (`--accent-wash`). On fine pointers (`@media (pointer: fine)`), `overscroll-behavior: none` on `html`.
- **Completion sequence** (non-blocking):
  1. `0ms`: checkbox fills with `--accent` (`--t-press`).
  2. `60ms`: matching Chapter segment fills from 25% height (`--t-fill`); first weekly Completion fills this week's square.
  3. `60ms`: ledger XP swaps to the new total with an `--accent` `+50` indicator for 3s (no count-up).
  4. `120ms`: HUD rises 6px and fades in (`--t-ui`), stays 5s, pauses on hover/focus, and exits cleanly. Undo reverses the Completion.
- **Badge unlock:** inline unlock band opens smoothly at the top of Today (`--t-ui`) while the 64px Badge ring closes (`--t-ring`). No confetti, no modal, no sound.
- **Reduced motion:** `<MotionConfig reducedMotion="user">` plus `@media (prefers-reduced-motion: reduce)` collapse transforms, slides, disclosures, and ring sweeps to instant swaps or `120ms` opacity fades. Active loading indicators (`Spinner`, `ThinkingDots`, and opacity-pulsing `SkeletonBar` blocks) stay subtle using compositor-only `transform`/`opacity` and stop animating into static states under reduced motion (bright gradient shimmers remain banned).

### CSS variables (source of truth: `web/src/styles/theme.css`)

```css
/* Kora design tokens. Source of truth: DESIGN.md. */
:root {
  color-scheme: light dark;
  --paper: #ffffff;
  --paper-2: #fafafa;      /* sidebar, hover */
  --ink: #171717;
  --graphite: #5e5e5e;     /* secondary text */
  --pencil: #6b6b6b;       /* tertiary text, meta */
  --rule: #e8e8e8;         /* hairlines, empty segments, skeletons */
  --rule-strong: #8a8a8a;  /* checkbox, input, and overlay borders (3:1) */
  --accent: #c4460f;       /* the one accent */
  --accent-hover: #a83b0b;
  --on-accent: #ffffff;
  --accent-wash: #fff4ee;  /* current Step row, selected Quiz option, unlock band */
  --accent-border: #d3744b;/* accent-framed surfaces & active nav borders (3:1+) */
  --alarm: #b42318;
  --alarm-wash: #fef3f2;
  --hud: #171717;
  --on-hud: #ffffff;
  --hud-accent: #ff8f5e;
  --canvas-glow-peak: 4%;
  --canvas-glow-mid: 1.5%;
  --canvas-grid-alpha: 42%;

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

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --paper: #0a0a0a;
    --paper-2: #121212;
    --ink: #ededed;
    --graphite: #a0a0a0;
    --pencil: #8f8f8f;
    --rule: #262626;
    --rule-strong: #737373;
    --accent: #e8825a;
    --accent-hover: #f0956e;
    --on-accent: #0a0a0a;
    --accent-wash: #24130b;
    --accent-border: #94543c;
    --alarm: #f97066;
    --alarm-wash: #2a1210;
    --hud: #ededed;
    --on-hud: #0a0a0a;
    --hud-accent: #a83b0b;
    --hud-shadow: 0 8px 24px -6px rgb(0 0 0 / 0.7);
    --canvas-glow-peak: 6%;
    --canvas-glow-mid: 2%;
    --canvas-grid-alpha: 56%;
  }
}

[data-theme="light"] {
  color-scheme: light;
  --canvas-glow-peak: 4%;
  --canvas-glow-mid: 1.5%;
  --canvas-grid-alpha: 42%;
}

[data-theme="dark"] {
  color-scheme: dark;
  --paper: #0a0a0a;
  --paper-2: #121212;
  --ink: #ededed;
  --graphite: #a0a0a0;
  --pencil: #8f8f8f;
  --rule: #262626;
  --rule-strong: #737373;
  --accent: #e8825a;
  --accent-hover: #f0956e;
  --on-accent: #0a0a0a;
  --accent-wash: #24130b;
  --accent-border: #94543c;
  --alarm: #f97066;
  --alarm-wash: #2a1210;
  --hud: #ededed;
  --on-hud: #0a0a0a;
  --hud-accent: #a83b0b;
  --hud-shadow: 0 8px 24px -6px rgb(0 0 0 / 0.7);
  --canvas-glow-peak: 6%;
  --canvas-glow-mid: 2%;
  --canvas-grid-alpha: 56%;
}
```

### Tailwind theme (v4)

All tokens map in `@theme inline` inside `web/src/styles/theme.css` (`bg-paper`, `bg-paper-2`, `text-ink`, `text-graphite`, `text-pencil`, `border-rule`, `border-rule-strong`, `bg-accent`, `text-on-accent`, `bg-accent-wash`, `border-accent-border`, `text-alarm`, `bg-alarm-wash`, `bg-hud`, `text-on-hud`, `text-hud-accent`, `shadow-hud`, `font-sans`, `font-mono`, `rounded-md`). Never use arbitrary hex utilities (`bg-[#...]`), default Tailwind `shadow-*`, or `rounded-xl`.

## Components & Primitives

Focus is always `outline: 2px solid var(--accent); outline-offset: 2px` via `:focus-visible` only. All icons are inline hairline SVGs (`strokeWidth={1.6}`, `aria-hidden="true"`).

**Button (`src/shared/ui/button.tsx`).** Variants: `go` (`--accent` fill, single primary action per view), `line` (1px `--rule-strong` outline), `text` (`--graphite`, underlined on hover). Height is 44px (`--hit`) on mobile and 36px from 768px. Restrained hover & `active:scale-[0.985]` press feedback (`--t-press`, disabled under reduced motion), disabled at 45% opacity, `busy` preserves label with `aria-busy`. Action-first labels with no tacked-on arrow glyphs.

**Input / select / combobox.** 44px high, 16px text on mobile (prevents iOS zoom), 1px `--rule-strong`, radius 6px. Errors show `--alarm` text linked via `aria-describedby`. Auth and identifier fields disable spellcheck (`spellCheck={false}`).

**DraftingFrame (`src/shared/ui/drafting-frame.tsx`).** Shared architectural framing primitive consumed across Landing (`LandingHero`, `LandingStarterTopics`), Auth (`AuthShell`), and signed-in Tier 1 / Tier 2 focal surfaces (centralizing the corner `+` mark geometry with zero duplicate SVGs elsewhere in `src/`). Exports `DraftingFrame`, `RegistrationMark` (`11×11px` square-cap hairline `+` SVG, `aria-hidden="true"`, `pointer-events-none`), `AccentRuleBar` (3-segment `2px` bar: `bg-accent` / `bg-accent/55` / `bg-rule`), and `KORA_EASE_OUT`. Supports constrained options:
- `as`: `"div"` (default), `"section"`, or `"figure"`.
- `tone`: `"paper"` (`bg-paper border-rule`, default), `"paper-2"` (`bg-paper-2 border-rule`), `"accent-wash"` (`bg-accent-wash border-accent-border`), or `"transparent"` (`border-rule`).
- `borderVariant`: `"box"` (`rounded-md border` with marks seated on `-6px` corner intersections, default) or `"band"` (`border-y` with marks flush at `left-0`/`right-0` for full-width Landing bands).
- `registrationMarks`: optional 4 corner `+` marks (default `true`).
- `accentRule`: optional 3-segment top accent rule (default `false`; enabled on Tier 1 frames, omitted on Tier 2 frames and above real `SegmentedProgress` bars).
- `draftingGrid`: optional clipped `.kora-drafting-grid-soft` interior backdrop (`-z-10 overflow-hidden rounded-[inherit]` inside `isolate`, default `false`).
- `animate`: optional subtle milestone entrance (`m` under `LazyMotion`, `opacity: 0.92, y: 12` → `1, 0` over `0.42s` with `KORA_EASE_OUT`, collapsed to instant under `prefers-reduced-motion`, default `false`).

**Overlays (`src/shared/ui/{dialog,alert-dialog,dropdown-menu}.tsx`).** Built on unified `radix-ui` primitives. Hairline framing only (`bg-paper text-ink border border-rule-strong rounded-md`, zero drop shadows). Backdrops use a calm translucent scrim (`bg-ink/35`) with `overflow-hidden overscroll-contain`; scrollable dialog/sheet bodies use `overscroll-contain`.
- **Dialog (`DialogContent variant="dialog"`):** centered modal (`max-w-lg`, `max-h-[85dvh]`, `overflow-hidden` outer shell) framed with 4 subtle inset `9×9px` corner `RegistrationMark`s (`top-1`/`bottom-1`/`left-1`/`right-1`, `aria-hidden="true"`, pinned to the outer non-scrolling frame alongside `DialogCloseButton` at `top-3.5 right-3.5`) with body content scrolling cleanly inside `[data-slot="dialog-body"]` (`overscroll-contain p-6`), or `flush` for custom internal layouts such as the `⌘K` Quick Switcher.
- **Reading Modal (`DialogContent variant="reading"`):** centered wide reading modal (`max-w-3xl`, `max-h-[85dvh]`, `overflow-hidden` outer shell, hairline `--rule-strong` border on `--paper`, 4 inset `9×9px` corner `RegistrationMark`s, zero drop shadow, `bg-ink/35` scrim) composed of sticky `DialogReadingHeader`, independently scrollable `DialogReadingBody` (`min-h-0 flex-1 overflow-y-auto overscroll-contain`), and optional sticky `DialogReadingFooter`. Used by both **Study Guide** and **Chapter Summary**.
- **Sheet (`DialogContent variant="sheet"`):** distraction-free full-height panel (full-viewport on mobile, bounded right/center sheet on desktop) with zero decorative corner marks, reserved for sustained tasks like the Step Quiz Runner, Intake **Refine with chat** drawer, and `< 1120px` Brief/Details sheets.
- **AlertDialog:** permanent destructive confirmations (permanently deleting a Path or archived Path) and explicit high-impact confirmations (such as skipping a Step Quiz before marking it complete), unornamented (zero corner marks), with keyboard-safe Cancel default and `--alarm` styling reserved for destructive actions.
- **DropdownMenu:** compact hairline action menus (`⋯` Path actions menu) with keyboard arrow navigation and `tone="alarm"` support for destructive items.

**Disclosure (`src/shared/ui/disclosure.tsx`).** Smooth CSS `grid-template-rows: 0fr` ↔ `1fr` container (`--t-ui`, `--ease-out`, instant under reduced motion) with `overflow-hidden` inner track, `aria-expanded` on triggers, and `inert` / `aria-hidden` when collapsed so hidden controls are excluded from Tab order.

**Delayed skeleton & loaders (`src/shared/ui/skeleton.tsx`, `src/shared/ui/loader.tsx`).** `useDelayedPending(isPending, 300)` suppresses loading flicker under 300ms; `SkeletonRegion` (`aria-busy="true"` + `sr-only` status) and `SkeletonBar` (`bg-rule rounded-[2px]` with a subtle opacity pulse disabled under reduced motion) mirror the target screen layout. Active async states use `Spinner` (hairline SVG arc), `ThinkingDots` (3-dot staggered wave), and `LoadingPanel` (hairline-framed centered status panel) in `--accent` / `--graphite` / `--rule` tokens.

**List row (Step) (`src/features/progress/ui/step-row.tsx`).** Grid of `44px | 28px | 1fr | auto`: checkbox/status mark, mono Step number, title + meta line, mono XP right-aligned. Divided by 1px `--rule`. Non-current rows gain a subtle `--paper-2` hover tint; current row uses `--accent-wash` (`rounded-md`, bleeding 12px past the column via `-mx-3 px-3` by default, or `contained` mode `px-2` with zero negative bleed inside `overflow-x-hidden` containers such as the 340px `Chapter inspector`). Checkbox has 44px hit target, `aria-label` (`Tick off “<Step>”` / `Untick “<Step>”`), and restrained press feedback.

**Resource line (`src/features/progress/ui/resource-line.tsx`).** 44px minimum height between hairlines. Title (`15/500`), domain (`13` `--pencil`), and `14px` external-arrow SVG on the right that subtly nudges `(+1px, -1px)` on hover alongside a `--paper-2` row wash. Opens in a new tab (`target="_blank" rel="noopener noreferrer"`, screen-reader ` (opens in a new tab)`).

**Segmented progress (Chapter).** One segment per Step (`8px` tall, `3px` gap; `4px` / `2px` when collapsed), `--rule` or `--accent`, paired with mono `done/total` and `role="progressbar"`. Overall Path progress uses a 4px bar.

**Week strip (Streak) & Ledger.** 12 squares (`radius 2px`, `3px` gap), outlined in `--accent` for the current uncounted week, paired with `role="img"` summary and week-cutoff note in the Learner's timezone. Desktop (`1120px+`) renders a sticky 240px key/value Ledger beside the 640px column.

**Badge ring & Badge-unlock band.** 40px SVG ring (3px stroke, 64px in unlock band), `--accent` when earned, `--rule` + `--accent` progress arc when locked. Unlock band sits inline at the top of Today (`--accent-wash` with `border-accent-border` hairline framing — `border-b` on mobile, `md:border md:rounded-md` on desktop — zero modal/confetti).

**Unified HUD (`src/shared/ui/hud.tsx`, `src/features/progress/model/session-feedback.tsx`).** One-line inverted pill (`--hud` / `--on-hud`), bottom center, `role="status"` inside an always-mounted `aria-live="polite"` region, `shadow-hud`. Animates enter/exit/swap via `AnimatePresence` (opacity-only under reduced motion), auto-dismisses after 5s (pausing on hover or focus), and supports:
- **Step Completions** (`Step N done`, `+XP` in `--hud-accent`, optional Streak change, `Undo` for manual/override Steps).
- **Reversible destructive actions** (`Path archived` with `Undo` calling unarchive; `Resource removed` with 5s deferred delete and `Undo` cancellation).
- **Transient confirmations** (`Timezone saved`, no `Undo` button).

## Multi-User Surfaces

| Surface | Route | Layout & Interaction Contract |
|---|---|---|
| **Landing** | `/` (signed out) | Strictly dark-only (`data-theme="dark"` on `[data-slot="landing-page"]`, enforced across `html`/`body` via `:has([data-slot="landing-page"])` with no Appearance picker on `/`) atmospheric hairline drafting surface combining a masked 48px architectural drafting grid (`.kora-drafting-grid` / `.kora-drafting-grid-soft`) with a restrained warm radial `--accent` atmosphere (`.kora-landing-hero-bg`); skip-to-main-content link; single-row sticky hairline header (clickable Wordmark, `#how-it-works` / `#try-it` / `#why-kora` anchor nav, `Sign in`, `Create account`); centered editorial Hero (`Turn any topic into a Path you actually finish.`) with a single direct `Create account` `go` CTA linking to `/signup`, dynamic invite-only microcopy when `inviteCodeRequired` is true, and an interactive animated `HeroBranchingPath` 4-node diamond Skill-Tree simulation (`[data-slot="hero-branching-path"]`: `Foundations` → parallel `Core Theory` & `Applied Practice` `Branch` fork → strict-AND `Prerequisite` merge into `Capstone Project`, with clickable Chapter nodes, 5-stage `Start` / `Fork` / `Branch A` / `Merge` / `Complete` controls, `Pause`/`Play` toggle, live caption bar, horizontal desktop / vertical mobile connectors, and `prefers-reduced-motion` support) framed via `DraftingFrame` (`borderVariant="band"`, `tone="transparent"`); 3-step visual `LandingStages` explainer (`#how-it-works`, `"How Kora turns a goal into a habit"`: `Shape your Path in minutes`, `Study one Step at a time`, `Verify recall and stay steady`) with schematic hairline motifs; streamlined generic hands-on `WorkspacePreview` Step demo (`#try-it`, `"See how a Step feels"`, `"Your Path"`, zero text inputs) with 3-Chapter progress cards (`Ch. 1`–`Ch. 3`) + `SegmentedProgress`, clean 3-tab ARIA `tablist`/`tabpanel` (`Study Guide` with `"Try the Quiz"` shortcut | `Tutor` with `"Ask for a simpler analogy"` follow-up + `Reset` | `Quiz` with inline wrong-answer feedback and right-answer **Step** Completion updating segments `3/4` → `4/4`, unlocking `Ch. 3`, **Path XP** `150` → `200` `+50`, `Chapters` `1/3` → `2/3`, 12-week **Streak**, and **Chapter 2 Badge** ring + `Replay demo`), and a tabular-mono progress ledger rail; asymmetric `"Built to keep you studying past week one"` editorial bands (`#why-kora`) covering verified **Resources**, quiz-isolated **Tutor**, **Chapter Summaries**, and cross-device weekly cadence beside 2 lazy-loaded (`loading="lazy"`) animated dark Nano Banana 3 illustrations (`/illustrations/ledger-study-dark.webp` and `/illustrations/ledger-compass-dark.webp`, `aspect-[4/3]`, `kora-art-blend-dark` over `.kora-drafting-grid-soft`) each paired with pixel-aligned animated SVG overlays (`svg[aria-hidden="true"]`, static under `prefers-reduced-motion`); closing `LandingStarterTopics` CTA band (`"Ready to finish what you start?"`, single direct `Create account` `go` CTA linking to `/signup`) framed via `DraftingFrame` (`borderVariant="band"`, `tone="transparent"`) over `.kora-drafting-grid-soft`; minimal hairline footer (Wordmark, tagline, auth links, no GitHub link). |
| **App Shell** | `/_app` & `/` (authenticated) | Skip-to-main-content link; clipped `[data-slot="app-canvas-backdrop"]` (`h-[340px] max-h-full`, `.kora-app-canvas-glow` + `.kora-app-canvas-grid`) behind `[data-slot="app-shell-inner"]`; desktop 220px `--paper-2` sidebar (Wordmark linking to `/`, crisp hairline `border-rule-strong hover:border-ink` `Search… ⌘K` Quick Switcher trigger, top-level **Home** link `/` with `aria-current="page"` and active `bg-accent-wash border-accent-border text-ink` framing above the active Path list using `bg-accent-wash border-accent-border` active state and `2px` `--accent` progress bars over `bg-rule` tracks, `+ New Path`, **Drafts** section listing all `in_progress` Intakes with 4-state icons — Clarifying chat bubble, Generating accent `Spinner`, Ready pencil, and Failed alarm indicator — global XP/Streak, `Settings`); mobile 52px sticky header (Wordmark, hairline 44px `Switch Path` trigger + slide-down sheet with `overscroll-behavior: contain`, matching active `bg-accent-wash border-accent-border` rows, **Drafts** status labels, and `Esc`/backdrop dismiss, mono XP) and 60px bottom tab bar always placing **Home** first (`Home | Today | Path | Settings` inside `/paths/$pathId/*`; `Home | New Path | Settings` outside a Path, keeping **Badges**, **Notes**, and **Original Intake** in `PathTabs`) with a `2px` `--accent` top indicator bar (`[data-slot="mobile-tab-indicator"]`) and tinted icon on the active destination. |
| **Auth** | `/login`, `/signup` | Matches the dark-only architectural drafting aesthetic of Landing (`AuthShell` with `data-theme="dark"`, `data-slot="auth-page"`, 48px drafting grid + warm radial `--accent` glow, top Wordmark + `Back to overview` link), centering a Tier 1 `DraftingFrame` (`max-w-[420px]`, `accentRule`, `animate`, `registrationMarks`) form card with `onBlur` validation, focus-first-invalid on failed submit, show/hide password toggle, full-width primary CTA, and `spellCheck={false}` on email & invite code. |
| **Home** | `/` (authenticated) | Permanent Learner dashboard (`GET /api/v1/home`, 300ms delayed hairline skeleton, `LoadError` retry; never redirects into a Path). **Active-Path state** uses the standard two-column layout (`640px` main column + `48px` gap + sticky `240px` right **Ledger** at `1120px+`, flowing inline below `< 1120px`): personalized greeting (`Welcome back, <First name>` or `Home`, tighter editorial `h1` tracking) + live weekly **Streak** cadence line; Tier 2 `DraftingFrame` (`tone="accent-wash"`, `border-accent-border`, `registrationMarks`, no decorative 3-segment bar above its compact `SegmentedProgress`) **Continue studying** focal band targeting the most recently active incomplete **Path** and open **Branch** (**Study Brief** excerpt, mono `+XP`, `Quiz`/`Hands-on` label, parallel-Branch cue linking to Skill Tree when `>= 2` open Branches, and jump-to-study actions `Continue Step` + `Open Path` only — or a Tier 1 `DraftingFrame` `All active Paths complete` recap band with `accentRule`, `animate`, `Start a new Path`, & `Review Chapter Summaries`); Tier 3 open hairline **Needs attention** queue (hidden when empty; up to 4 rows prioritized as live `in_progress` **Drafts** sharing `AuthenticatedLayout`'s `useActiveIntakes` cache → failed **Quiz** retries with mono score → up to 2 pending **Chapter Summaries**); Tier 3 activity-sorted **Your Paths** progress list with `+ New Path`; Tier 3 deduplicated 5-item **Recent activity** hairline timeline (`Passed Quiz`/`Completed Step` `+XP`, `Earned Badge`, `Updated Note`, `Quiz attempt` with mono timestamps and direct links); and Tier 3 right sticky **Ledger** (`Total XP`, `Steps completed`, `Active Paths`, `Badges earned`, `Streak`, `Longest Streak`, 12-week `WeekStrip`, closest unearned 40px `BadgeRing`). **Zero-active-Path state** renders a personalized header (`Welcome, <First name>` / `Start your first Path` when brand-new, or `Welcome back, <First name>` / `Home` when archived Paths exist), a Tier 1 `DraftingFrame` (`tone="paper"`, `accentRule`, `draftingGrid`, `animate`) enclosing the direct inline `"What do you want to learn?"` topic composer with cross-domain placeholder + `Start Intake` `go` button (zero hardcoded starter topic chips) + secondary `"Customize pace & level first"` link to `/new`, Tier 3 prominent live **Drafts** whenever `in_progress` Intakes exist, and either a Tier 3 compact 3-step hairline `"How Kora works"` overview (`1. Clarify your goal`, `2. Review your Path`, `3. Study, verify & track`) for brand-new Learners or the preserved global **Ledger** (`Total XP`, `Archived Paths`, `Streak`, `Longest Streak`, `WeekStrip`) + `"View archived Paths"` link to `/settings` when archived Paths exist. |
| **New Path Intake** | `/new` | 3-stage progression (`Topic & goals` → `Clarify` → `Review Draft Path`). Stage 1 wraps its clean starter-topic-free topic input (cross-domain placeholder, `?topic=` prefill, no unconditional `autoFocus`) and optional Experience/Pace/Focus context chips in a Tier 1 `DraftingFrame` (`tone="paper"`, `accentRule`, `draftingGrid`, `animate`) while keeping `Unfinished drafts` Tier 3 open below. Clarify uses an all-breakpoint viewport-locked layout (`data-viewport-lock="always"`, zero outer page scroll): `640px` main column with an unboxed `overscroll-contain` scrollable message pane whose `IntakeMessageList` frames Learner turns (`border-rule bg-paper`, `You` in `--pencil`) and Kora Markdown turns (`border-rule bg-paper-2`, `Kora` in `--accent`) matching Landing's `WorkspacePreview` (with smart auto-scroll and a `"Jump to latest"` pill), inline `[data-slot="intake-ready-cta"]` (`Scope ready` → `Generate Draft Path`), and pinned auto-resizing composer; `1120px+` pairs a bottom-anchored (`wide:flex wide:flex-col`, `mt-auto` inside `overscroll-contain`) `240px` right rail aligned with the composer that grows upward and scrolls cleanly on overflow without top clipping, while `< 1120px` moves the **Intake Brief** & actions into a top-aligned `"Brief & actions"` Radix Sheet. Generation polls at `1.5s` (app-shell sidebar stays `3s`) and renders `DraftPathGeneratingView` in a Tier 1 `DraftingFrame` (`tone="paper-2"`, `max-w-[560px]`, `accentRule`, `draftingGrid`, `animate`, 4 real multi-pass stages — `planning_blueprint`, `expanding_chapters`, `verifying_resources`, conditional `repairing_chapters` — live tabular-mono counts for `sourcesFound`, `X of Y Chapters`, `Verified A / B links`, Pass 1 `draftTitle` + live per-Chapter blueprint outline, honest Pass 1 retry / Pass 3b repair explanations, continuous elapsed timer from `generationStartedAt`) beside a Tier 3 compact **Intake Brief** recap (`Horizon` and `Depth`) in the `240px` right rail at `1120px+` or stacked below on `< 1120px`, honoring `prefers-reduced-motion`. Review presents the collapsible Draft Path prominently (Tier 3 open accordions for linear Paths; Tier 2 `DraftingFrame` with `draftingGrid` around the desktop branching `DraftSkillTreePreview` DAG canvas beside a separate inspector; `DraftPathRefiningBanner` surfacing live stage, Chapter, `A / B links`, and repair counts during updates); editable Stage 3 headers show only `Discard draft` (omitting duplicate `Refine with chat`), while the sticky footer keeps clean plain-text `Refine with chat` (unornamented Radix Sheet with quick-revision chips), `Regenerate`, and `Start Path` (plus per-Chapter `Refine this Chapter` shortcuts), and read-only Intakes retain `View conversation` + count in the header. |
| **Path Today** | `/paths/$pathId` | Path header with horizontally scrollable `PathTabs` (sliding `layoutId` underline) + `⋯` Radix DropdownMenu (Archive with 5s Undo HUD; Delete via `AlertDialog`), unified zero-completion and active Today layout with current Chapter progress, Tier 2 `DraftingFrame` (`tone="accent-wash"`, `border-accent-border`, `registrationMarks`, no duplicate 3-segment top bar beneath `SegmentedProgress`) `NextStep` surface, `border-accent-border` inline `UnlockBand`, and Tier 3 open hairline inline Resources, `Also unlocked`, `Up next` queue, and sticky Ledger (`1120px+`). Path Complete state frames its recap in a Tier 1 `DraftingFrame` (`accentRule`, `animate`) with `Start a new Path` & `Review Chapter Summaries` actions. |
| **Path Plan** | `/paths/$pathId/plan` | Adaptive layout: linear ordered Chapters with Tier 3 smooth `grid-template-rows` disclosures and scroll-preserving URL-synced expanded Chapters (`?open=`, `resetScroll: false`), or branching Skill-Tree DAG using a wide (`1120px+`) viewport-locked split (`data-viewport-lock="wide"`: Tier 2 `DraftingFrame` with `tone="paper"`, `registrationMarks`, and `draftingGrid` enclosing the independently scrollable DAG canvas beside a separate Tier 3 `340px` `overflow-x-hidden` `overscroll-contain` `Chapter inspector` with `contained` `StepRow`s), a full-width (`w-full`) stacked `Chapter inspector` beneath the framed graph at `768px–1119px`, and a Tier 3 collapsed topological tier branch-list at `< 768px`. Across both linear and branching views, `ChapterSummaryPanel` renders as a compact hairline trigger row (`Generate` / `Open`) so **Steps** remain in view—upgrading on 100%-complete Chapters to a single `--accent-wash` completion prompt (`Generate Chapter Summary` / `Review Chapter Summary`)—and opens the centered `reading` modal (`max-w-3xl`, Tier 2 inset corner marks) for lazy-loaded or live-streamed reading (persisting background SSE streams on mid-stream close with inline `Generating…` + `Open`, sticky header with Chapter title, date, `Regenerate`, and Close, hidden on unreached locked Chapters and enforced by API `409`). |
| **Step Workspace** | `/paths/$pathId/steps/$stepId` | Suppresses `PathTabs` and Path lifecycle actions in favor of a compact sticky breadcrumb (`← Path / Chapter X, Step Y`, XP/status, Prev/Next + `[` / `]` shortcuts). Desktop (`1120px+`) splits an unboxed Tier 3 `640px` reading spine (Study Brief, compact inline **Study Guide** trigger row opening the centered `reading` modal with Tier 2 inset corner marks for live SSE streaming or cached reading with `Regenerate` in the sticky modal header, background SSE continuity on mid-stream close, `Ask Tutor` & `Take the Quiz` handoffs that auto-close the modal without stacked overlays, **Resources** expanded by default with progressive-disclosure `+ Add Resource` panel and 5s Undo removal, and unified Quiz & Completion section with unornamented `Skip` `AlertDialog`) and a hairline-framed `320px` full-height sticky `Tutor | Notes` companion rail (`wide:border-rule wide:bg-paper wide:rounded-md wide:border wide:overflow-hidden wide:h-[calc(100dvh-5rem)]`) with a `bg-paper-2 border-b` header bar (tabs + Reset control) and `wide:p-4` panel body matching Landing's `WorkspacePreview` split with zero vertical height jump between tabs. `<1120px` uses URL-synced `?tab=study|tutor|notes|quiz` sub-tabs with `layoutId` underline and keeps `data-viewport-lock="compact"` `tutor` / `notes` tabs full-width and unboxed above the bottom tab bar while `study` and `quiz` keep document scroll. **Step Tutor** frames Learner turns (`border-rule bg-paper`, `You` in `--pencil`) and Tutor Markdown turns (`border-rule bg-paper-2`, `Tutor` in `--accent`) inside an `overscroll-contain` thread above a bottom-pinned composer with a compact icon-only send button (`28×28px` on desktop `md:`, `44×44px` `--hit` on mobile, auto-resizing `max-h-[140px]`). In `rail` mode, **Note** Write (`resize-none`) and `bg-paper-2` Markdown Preview stretch to fill the remaining height (`flex-1 min-h-0 overflow-y-auto overscroll-contain`) beneath the pinned `Write | Preview` + autosave header. |
| **Step Quiz Runner** | Sheet on Step route | Opens unornamented Radix `sheet` immediately on Take/Practice Quiz (calm in-sheet loading skeleton + hairline `Spinner` + Cancel during generation). One question per screen, segmented progress bar, hairline option cards (`--accent-wash` selected), directional `AnimatePresence` transitions, keyboard shortcuts (`1–4`, `Enter`, `←`, `Esc`), preserved mid-attempt state (`Resume Quiz (k/n)`), and graded Results & Review with `Continue to Next Step` on pass. |
| **Path Notes & Badges** | `/paths/$pathId/{notes,badges}` | Tier 3 open hairline lists with 300ms delayed skeletons, paired with Tier 1 `DraftingFrame` (`accentRule`, `animate`) actionable empty states linking directly into the current Step (`?tab=notes` or Step 1). Notes roll-up uses collapsible accordions (most recently updated Note expanded by default, `Expand all`/`Collapse all` toggle) with inset `bg-paper-2` Markdown bodies. |
| **Original Intake** | `/paths/$pathId/intake` | All-breakpoint viewport-locked layout (`data-viewport-lock="always"`): `640px` column with an unboxed `overscroll-contain` scrollable conversation transcript starting at message 1 (`autoScroll={false}`, sharing `IntakeMessageList`'s framed `You` on `--paper` vs `Kora` Markdown on `--paper-2` turns) beside a top-aligned independent scrollable Tier 3 `240px` `Intake context summary` & **Intake Brief** right rail at `1120px+`, and an unornamented `"Intake details"` Radix Sheet at `< 1120px`. |
| **Settings** | `/settings` | Tier 3 hairline sections: Account, explicit 3-way Appearance (`Dark` default / `Light` / `System`, all persisted under `kora:appearance`), searchable keyboard-accessible Timezone combobox + `Use browser timezone` shortcut + HUD confirmation, AI Quotas, Archived Paths (one-click Unarchive; Delete via unornamented `AlertDialog`), and Session sign-out. |
| **Quick Switcher** | Global `⌘K` / `Ctrl+K` | Centered `dialog` Radix overlay with Tier 2 inset corner registration marks filtering active Paths, **Drafts**, current Path Chapters & Steps, global destinations (**Home** listed first, `+ New Path`, `Settings`), and 3-way Appearance switching (`Dark` default / `Light` / `System`). Global keyboard listeners strictly ignore events while focus is inside form controls. |

## Layout and breakpoints

| Range | Layout |
|---|---|
| `< 768px` | One column, 16px gutters, 52px top bar (`shrink-0`) + 60px bottom tab bar, safe-area inset padding. Main actions are full width. Viewport-locked routes (`data-viewport-lock="always"`, plus `data-viewport-lock="compact"` on Step `Tutor`/`Notes` tabs) reserve bottom tab-bar clearance inside `#main-content` so inner chat/editor panes scroll independently with bottom-pinned composers. |
| `768px – 1119px` | 220px sidebar + main column (`max-w-[640px]`, or full content width on branching Path Plan where `Chapter inspector` stacks full-width beneath the graph), 32px padding. Streak/Path totals, Step sub-tabs (`data-viewport-lock="compact"` on `Tutor`/`Notes`), and `< 1120px` Radix Sheets (`Brief & actions`, `Intake details`) keep the column focused. |
| `>= 1120px` (`wide:`) | Sidebar + 640px main column + 48px gap + sticky/independent scrollable side rail (`240px` top-aligned Ledger on Home / Today / Original Intake and bottom-anchored Clarify rail on `/new`; `320px` full-height `Tutor | Notes` rail `h-[calc(100dvh-5rem)]` on Step Workspace; `340px` `Chapter inspector` on viewport-locked branching Path Plan via `data-viewport-lock="wide"`). |

Everything is left-aligned; numbers are right-aligned in tabular mono columns.

## Accessibility

Contrast, measured with WCAG 2.x relative luminance:

| Pair | Light | Dark | Needed |
|---|---|---|---|
| `ink` on `paper` | 17.93 | 16.91 | 4.5 |
| `ink` on `paper-2` (sidebar) | 17.18 | 16.00 | 4.5 |
| `graphite` on `paper` | 6.48 | 7.57 | 4.5 |
| `pencil` on `paper` / `paper-2` | 5.33 / 5.11 | 6.12 / 5.79 | 4.5 |
| `graphite` on `accent-wash` | 6.00 | 6.85 | 4.5 |
| `accent` text on `paper` | 4.96 | 7.33 | 4.5 |
| `accent` text on `accent-wash` | 4.59 | 6.63 | 4.5 |
| `on-accent` on `accent` (button) | 4.96 | 7.33 | 4.5 |
| `on-hud` on `hud` | 17.93 | 16.91 | 4.5 |
| `hud-accent` on `hud` | 7.98 | 5.44 | 4.5 |
| `alarm` on `alarm-wash` | 6.05 | 6.32 | 4.5 |
| filled segment vs empty segment | 4.05 | 5.60 | 3 (non-text) |
| `rule-strong` (checkbox/borders) on `paper` | 3.45 | 4.18 | 3 (non-text) |
| `accent-border` on `paper` / `paper-2` / `accent-wash` | 3.30 / 3.16 / 3.05 | 3.39 / 3.20 / 3.06 | 3 (non-text) |
| focus outline on `paper` | 4.96 | 7.33 | 3 (non-text) |

- Progress is never conveyed by colour alone: every segmented bar and Streak strip pairs with a mono count or text label.
- Hit targets are at least `44×44px` (`--hit`) on mobile and for checkboxes, tabs, Resource lines, disclosures, and HUD Undo. Desktop buttons are `36px` tall.
- Minimum text size is `12px` everywhere.
- Live regions (`HUD`, `Badge-unlock band`, `Note autosave status`) are `aria-live="polite"`. Focus never moves unexpectedly on a Step Completion.
- Overlays trap focus while open, dismiss on `Esc`, and return focus to their trigger on close.
- `prefers-reduced-motion` is honoured across every CSS transition, keyframe, and `motion` component; active loading indicators (`Spinner`, `ThinkingDots`, pulsing `SkeletonBar`) stop animating and hold a static state under reduced motion.

## Banned patterns

- Inter as the sole or default font
- Purple-to-blue gradients or gradient text on headlines
- Cards nested inside cards, or soft drop-shadows (`shadow-sm`–`2xl`) and `rounded-xl` on surfaces
- Small all-caps eyebrow/kicker labels above headings
- Rounded icon tiles above headings
- Big-number stats hero rows
- `"→"` tacked onto buttons or links
- Glassmorphism / decorative backdrop blur
- Left-accent stripe bars (`border-l-2` side-tabs) on rounded containers
- Yellow callout banners, celebration modals, confetti, uniform pill chips, middle-dot meta strings, or bright gradient skeleton shimmers

### Intentional exceptions (this product)

- **Monospace for numbers** (`JetBrains Mono` for XP, counts, Step numbers, dates, quotas) — measurement data only, never prose or labels.
- **Tabular numbers** (`tabular-nums`) on every count.
- **Linear/Vercel near-neutral palette with near-black dark page (`#0A0A0A`)** paired with desaturated dark accent (`#E8825A`).
- **Hairline rules as primary structure with selective architectural framing**, combining open rule-divided lists/prose (Tier 3) with restrained `DraftingFrame` focal containers (Tier 1 / Tier 2) and a fading top-anchored drafting atmosphere (`.kora-app-canvas-glow` / `.kora-app-canvas-grid`).
- **One tinted accent surface** (`--accent-wash`) and **one shadow** (`--hud-shadow` on the bottom HUD pill).
