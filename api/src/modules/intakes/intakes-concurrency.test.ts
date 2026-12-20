import { describe, expect, it } from "vitest";

import { createAiQuotaService } from "@/core/ai-quota";
import { ConflictError } from "@/core/errors";
import { createIntakeGenerationRegistry } from "@/core/intake-generation-registry";
import { parseEnv } from "@/env";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
import { createFakeUrlReachabilityAdapter } from "@/infra/ai/fake-url-reachability.adapter";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzleAiQuotaRepository } from "@/infra/db/repositories/drizzle-ai-quota.repository";
import { createDrizzleIntakeRepository } from "@/infra/db/repositories/drizzle-intake.repository";
import { user as userTable } from "@/infra/db/schema";
import { createIntakeService } from "@/modules/intakes/intakes.service";

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function setupIntakeHarness() {
  const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
  const { db, close } = createDb(env);
  await migrateDatabase(db);
  const [learner] = await db
    .insert(userTable)
    .values({ name: "Concurrency Learner", email: `concurrency-${crypto.randomUUID()}@example.com` })
    .returning({ id: userTable.id });

  const baseRepo = createDrizzleIntakeRepository(db);
  const quotaRepo = createDrizzleAiQuotaRepository(db);
  const aiQuota = createAiQuotaService(quotaRepo, {
    windowMinutes: 60,
    limits: {
      intake_chat: 100,
      draft_path: 10,
      quiz_generate: 10,
      chapter_summary: 10,
      study_guide: 10,
      step_tutor: 10,
    },
  });
  const registry = createIntakeGenerationRegistry();

  return { db, close, learnerId: learner.id, baseRepo, aiQuota, registry };
}

describe("intake async Draft Path generation concurrency invariants", () => {
  it("never launches an unaborted background worker after a concurrent discard between startGeneration and worker launch", async () => {
    const { close, learnerId, baseRepo, aiQuota, registry } = await setupIntakeHarness();
    try {
      const startReturned = deferred();
      const allowStartToReturn = deferred();
      let aiPlanCalls = 0;

      const repo = {
        ...baseRepo,
        async startGeneration(input: Parameters<typeof baseRepo.startGeneration>[0]) {
          const started = await baseRepo.startGeneration(input);
          startReturned.resolve();
          await allowStartToReturn.promise;
          return started;
        },
      };

      const fakeAi = createFakeAiAdapter();
      const ai = {
        ...fakeAi,
        async planDraftPathBlueprint(input: Parameters<typeof fakeAi.planDraftPathBlueprint>[0]) {
          aiPlanCalls += 1;
          return fakeAi.planDraftPathBlueprint(input);
        },
      };

      const service = createIntakeService({
        intakeRepository: repo,
        ai,
        urlReachability: createFakeUrlReachabilityAdapter(),
        aiQuota,
        generationRegistry: registry,
      });

      const created = await service.createIntake(learnerId, "Rust Concurrency");
      const genPromise = service.generateDraftPath(learnerId, created.id);
      await startReturned.promise;

      const discarded = await service.discardIntake(learnerId, created.id);
      expect(discarded.status).toBe("discarded");

      allowStartToReturn.resolve();
      await expect(genPromise).rejects.toMatchObject({
        constructor: ConflictError,
        code: "INTAKE_NOT_ACTIVE",
      });
      await registry.shutdown();

      // Worker must detect the discard before invoking AI Pass 1 and refund its quota slot.
      expect(aiPlanCalls).toBe(0);
      expect(registry.size()).toBe(0);
      const quotaOverview = await aiQuota.getOverview(learnerId);
      expect(quotaOverview.quotas.find(q => q.operation === "draft_path")?.used).toBe(0);
    }
    finally {
      await close();
    }
  });

  it("prevents a stale worker's late completeGeneration from overwriting an active Retry run", async () => {
    const { close, learnerId, baseRepo, aiQuota, registry } = await setupIntakeHarness();
    try {
      let currentTime = new Date("2026-01-01T00:00:00.000Z");
      const run1AtComplete = deferred();
      const allowRun1Complete = deferred();
      const recoverDbDone = deferred();
      const allowRecoverAbort = deferred();
      const run2Blocking = deferred();

      let completeCalls = 0;
      const repo = {
        ...baseRepo,
        async completeGeneration(
          ...args: Parameters<typeof baseRepo.completeGeneration>
        ) {
          completeCalls += 1;
          if (completeCalls === 1) {
            run1AtComplete.resolve();
            await allowRun1Complete.promise;
          }
          return baseRepo.completeGeneration(...args);
        },
        async recoverStaleGenerations(input: Parameters<typeof baseRepo.recoverStaleGenerations>[0]) {
          const ids = await baseRepo.recoverStaleGenerations(input);
          if (ids.length > 0) {
            recoverDbDone.resolve();
            await allowRecoverAbort.promise;
          }
          return ids;
        },
      };

      const fakeAi = createFakeAiAdapter();
      let planCalls = 0;
      const ai = {
        ...fakeAi,
        async planDraftPathBlueprint(input: Parameters<typeof fakeAi.planDraftPathBlueprint>[0]) {
          planCalls += 1;
          if (planCalls === 1) {
            const bp = await fakeAi.planDraftPathBlueprint(input);
            return { ...bp, title: "STALE RUN 1 DRAFT" };
          }
          await run2Blocking.promise;
          const bp = await fakeAi.planDraftPathBlueprint(input);
          return { ...bp, title: "FRESH RUN 2 DRAFT" };
        },
      };

      const service = createIntakeService({
        intakeRepository: repo,
        ai,
        urlReachability: createFakeUrlReachabilityAdapter(),
        aiQuota,
        generationRegistry: registry,
        staleGenerationMs: 1000,
        now: () => currentTime,
      });

      const created = await service.createIntake(learnerId, "Distributed Systems");
      await service.generateDraftPath(learnerId, created.id);
      await run1AtComplete.promise;

      // Clock advances past staleGenerationMs; stale recovery flips DB to failed
      currentTime = new Date("2026-01-01T00:05:00.000Z");
      const recoverPromise = service.listIntakes(learnerId);
      await recoverDbDone.promise;

      // Retry starts Run 2 while Run 1 is paused at completeGeneration
      currentTime = new Date("2026-01-01T00:05:01.000Z");
      await service.generateDraftPath(learnerId, created.id);

      // Run 1 now calls completeGeneration with its stale expectedStartedAt — must NOT overwrite Run 2!
      allowRun1Complete.resolve();
      await new Promise(resolve => setTimeout(resolve, 40));

      const midRow = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(midRow?.generationStatus).toBe("generating");
      expect(midRow?.draftPath).toBeNull();

      // Release stale recovery abort and let Run 2 finish cleanly
      allowRecoverAbort.resolve();
      await recoverPromise;
      run2Blocking.resolve();
      await registry.get(created.id)?.promise;

      const settled = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(settled?.generationStatus).toBe("idle");
      expect(settled?.draftPath?.title).toBe("FRESH RUN 2 DRAFT");

      // Only Run 2 consumed a quota slot; Run 1's slot was refunded.
      const quotaOverview = await aiQuota.getOverview(learnerId);
      expect(quotaOverview.quotas.find(q => q.operation === "draft_path")?.used).toBe(1);
    }
    finally {
      await close();
    }
  });

  it("prevents a stale worker's late failGeneration from failing an active Retry run", async () => {
    const { close, learnerId, baseRepo, aiQuota, registry } = await setupIntakeHarness();
    try {
      let currentTime = new Date("2026-01-01T00:00:00.000Z");
      const run1AtFail = deferred();
      const allowRun1Fail = deferred();
      const run2Blocking = deferred();

      let failCalls = 0;
      const repo = {
        ...baseRepo,
        async failGeneration(...args: Parameters<typeof baseRepo.failGeneration>) {
          failCalls += 1;
          if (failCalls === 1) {
            run1AtFail.resolve();
            await allowRun1Fail.promise;
          }
          return baseRepo.failGeneration(...args);
        },
      };

      const fakeAi = createFakeAiAdapter();
      let planCalls = 0;
      const ai = {
        ...fakeAi,
        async planDraftPathBlueprint(input: Parameters<typeof fakeAi.planDraftPathBlueprint>[0]) {
          planCalls += 1;
          if (planCalls <= 3) {
            throw new Error("Run 1 transient failure");
          }
          await run2Blocking.promise;
          const bp = await fakeAi.planDraftPathBlueprint(input);
          return { ...bp, title: "RUN 2 SURVIVED" };
        },
      };

      const service = createIntakeService({
        intakeRepository: repo,
        ai,
        urlReachability: createFakeUrlReachabilityAdapter(),
        aiQuota,
        generationRegistry: registry,
        staleGenerationMs: 1000,
        now: () => currentTime,
      });

      const created = await service.createIntake(learnerId, "Operating Systems");
      await service.generateDraftPath(learnerId, created.id);
      await run1AtFail.promise;

      // Mark Run 1 stale directly in DB and start Run 2 with a new timestamp
      currentTime = new Date("2026-01-01T00:05:00.000Z");
      await baseRepo.recoverStaleGenerations({
        learnerId,
        staleBefore: new Date("2026-01-01T00:04:00.000Z"),
        errorMessage: "Timed out",
        now: currentTime,
      });
      currentTime = new Date("2026-01-01T00:05:01.000Z");
      await service.generateDraftPath(learnerId, created.id);

      // Release Run 1's late failGeneration — must NOT mark Run 2 failed!
      allowRun1Fail.resolve();
      await new Promise(resolve => setTimeout(resolve, 40));

      const midRow = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(midRow?.generationStatus).toBe("generating");

      run2Blocking.resolve();
      await registry.get(created.id)?.promise;

      const settled = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(settled?.generationStatus).toBe("idle");
      expect(settled?.draftPath?.title).toBe("RUN 2 SURVIVED");
    }
    finally {
      await close();
    }
  });

  it("rejects startPath with 409 GENERATION_IN_PROGRESS when a concurrent generateDraftPath starts before startPathTransaction", async () => {
    const { close, learnerId, baseRepo, aiQuota, registry } = await setupIntakeHarness();
    try {
      const startPathAtTx = deferred();
      const allowStartPathTx = deferred();
      const run2Blocking = deferred();

      const repo = {
        ...baseRepo,
        async startPathTransaction(input: Parameters<typeof baseRepo.startPathTransaction>[0]) {
          startPathAtTx.resolve();
          await allowStartPathTx.promise;
          return baseRepo.startPathTransaction(input);
        },
      };

      const fakeAi = createFakeAiAdapter();
      let planCalls = 0;
      const ai = {
        ...fakeAi,
        async planDraftPathBlueprint(input: Parameters<typeof fakeAi.planDraftPathBlueprint>[0]) {
          planCalls += 1;
          if (planCalls >= 2) {
            await run2Blocking.promise;
          }
          return fakeAi.planDraftPathBlueprint(input);
        },
      };

      const service = createIntakeService({
        intakeRepository: repo,
        ai,
        urlReachability: createFakeUrlReachabilityAdapter(),
        aiQuota,
        generationRegistry: registry,
      });

      const created = await service.createIntake(learnerId, "Graph Theory");
      await service.generateDraftPath(learnerId, created.id);
      await registry.get(created.id)?.promise;

      // Caller A passes requireActiveAndIdleIntake and pauses right before startPathTransaction
      const startPathPromise = service.startPath(learnerId, created.id);
      await startPathAtTx.promise;

      // Caller B starts Stage 3 regeneration (DB becomes generation_status = 'generating')
      await service.generateDraftPath(learnerId, created.id, { instruction: "Add more proofs" });

      // Caller A now executes startPathTransaction -> must reject with GENERATION_IN_PROGRESS
      allowStartPathTx.resolve();
      await expect(startPathPromise).rejects.toMatchObject({
        constructor: ConflictError,
        code: "GENERATION_IN_PROGRESS",
      });

      const row = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(row?.status).toBe("in_progress");
      expect(row?.generationStatus).toBe("generating");

      run2Blocking.resolve();
      await registry.get(created.id)?.promise;
    }
    finally {
      await close();
    }
  });

  it("does not abort a newer Retry run during stale recovery, preventing orphaned generating DB rows", async () => {
    const { close, learnerId, baseRepo, aiQuota, registry } = await setupIntakeHarness();
    try {
      let currentTime = new Date("2026-01-01T00:00:00.000Z");
      const run1Running = deferred();
      const run2Running = deferred();
      const allowRun2Finish = deferred();
      const recoverDbDone = deferred();
      const allowRecoverAbort = deferred();

      const repo = {
        ...baseRepo,
        async recoverStaleGenerations(input: Parameters<typeof baseRepo.recoverStaleGenerations>[0]) {
          const ids = await baseRepo.recoverStaleGenerations(input);
          if (ids.length > 0) {
            recoverDbDone.resolve();
            await allowRecoverAbort.promise;
          }
          return ids;
        },
      };

      const fakeAi = createFakeAiAdapter();
      let planCalls = 0;
      const ai = {
        ...fakeAi,
        async planDraftPathBlueprint(input: Parameters<typeof fakeAi.planDraftPathBlueprint>[0]) {
          planCalls += 1;
          if (planCalls === 1) {
            run1Running.resolve();
            await new Promise<void>((_, reject) => {
              input.signal?.addEventListener("abort", () => {
                reject(input.signal?.reason ?? new DOMException("Aborted", "AbortError"));
              }, { once: true });
            });
            return fakeAi.planDraftPathBlueprint(input);
          }
          run2Running.resolve();
          await new Promise<void>((resolve, reject) => {
            const onAbort = () => reject(input.signal?.reason ?? new DOMException("Aborted", "AbortError"));
            if (input.signal?.aborted) {
              onAbort();
              return;
            }
            input.signal?.addEventListener("abort", onAbort, { once: true });
            void allowRun2Finish.promise.then(() => {
              input.signal?.removeEventListener("abort", onAbort);
              resolve();
            });
          });
          const bp = await fakeAi.planDraftPathBlueprint(input);
          return { ...bp, title: "RUN 2 NOT ORPHANED" };
        },
      };

      const service = createIntakeService({
        intakeRepository: repo,
        ai,
        urlReachability: createFakeUrlReachabilityAdapter(),
        aiQuota,
        generationRegistry: registry,
        staleGenerationMs: 1000,
        now: () => currentTime,
      });

      const created = await service.createIntake(learnerId, "Compilers");
      await service.generateDraftPath(learnerId, created.id);
      await run1Running.promise;

      // Advance clock so Run 1 is stale; recoverStaleGenerations flips DB to failed and pauses before registry.abort
      currentTime = new Date("2026-01-01T00:05:00.000Z");
      const recoverPromise = service.listIntakes(learnerId);
      await recoverDbDone.promise;

      // Retry starts Run 2 while stale recovery is between DB update and registry.abort
      currentTime = new Date("2026-01-01T00:05:01.000Z");
      await service.generateDraftPath(learnerId, created.id);
      await run2Running.promise;

      // Stale recovery resumes and calls registry.abort — must NOT abort Run 2!
      allowRecoverAbort.resolve();
      await recoverPromise;

      const midRow = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(midRow?.generationStatus).toBe("generating");
      expect(registry.size()).toBe(1);
      expect(registry.get(created.id)?.controller.signal.aborted).toBe(false);

      allowRun2Finish.resolve();
      await registry.get(created.id)?.promise;

      const settled = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(settled?.generationStatus).toBe("idle");
      expect(settled?.draftPath?.title).toBe("RUN 2 NOT ORPHANED");
    }
    finally {
      await close();
    }
  });

  it("does not allow a delayed older run to supersede a newer Retry run in the registry", async () => {
    const { close, learnerId, baseRepo, aiQuota, registry } = await setupIntakeHarness();
    try {
      let currentTime = new Date("2026-01-01T00:00:00.000Z");
      const run1StartDone = deferred();
      const allowRun1StartReturn = deferred();
      const run2Running = deferred();
      const allowRun2Finish = deferred();

      let startCalls = 0;
      const repo = {
        ...baseRepo,
        async startGeneration(input: Parameters<typeof baseRepo.startGeneration>[0]) {
          startCalls += 1;
          const started = await baseRepo.startGeneration(input);
          if (startCalls === 1) {
            run1StartDone.resolve();
            await allowRun1StartReturn.promise;
          }
          return started;
        },
      };

      const fakeAi = createFakeAiAdapter();
      let planCalls = 0;
      const ai = {
        ...fakeAi,
        async planDraftPathBlueprint(input: Parameters<typeof fakeAi.planDraftPathBlueprint>[0]) {
          planCalls += 1;
          if (planCalls > 1) {
            throw new Error("Delayed Run 1 should never invoke planDraftPathBlueprint");
          }
          run2Running.resolve();
          await new Promise<void>((resolve, reject) => {
            const onAbort = () => reject(input.signal?.reason ?? new DOMException("Aborted", "AbortError"));
            if (input.signal?.aborted) {
              onAbort();
              return;
            }
            input.signal?.addEventListener("abort", onAbort, { once: true });
            void allowRun2Finish.promise.then(() => {
              input.signal?.removeEventListener("abort", onAbort);
              resolve();
            });
          });
          const bp = await fakeAi.planDraftPathBlueprint(input);
          return { ...bp, title: "NEWER RUN 2 WON" };
        },
      };

      const service = createIntakeService({
        intakeRepository: repo,
        ai,
        urlReachability: createFakeUrlReachabilityAdapter(),
        aiQuota,
        generationRegistry: registry,
        staleGenerationMs: 1000,
        now: () => currentTime,
      });

      const created = await service.createIntake(learnerId, "Type Systems");
      const run1Promise = service.generateDraftPath(learnerId, created.id);
      await run1StartDone.promise;

      // Clock advances, stale recovery clears Run 1 from DB, and Retry starts Run 2
      currentTime = new Date("2026-01-01T00:05:00.000Z");
      await service.listIntakes(learnerId);
      currentTime = new Date("2026-01-01T00:05:01.000Z");
      const run2Started = await service.generateDraftPath(learnerId, created.id);
      await run2Running.promise;

      // Delayed Run 1 now returns from startGeneration and attempts to register in registry
      allowRun1StartReturn.resolve();
      await expect(run1Promise).rejects.toMatchObject({
        constructor: ConflictError,
        code: "GENERATION_IN_PROGRESS",
      });

      // Run 2 must remain registered and unaborted!
      expect(registry.size()).toBe(1);
      expect(registry.get(created.id)?.startedAt.toISOString()).toBe(run2Started.generationStartedAt);
      expect(registry.get(created.id)?.controller.signal.aborted).toBe(false);

      allowRun2Finish.resolve();
      await registry.get(created.id)?.promise;

      const settled = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(settled?.generationStatus).toBe("idle");
      expect(settled?.draftPath?.title).toBe("NEWER RUN 2 WON");
      expect(planCalls).toBe(1);
    }
    finally {
      await close();
    }
  });

  it("aborts any lingering Stage 3 worker and refunds its quota when startPath commits after stale recovery", async () => {
    const { close, learnerId, baseRepo, aiQuota, registry } = await setupIntakeHarness();
    try {
      let currentTime = new Date("2026-01-01T00:00:00.000Z");
      const run2Running = deferred();
      const recoverDbDone = deferred();
      const allowRecoverAbort = deferred();

      const repo = {
        ...baseRepo,
        async recoverStaleGenerations(input: Parameters<typeof baseRepo.recoverStaleGenerations>[0]) {
          const ids = await baseRepo.recoverStaleGenerations(input);
          if (ids.length > 0) {
            recoverDbDone.resolve();
            await allowRecoverAbort.promise;
          }
          return ids;
        },
      };

      const fakeAi = createFakeAiAdapter();
      let planCalls = 0;
      const ai = {
        ...fakeAi,
        async planDraftPathBlueprint(input: Parameters<typeof fakeAi.planDraftPathBlueprint>[0]) {
          planCalls += 1;
          if (planCalls === 2) {
            run2Running.resolve();
            await new Promise<void>((_, reject) => {
              input.signal?.addEventListener("abort", () => {
                reject(input.signal?.reason ?? new DOMException("Aborted", "AbortError"));
              }, { once: true });
            });
          }
          return fakeAi.planDraftPathBlueprint(input);
        },
      };

      const service = createIntakeService({
        intakeRepository: repo,
        ai,
        urlReachability: createFakeUrlReachabilityAdapter(),
        aiQuota,
        generationRegistry: registry,
        staleGenerationMs: 1000,
        now: () => currentTime,
      });

      // Run 1 completes so Intake has a valid Draft Path (Stage 3 review)
      const created = await service.createIntake(learnerId, "Linear Algebra");
      await service.generateDraftPath(learnerId, created.id);
      await registry.get(created.id)?.promise;

      // Stage 3 refinement (Run 2) starts and hangs
      currentTime = new Date("2026-01-01T00:01:00.000Z");
      await service.generateDraftPath(learnerId, created.id, { instruction: "Add eigenvalues" });
      await run2Running.promise;

      // Stale recovery flips DB to failed, paused before StaleRecoverAbort
      currentTime = new Date("2026-01-01T00:06:00.000Z");
      const recoverPromise = service.listIntakes(learnerId);
      await recoverDbDone.promise;

      // Learner starts Path from Run 1's preserved Draft Path before StaleRecoverAbort runs
      const started = await service.startPath(learnerId, created.id);
      expect(started.pathId).toBeTruthy();

      // Run 2 must already be aborted and removed from registry, with its quota refunded
      expect(registry.size()).toBe(0);
      const row = await baseRepo.findByIdForLearner(learnerId, created.id);
      expect(row?.status).toBe("completed");
      expect(row?.generationStatus).toBe("failed");

      allowRecoverAbort.resolve();
      await recoverPromise;

      const quotaOverview = await aiQuota.getOverview(learnerId);
      expect(quotaOverview.quotas.find(q => q.operation === "draft_path")?.used).toBe(1);
    }
    finally {
      await close();
    }
  });
});
