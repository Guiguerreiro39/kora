# Web coding standards (review checklist)

Reference for code review and `/interrogate` passes on `web/`. Mechanical rules (LazyMotion `m` imports, `activeOptions` `includeSearch`, token and border-contrast hygiene, keyboard modifier guards, `refetchOnMount: false`, FSD layer imports, `kebab-case`) run automatically in Vitest and Biome. This document holds stateful-UI judgement checks.

## 1. Route, auth, and search-param identity transitions

- When a route or search param identifies an entity (for example `?intakeId=A` to `?intakeId=B`, `$stepId`, `$pathId`), reset component-local state and abort in-flight requests or streams whenever the param ID changes.
- Gate loading and error states on `data?.id !== paramId` rather than `!data`, so transitioning directly from entity `A` to `B` never leaves `A`'s UI rendered or targets `A` with mutations.
- Coerce primitives in TanStack Router `validateSearch`: its default JSON search parser turns `?topic=123` or `?topic=true` into `number` or `boolean`, so checking `typeof search.topic === "string"` silently drops valid string query values.
- On dual public/private routes that swap trees by auth state (such as `/`), subscribe reactively to `authSessionQueryOptions` with `enabled: false` rather than reading a static `beforeLoad` context boolean, and suppress error fallbacks on `UnauthorizedError` (`401`) so session expiry transitions cleanly to the public view without flashing an error state.
- When sibling navigation links share a base pathname (such as `/new` and `/new?intakeId=...`), guard the bare link's active state against the active search param so only one sidebar link holds `aria-current="page"`.

## 2. Optimistic, deferred, and cross-surface mutations

- Guard post-`await` `navigate(...)` and `setState(...)` calls after `mutateAsync` with a StrictMode-safe `isMountedRef` so navigating away while a mutation is in flight never hijacks the router or mutates an unmounted component.
- Keep deferred-commit or Undo-window pending removals (such as the 5s Resource removal HUD) in a shared module-scoped store keyed by parent ID rather than component-local `useState`, so refetches or round-trip navigation cannot resurrect hidden items before `DELETE` settles.
- Preserve last-good state while fetching a replacement (such as generating a fresh Question set), swapping only after the replacement resolves so a `429` or network error never destroys existing content.
- Clear error status and disarm `beforeunload` guards whenever a draft reverts to `lastSaved`, including after an in-flight save rejects.
- Whenever a mutation creates, updates, or deletes activity surfaced on `GET /api/v1/home` (including destructive resets like `useResetStepTutor`), invalidate `getGetApiV1HomeQueryKey()` alongside the local resource key so `staleTime: 60_000` does not leave Home rankings stale.

## 3. Global keyboard shortcuts, modal stacking, and overlay framing

- Overlay-opening global shortcuts (such as `⌘K` or `Ctrl+K`) must toggle closed when the overlay is already open, even when focus is inside that overlay's own input, and must ignore presses when another `[role="dialog"]` or `[role="alertdialog"]` is open.
- Dialog-scoped `keydown` listeners must ignore editable targets outside their own interactive controls and verify the dialog is the topmost open modal before handling shortcuts.
- When opening a controlled Dialog or Sheet from an unmounting trigger inside another modal (such as a Study Guide modal handing off to a Quiz Sheet), pass an explicit live workspace fallback element for close-focus restoration so dismissing the second modal never drops focus to `document.body`.
- Mount decorative `position: absolute` corner ornament on a non-scrolling outer dialog frame wrapping an inner `overflow-y-auto` scroll container, never as direct children of the scrolling container.

## 4. Custom listbox and popover pointer focus

- Place `onMouseDown={(e) => e.preventDefault()}` on the scrollable `[role="listbox"]` container as well as on option buttons, so clicking scrollbar tracks or listbox padding never blurs the combobox input and closes the dropdown prematurely.

## 5. Forced-theme routes and document head scripts

- Routes pinned to a forced theme (Landing `/`, `/login`, `/signup`) must pin `<html data-theme>`, `<meta name="color-scheme">`, and `<meta name="theme-color">` via `useForceDarkDocument` and SSR `data-dark-only="true"` without mutating `localStorage["kora:appearance"]`, restoring the saved Light or System preference on signed-in routes.
- Inline `<head>` initialization scripts must isolate `localStorage` reads and `window.matchMedia` calls in separate `try/catch` blocks so a failure in either still applies fallback DOM and `<meta>` attributes.
- Cross-tab `storage` listeners must verify `event.storageArea === window.localStorage` (guarded in `try/catch`) so unrelated `sessionStorage` writes or clears cannot overwrite appearance state.
