---
name: verify-progress-mutations
description: Formally verify Kora's concurrent optimistic step-progress mutations (per-step MutationObserver serialization, skippedSuccess reconciliation, rollback, and sticky quiz protection) with TLA+ and Flow Studio. Use whenever changing web/src/features/progress/model/progress-mutations.ts or web/src/features/progress/model/optimistic.ts.
---

# Verify Progress Mutations

Formally model-check concurrent optimistic step completion updates across dependent steps (`s1` manual toggle and `s2` quiz-gated step) to ensure optimistic cache state reconciles with the server and sticky quiz completions never untick.

## 1. Check whether your change touches covered code

**Sync commit:** `c20a25e`

Run from the repository root:

```sh
git diff c20a25e -- \
  web/src/features/progress/model/progress-mutations.ts \
  web/src/features/progress/model/optimistic.ts
```

### Coverage record (verified at `c20a25e`)

| Source file | Functions / symbols | Model actions |
|---|---|---|
| `web/src/features/progress/model/progress-mutations.ts` | `useCompletionActions`, `updateStepDetailOptimistically`, `invalidateRelatedPathQueries`, per-step `MutationObserver` & `skippedSuccess` tracking | `StartTickS1`, `StartUntickS1`, `StartQuizPassS2`, `StartOverrideS2`, `SettleS1Success`, `SettleS1Error`, `SettleS2Success`, `SettleS2Error` |
| `web/src/features/progress/model/optimistic.ts` | `applyTick`, `applyUntick`, `updateStepCompletion`, `recomputeLockAndCurrent` | Lock guard (`s1Opt = "manual"`), sticky quiz non-untickability, optimistic-to-server convergence |

If your change modifies mutation serialization, `skippedSuccess` settlement logic, rollback semantics, lock checks, or sticky quiz rules, update `.agents/skills/verify-progress-mutations/model/ProgressMutations.tla` to match the code before re-running the check.

## 2. Properties verified

| Invariant | Promise | Harm if broken |
|---|---|---|
| `StickyQuizNeverUnticked` | Once `s2Server = "quiz"`, `s2Opt` stays `"quiz"`. | UI falsely shows a quiz-passed step as unticked or allows overriding sticky credit. |
| `QuiescentCacheMatchesServer` | When both steps are idle, `s1Opt = s1Server` and `s2Opt = s2Server`. | Optimistic cache permanently diverges from server state after overlapping requests settle. |
| `NoSkippedFlagWhileBothIdle` | When both steps are idle, `s1Skipped` and `s2Skipped` are both `FALSE`. | Stale `skippedSuccess` flags suppress future cache reconciliations. |
| `InFlightMatchesOptimistic` | Every active in-flight mutation matches its expected optimistic step value. | Error rollback or UI spinner state disagrees with the request actually in flight. |
| `TypeOK` / `Deadlock` | Variables stay in domain and concurrent mutations can always settle cleanly. | Impossible states or stuck mutation queues. |

## 3. Run the check

1. **Flow Studio CLI check (default):**

   ```sh
   pnpm --dir tools/flow-studio check:models
   ```

   At sync commit `c20a25e`, `ProgressMutations.tla` explores **`38` distinct states and `100` transitions** with **0 errors** (6/6 invariants hold, 3/3 scenarios pass, zero dead/stuttering actions).

2. **Java TLC cross-check (optional):** Start Flow Studio (`pnpm --dir tools/flow-studio dev`), open `http://127.0.0.1:4311`, select **Concurrent Optimistic Progress Mutations** (`⌘K`), and run TLC cross-check (or invoke `/statechart` against `.agents/skills/verify-progress-mutations/model/ProgressMutations.{tla,cfg,view.mjs}` outputting to a scratch dir outside the repo).

## 4. Interpret results and advance sync commit

Never weaken an invariant to pass a broken model.

1. Map each step of a counterexample trace to `progress-mutations.ts` or `optimistic.ts`.
2. Replay the exact sequence in Vitest using the `web/` `Test Harness` (`renderWithProviders` / MSW `server` in `web/src/test/`).
3. **Repro succeeds:** real bug—fix product code and add a regression test. **Repro impossible** due to real TanStack Query / JS ordering guarantees: tighten the model guard citing the exact source line, re-run `check:models`, and verify.
4. Once confirmed in sync, advance **Sync commit** in Section 1 to the new commit SHA.

## 5. Bounds, assumptions, and what is left out

- **Bounds:** 2 dependent steps (`s1` manual, `s2` quiz-gated), 1 serialized in-flight mutation per step (`38` distinct states, `100` transitions).
- **Assumptions:** TanStack Query `scope: { id: stepId }` serializes mutations per step; server updates are authoritative on settlement.
- **Left out:** XP/streak DST arithmetic (`tickStreak`/`untickStreak`, covered by unit/PBT tests), HUD single-slot `pendingCommitRef` & deferred resource removals (modeled separately in `web/src/features/progress/model/session-feedback-hud.tla.ts`), and cross-tab cache sync.
