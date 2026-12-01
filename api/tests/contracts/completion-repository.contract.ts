import type { StepId } from "@/modules/progress/domain/roadmap";
import type { Completion } from "@/modules/progress/domain/types";
import type { CompletionRepository } from "@/modules/progress/progress.repository";
import { afterEach, describe, expect, it } from "vitest";

export interface CompletionRepositoryContractHarness {
  repository: CompletionRepository;
  cleanup: () => Promise<void>;
}

function stepId(id: string): StepId {
  return id as StepId;
}

function pickCompletion(completion: Completion): Completion {
  return {
    stepId: completion.stepId,
    completedAt: completion.completedAt,
  };
}

export function defineCompletionRepositoryContract(
  suiteName: string,
  createHarness: () => Promise<CompletionRepositoryContractHarness>,
) {
  describe(`CompletionRepository contract (${suiteName})`, () => {
    const cleanups: Array<() => Promise<void>> = [];
    const sqli = stepId("apprentice-sql-injection");
    const xss = stepId("apprentice-xss");

    afterEach(async () => {
      while (cleanups.length > 0) {
        await cleanups.pop()?.();
      }
    });

    it("returns an empty list when no Completions are stored", async () => {
      const harness = await createHarness();
      cleanups.push(harness.cleanup);

      expect(await harness.repository.list()).toEqual([]);
    });

    it("returns a Completion with stepId and Date completedAt after upsert", async () => {
      const harness = await createHarness();
      cleanups.push(harness.cleanup);
      const completedAt = new Date("2026-01-15T10:00:00.000Z");

      await harness.repository.upsert(sqli, completedAt);
      const rows = await harness.repository.list();

      expect(rows).toHaveLength(1);
      expect(rows[0].completedAt).toBeInstanceOf(Date);
      expect(rows.map(pickCompletion)).toEqual([
        { stepId: sqli, completedAt },
      ]);
    });

    it("updates completedAt when upserting the same stepId again", async () => {
      const harness = await createHarness();
      cleanups.push(harness.cleanup);
      const earlier = new Date("2026-01-15T10:00:00.000Z");
      const later = new Date("2026-01-16T14:30:00.000Z");

      await harness.repository.upsert(sqli, earlier);
      await harness.repository.upsert(sqli, later);
      const rows = await harness.repository.list();

      expect(rows).toHaveLength(1);
      expect(rows[0].completedAt).toBeInstanceOf(Date);
      expect(rows.map(pickCompletion)).toEqual([
        { stepId: sqli, completedAt: later },
      ]);
    });

    it("returns all Completions when multiple Steps are upserted", async () => {
      const harness = await createHarness();
      cleanups.push(harness.cleanup);
      const firstDate = new Date("2026-01-15T10:00:00.000Z");
      const secondDate = new Date("2026-01-16T14:30:00.000Z");

      await harness.repository.upsert(sqli, firstDate);
      await harness.repository.upsert(xss, secondDate);
      const rows = await harness.repository.list();

      expect(rows).toHaveLength(2);
      expect(rows.map(pickCompletion)).toEqual(
        expect.arrayContaining([
          { stepId: sqli, completedAt: firstDate },
          { stepId: xss, completedAt: secondDate },
        ]),
      );
    });

    it("drops the matching Completion on remove", async () => {
      const harness = await createHarness();
      cleanups.push(harness.cleanup);
      const firstDate = new Date("2026-01-15T10:00:00.000Z");
      const secondDate = new Date("2026-01-16T14:30:00.000Z");

      await harness.repository.upsert(sqli, firstDate);
      await harness.repository.upsert(xss, secondDate);
      await harness.repository.remove(sqli);
      const rows = await harness.repository.list();

      expect(rows).toHaveLength(1);
      expect(rows.map(pickCompletion)).toEqual([
        { stepId: xss, completedAt: secondDate },
      ]);
    });

    it("does not throw and leaves existing rows unchanged when removing an unknown stepId", async () => {
      const harness = await createHarness();
      cleanups.push(harness.cleanup);
      const completedAt = new Date("2026-01-15T10:00:00.000Z");

      await harness.repository.upsert(sqli, completedAt);
      await expect(harness.repository.remove(xss)).resolves.toBeUndefined();
      const rows = await harness.repository.list();

      expect(rows).toHaveLength(1);
      expect(rows.map(pickCompletion)).toEqual([
        { stepId: sqli, completedAt },
      ]);
    });
  });
}
