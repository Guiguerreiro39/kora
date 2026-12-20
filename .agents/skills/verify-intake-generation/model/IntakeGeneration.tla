--------------------------- MODULE IntakeGeneration ---------------------------
(*
 * Formal model of Kora's async Draft Path generation and Intake lifecycle.
 *
 * Covered source files (verified at sync commit 3f2f7f3):
 *   - api/src/modules/intakes/intakes.service.ts
 *   - api/src/infra/db/repositories/drizzle-intake.repository.ts
 *   - api/src/core/intake-generation-registry.ts
 *   - api/src/core/ai-quota.ts
 *   - api/src/infra/db/repositories/drizzle-ai-quota.repository.ts
 *
 * Scope:
 *   - Single Learner, single Intake, up to MaxRuns generation attempts
 *     with QuotaLimit draft_path AI quota slots, concurrent Discard, concurrent
 *     Start Path (up to 2 callers), and concurrent Stale Recovery.
 *   - Every indivisible action corresponds to an indivisible step (single SQL
 *     statement/transaction or synchronous JS segment between await boundaries)
 *     in the code cited beside each action.
 *)

EXTENDS Integers, FiniteSets

CONSTANTS
    MaxRuns,     \* Upper bound on generation attempts modeled (e.g. 2)
    QuotaLimit   \* draft_path quota limit for this Learner (e.g. 2)

Runs == 1..MaxRuns
RunIds == 0..MaxRuns
AbortReasons == {"none", "discard", "completed", "stale", "superseded"}
RunPcs == {
    "unused",
    "reserved",
    "db_started",
    "verifying_active",
    "running",
    "committing_complete",
    "settling_fail",
    "done"
}

VARIABLES
    \* PostgreSQL `intake` row (api/src/infra/db/schema/intakes.ts:34-51)
    dbStatus,               \* "in_progress" | "completed" | "discarded"
    dbGenStatus,            \* "idle" | "generating" | "failed"
    dbStartedAt,            \* 0 (NULL generation_started_at) or 1..MaxRuns monotonic timestamp
    dbHasDraft,             \* BOOLEAN (draft_path_json IS NOT NULL)
    dbDraftRunId,           \* 0 or r \in Runs whose draft is stored in draft_path_json

    \* PostgreSQL `path` rows created for this Intake (unique on intake_id)
    pathsCreated,           \* Nat (expected <= 1)

    \* PostgreSQL `ai_usage_event` rows for operation = "draft_path"
    quotaHeld,              \* SUBSET Runs (currently unreleased reservations)

    \* In-memory IntakeGenerationRegistry (api/src/core/intake-generation-registry.ts:27)
    regRunId,               \* 0 (absent) or r \in Runs currently stored in active map

    \* Per-run worker state (api/src/modules/intakes/intakes.service.ts)
    nextRun,                \* 1..(MaxRuns + 1)
    nextStartedAt,          \* 1..(MaxRuns + 1) monotonic startedAt assigned inside startGeneration tx
    runPc,                  \* [Runs -> RunPcs]
    runStartedAt,           \* [Runs -> RunIds] (0 before startGeneration commits, then monotonic ts)
    runAborted,             \* [Runs -> AbortReasons] (AbortController.signal)
    runQuotaSettled,        \* [Runs -> BOOLEAN] (closure flag `quotaSettled`)

    \* Concurrent request state
    recoveryCutoffTs,       \* 0 (none pending) or ts representing staleBefore cutoff
                            \* from recoverStaleGenerations before registry.abort runs
    terminalPendingAbort,   \* BOOLEAN: discard() or startPathTransaction() committed terminal
                            \* DB status before registry.abort(id, reason) runs
    startPathPending,       \* 0..2 callers past requireActiveAndIdleIntake,
                            \* before startPathTransaction

    \* Ghost state for safety invariants
    committedRuns,          \* SUBSET Runs that succeeded completeGeneration
    staleOverwriteOccurred  \* BOOLEAN: completeGeneration or failGeneration matched
                            \* a DB row belonging to a different run (dbStartedAt /= runStartedAt[r])

vars == <<
    dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
    pathsCreated, quotaHeld, regRunId,
    nextRun, nextStartedAt, runPc, runStartedAt, runAborted, runQuotaSettled,
    recoveryCutoffTs, terminalPendingAbort, startPathPending,
    committedRuns, staleOverwriteOccurred
>>

Init ==
    /\ dbStatus = "in_progress"
    /\ dbGenStatus = "idle"
    /\ dbStartedAt = 0
    /\ dbHasDraft = FALSE
    /\ dbDraftRunId = 0
    /\ pathsCreated = 0
    /\ quotaHeld = {}
    /\ regRunId = 0
    /\ nextRun = 1
    /\ nextStartedAt = 1
    /\ runPc = [r \in Runs |-> "unused"]
    /\ runStartedAt = [r \in Runs |-> 0]
    /\ runAborted = [r \in Runs |-> "none"]
    /\ runQuotaSettled = [r \in Runs |-> FALSE]
    /\ recoveryCutoffTs = 0
    /\ terminalPendingAbort = FALSE
    /\ startPathPending = 0
    /\ committedRuns = {}
    /\ staleOverwriteOccurred = FALSE

(*
 * Action 1: ReserveQuota
 * intakes.service.ts (enqueueBackgroundGeneration): requireActiveAndIdleIntake + aiQuota.reserveSlot
 * drizzle-ai-quota.repository.ts:50-76 (tryReserveEvent under pg_advisory_xact_lock)
 *)
ReserveQuota ==
    /\ nextRun <= MaxRuns
    /\ dbStatus = "in_progress"
    /\ dbGenStatus /= "generating"
    /\ Cardinality(quotaHeld) < QuotaLimit
    /\ LET r == nextRun IN
       /\ nextRun' = nextRun + 1
       /\ quotaHeld' = quotaHeld \cup {r}
       /\ runPc' = [runPc EXCEPT ![r] = "reserved"]
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, regRunId, nextStartedAt, runStartedAt, runAborted, runQuotaSettled,
        recoveryCutoffTs, terminalPendingAbort, startPathPending,
        committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 2a: ClaimGenerationSuccess
 * drizzle-intake.repository.ts (startGeneration):
 * Acquires SELECT id FROM "user" FOR UPDATE, evaluates getStartedAt() INSIDE
 * the lock (guaranteeing monotonic commit-order timestamps), and atomically
 * transitions generation_status -> 'generating'.
 *)
ClaimGenerationSuccess(r) ==
    /\ runPc[r] = "reserved"
    /\ dbStatus = "in_progress"
    /\ dbGenStatus /= "generating"
    /\ nextStartedAt <= MaxRuns
    /\ LET ts == nextStartedAt IN
       /\ nextStartedAt' = nextStartedAt + 1
       /\ dbGenStatus' = "generating"
       /\ dbStartedAt' = ts
       /\ runStartedAt' = [runStartedAt EXCEPT ![r] = ts]
       /\ runPc' = [runPc EXCEPT ![r] = "db_started"]
    /\ UNCHANGED <<
        dbStatus, dbHasDraft, dbDraftRunId, pathsCreated, quotaHeld, regRunId,
        nextRun, runAborted, runQuotaSettled, recoveryCutoffTs, terminalPendingAbort,
        startPathPending, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 2b: ClaimGenerationRejected
 * intakes.service.ts (enqueueBackgroundGeneration catch):
 * startGeneration returned null; catch releases quota.
 *)
ClaimGenerationRejected(r) ==
    /\ runPc[r] = "reserved"
    /\ ~(dbStatus = "in_progress" /\ dbGenStatus /= "generating")
    /\ quotaHeld' = quotaHeld \ {r}
    /\ runQuotaSettled' = [runQuotaSettled EXCEPT ![r] = TRUE]
    /\ runPc' = [runPc EXCEPT ![r] = "done"]
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, regRunId, nextRun, nextStartedAt, runStartedAt, runAborted,
        recoveryCutoffTs, terminalPendingAbort, startPathPending,
        committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 3a: RegisterWorker
 * intakes.service.ts (startBackgroundGeneration) + intake-generation-registry.ts (register):
 * Registers entry with startedAt = runStartedAt[r] ONLY if existing entry does not
 * have a strictly newer startedAt (existing.startedAt > entry.startedAt).
 * If a strictly newer entry is already registered, aborts this stale run and refunds quota.
 *)
RegisterWorker(r) ==
    /\ runPc[r] = "db_started"
    /\ IF regRunId /= 0 /\ runStartedAt[regRunId] > runStartedAt[r]
       THEN /\ runAborted' = [runAborted EXCEPT ![r] = "superseded"]
            /\ quotaHeld' = IF ~runQuotaSettled[r] THEN quotaHeld \ {r} ELSE quotaHeld
            /\ runQuotaSettled' = [runQuotaSettled EXCEPT ![r] = TRUE]
            /\ runPc' = [runPc EXCEPT ![r] = "done"]
            /\ UNCHANGED regRunId
       ELSE /\ runAborted' = IF regRunId /= 0 /\ runAborted[regRunId] = "none"
                             THEN [runAborted EXCEPT ![regRunId] = "superseded"]
                             ELSE runAborted
            /\ regRunId' = r
            /\ runPc' = [runPc EXCEPT ![r] = "verifying_active"]
            /\ UNCHANGED <<quotaHeld, runQuotaSettled>>
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, nextRun, nextStartedAt, runStartedAt, recoveryCutoffTs,
        terminalPendingAbort, startPathPending, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 3b: VerifyRunActive
 * intakes.service.ts (startBackgroundGeneration run() entry) +
 * drizzle-intake.repository.ts (isGenerationRunActive):
 * Dekker publish-then-recheck: after registering in registry, verifies this run
 * still owns the active DB row and was not aborted before entering Pass 1.
 *)
VerifyRunActive(r) ==
    /\ runPc[r] = "verifying_active"
    /\ IF dbStatus = "in_progress"
          /\ dbGenStatus = "generating"
          /\ dbStartedAt = runStartedAt[r]
          /\ runAborted[r] = "none"
       THEN /\ runPc' = [runPc EXCEPT ![r] = "running"]
            /\ UNCHANGED <<quotaHeld, runQuotaSettled, regRunId>>
       ELSE /\ quotaHeld' = IF ~runQuotaSettled[r] THEN quotaHeld \ {r} ELSE quotaHeld
            /\ runQuotaSettled' = [runQuotaSettled EXCEPT ![r] = TRUE]
            /\ regRunId' = IF regRunId = r THEN 0 ELSE regRunId
            /\ runPc' = [runPc EXCEPT ![r] = "done"]
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, nextRun, nextStartedAt, runStartedAt, runAborted,
        recoveryCutoffTs, terminalPendingAbort, startPathPending,
        committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 4: WorkerFinishPipeline
 * intakes.service.ts: passes pipelineSignal.aborted check, awaits progressChain,
 * and enters saveDraftAndSettleQuota -> completeGeneration.
 *)
WorkerFinishPipeline(r) ==
    /\ runPc[r] = "running"
    /\ runAborted[r] = "none"
    /\ runPc' = [runPc EXCEPT ![r] = "committing_complete"]
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, quotaHeld, regRunId, nextRun, nextStartedAt, runStartedAt,
        runAborted, runQuotaSettled, recoveryCutoffTs, terminalPendingAbort,
        startPathPending, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 5: WorkerCompleteDb
 * intakes.service.ts (saveDraftAndSettleQuota) +
 * drizzle-intake.repository.ts (completeGeneration):
 * WHERE id = intakeId AND learner_id = learnerId
 *   AND status = 'in_progress' AND generation_status = 'generating'
 *   AND generation_started_at = expectedStartedAt
 *)
WorkerCompleteDb(r) ==
    /\ runPc[r] = "committing_complete"
    /\ IF dbStatus = "in_progress" /\ dbGenStatus = "generating" /\ dbStartedAt = runStartedAt[r]
       THEN /\ dbHasDraft' = TRUE
            /\ dbDraftRunId' = r
            /\ dbGenStatus' = "idle"
            /\ dbStartedAt' = 0
            /\ committedRuns' = committedRuns \cup {r}
            /\ staleOverwriteOccurred' = (staleOverwriteOccurred \/ (dbStartedAt /= runStartedAt[r]))
            /\ runQuotaSettled' = [runQuotaSettled EXCEPT ![r] = TRUE]
            /\ UNCHANGED quotaHeld
       ELSE /\ quotaHeld' = IF ~runQuotaSettled[r] THEN quotaHeld \ {r} ELSE quotaHeld
            /\ runQuotaSettled' = [runQuotaSettled EXCEPT ![r] = TRUE]
            /\ UNCHANGED <<dbHasDraft, dbDraftRunId, dbGenStatus, dbStartedAt, committedRuns, staleOverwriteOccurred>>
    /\ regRunId' = IF regRunId = r THEN 0 ELSE regRunId
    /\ runPc' = [runPc EXCEPT ![r] = "done"]
    /\ UNCHANGED <<
        dbStatus, pathsCreated, nextRun, nextStartedAt, runStartedAt, runAborted,
        recoveryCutoffTs, terminalPendingAbort, startPathPending
       >>

(*
 * Action 6: WorkerAbortOrFail
 * intakes.service.ts: observes abort or hits AI/validation/timeout error,
 * enters catch/finally, awaits progressChain.
 *)
WorkerAbortOrFail(r) ==
    /\ runPc[r] = "running"
    /\ runPc' = [runPc EXCEPT ![r] = "settling_fail"]
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, quotaHeld, regRunId, nextRun, nextStartedAt, runStartedAt,
        runAborted, runQuotaSettled, recoveryCutoffTs, terminalPendingAbort,
        startPathPending, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 7: WorkerSettleFail
 * intakes.service.ts + drizzle-intake.repository.ts (failGeneration):
 * Releases quota; if controller.signal was not aborted, calls failGeneration with:
 *   WHERE id = intakeId AND learner_id = learnerId
 *     AND status = 'in_progress' AND generation_status = 'generating'
 *     AND generation_started_at = expectedStartedAt
 *)
WorkerSettleFail(r) ==
    /\ runPc[r] = "settling_fail"
    /\ quotaHeld' = IF ~runQuotaSettled[r] THEN quotaHeld \ {r} ELSE quotaHeld
    /\ runQuotaSettled' = [runQuotaSettled EXCEPT ![r] = TRUE]
    /\ IF runAborted[r] = "none"
          /\ dbStatus = "in_progress"
          /\ dbGenStatus = "generating"
          /\ dbStartedAt = runStartedAt[r]
       THEN /\ dbGenStatus' = "failed"
            /\ dbStartedAt' = 0
            /\ staleOverwriteOccurred' = (staleOverwriteOccurred \/ (dbStartedAt /= runStartedAt[r]))
       ELSE UNCHANGED <<dbGenStatus, dbStartedAt, staleOverwriteOccurred>>
    /\ regRunId' = IF regRunId = r THEN 0 ELSE regRunId
    /\ runPc' = [runPc EXCEPT ![r] = "done"]
    /\ UNCHANGED <<
        dbStatus, dbHasDraft, dbDraftRunId, pathsCreated, nextRun, nextStartedAt,
        runStartedAt, runAborted, recoveryCutoffTs, terminalPendingAbort,
        startPathPending, committedRuns
       >>

(*
 * Action 8a: StaleRecoverDb
 * intakes.service.ts (recoverLearnerStaleIfNeeded) +
 * drizzle-intake.repository.ts (recoverStaleGenerations):
 * Matches WHERE status = 'in_progress' AND generation_status = 'generating'
 * AND generation_started_at <= staleBefore. Records cutoff timestamp = dbStartedAt.
 *)
StaleRecoverDb ==
    /\ recoveryCutoffTs = 0
    /\ dbStatus = "in_progress"
    /\ dbGenStatus = "generating"
    /\ dbStartedAt /= 0
    /\ recoveryCutoffTs' = dbStartedAt
    /\ dbGenStatus' = "failed"
    /\ dbStartedAt' = 0
    /\ UNCHANGED <<
        dbStatus, dbHasDraft, dbDraftRunId, pathsCreated, quotaHeld, regRunId,
        nextRun, nextStartedAt, runPc, runStartedAt, runAborted, runQuotaSettled,
        terminalPendingAbort, startPathPending, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 8b: StaleRecoverAbort
 * intakes.service.ts (recoverLearnerStaleIfNeeded) +
 * intake-generation-registry.ts (abort with startedAtAtOrBefore = staleBefore):
 * Only aborts regRunId if runStartedAt[regRunId] <= recoveryCutoffTs.
 *)
StaleRecoverAbort ==
    /\ recoveryCutoffTs /= 0
    /\ IF regRunId /= 0 /\ runStartedAt[regRunId] <= recoveryCutoffTs
       THEN /\ runAborted' = IF runAborted[regRunId] = "none"
                             THEN [runAborted EXCEPT ![regRunId] = "stale"]
                             ELSE runAborted
            /\ quotaHeld' = IF ~runQuotaSettled[regRunId]
                            THEN quotaHeld \ {regRunId}
                            ELSE quotaHeld
            /\ runQuotaSettled' = [runQuotaSettled EXCEPT ![regRunId] = TRUE]
       ELSE UNCHANGED <<runAborted, quotaHeld, runQuotaSettled>>
    /\ recoveryCutoffTs' = 0
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, regRunId, nextRun, nextStartedAt, runPc, runStartedAt,
        terminalPendingAbort, startPathPending, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 9a: DiscardDb
 * intakes.service.ts (discardIntake) + drizzle-intake.repository.ts (discard):
 * Dekker write-DB-first: marks Intake discarded in DB before aborting registry.
 *)
DiscardDb ==
    /\ ~terminalPendingAbort
    /\ dbStatus = "in_progress"
    /\ dbStatus' = "discarded"
    /\ dbGenStatus' = "idle"
    /\ dbStartedAt' = 0
    /\ terminalPendingAbort' = TRUE
    /\ UNCHANGED <<
        dbHasDraft, dbDraftRunId, pathsCreated, quotaHeld, regRunId, nextRun,
        nextStartedAt, runPc, runStartedAt, runAborted, runQuotaSettled,
        recoveryCutoffTs, startPathPending, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 9b: TerminalAbort
 * intakes.service.ts (discardIntake & startPath post-commit cleanup):
 * Aborts any currently registered entry for the terminal Intake and releases its quota.
 *)
TerminalAbort ==
    /\ terminalPendingAbort
    /\ LET reason == IF dbStatus = "completed" THEN "completed" ELSE "discard" IN
       IF regRunId /= 0
       THEN /\ runAborted' = IF runAborted[regRunId] = "none"
                             THEN [runAborted EXCEPT ![regRunId] = reason]
                             ELSE runAborted
            /\ quotaHeld' = IF ~runQuotaSettled[regRunId]
                            THEN quotaHeld \ {regRunId}
                            ELSE quotaHeld
            /\ runQuotaSettled' = [runQuotaSettled EXCEPT ![regRunId] = TRUE]
       ELSE UNCHANGED <<runAborted, quotaHeld, runQuotaSettled>>
    /\ terminalPendingAbort' = FALSE
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, regRunId, nextRun, nextStartedAt, runPc, runStartedAt,
        recoveryCutoffTs, startPathPending, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 10a: StartPathValidate
 * intakes.service.ts (startPath): requireActiveAndIdleIntake + draft validation
 *)
StartPathValidate ==
    /\ startPathPending < 2
    /\ dbStatus = "in_progress"
    /\ dbGenStatus /= "generating"
    /\ dbHasDraft = TRUE
    /\ startPathPending' = startPathPending + 1
    /\ UNCHANGED <<
        dbStatus, dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId,
        pathsCreated, quotaHeld, regRunId, nextRun, nextStartedAt, runPc,
        runStartedAt, runAborted, runQuotaSettled, recoveryCutoffTs,
        terminalPendingAbort, committedRuns, staleOverwriteOccurred
       >>

(*
 * Action 10b: StartPathCommit
 * drizzle-intake.repository.ts (startPathTransaction) + intakes.service.ts (startPath):
 * Atomically claims:
 *   WHERE id = intakeId AND learner_id = learnerId
 *     AND status = 'in_progress' AND generation_status != 'generating'
 * Then schedules TerminalAbort (registry.abort(intakeId, "completed")).
 *)
StartPathCommit ==
    /\ startPathPending > 0
    /\ IF dbStatus = "in_progress" /\ dbGenStatus /= "generating"
       THEN /\ dbStatus' = "completed"
            /\ pathsCreated' = pathsCreated + 1
            /\ terminalPendingAbort' = TRUE
       ELSE UNCHANGED <<dbStatus, pathsCreated, terminalPendingAbort>>
    /\ startPathPending' = startPathPending - 1
    /\ UNCHANGED <<
        dbGenStatus, dbStartedAt, dbHasDraft, dbDraftRunId, quotaHeld, regRunId,
        nextRun, nextStartedAt, runPc, runStartedAt, runAborted, runQuotaSettled,
        recoveryCutoffTs, committedRuns, staleOverwriteOccurred
       >>

Quiescent ==
    /\ recoveryCutoffTs = 0
    /\ ~terminalPendingAbort
    /\ startPathPending = 0
    /\ \A r \in Runs : runPc[r] \in {"unused", "done"}

Done ==
    /\ Quiescent
    /\ (dbStatus \in {"completed", "discarded"} \/ nextRun > MaxRuns)
    /\ UNCHANGED vars

Next ==
    \/ ReserveQuota
    \/ \E r \in Runs : ClaimGenerationSuccess(r)
    \/ \E r \in Runs : ClaimGenerationRejected(r)
    \/ \E r \in Runs : RegisterWorker(r)
    \/ \E r \in Runs : VerifyRunActive(r)
    \/ \E r \in Runs : WorkerFinishPipeline(r)
    \/ \E r \in Runs : WorkerCompleteDb(r)
    \/ \E r \in Runs : WorkerAbortOrFail(r)
    \/ \E r \in Runs : WorkerSettleFail(r)
    \/ StaleRecoverDb
    \/ StaleRecoverAbort
    \/ DiscardDb
    \/ TerminalAbort
    \/ StartPathValidate
    \/ StartPathCommit
    \/ Done

Spec == Init /\ [][Next]_vars

(* ============================= INVARIANTS ============================= *)

TypeOK ==
    /\ dbStatus \in {"in_progress", "completed", "discarded"}
    /\ dbGenStatus \in {"idle", "generating", "failed"}
    /\ dbStartedAt \in RunIds
    /\ dbHasDraft \in BOOLEAN
    /\ dbDraftRunId \in RunIds
    /\ pathsCreated \in 0..2
    /\ quotaHeld \subseteq Runs
    /\ regRunId \in RunIds
    /\ nextRun \in 1..(MaxRuns + 1)
    /\ nextStartedAt \in 1..(MaxRuns + 1)
    /\ runPc \in [Runs -> RunPcs]
    /\ runStartedAt \in [Runs -> RunIds]
    /\ runAborted \in [Runs -> AbortReasons]
    /\ runQuotaSettled \in [Runs -> BOOLEAN]
    /\ recoveryCutoffTs \in RunIds
    /\ terminalPendingAbort \in BOOLEAN
    /\ startPathPending \in 0..2
    /\ committedRuns \subseteq Runs
    /\ staleOverwriteOccurred \in BOOLEAN

\* 1. At most one Path can ever be created from a single Intake.
AtMostOnePathPerIntake ==
    pathsCreated <= 1

\* 2. Active draft_path quota reservations never exceed QuotaLimit, and once all
\*    runs finish, no failed/discarded/superseded run leaks a quota slot.
QuotaConservation ==
    /\ Cardinality(quotaHeld) <= QuotaLimit
    /\ Quiescent => (quotaHeld \subseteq committedRuns)

\* 3. A completed or discarded Intake must never remain in generation_status = "generating".
NoTerminalWhileGenerating ==
    dbStatus \in {"completed", "discarded"} => dbGenStatus /= "generating"

\* 4. Optimistic run-identity isolation (api/CODING_STANDARDS.md §4):
\*    a stale worker from an earlier run must never complete or fail a newer run's DB row.
NoStaleRunOverwrite ==
    ~staleOverwriteOccurred

\* 5. Whenever the DB claims a run is actively "generating" on an in_progress Intake,
\*    the run owning that generation_started_at has not already terminated ("done").
NoOrphanedGeneratingRow ==
    (dbStatus = "in_progress" /\ dbGenStatus = "generating" /\ dbStartedAt /= 0)
        => \E r \in Runs : runStartedAt[r] = dbStartedAt /\ runPc[r] /= "done"

\* 6. Once Discard or Start Path completes on an Intake (post-commit abort done),
\*    no background worker runs unaborted against that terminal Intake.
NoUnabortedWorkerOnTerminalIntake ==
    (~terminalPendingAbort /\ dbStatus \in {"completed", "discarded"}) =>
        \A r \in Runs : (runPc[r] = "running" => runAborted[r] /= "none")

=============================================================================
