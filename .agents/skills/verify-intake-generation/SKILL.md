---
name: verify-intake-generation
description: Formally verify Kora's async Draft Path generation and Intake lifecycle (DB state, in-memory IntakeGenerationRegistry, and draft_path AI quota reservations) with TLA+/TLC. Use whenever changing api/src/modules/intakes/intakes.service.ts, api/src/infra/db/repositories/drizzle-intake.repository.ts, api/src/core/intake-generation-registry.ts, api/src/core/ai-quota.ts, or api/src/infra/db/repositories/drizzle-ai-quota.repository.ts.
---

# Verify Intake Generation

Formally model-check Kora's async **Draft Path** generation and **Intake** lifecycle across all concurrent interleavings of generation start, worker completion/failure, stale recovery, Discard, and Start Path.

## 1. Check whether your change touches covered code

**Sync commit:** `fb92074`

Run this from the repository root to see whether covered code changed since the last confirmed sync:

```sh
git diff fb92074 -- \
  api/src/modules/intakes/intakes.service.ts \
  api/src/infra/db/repositories/drizzle-intake.repository.ts \
  api/src/core/intake-generation-registry.ts \
  api/src/core/ai-quota.ts \
  api/src/infra/db/repositories/drizzle-ai-quota.repository.ts
```

### Coverage record (verified at `fb92074`)

| Source file | Functions / lines | Model actions |
|---|---|---|
| `api/src/modules/intakes/intakes.service.ts` | `recoverLearnerStaleIfNeeded` (`L672-L696`), `startBackgroundGeneration` (`L739-L782`, `L1400-L1540`), `enqueueBackgroundGeneration` (`L1542-L1628`), `discardIntake` (`L1686-L1716`), `startPath` (`L1937-L1972`) | `ReserveQuota`, `ClaimGenerationSuccess`, `ClaimGenerationRejected`, `RegisterWorker`, `VerifyRunActive`, `WorkerFinishPipeline`, `WorkerCompleteDb`, `WorkerAbortOrFail`, `WorkerSettleFail`, `StaleRecoverDb`, `StaleRecoverAbort`, `DiscardDb`, `TerminalAbort`, `StartPathValidate`, `StartPathCommit` |
| `api/src/infra/db/repositories/drizzle-intake.repository.ts` | `startGeneration` (`L448-L497`), `isGenerationRunActive` (`L544-L557`), `completeGeneration` (`L559-L596`), `failGeneration` (`L598-L634`), `recoverStaleGenerations` (`L649-L683`), `discard` (`L685-L710`), `startPathTransaction` (`L712-L868`) | DB predicates (`generation_started_at = expectedStartedAt`, `generation_status != 'generating'`, lock-scoped `getStartedAt`), and atomic state transitions inside the actions above |
| `api/src/core/intake-generation-registry.ts` | `createIntakeGenerationRegistry` (`L35-L155`) | `regRunId` run-identity-scoped `register` (`existing.startedAt > entry.startedAt`), `beginStart`/`beginDiscard`, `abort` (`onlyIfStartedBefore`, `abortPendingStarts`), and `delete` transitions |
| `api/src/core/ai-quota.ts` | `reserveSlot` (`L115-L133`), `releaseSlot` (`L135-L137`) | `quotaHeld` reserve/refund transitions |
| `api/src/infra/db/repositories/drizzle-ai-quota.repository.ts` | `tryReserveEvent` (`L50-L76`), `deleteEvent` (`L78-L82`) | Atomic quota limit guard (`Cardinality(quotaHeld) < QuotaLimit`) |

If your change alters any `WHERE` predicate, transaction boundary, `await` ordering, `registry` call, or quota reservation/refund path in these files, update `.agents/skills/verify-intake-generation/model/IntakeGeneration.tla` to match the code before running the check.

## 2. Properties verified

| Invariant | Promise | Harm if broken |
|---|---|---|
| `AtMostOnePathPerIntake` | A single **Intake** can create at most one **Path**. | Double-clicking Start Path creates duplicate **Paths** for the same **Intake**. |
| `QuotaConservation` | Active `draft_path` quota reservations never exceed `QuotaLimit`, and once all runs settle, no failed, rejected, discarded, or superseded run still holds a quota slot. | Failed or cancelled generations silently exhaust the **Learner**'s scarce `draft_path` AI quota until the rolling window expires. |
| `NoTerminalWhileGenerating` | A `completed` or `discarded` **Intake** never has `generation_status = "generating"`. | A started **Path**'s **Intake** stays stuck in `"generating"` while an unaborted LLM job keeps burning quota. |
| `NoStaleRunOverwrite` | A background worker from an earlier run never completes or fails a newer run's `"generating"` row (optimistic run-identity isolation, `api/CODING_STANDARDS.md §4`). | A late stale worker overwrites a fresh retry with an old **Draft Path** or marks the active retry `"failed"`. |
| `NoOrphanedGeneratingRow` | Whenever PostgreSQL says an `in_progress` **Intake** is `"generating"` for `generation_started_at`, the run owning that timestamp has not already terminated. | The **Learner** is stuck on `"Generating..."` with zero background work happening until the 10-minute `DEFAULT_STALE_GENERATION_MS` timeout. |
| `NoUnabortedWorkerOnTerminalIntake` | Once Discard or Start Path completes on an **Intake** (post-commit registry abort done), no background worker runs unaborted against that terminal **Intake**. | After clicking Discard or Start Path, a background worker still runs Passes 1–3, burning AI spend and holding quota for up to 6 minutes. |

## 3. Run the check

1. **Read every result with `/statechart`.** Run the `/statechart` skill against:
   - Spec: `.agents/skills/verify-intake-generation/model/IntakeGeneration.tla`
   - Config: `.agents/skills/verify-intake-generation/model/IntakeGeneration.cfg`
   - View: `.agents/skills/verify-intake-generation/model/IntakeGeneration.view.mjs`

   `/statechart` runs pinned TLC (`tla2tools.jar` `1.7.4` on Java 25), reports every broken invariant as its shortest path in plain words, and draws the statechart when all invariants pass within the chart budget. Always direct `/statechart` output to a scratch directory outside this checkout so generated charts are never committed.

2. **Quick CLI check (optional):** You can also run TLC directly with one command from the repository root:

   ```sh
   .agents/skills/verify-intake-generation/scripts/check.sh
   ```

   This uses `mise` (`tla2tools.jar` `1.7.4` + `java@temurin-25`), or `$TLA2TOOLS` and `$JAVA` when set. At sync commit `fb92074`, TLC checks all `3,169` distinct reachable states in ~1s with **0 errors** (all 6 domain invariants + `TypeOK` + `NoDeadlock` pass).

## 4. Interpret results: real bug vs. modeling error

Never weaken an invariant to make TLC pass, and never assume a counterexample is a bug without replaying it against the real code.

1. **Read the counterexample** from `/statechart` (one numbered step per action) and map each step to its cited lines in Section 1.
2. **Replay the exact sequence against real Kora code** using `createIntakeService` + `createDrizzleIntakeRepository` + `createAiQuotaService` on `:memory:` PGlite (following the harness in `api/src/modules/intakes/intakes-concurrency.test.ts` via `cd api && ./node_modules/.bin/vitest run --project unit src/modules/intakes/intakes-concurrency.test.ts`), pausing at the real `await` boundaries shown in the trace.
3. **Decide:**
   - **Repro succeeds:** It is a **real bug**. Report the invariant, the plain-English steps, and the affected lines (or fix the product code and add a regression test to `intakes-concurrency.test.ts`).
   - **Repro cannot occur** because a real SQL lock, transaction, or synchronous code path prevents a transition the model allowed: It is a **modeling error**. Tighten the model's action guard to match the real code (citing the exact line), re-run `/statechart`, and confirm the corrected model still catches real breaks.

## 5. Update the verification and advance the sync commit

When you intentionally change covered code:
1. Update `.agents/skills/verify-intake-generation/model/IntakeGeneration.tla` (and `IntakeGeneration.view.mjs` if new stages or states were added) so every action matches the real `await` boundaries and SQL `WHERE` clauses.
2. Update the coverage table in Section 1 with any new line ranges or files.
3. Re-run `/statechart` and confirm all invariants hold (and replay any violation against real code).
4. Only after confirming the model accurately describes the code at the new commit, update **Sync commit** in Section 1 and the header comment of `IntakeGeneration.tla` to the new commit SHA (or run `/maintain-formal-verification-skill`).

## 6. Bounds, assumptions, and what is left out

- **Bounds:** 1 **Learner**, 1 **Intake**, `MaxRuns = 2` generation attempts, `QuotaLimit = 2` `draft_path` quota slots, up to 2 concurrent `startPath` callers (`3,169` distinct reachable states).
- **Assumptions:** PostgreSQL transactions and single `UPDATE ... RETURNING` statements are atomic; `pg_advisory_xact_lock` serializes `tryReserveEvent`; `SELECT ... FOR UPDATE` on `"user"` serializes `startGeneration` and orders `getStartedAt()` monotonically across claims.
- **Left out:**
  - Multi-Intake per-Learner concurrency cap (`MAX_CONCURRENT_GENERATIONS_PER_LEARNER = 2` across 2+ distinct Intakes).
  - Multi-process deployments (two API containers with separate in-memory `IntakeGenerationRegistry` instances).
  - Internal Pass 1/2/3 chapter worker pool (`runWithConcurrency`) and throttled `generationProgressJson` telemetry writes (`updateGenerationProgress` / `updateGenerationAttempt`, which already carry `expectedStartedAt`).
  - Server graceful shutdown (`registry.shutdown`) and startup `recoverOrphanedGenerations`.
  - Streaming `intake_chat` quota accounting (`prepareOpenerStream` / `prepareMessageStream`).
