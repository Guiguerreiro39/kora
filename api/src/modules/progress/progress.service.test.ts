import type { StepId } from "@/modules/progress/domain/roadmap";
import type { Completion } from "@/modules/progress/domain/types";
import type { CompletionRepository } from "@/modules/progress/progress.repository";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzleCompletionRepository } from "@/infra/db/repositories/drizzle-completion.repository";
import { parseRoadmap } from "@/modules/progress/domain/roadmap";
import { createProgressService } from "@/modules/progress/progress.service";

const roadmapPath = path.join(import.meta.dirname, "../../../roadmap.json");
const roadmap = parseRoadmap(JSON.parse(readFileSync(roadmapPath, "utf8")));

const now = new Date("2026-12-01T12:00:00.000Z");
const completedAt = new Date("2026-01-15T10:00:00.000Z");

const FIRST_EIGHT_P1_STEP_IDS = [
  "apprentice-sql-injection",
  "apprentice-authentication",
  "apprentice-path-traversal",
  "apprentice-os-command-injection",
  "apprentice-business-logic",
  "apprentice-information-disclosure",
  "apprentice-access-control",
  "apprentice-file-upload",
] as const;

function createFakeCompletionRepository(initial: Completion[] = []): CompletionRepository {
  const store = new Map<StepId, Date>(
    initial.map(entry => [entry.stepId, entry.completedAt]),
  );

  return {
    async list() {
      return [...store.entries()].map(([stepId, storedAt]) => ({
        stepId,
        completedAt: storedAt,
      }));
    },
    async upsert(stepId, storedAt) {
      store.set(stepId, storedAt);
    },
    async remove(stepId) {
      store.delete(stepId);
    },
  };
}

describe("createProgressService", () => {
  it("derives empty progress when repository returns no Completions", async () => {
    const completions = createFakeCompletionRepository();
    const service = createProgressService({ roadmap, completions });

    const view = await service.get(now);

    expect(view.totals).toEqual({ xp: 0, done: 0, total: 48 });
    expect(view.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: "apprentice-sql-injection",
    });
  });

  it("derives progress from Completions returned by repository list()", async () => {
    const completions = createFakeCompletionRepository(
      FIRST_EIGHT_P1_STEP_IDS.map(id => ({
        stepId: id as StepId,
        completedAt,
      })),
    );
    const service = createProgressService({ roadmap, completions });

    const view = await service.get(now);

    expect(view.totals).toEqual({ xp: 400, done: 8, total: 48 });
    expect(view.phases[0].done).toBe(8);
    expect(view.phases[0].total).toBe(28);
    expect(view.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: "apprentice-ssrf",
    });
  });

  it("reads the latest Completions from repository list() on each get()", async () => {
    const completions = createFakeCompletionRepository();
    const service = createProgressService({ roadmap, completions });

    const before = await service.get(now);
    expect(before.totals).toEqual({ xp: 0, done: 0, total: 48 });

    await completions.upsert("apprentice-sql-injection" as StepId, completedAt);
    const after = await service.get(now);

    expect(after.totals).toEqual({ xp: 50, done: 1, total: 48 });
    expect(after.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: "apprentice-authentication",
    });
  });
});

const SSRF = "apprentice-ssrf" as StepId;
const XXE = "apprentice-xxe" as StepId;

async function createLibSqlHarness(initialStepIds: readonly string[] = [], storedAt = completedAt) {
  const env = parseEnv({
    NODE_ENV: "test",
    DATABASE_URL: ":memory:",
  });
  const { db, close } = createDb(env);
  try {
    await migrateDatabase(db);
  }
  catch (err) {
    await close();
    throw err;
  }
  const completions = createDrizzleCompletionRepository(db);
  for (const id of initialStepIds) {
    await completions.upsert(id as StepId, storedAt);
  }
  const service = createProgressService({ roadmap, completions });
  return { service, completions, cleanup: close };
}

describe("tick and untick", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("ticks Step 9 on the mockup state and advances current to Step 10", async () => {
    const harness = await createLibSqlHarness(FIRST_EIGHT_P1_STEP_IDS);
    cleanups.push(harness.cleanup);

    const result = await harness.service.tick(SSRF, now);

    expect(result.xpDelta).toBe(50);
    expect(result.newlyEarnedBadgeIds).toEqual([]);
    expect(result.streakChanged).toBe(true);
    expect(result.view.totals).toEqual({ xp: 450, done: 9, total: 48 });
    expect(result.view.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: XXE,
    });
    const step = result.view.phases[0].steps.find(s => s.id === SSRF);
    expect(step?.completedAt).toBe(now.toISOString());
  });

  it("is idempotent: a second tick without completedAt leaves the stored date and returns xpDelta 0", async () => {
    const harness = await createLibSqlHarness(FIRST_EIGHT_P1_STEP_IDS);
    cleanups.push(harness.cleanup);
    const firstNow = new Date("2026-12-01T12:00:00.000Z");
    const laterNow = new Date("2026-12-01T15:00:00.000Z");

    const first = await harness.service.tick(SSRF, firstNow);
    const second = await harness.service.tick(SSRF, laterNow);

    expect(first.xpDelta).toBe(50);
    expect(second.xpDelta).toBe(0);
    expect(second.view.totals).toEqual({ xp: 450, done: 9, total: 48 });
    const step = second.view.phases[0].steps.find(s => s.id === SSRF);
    expect(step?.completedAt).toBe(firstNow.toISOString());
  });

  it("unticks Step 9 back to the mockup state and a second untick is a no-op", async () => {
    const harness = await createLibSqlHarness(FIRST_EIGHT_P1_STEP_IDS);
    cleanups.push(harness.cleanup);
    await harness.service.tick(SSRF, now);

    const first = await harness.service.untick(SSRF, now);
    expect(first.xpDelta).toBe(-50);
    expect(first.newlyEarnedBadgeIds).toEqual([]);
    expect(first.streakChanged).toBe(true);
    expect(first.view.totals).toEqual({ xp: 400, done: 8, total: 48 });
    expect(first.view.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: SSRF,
    });

    const second = await harness.service.untick(SSRF, now);
    expect(second.xpDelta).toBe(0);
    expect(second.view.totals).toEqual({ xp: 400, done: 8, total: 48 });
    expect(second.view.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: SSRF,
    });
  });

  it("stores an explicit past completedAt exactly and rejects a future completedAt", async () => {
    const harness = await createLibSqlHarness(FIRST_EIGHT_P1_STEP_IDS);
    cleanups.push(harness.cleanup);
    const past = new Date("2026-11-19T12:00:00.000Z");
    const future = new Date("2026-12-01T13:00:00.000Z");

    const stored = await harness.service.tick(SSRF, now, past);
    const step = stored.view.phases[0].steps.find(s => s.id === SSRF);
    expect(step?.completedAt).toBe("2026-11-19T12:00:00.000Z");

    await expect(harness.service.tick(SSRF, now, future)).rejects.toSatisfy((err: unknown) => {
      return err instanceof ValidationError && err.status === 422;
    });
    const afterReject = await harness.completions.list();
    const ssrf = afterReject.find(row => row.stepId === SSRF);
    expect(ssrf?.completedAt).toEqual(past);
  });

  it("throws NotFoundError for an unknown stepId on tick and untick", async () => {
    const harness = await createLibSqlHarness();
    cleanups.push(harness.cleanup);
    const unknown = "not-a-real-step" as StepId;

    await expect(harness.service.tick(unknown, now)).rejects.toSatisfy((err: unknown) => {
      return err instanceof NotFoundError && err.status === 404;
    });
    await expect(harness.service.untick(unknown, now)).rejects.toSatisfy((err: unknown) => {
      return err instanceof NotFoundError && err.status === 404;
    });
  });
});

describe("streakChanged", () => {
  const wednesday = new Date("2026-12-02T10:00:00.000Z");
  const [step1, step2, step3, step4] = [
    "apprentice-sql-injection",
    "apprentice-authentication",
    "apprentice-path-traversal",
    "apprentice-os-command-injection",
  ] as StepId[];

  function inWeek(weekStart: string): Date {
    return new Date(`${weekStart}T12:00:00.000Z`);
  }

  function serviceWith(initial: Completion[]) {
    return createProgressService({ roadmap, completions: createFakeCompletionRepository(initial) });
  }

  const lastThreeWeeks: Completion[] = [
    { stepId: step1, completedAt: inWeek("2026-11-09") },
    { stepId: step2, completedAt: inWeek("2026-11-16") },
    { stepId: step3, completedAt: inWeek("2026-11-23") },
  ];

  it("ticking this week takes current from 3 to 4 and reports a change, and a second tick the same week does not", async () => {
    const service = serviceWith(lastThreeWeeks);
    expect((await service.get(wednesday)).streak).toMatchObject({ current: 3, thisWeekCounted: false });

    const first = await service.tick(step4, wednesday);
    expect(first.view.streak).toMatchObject({ current: 4, thisWeekCounted: true });
    expect(first.streakChanged).toBe(true);

    const again = await service.tick(step4, new Date("2026-12-02T15:00:00.000Z"));
    expect(again.streakChanged).toBe(false);

    const other = await service.tick("apprentice-business-logic" as StepId, new Date("2026-12-03T10:00:00.000Z"));
    expect(other.view.streak.current).toBe(4);
    expect(other.streakChanged).toBe(false);
  });

  it("unticking the only completion this week takes current back to 3 and reports a change", async () => {
    const service = serviceWith(lastThreeWeeks);
    await service.tick(step4, wednesday);

    const result = await service.untick(step4, wednesday);

    expect(result.view.streak).toMatchObject({ current: 3, thisWeekCounted: false });
    expect(result.streakChanged).toBe(true);
  });

  it("unticking one of two completions this week leaves the streak alone", async () => {
    const service = serviceWith(lastThreeWeeks);
    await service.tick(step4, wednesday);
    await service.tick("apprentice-business-logic" as StepId, wednesday);

    const result = await service.untick(step4, wednesday);

    expect(result.view.streak).toMatchObject({ current: 4, thisWeekCounted: true });
    expect(result.streakChanged).toBe(false);
  });

  it("a back-dated tick that fills a gap joins two runs and reports a change", async () => {
    const service = serviceWith([lastThreeWeeks[1], lastThreeWeeks[2]]);

    const result = await service.tick(step1, wednesday, inWeek("2026-11-09"));

    expect(result.view.streak.current).toBe(3);
    expect(result.streakChanged).toBe(true);
  });

  it("a back-dated tick that only changes longest does not report a change", async () => {
    const service = serviceWith(lastThreeWeeks);

    const result = await service.tick(step4, wednesday, inWeek("2026-06-01"));

    expect(result.view.streak).toMatchObject({ current: 3, longest: 3 });
    expect(result.streakChanged).toBe(false);

    const second = await service.tick("apprentice-business-logic" as StepId, wednesday, inWeek("2026-06-08"));
    expect(second.view.streak.longest).toBe(3);
    const third = await service.tick("apprentice-information-disclosure" as StepId, wednesday, inWeek("2026-06-15"));
    expect(third.view.streak.longest).toBe(3);
    const fourth = await service.tick("apprentice-access-control" as StepId, wednesday, inWeek("2026-06-22"));
    expect(fourth.view.streak.longest).toBe(4);
    expect(fourth.streakChanged).toBe(false);
  });

  it("unticking the only completion in a record week drops longest to the next-best run", async () => {
    const record = ["2026-02-02", "2026-02-09", "2026-02-16", "2026-02-23", "2026-03-02"].map((weekStart, i) => ({
      stepId: roadmap.phases[0].steps[i + 4].id,
      completedAt: inWeek(weekStart),
    }));
    const service = serviceWith([...record, ...lastThreeWeeks]);
    expect((await service.get(wednesday)).streak.longest).toBe(5);

    const result = await service.untick(record[2].stepId, wednesday);

    expect(result.view.streak.longest).toBe(3);
    expect(result.view.streak.current).toBe(3);
    expect(result.streakChanged).toBe(false);
  });
});

describe("newlyEarnedBadgeIds", () => {
  const phase1StepIds = roadmap.phases[0].steps.map(step => step.id);
  const lastPhase1StepId = phase1StepIds[phase1StepIds.length - 1];
  const bscp = "pass-bscp-exam" as StepId;

  function serviceWith(initial: Completion[]) {
    return createProgressService({ roadmap, completions: createFakeCompletionRepository(initial) });
  }

  function phase1Completions(count: number): Completion[] {
    return phase1StepIds.slice(0, count).map(stepId => ({ stepId, completedAt }));
  }

  it("the first tick ever earns First Step with the Completion date", async () => {
    const result = await serviceWith([]).tick(phase1StepIds[0], now);

    expect(result.newlyEarnedBadgeIds).toEqual(["first-step"]);
    expect(result.view.badges.find(b => b.id === "first-step")?.earnedAt).toBe(now.toISOString());
  });

  it("ticking another Step after the first earns nothing", async () => {
    const result = await serviceWith(phase1Completions(1)).tick(phase1StepIds[1], now);

    expect(result.newlyEarnedBadgeIds).toEqual([]);
  });

  it("ticking the last Phase 1 Step earns the Phase Badge and moves current to Phase 2 Step 1", async () => {
    const result = await serviceWith(phase1Completions(27)).tick(lastPhase1StepId, now);

    expect(result.newlyEarnedBadgeIds).toEqual(["learned-the-attacks"]);
    expect(result.view.current).toEqual({ phaseId: "p2-prove-it", stepId: "finish-practitioner-labs" });
  });

  it("ticking Pass the BSCP exam earns the milestone Badge", async () => {
    const result = await serviceWith(phase1Completions(1)).tick(bscp, now);

    expect(result.newlyEarnedBadgeIds).toEqual(["bscp-passed"]);
  });

  it("untick locks the Phase Badge at 27/28 and re-tick earns it again with the new date", async () => {
    const service = serviceWith(phase1Completions(28));

    const unticked = await service.untick(lastPhase1StepId, now);
    const locked = unticked.view.badges.find(b => b.id === "learned-the-attacks");
    expect(unticked.newlyEarnedBadgeIds).toEqual([]);
    expect(locked).toMatchObject({ earnedAt: null, progress: { done: 27, total: 28 } });

    const reticked = await service.tick(lastPhase1StepId, now);
    expect(reticked.newlyEarnedBadgeIds).toEqual(["learned-the-attacks"]);
    expect(reticked.view.badges.find(b => b.id === "learned-the-attacks")?.earnedAt).toBe(now.toISOString());
  });
});
