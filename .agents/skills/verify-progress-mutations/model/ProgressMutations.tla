--------------------------- MODULE ProgressMutations ---------------------------
(*
 * Formal model of concurrent optimistic progress mutations across two steps.
 *
 * Covered source files:
 *   - web/src/features/progress/model/progress-mutations.ts
 *   - web/src/features/progress/model/optimistic.ts
 *
 * Scope:
 *   - Step 1 (manual toggle) and Step 2 (quiz-gated, depends on Step 1).
 *   - Per-step serialized in-flight mutation, skippedSuccess flag when concurrent
 *     settlements overlap, snapshot/inverse rollback on failure, and sticky quiz
 *     completion guard (quiz-passed steps cannot be unticked).
 *)

EXTENDS Integers, FiniteSets

VARIABLES
    s1Server,     \* "none" | "manual"
    s2Server,     \* "none" | "quiz" | "override"
    s1Opt,        \* "none" | "manual"
    s2Opt,        \* "none" | "quiz" | "override"
    s1InFlight,   \* "idle" | "tick" | "untick"
    s2InFlight,   \* "idle" | "quiz_pass" | "override"
    s1Skipped,    \* BOOLEAN
    s2Skipped     \* BOOLEAN

vars == <<s1Server, s2Server, s1Opt, s2Opt, s1InFlight, s2InFlight, s1Skipped, s2Skipped>>

Init ==
    /\ s1Server = "none"
    /\ s2Server = "none"
    /\ s1Opt = "none"
    /\ s2Opt = "none"
    /\ s1InFlight = "idle"
    /\ s2InFlight = "idle"
    /\ s1Skipped = FALSE
    /\ s2Skipped = FALSE

StartTickS1 ==
    /\ s1InFlight = "idle"
    /\ s1Opt = "none"
    /\ s1InFlight' = "tick"
    /\ s1Opt' = "manual"
    /\ UNCHANGED <<s1Server, s2Server, s2Opt, s2InFlight, s1Skipped, s2Skipped>>

StartUntickS1 ==
    /\ s1InFlight = "idle"
    /\ s1Opt = "manual"
    /\ s1InFlight' = "untick"
    /\ s1Opt' = "none"
    /\ UNCHANGED <<s1Server, s2Server, s2Opt, s2InFlight, s1Skipped, s2Skipped>>

StartQuizPassS2 ==
    /\ s2InFlight = "idle"
    /\ s1Opt = "manual"
    /\ s2Opt = "none"
    /\ s2InFlight' = "quiz_pass"
    /\ s2Opt' = "quiz"
    /\ UNCHANGED <<s1Server, s2Server, s1Opt, s1InFlight, s1Skipped, s2Skipped>>

StartOverrideS2 ==
    /\ s2InFlight = "idle"
    /\ s1Opt = "manual"
    /\ s2Opt = "none"
    /\ s2InFlight' = "override"
    /\ s2Opt' = "override"
    /\ UNCHANGED <<s1Server, s2Server, s1Opt, s1InFlight, s1Skipped, s2Skipped>>

SettleS1Success ==
    /\ s1InFlight /= "idle"
    /\ LET nextS1 == IF s1InFlight = "tick" THEN "manual" ELSE "none" IN
       /\ s1Server' = nextS1
       /\ s1InFlight' = "idle"
       /\ IF s2InFlight /= "idle"
          THEN /\ s1Skipped' = TRUE
               /\ UNCHANGED <<s1Opt, s2Opt, s2Skipped>>
          ELSE /\ s1Opt' = nextS1
               /\ s2Opt' = s2Server
               /\ s1Skipped' = FALSE
               /\ s2Skipped' = FALSE
    /\ UNCHANGED <<s2Server, s2InFlight>>

SettleS1Error ==
    /\ s1InFlight /= "idle"
    /\ s1InFlight' = "idle"
    /\ s1Opt' = s1Server
    /\ IF s2InFlight = "idle"
       THEN /\ s2Opt' = s2Server
            /\ s1Skipped' = FALSE
            /\ s2Skipped' = FALSE
       ELSE UNCHANGED <<s2Opt, s1Skipped, s2Skipped>>
    /\ UNCHANGED <<s1Server, s2Server, s2InFlight>>

SettleS2Success ==
    /\ s2InFlight /= "idle"
    /\ LET nextS2 == IF s2InFlight = "quiz_pass" THEN "quiz" ELSE "override" IN
       /\ s2Server' = nextS2
       /\ s2InFlight' = "idle"
       /\ IF s1InFlight /= "idle"
          THEN /\ s2Skipped' = TRUE
               /\ UNCHANGED <<s1Opt, s2Opt, s1Skipped>>
          ELSE /\ s1Opt' = s1Server
               /\ s2Opt' = nextS2
               /\ s1Skipped' = FALSE
               /\ s2Skipped' = FALSE
    /\ UNCHANGED <<s1Server, s1InFlight>>

SettleS2Error ==
    /\ s2InFlight /= "idle"
    /\ s2InFlight' = "idle"
    /\ s2Opt' = s2Server
    /\ IF s1InFlight = "idle"
       THEN /\ s1Opt' = s1Server
            /\ s1Skipped' = FALSE
            /\ s2Skipped' = FALSE
       ELSE UNCHANGED <<s1Opt, s1Skipped, s2Skipped>>
    /\ UNCHANGED <<s1Server, s2Server, s1InFlight>>

Next ==
    \/ StartTickS1
    \/ StartUntickS1
    \/ StartQuizPassS2
    \/ StartOverrideS2
    \/ SettleS1Success
    \/ SettleS1Error
    \/ SettleS2Success
    \/ SettleS2Error

Spec == Init /\ [][Next]_vars

TypeOK ==
    /\ s1Server \in {"none", "manual"}
    /\ s2Server \in {"none", "quiz", "override"}
    /\ s1Opt \in {"none", "manual"}
    /\ s2Opt \in {"none", "quiz", "override"}
    /\ s1InFlight \in {"idle", "tick", "untick"}
    /\ s2InFlight \in {"idle", "quiz_pass", "override"}
    /\ s1Skipped \in BOOLEAN
    /\ s2Skipped \in BOOLEAN

StickyQuizNeverUnticked ==
    (s2Server = "quiz") => (s2Opt = "quiz")

QuiescentCacheMatchesServer ==
    (s1InFlight = "idle" /\ s2InFlight = "idle") =>
        (s1Opt = s1Server /\ s2Opt = s2Server)

NoSkippedFlagWhileBothIdle ==
    (s1InFlight = "idle" /\ s2InFlight = "idle") =>
        (~s1Skipped /\ ~s2Skipped)

InFlightMatchesOptimistic ==
    /\ (s1InFlight = "tick") => (s1Opt = "manual")
    /\ (s1InFlight = "untick") => (s1Opt = "none")
    /\ (s2InFlight = "quiz_pass") => (s2Opt = "quiz")
    /\ (s2InFlight = "override") => (s2Opt = "override")

====
