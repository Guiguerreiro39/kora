# Agent Instructions

## Design System

Always adhere to the design system, colors, typography, components, overlays, motion tokens, and layout specifications defined in [DESIGN.md](../DESIGN.md) when building or modifying frontend UI components, styling, and layouts.

## Agent skills

Configured at the repo root. See [../AGENTS.md](../AGENTS.md).

## Engineering guardrails

- **Layer boundaries (`src/app/` -> `src/routes/` -> `src/features/<slice>/` -> `src/shared/`).** Keep `Feature Slice`s (`auth`, `intakes`, `landing`, `progress`, `badges`, `streak`, `settings`) isolated inside `api/`, `model/`, and `ui/` `Segment`s with direct file imports and zero barrel `index.ts` files.

- **Side-effect-free composition.** Wire `QueryClient` and the Effect `ManagedRuntime` exclusively inside `getRouter(options?)` (`src/router.tsx`) and `createAppRuntime(deps?)` (`src/app/runtime.ts`), delegate `<QueryClientProvider>` to `setupRouterSsrQueryIntegration`, and keep all `process.env` / `import.meta.env` reads isolated to `src/shared/config/env.ts`.

- **Orval and Effect contracts.** Bind endpoints through `defineContract` (`src/shared/api/contracts.ts`) paired with generated `@orval/effect` schemas (`src/shared/api/generated/`) and `useEffectQuery`, `useEffectMutation`, and `matchEffect`. Regenerate `src/shared/api/generated/**` via `pnpm generate:api` or `pnpm sync:api` rather than editing generated files or writing duplicate DTO schemas.

- **Auth and SSR guards.** Use `authSessionQueryOptions` (`src/features/auth/api/session.ts`) as the single session cache (`createIsomorphicFn` forwarding the SSR `cookie` header), guard protected routes under `src/routes/_app.tsx`, and reset session state on `401` (`UnauthorizedError`) while rendering `403` (`ForbiddenError`) refusals in place.

- **Observability and defect discipline.** Call `ObservabilityPort` (`src/shared/observability/port.ts`) rather than vendor SDKs directly. Report only unexpected `Defect`s (`500`/`503`, `UnknownError`, `SchemaDecodeError`, uncaught React 19 errors) via `captureDefect` / `captureReactError`, record expected `4xx` domain errors as PII-safe breadcrumbs via `recordBreadcrumb`, and preserve outbound `X-Request-Id` and W3C `traceparent` headers.

- **Single-source design tokens and forms.** Express all colors, surfaces, radii, typography, and motion through semantic `Design Token` utilities in `src/styles/theme.css` (`@theme inline`, hairline rules, `shadow-hud` on the HUD pill only, inline hairline SVG icons, verified by `src/shared/ui/__tests__/theme-hygiene.test.ts`), and build forms with `useAppForm` and `Field Primitive`s in `src/shared/ui/form.tsx` (`Schema.standardSchemaV1`).

- **File naming and formatting.** Name source and documentation files in `kebab-case` (except TanStack Router file conventions under `src/routes/**` such as `__root.tsx` and `_app.tsx`) and format/sort imports with Biome (`pnpm lint:fix`).

- **Boundary-only testing.** Test behavior through the `Test Harness` in `src/test/` (`renderAppRoutes`, `renderWithProviders`, MSW `server` with `onUnhandledRequest: "error"`, and `createSpyObservability()`). Avoid `vi.mock()` on internal modules, `authClient`, `@tanstack/react-query`, or `@tanstack/react-router`.

- **Verification gates.** Before reporting done, pass `pnpm generate:api && git diff --exit-code src/shared/api/generated`, `pnpm typecheck`, `pnpm biome ci --error-on-warnings .`, `pnpm test`, and `pnpm build` (checking `git diff --exit-code src/routeTree.gen.ts`; regenerate `src/routeTree.gen.ts` via `pnpm build`, not `tsr generate`).

- **Commit conventions, releases, and branch protection.** Follow Conventional Commits 1.0.0 (enforced locally via Lefthook and remotely via PR title linting); direct pushes to `main` are blocked unless `ALLOW_DIRECT_MAIN_PUSH=1`. Automated releases and container publishing run via Release-Please (`.github/workflows/release.yml`, `ADR-0010`).

## Context pointers

- `CODING_STANDARDS.md`: consult during code review or `/interrogate` for stateful-UI, optimistic-mutation, and keyboard/modal judgement rules.
- `GEMINI.md`: consult when debugging FSD auth-session bridge, TanStack Form concurrent submits, SSE mutation flush timing, React 19 client hydration hooks, Docker `lefthook`, or Release-Please `CHANGELOG.md` formatting.
- `GLOSSARY.md`: consult when naming layers, feature slices, segments, ports, adapters, contracts, defects, design tokens, theme presets, field primitives, or test harnesses.
- `../DESIGN.md`: consult when building or modifying UI components, layouts, typography, surface hierarchy, overlays, motion, or Appearance tokens (`src/styles/theme.css`).
- `docs/architecture.md`: consult when editing `getRouter` / `createAppRuntime`, `customFetch` / `defineContract`, `authSessionQueryOptions`, `ObservabilityPort` adapters, or `server.mjs`.
- `docs/development.md`: consult when onboarding from template, rebranding or pruning slices, adding environment variables, syncing OpenAPI specs, scaffolding a `Feature Slice`, or writing tests.
- `docs/adr/`: consult before changing FSD layer rules, Orval/Effect contracts, Better Auth guards, telemetry, Tailwind v4 tokens, `shadcn/ui` forms, Vitest harnesses, CI/Docker, or release pipeline / git governance (`ADR-0001` through `ADR-0010`).
