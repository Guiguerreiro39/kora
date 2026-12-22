# Kora Flow Studio

Standalone local tool for visualizing, simulating, verifying, and authoring Kora workflow blueprints (`tla-ts` and TLA+). Excluded from production Docker images.

## Quick start

From the repository root:

```sh
pnpm --dir tools/flow-studio dev
```

- **UI**: `http://127.0.0.1:4311`
- **Server and loopback MCP**: `http://127.0.0.1:4310` (`http://127.0.0.1:4310/mcp`)

## User guide

Read the plain-English walkthrough in [docs/flow-studio-guide.md](../../docs/flow-studio-guide.md).

## Verification

Run inside `tools/flow-studio/`:

```sh
pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm check:models
```
