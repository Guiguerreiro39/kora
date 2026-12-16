# Web Coding Standards (Review Checklist)

Reference for code review and `/interrogate` passes on `web/`. Mechanical rules (LazyMotion `m` imports, `activeOptions` `includeSearch`, token hygiene, FSD layer imports, `kebab-case`) are enforced automatically by Vitest and Biome; this document captures stateful-UI judgement checks.

## 1. Route & Search-Param Identity Transitions

- When a route or search param identifies an entity (e.g., `?intakeId=A` → `?intakeId=B`, `$stepId`, `$pathId`), reset component-local state and abort any in-flight requests or streams whenever the param ID changes.
- Gate loading and error states on `data?.id !== paramId` rather than `!data`, so transitioning directly from entity `A` to `B` never leaves `A`'s UI rendered or targets `A` with mutations.
- Coerce primitives in TanStack Router `validateSearch`: its default JSON search parser turns `?topic=123` or `?topic=true` into `number` / `boolean`, so checking `typeof search.topic === "string"` silently drops valid string query values.

## 2. Optimistic & Deferred Mutations Across Remounts and Failures

- Keep deferred-commit / Undo-window pending removals (such as the 5s Resource removal HUD) in a shared module-scoped store keyed by parent ID rather than component-local `useState`, so refetches or round-trip navigation cannot resurrect hidden items before `DELETE` settles.
- Preserve last-good state while fetching a replacement (e.g., generating a fresh Question set), swapping only after the replacement resolves so a `429` or network error never destroys existing content.
- Clear error status and disarm `beforeunload` guards whenever a draft reverts to `lastSaved`, including after an in-flight save rejects.

## 3. Global Keyboard Shortcuts & Modal Stacking

- Overlay-opening global shortcuts (e.g., `⌘K` / `Ctrl+K`) must toggle closed when the overlay is already open—even when focus is inside that overlay's own input—and must ignore presses when another `[role="dialog"]` or `[role="alertdialog"]` is open.
- Dialog-scoped `keydown` listeners must ignore editable targets outside their own interactive controls and verify the dialog is the topmost open modal before handling shortcuts.
- When opening a controlled Dialog/Sheet from an unmounting trigger inside another modal (e.g., a Study Guide modal handing off to a Quiz Sheet), pass an explicit live workspace fallback element for close-focus restoration so dismissing the second modal never drops focus to `document.body`.

## 4. Custom Listbox & Popover Pointer Focus

- Place `onMouseDown={(e) => e.preventDefault()}` on the scrollable `[role="listbox"]` container as well as on option buttons, so clicking scrollbar tracks or listbox padding never blurs the combobox input and closes the dropdown prematurely.
