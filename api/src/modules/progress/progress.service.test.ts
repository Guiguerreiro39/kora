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
    expect(result.streakChanged).toBe(false);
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
    expect(first.streakChanged).toBe(false);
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
