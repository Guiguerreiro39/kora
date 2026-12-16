# API Coding Standards (Review Checklist)

Reference for code review and `/interrogate` passes on `api/`. Mechanical rules (`kebab-case`, `no-process-env`, sorted imports, Gemini `temperature` ban) are enforced automatically by ESLint and Vitest; this document captures async, persistence, and domain-boundary judgement checks.

## 1. Persisted JSON Schema Evolution (Read vs. Write Separation)

- Keep strict AI-generation / write schemas separate from permissive persisted-read schemas whenever narrowing bounds on JSON columns (e.g., `GeneratedQuizQuestionsSchema` vs. `StoredQuizQuestionsSchema`, `briefJson`, `draftPathJson`).
- Never tighten a shared Zod schema used by repository read paths (`parse*Json`) without verifying pre-existing rows from earlier releases still deserialize cleanly across `GET`, `POST { fresh: true }`, and submit routes.

## 2. Bounded Concurrency & Cancellation Semantics

- Any bounded worker pool (`runWithConcurrency`) must propagate an abort flag/signal on the first fatal error so sibling workers stop pulling new queued items and drain in-flight promises (`Promise.allSettled`) before rejecting.
- Clear batch-shared debounce/throttle timers only once after the entire worker pool settles—never inside an individual worker's `finally` block where finishing early drops sibling flushes.

## 3. Quota Reservation & Lock Lifecycle

- Reserve AI quota slots only after prerequisite read/context queries succeed (or via an explicit compensating refund on every failure path). Avoid `Promise.all([loadContext, reserveSlot])`, where a context failure after reservation succeeds leaks quota.
- Mirror lock acquisition/release and quota reservation/refund symmetry across sibling streaming endpoints (e.g., `prepareStudyGuideStream` vs. `prepareTutorStream`).

## 4. Optimistic Run-Identity Guards on Async DB Jobs

- Scope every background job progress or attempt update (`updateGenerationProgress`, `updateGenerationAttempt`, `completeGeneration`) with an optimistic run-identity predicate (such as `generation_started_at = expectedStartedAt`) in addition to `(id, status, generation_status)`, so a stale worker left running after recovery or retry can never overwrite a newer run's state.

## 5. Domain vs. Adapter Metric Reconciliation

- Compute progress and quality counters (`totalUrls`, `verifiedUrls`, `keptUrls`, `droppedUrls`) after applying the same service-level rejection filters (such as precheck drops and redirect-to-root rejections) that drive repair triggers, so reported telemetry never contradicts the next pipeline transition.
