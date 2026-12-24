---
name: flow-studio-modeling
description: Author, update, audit, or promote formal flow models (*.tla.ts, *.machine.ts, *.tla, *.view.mjs) in Kora using Flow Studio MCP (http://127.0.0.1:4310/mcp) or local check:models. Use when modeling a Kora workflow, extracting a pure state machine, running anti-vacuity checks, or promoting a verified model to Red-first Vitest TDD tests.
---

# Flow Studio Modeling

Author small, compositional, human-readable formal models for Kora workflows and verify them with Kora Flow Studio (`tools/flow-studio/`).

## 1. Decide scope and tier

Model **one bounded flow per file set** (`<= 10,000` states for MCP `check_draft`). Decompose multi-feature apps into separate models connected by clear boundary contracts rather than combining unrelated state into a monolith.

| Case | Tier & layout | Baseline |
|---|---|---|
| Single-feature UI or service state machine to import directly into production code | **Tier A**: `<kebab-name>.machine.ts` + `.tla.ts` + `.view.mjs` under `web/src/` or `api/src/` | `web/src/features/progress/model/step-note-autosave.{machine.ts,tla.ts,view.mjs}` |
| Multi-actor concurrency needing Java TLC cross-check or NDJSON trace validation | **Tier B**: `<PascalName>.tla` + `.cfg` + `.view.mjs` under `.agents/skills/<skill>/model/` (place `.model.test.ts` under `api/src/` or `web/src/`) | `.agents/skills/verify-intake-generation/model/IntakeGeneration.{tla,cfg,view.mjs}` |
| Pure unbounded parsers, layouts, or date/math engines | Skip TLA+; cover with `fast-check` property-based tests in Vitest | `web/src/features/progress/model/optimistic.ts` |
| Trivial local disclosure / toggle UI | Skip TLA+; cover with component tests | `web/src/features/progress/ui/path-notes-page.tsx` |

Keep `.tla` files inside `.agents/skills/<skill>/model/` (Flow Studio auto-discovers `.tla` there and `.tla.ts` under `api/src/`, `web/src/`, and `tools/flow-studio/`).

## 2. Author and verify

Start Flow Studio locally when needed via `pnpm --dir tools/flow-studio dev` (UI: `http://127.0.0.1:4311`, loopback MCP: `http://127.0.0.1:4310/mcp`). Saved models appear automatically in Flow Studio on refresh.

### Path A — Flow Studio MCP attached (preferred for live preview & spec-first design)
1. **Calibrate:** Call `list_models`, then `read_model` on the matching baseline above. (`read_model` reads allowlisted model/config/machine/view/test files only; read app `.ts`/`.tsx` files with standard IDE tools or user-supplied specs.)
2. **Brief:** Call `update_flow_brief` with a per-model `sessionId` recording actors, states, triggers, failure/abort/unmount modes, invariants, and must-reach journeys. Before drafting, build a **Boundary & Precondition Inventory**: for every external or server entry point (`signIn`, `mount`, `lazyGet`, `routeEnter`, mutation/SSE responses), list both **cold/empty** and **warm/returning** server states (e.g., 0 paths vs. existing paths, uncached vs. cached, not started vs. already completed). When modeling an existing feature, trace every `if`/query-state/HTTP-status branch in the target route, hook, or service and map each branch 1:1 to model actions (or explicit out-of-scope notes).
3. **Draft & check:** Call `check_draft` in memory (`limits: { maxStates: 10000, timeoutMs: 10000 }`). Pass every imported sibling (such as `./foo.machine.ts`) inside `files`—`tla@0.0.24` runs in `createMemorySystem` with no host disk or npm imports. Continue until `diagnostics` has zero errors, `snapshot.stats.truncated === false`, and every invariant reports `holds`.
4. **Anti-vacuity audit:** Call `audit_draft_vacuity` with `{ modelId }` and resolve all errors, dead actions, failed positive scenarios, and unreached implication antecedents. Check `scenarioCoverage.uncoveredActions` (flagging actions not exercised by any passing scenario) and triage `bfs-shadow` warnings: expected on back/reset/recovery actions (`signOut`, `dismissError`, `visitRoot`), but on a primary forward action (`openPath`, `retakeQuiz`, `sendTurn`) verify whether a direct entry path or warm-state transition is missing. *(Note: when a `.tla.ts` harness delegates to an imported `.machine.ts` duplicating the same guard, `mutant_kills` only mutates `.tla.ts`.)*
5. **Simulate:** Call `simulate_trace` across `initial`, `step` (verify `preview` cards and `"Why blocked?"` guards), `witness` (reach every critical bucket/failure/recovery state), and `walk` (replay end-to-end journeys).
6. **Propose:** Call `propose_save_and_tdd_kit` (zero disk writes; review diffs and save via the Flow Studio UI at `http://127.0.0.1:4311` or editor tools). Tier A preserves authored `.view.mjs` verbatim when present.

### Path B — No MCP attached (local repo authoring)
Complete the same **Boundary & Precondition Inventory** and 1:1 code-branch mapping, write the Tier A or Tier B triplet directly to its allowlisted directory, then verify via `pnpm --dir tools/flow-studio check:models` (use `npm run check:models` in offline/sandboxed shells where Corepack blocks `pnpm`). Triage any `bfs-shadow` warnings on forward actions and review any `scenario coverage` warnings printed by `check:models`.

## 3. Authoring rules and `.view.mjs` bar

- **`.tla.ts`:** Declare flat module-level `let` variables initialized from `createInitial*State()`. **Deterministic-`Init` rule:** unlike raw TLA+ (where `Init` can branch nondeterministically), Tier A starts from one concrete initial state—so any persisted server/environment variable must have distinct entry/load actions for cold vs. warm states (e.g., `signIn` vs. `signInReturning`, `loadEmpty` vs. `loadExisting`) so returning-user journeys are directly reachable. Start every exported action with a leading `if (...) return;` early-return guard (used by guard extraction and mutation audits). Write non-vacuous exported boolean invariants (`if (antecedent) return consequent; return true;`). Follow project TypeScript strictness (`import type`, `allowImportingTsExtensions`) and Biome rules (`kebab-case` under `web/src/`).
- **`.view.mjs`:** Pure JavaScript only (zero `import`, `export ... from`, or `require`). Keep all strings `<= 512` chars with plain text (no HTML tags or `javascript:` URLs). Export:
  - `title`, `colors`, `state(v)`, `group(v)`, `step(action)`
  - `stateDescriptions`, `actionDescriptions`, `invariantDescriptions` covering 100% of quotient buckets, actions, and invariants (`descriptionCoverage.*.missing` empty)
  - `actors`, `message(action, from, to, signature)`, `narrate(action, from, to, signature)`
  - `scenarios` (`>= 2` named positive journeys covering **cold/first-time**, **warm/returning** when persisted state exists, and **error/recovery** paths; exercise every primary user-visible action in at least one passing scenario and explicitly justify any excluded auxiliary/stuttering action such as `Done`)
  - `preview(v)` and `explainDisabled(action, v)`

## 4. Completion gate and production wiring

Done when:
1. `pnpm --dir tools/flow-studio check:models` passes with zero errors, zero broken invariants, zero dead actions, and zero missing view descriptions.
2. Affected project checks pass (`typecheck` + Biome lint in `web/` or `api/`).
3. To bind a **Tier A** model to production code with zero spec-vs-code drift, add an effect-returning `transition*(state, event)` in `*.machine.ts` and refactor the hook/service into a thin effect executor (matching `web/src/features/progress/model/step-note-autosave.ts`).

For deeper reference, see `docs/flow-studio-guide.md` and `docs/research/modeling-web-flows-via-flow-studio-mcp.md`.
