# Kora Web

Frontend for **Kora**, built with TanStack Start (React 19 SSR), Effect, and OpenAPI contracts paired with the Kora API (`api/`).

## Tech Stack

- **Framework & Routing**: [TanStack Start](https://tanstack.com/start) (React 19 SSR) + [TanStack Router](https://tanstack.com/router) with pathless session guards and search validation.
- **State & Forms**: [TanStack Query](https://tanstack.com/query) (isomorphic hydration) + [TanStack Form](https://tanstack.com/form) with Effect StandardSchemaV1.
- **Contracts & Errors**: [Effect](https://effect.website) schemas, 11 status `Data.TaggedError` classes, and [Orval](https://orval.dev) codegen from `openapi.json`.
- **Authentication**: [Better Auth](https://better-auth.com) isomorphic cookie forwarding across SSR and browser requests.
- **Design System**: [Tailwind CSS v4](https://tailwindcss.com) semantic hairline-ledger tokens (`src/styles/theme.css`, [DESIGN.md](../DESIGN.md)) and Radix UI primitives.
- **Quality & Testing**: [Biome 2](https://biomejs.dev) lint/format, [Vitest](https://vitest.dev) 4 boundary harness, and [MSW](https://mswjs.io) v2.
- **Observability**: Pluggable `ObservabilityPort` (Console / Noop / Spy) with W3C `traceparent` and `X-Request-Id` trace correlation.

## Quickstart

```bash
pnpm install       # Install dependencies
pnpm dev           # Start Vite dev server on http://localhost:3001 (proxies /api to :9999)
pnpm test          # Run Vitest unit and boundary suites
pnpm build         # Build production client and server bundles
```

## Project Scripts

| Script          | Command                                | Purpose                                                                |
| :-------------- | :------------------------------------- | :--------------------------------------------------------------------- |
| `dev`           | `vite dev`                             | Start development server with HMR on port `3001`                       |
| `build`         | `vite build`                           | Build production client (`dist/client`) and SSR server (`dist/server`) |
| `start`         | `node server.mjs`                      | Run Node 24 production server with static serving & `/api` proxy       |
| `serve`         | `vite preview`                         | Preview production build locally via Vite                              |
| `typecheck`     | `tsc --noEmit`                         | Check TypeScript types without emitting artifacts                      |
| `lint`          | `biome check .`                        | Verify code style, imports, and accessibility rules                    |
| `lint:fix`      | `biome check --write .`                | Apply safe auto-fixes for formatting and import sorting                |
| `test`          | `vitest run --project unit`            | Execute unit, contract, and boundary test suites                       |
| `test:watch`    | `vitest --project unit`                | Run Vitest in interactive watch mode                                   |
| `test:coverage` | `vitest run --project unit --coverage` | Generate test coverage report via `@vitest/coverage-v8`                |
| `generate:api`  | `orval`                                | Regenerate API contracts and Effect schemas from `openapi.json`        |
| `sync:api`      | `curl ... && orval`                    | Fetch OpenAPI spec from running Kora API (`:9999`) and regenerate      |

## Route & Feature Slice Architecture

Organized under Feature-Sliced Design (`src/app` -> `src/routes` -> `src/features` -> `src/shared`):

```text
src/
├── app/
│   └── authenticated-layout.tsx   # Authenticated AppShell layout & Quick Switcher
├── routes/
│   ├── __root.tsx                   # Root HTML shell, theme init, router devtools
│   ├── index.tsx                    # Public Landing or active Path / empty-Paths home
│   ├── login.tsx                    # Public sign-in route
│   ├── signup.tsx                   # Public sign-up route (optional invite code)
│   └── _app.tsx                     # Authenticated route guard & Path prefetch
│       ├── _app/new.tsx             # 3-stage Intake & Draft Path review
│       ├── _app/settings.tsx        # Appearance, timezone, quotas, archived Paths
│       └── _app/paths.$pathId.*     # Today, Plan (linear/branching), Steps, Notes, Badges, Intake
└── features/
    ├── auth/                        # Better Auth session, sign-in, sign-up
    ├── intakes/                     # Intake chat, Draft Path generation & revision
    ├── progress/                    # Paths, Chapters, Steps, Study Guides, Tutor, Quizzes, Summaries
    ├── badges/                      # Path milestone Badges & unlock band
    ├── streak/                      # 12-week Streak strip & timezone ledger
    └── settings/                    # Learner preferences, quotas, archived Paths
```

## Documentation

- [Architecture Guide](docs/architecture.md): Runtime composition, FSD layers, Effect contracts, and telemetry.
- [Development Guide](docs/development.md): Dev modes, playbooks, 7-step slice checklist, testing, and env vars.
- [Design System & Tokens](../DESIGN.md): Hairline ledger tokens, surfaces, overlays, and motion rules.
- [Code Glossary](GLOSSARY.md) & [Product Glossary](../GLOSSARY.md): Architectural and domain vocabulary.
- [Architecture Decision Records](docs/adr/): Accepted ADRs (`ADR-0001` through `ADR-0010`).
