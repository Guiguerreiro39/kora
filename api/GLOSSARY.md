# Kora API — Code Glossary

Code-level architectural vocabulary for `kora-api` (Hono, Zod OpenAPI, Better Auth, and Drizzle ORM on PostgreSQL 17). For Kora product domain terms (**Path**, **Chapter**, **Step**, **Intake**, **Learner**, **XP**, **Badge**, **Streak**), see [the root glossary](../GLOSSARY.md).

## Language

**Feature Module**:
A self-contained vertical slice under `src/modules/<feature>/` owning HTTP routes, handlers, orchestration logic, repository `Port`, validation schemas, and unit tests for one capability.
_Avoid_: Route group, domain, plugin, service (reserve `*.service.ts` strictly for a module's internal orchestration file)

**Core**:
The driver-agnostic platform kernel under `src/core/` providing the Hono router factory, `AppBindings`, OpenAPI setup, env config, error taxonomy, shared middlewares, and port interfaces.
_Avoid_: Lib, utils, shared, framework

**Infra**:
Concrete driver implementations and zero-dependency dev/test stand-ins under `src/infra/` that satisfy Core ports, plus `createContainer` wiring.
_Avoid_: Providers, drivers, external

**Port**:
A narrow TypeScript interface in `src/core/ports/` (or module-declared repository interface) defining a seam without coupling callers to a concrete driver.
_Avoid_: Client, gateway

**Adapter**:
A concrete implementation in `src/infra/` (production driver or in-memory/local test fallback) that satisfies a Port.
_Avoid_: Driver, plugin, mock (reserve mock for test-framework spies)

**Composition Root**:
The assembly layer (`createContainer` in `src/infra/container.ts` and `createApp(deps)` in `src/app.ts` building the Hono application and RPC `AppType`) where concrete Adapters are wired into Feature Modules.
_Avoid_: Bootstrap, wiring, registry

**PlatformDeps**:
The shared dependency bundle of Core `Port`s, validated `env`, `logger`, and `isShuttingDown` passed into `createApp(deps)` and narrowed per Feature Module (`Deps`).
_Avoid_: AppDeps, ContextDeps, Services, Container (when inside modules)

**Container**:
The owned runtime instance (`PlatformDeps` plus `close(): Promise<void>`) returned by `createContainer(env)` for the process entrypoint (`src/index.ts`) and test helpers to manage adapter teardown.
_Avoid_: Registry, Singleton, PlatformDeps

**Contract Suite**:
A parameterized Vitest factory under `tests/contracts/` that verifies behavioral parity across every `Adapter` or repository implementing a `Port`.
_Avoid_: Mock suite, adapter unit test

**Release**:
A published semver of this application template, covering that version, its notes, and the container image built for it.
_Avoid_: Deploy, build, npm publish

**Release PR**:
The pull request that proposes the next Release and waits for a human to merge it.
_Avoid_: Version bump, release commit, changeset
