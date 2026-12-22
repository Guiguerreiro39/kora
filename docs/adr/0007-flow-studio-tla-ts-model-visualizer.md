---
status: accepted
---

# Standalone Flow Studio for `tla-ts` formal flow modeling and graph visualization

Kora's internal formal flow studio lives as a standalone dev-only pnpm project at `tools/flow-studio/` (matching `api/`, `web/`, and `e2e/`) rather than a route inside `web/`. It pairs an in-browser Monaco editor and interactive `@xyflow/react` + `elkjs` graph canvas with a local `127.0.0.1` Node 24 runner that executes `tla` (`aidenybai/tla-ts`) in-process via its native `stateGraph` callback (`state.getAlias() ?? state.getRecord()`) inside a persistent warm `worker_threads` worker, projecting concrete state spaces through the same `*.view.mjs` quotient contract used by `/statechart` (or zero-config variable grouping when no view exists). Real Kora flows follow a two-tier modeling boundary: pure synchronous reducers (starting with **Note** autosave extracted into `web/src/features/progress/model/step-note-autosave.machine.ts`) compile directly as shared runtime code (`*.tla.ts`), while async database/LLM orchestrations (such as **Intake** **Draft Path** generation in `.agents/skills/verify-intake-generation/model/IntakeGeneration.tla`) remain co-located bounded models with explicit code-line bindings.

## Considered Options

- **Embed Flow Studio as a dev-gated route inside `web/`**: Would reuse Vite config directly, but couples `web/`'s production TanStack Start SSR bundle, route tree, Docker image, and dependency graph to experimental `v0.0.x` `tla` and Monaco Editor, and makes inspecting `api/` and `.agents/skills/` models awkward.
- **IDE-only file watcher without an in-browser editor**: Simpler UI, but breaks rapid interactive "edit guard → break invariant → watch counterexample trace highlight on the graph" exploration inside one browser workspace.
- **Parse CLI `-dump dot,actionlabels` subprocess output for `tla-ts`**: Works, but spawns subprocesses and serializes megabytes of DOT text; `tla`'s in-process `check({ stateGraph, isContinued: true })` captures typed states and actions in ~35 ms warm (~138 ms on `IntakeGeneration.tla`), leaving DOT parsing strictly for optional Java TLC cross-checking.
- **Reuse `web/src/shared/lib/skill-tree-layout.ts` or `@dagrejs/dagre` for graph layout**: Rejected because Kora's skill tree is strictly acyclic and unlabeled, and Dagre struggles with cyclic labeled multigraphs, self-loops, and compound phase groups; `elkjs` (`layered` + `INCLUDE_CHILDREN`) in a Web Worker handles all four natively.

## Consequences

- `tools/flow-studio/` is excluded from production Docker images (`api/`, `web/`) and learner-facing bundles, while reusing `DESIGN.md` tokens (`web/src/styles/theme.css`) so the dev studio shares Kora's visual language.
- Models are auto-discovered across `api/src/**/*.tla.ts`, `web/src/**/*.tla.ts`, and `.agents/skills/*/model/*.tla` with automatic sibling `*.cfg` / `*.view.mjs` pairing; `api/tsconfig.build.json` must exclude `**/*.tla.ts` whenever backend TypeScript models are added.
- In-browser edits evaluate in-memory on a ~500 ms pause (with Auto-run toggle and `Cmd+Enter`) and only write to disk on explicit `Cmd+S` / Save As… against a strict `127.0.0.1`-only allowlist (`*.tla.ts`, `*.machine.ts`, `*.tla`, `*.cfg`, `*.view.mjs` inside repo model directories, with stale-mtime conflict checks).
- A headless `pnpm --dir tools/flow-studio check:models` CLI command and `flow-studio` job in `.github/workflows/ci.yml` verify every discovered model on every PR using the same runner.
- Kora's root `GLOSSARY.md` remains strictly learner-facing product language; formal-studio mechanics live in `tools/flow-studio/` and this ADR.
