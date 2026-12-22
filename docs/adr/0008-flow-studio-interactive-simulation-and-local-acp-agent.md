---
status: accepted
---

# Interactive Flow Simulation, Extended View Contracts, Narrow TDD Test Writes, and Local ACP/MCP Agent in Flow Studio

Kora Flow Studio (`tools/flow-studio/`) will evolve beyond static quotient graphs by retaining a bounded LRU `ConcreteGraphIndex` in `StateStore` (unlocking sub-2 ms interactive Play Mode, shortest-path witnesses, actor sequence diagrams, anti-vacuity checks, and BFS-derived TDD test kits with zero `tla@0.0.24` engine changes), extending `*.view.mjs` backward-compatibly (`actors`, `message`, `scenarios`, `narrate`, `preview`), narrowly allowing human-approved non-overwrite creation of `*.machine.test.ts` and `*.model.test.ts` files in `files.ts`, and powering the in-studio Flow Architect agent via the open **Agent Client Protocol (ACP)** (`@agentclientprotocol/sdk`) paired with a non-destructive loopback **MCP** endpoint (`http://127.0.0.1:4310/mcp`). Driving Flow Architect over local ACP CLIs (`agy acp`, Cursor `agent acp`, `gemini --acp`, or a `FLOW_STUDIO_ACP_COMMAND` override) eliminates API-key management and vendor lock-in while allowing Flow Studio's ACP `requestPermission` handler to auto-approve only its own safe in-memory MCP tools and block arbitrary shell or file writes.

## Considered Options

- **Embed an API-key-backed LLM SDK (`ai` + `@ai-sdk/google`) as the primary Flow Studio agent**: Works and reuses `api/` conventions, but forces dev-only Flow Studio users to provision and bill a separate API key when they already have authenticated local coding agents (`agy`, Cursor, Gemini CLI), and adds vendor/SDK coupling. Rejected as the primary path; keeping a thin `AgentRunner` seam preserves the option to add an API-key adapter later if ever needed.
- **Create a separate `*.studio.mjs` sidecar file for actors, scenarios, and UI previews**: Keeps `*.view.mjs` minimal, but fragments presentation metadata across two JS files per model. Rejected because `/statechart` safely ignores unknown exports on `*.view.mjs` and Flow Studio already evaluates `*.view.mjs` inside a strict `node:vm` sandbox.
- **Keep `files.ts` locked strictly to model files and export generated Vitest skeletons via Copy/Download only**: Avoids extending the write allowlist, but adds manual friction to the "Scheme → Verify → Promote to Red TDD" loop. Rejected in favor of narrowly allowing `*.machine.test.ts` and `*.model.test.ts` under repo test paths with `create: true` (non-overwrite default) and mandatory human diff approval.
- **Let MCP tools write files to disk directly**: Duplicates the native file-editing and approval UIs already built into Antigravity, Cursor, and other coding agents while widening the loopback write surface. Rejected; `/mcp` remains strictly non-destructive (read, check, simulate, vacuity-audit, and return generated model/TDD kit payloads).
- **Polyfill Tier B NDJSON `TraceSpec` validation inside `tla@0.0.24`**: Blocked by unverified `IOUtils`/`JsonDeserialize` parity in `tla@0.0.24`; Phase 3 delegates Tier B NDJSON trace validation and cross-checking directly to Kora's pinned Java TLC (`tla2tools.jar`).

## Consequences

- `tools/flow-studio/server/state-store.ts` retains a bounded LRU `ConcreteGraphIndex` (`states`, `transitions` with `actionSignature`, adjacency, and `coverage: 1` metrics), and any truncated run (`stats.truncated === true`) must mark missing witnesses and dead-action diagnostics as bounded/incomplete.
- `pnpm --dir tools/flow-studio check:models` in CI will fail on broken named `scenarios` in `*.view.mjs` and dead actions (`generated === 0`), while treating stuttering or BFS-shadowed actions (`from !== to` > 0 or explicit terminal stuttering) as non-blocking warnings.
- New flows default to **Tier A** (`*.machine.ts` with verified `step*` GREEN + stubbed `transition*` effects RED, `*.tla.ts`, `*.view.mjs`, and `*.machine.test.ts`), with **Tier B** (`.tla` + `.cfg` + `.view.mjs` + `*.model.test.ts`) as an explicit opt-in for multi-actor async/DB/LLM concurrency.
- Phase 2 mounts non-destructive `/mcp` (Streamable HTTP on `127.0.0.1:4310`) alongside the local ACP client (`agy acp` default when installed, auto-detecting Cursor `agent acp` and `gemini --acp`, plus `FLOW_STUDIO_ACP_COMMAND`), making switching between Antigravity, Cursor, and other ACP/MCP tools seamless with zero code changes and zero API keys.
- Phase 3 (blocked on Phases 1–2) focuses on Tier B NDJSON Trace Validation and one-click Java TLC cross-checking, while Kora's root `GLOSSARY.md` remains strictly learner-facing per ADR-0007.
