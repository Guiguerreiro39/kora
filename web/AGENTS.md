# Agent Instructions

## Design System

Follow the design tokens, typography, components, overlays, motion rules, and layout contracts in [DESIGN.md](../DESIGN.md) for all frontend UI work.

## Agent skills

Configured at the repo root. See [../AGENTS.md](../AGENTS.md) for repo layout and verification gates.

## Engineering guardrails

- **Layer boundaries (`src/app/` -> `src/routes/` -> `src/features/<slice>/` -> `src/shared/`).** Keep `Feature Slice`s (`auth`, `intakes`, `landing`, `progress`, `badges`, `streak`, `settings`) isolated inside `api/`, `model/`, and `ui/` `Segment`s with direct file imports and zero barrel `index.ts` files.
- **Side-effect-free composition.** Wire `QueryClient` and the Effect `ManagedRuntime` only inside `getRouter(options?)` (`src/router.tsx`) and `createAppRuntime(deps?)` (`src/app/runtime.ts`), delegate `<QueryClientProvider>` to `setupRouterSsrQueryIntegration`, and read `process.env` / `import.meta.env` only in `src/shared/config/env.ts`.
- **Orval and Effect contracts.** Bind endpoints through `defineContract` (`src/shared/api/contracts.ts`) paired with generated `@orval/effect` schemas (`src/shared/api/generated/`) and `useEffectQuery`, `useEffectMutation`, and `matchEffect`. Regenerate `src/shared/api/generated/**` via `pnpm generate:api` or `pnpm sync:api` instead of editing generated files or duplicating DTO schemas.
- **Auth and SSR guards.** Use `authSessionQueryOptions` (`src/features/auth/api/session.ts`) as the single session cache (`createIsomorphicFn` forwarding the SSR `cookie` header), guard protected routes under `src/routes/_app.tsx`, reset session state on `401` (`UnauthorizedError`), and render `403` (`ForbiddenError`) refusals in place.
- **Observability and defect discipline.** Call `ObservabilityPort` (`src/shared/observability/port.ts`) instead of vendor SDKs directly. Report only unexpected `Defect`s (`500`/`503`, `UnknownError`, `SchemaDecodeError`, uncaught React 19 errors) via `captureDefect` / `captureReactError`, record expected `4xx` domain errors as PII-safe breadcrumbs via `recordBreadcrumb`, and preserve outbound `X-Request-Id` and W3C `traceparent` headers.
- **Single-source design tokens and forms.** Express all visual styling through semantic tokens in `src/styles/theme.css` (`@theme inline`, hairline rules, `shadow-hud` on the HUD pill only, inline hairline SVG icons), and build forms with `useAppForm` and `Field Primitive`s in `src/shared/ui/form.tsx` (`Schema.standardSchemaV1`).
- **Boundary-only testing.** Test behavior through the `Test Harness` in `src/test/` (`renderAppRoutes`, `renderWithProviders`, MSW `server` with `onUnhandledRequest: "error"`, and `createSpyObservability()`). Avoid `vi.mock()` on internal modules, `authClient`, `@tanstack/react-query`, or `@tanstack/react-router`.
- **Codegen and route-tree drift.** Keep `src/shared/api/generated` (`pnpm generate:api`) and `src/routeTree.gen.ts` (`pnpm build`, never standalone `tsr generate`) free of uncommitted diffs.

## Context pointers

- `CODING_STANDARDS.md`: consult during code review or `/interrogate` for stateful-UI, mutation-safety, keyboard/modal, and forced-theme judgement rules.
- `GEMINI.md`: consult when debugging FSD auth-session bridge, TanStack Form concurrent submits, SSE mutation flush timing, React 19 client hydration hooks, Docker `lefthook`, or Release-Please `CHANGELOG.md` formatting.
- `GLOSSARY.md`: consult when naming layers, feature slices, segments, ports, adapters, contracts, defects, design tokens, field primitives, or test harnesses.
- `../DESIGN.md`: consult when building or modifying UI components, layouts, typography, surface hierarchy, overlays, motion, or Appearance tokens (`src/styles/theme.css`).
- `docs/architecture.md`: consult when editing `getRouter` / `createAppRuntime`, `customFetch` / `defineContract`, `authSessionQueryOptions`, `ObservabilityPort` adapters, or `server.mjs`.
- `docs/development.md`: consult when onboarding from template, rebranding or pruning slices, adding environment variables, syncing OpenAPI specs, scaffolding a `Feature Slice`, or writing tests.
- `docs/adr/`: consult before changing FSD layer rules, Orval/Effect contracts, Better Auth guards, telemetry, `shadcn/ui` forms, Vitest harnesses, CI/Docker, or release pipeline / git governance (`ADR-0001` through `ADR-0010`; note `ADR-0006` is superseded by `../DESIGN.md`).
