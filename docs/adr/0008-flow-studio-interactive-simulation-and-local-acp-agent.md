---
status: accepted
---

# Interactive flow simulation, extended view contracts, narrow TDD test writes, and local ACP/MCP agent in Flow Studio

Kora Flow Studio (`tools/flow-studio/`) retains a bounded LRU `ConcreteGraphIndex` in `StateStore` to support sub-2 ms interactive Play Mode, shortest-path witnesses, actor sequence diagrams, anti-vacuity checks, and BFS-derived TDD test kits without changing the `tla@0.0.24` engine. It extends `*.view.mjs` backward-compatibly (`actors`, `message`, `scenarios`, `narrate`, `preview`), allows human-approved non-overwrite creation of `*.machine.test.ts` and `*.model.test.ts` files in `files.ts`, and runs the in-studio Flow Architect agent over the open Agent Client Protocol (`@agentclientprotocol/sdk`) paired with a non-destructive loopback MCP endpoint (`http://127.0.0.1:4310/mcp`). Local ACP CLIs (`agy acp`, Cursor `agent acp`, `gemini --acp`, or `FLOW_STUDIO_ACP_COMMAND`) require no extra API keys, and Flow Studio's `requestPermission` handler auto-approves only its own in-memory MCP tools while blocking shell commands and direct file writes.

## Considered options

- **Embed an API-key LLM SDK (`ai` + `@ai-sdk/google`) as the primary Flow Studio agent**: Reuses `api/` conventions, but forces dev-only Flow Studio users to provision a separate API key when they already have authenticated local coding agents (`agy`, Cursor, Gemini CLI). Rejected as the primary path. Keeping a thin `AgentRunner` interface leaves room for an API-key adapter later if needed.
- **Create a separate `*.studio.mjs` sidecar file for actors, scenarios, and UI previews**: Keeps `*.view.mjs` minimal, but splits presentation metadata across two JS files per model. Rejected because `/statechart` ignores unknown exports on `*.view.mjs`, and Flow Studio evaluates `*.view.mjs` inside a `node:vm` sandbox.
- **Keep `files.ts` locked to model files and export generated Vitest skeletons via copy/download only**: Avoids extending the write allowlist, but adds manual friction to the verify-to-TDD loop. Rejected in favor of allowing `*.machine.test.ts` and `*.model.test.ts` under `api/src` and `web/src` with `create: true` (non-overwrite default) and explicit human diff approval.
- **Let MCP tools write files to disk directly**: Duplicates the native file-editing and approval UIs in Antigravity, Cursor, and other coding agents while widening the loopback write surface. Rejected. `/mcp` remains non-destructive (read, check, simulate, audit vacuity, and return generated model and TDD kit payloads).
- **Polyfill Tier B NDJSON `TraceSpec` validation inside `tla@0.0.24`**: Blocked by unverified `IOUtils` and `JsonDeserialize` parity in `tla@0.0.24`. Phase 3 delegates Tier B NDJSON trace validation and cross-checking to Kora's pinned Java TLC (`tla2tools.jar`).

## Consequences

- `tools/flow-studio/server/state-store.ts` retains a bounded LRU `ConcreteGraphIndex` (`states`, `transitions` with `actionSignature`, adjacency, and `coverage: 1` metrics). Any truncated run (`stats.truncated === true`) marks missing witnesses and dead-action diagnostics as bounded or incomplete.
- `pnpm --dir tools/flow-studio check:models` fails in CI on broken named `scenarios` in `*.view.mjs` and dead actions (`generated === 0`), and reports stuttering or BFS-shadowed actions as non-blocking warnings.
- New flows default to **Tier A** (`*.machine.ts` with verified `step*` logic and stubbed `transition*` effects, `*.tla.ts`, `*.view.mjs`, and `*.machine.test.ts`). **Tier B** (`.tla`, `.cfg`, `.view.mjs`, and `*.model.test.ts`) is an opt-in path for multi-actor async, database, and LLM concurrency.
- Phase 2 mounts non-destructive `/mcp` (Streamable HTTP on `127.0.0.1:4310`) alongside the local ACP client (`agy acp` default when installed, auto-detecting Cursor `agent acp` and `gemini --acp`, plus `FLOW_STUDIO_ACP_COMMAND`).
- Phase 3 (blocked on Phases 1 and 2) adds Tier B NDJSON trace validation and Java TLC cross-checking. Kora's root `GLOSSARY.md` remains learner-facing per ADR-0007.
