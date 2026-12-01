import type { StepId } from "@/modules/progress/domain/roadmap";
import type { Completion } from "@/modules/progress/domain/types";
import type { CompletionRepository } from "@/modules/progress/progress.repository";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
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
