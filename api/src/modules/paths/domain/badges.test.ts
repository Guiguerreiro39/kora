import type { CompletionRecord, PathRecord } from "@/modules/paths/domain/types";
import { describe, expect, it } from "vitest";
import { derivePathBadges } from "@/modules/paths/domain/badges";

function makePath(): PathRecord {
  const created = new Date("2026-10-01T00:00:00.000Z");
  return {
    id: "path-1",
    learnerId: "learner-1",
    title: "Rust Systems",
    description: "Learn Rust",
    status: "active",
    createdAt: created,
    updatedAt: created,
    chapters: [
      {
        id: "ch-1",
        orderIndex: 0,
        title: "Ownership",
        description: "Borrow checker basics",
        prerequisiteChapterIds: [],
        steps: [
          {
            id: "s-1",
            orderIndex: 0,
            title: "Stack vs Heap",
            studyBriefMarkdown: "Brief 1",
            xp: 50,
            completionMode: "quiz",
            resources: [],
          },
          {
            id: "s-2",
            orderIndex: 1,
            title: "Borrowing",
            studyBriefMarkdown: "Brief 2",
            xp: 50,
            completionMode: "quiz",
            resources: [],
          },
        ],
      },
      {
        id: "ch-2",
        orderIndex: 1,
        title: "Async",
        description: "Futures and Tokio",
        prerequisiteChapterIds: ["ch-1"],
        steps: [
          {
            id: "s-3",
            orderIndex: 0,
            title: "Build a TCP Echo Server",
            studyBriefMarkdown: "Brief 3",
            xp: 100,
            completionMode: "manual",
            resources: [],
          },
        ],
      },
    ],
  };
}

function makeCompletion(stepId: string, iso: string): CompletionRecord {
  return {
    learnerId: "learner-1",
    stepId,
    method: "manual",
    completedAt: new Date(iso),
  };
}

describe("derivePathBadges", () => {
  it("generates deterministic First Step, per-Chapter, and Path Complete badges with Chapter titles and locked state initially", () => {
    const badges = derivePathBadges(makePath(), new Map());

    expect(badges.map(b => ({ id: b.id, name: b.name, glyph: b.glyph, rule: b.rule }))).toEqual([
      { id: "first-step", name: "First Step", glyph: "flag", rule: { kind: "firstCompletion" } },
      { id: "chapter-ch-1", name: "Ownership", glyph: "numeral", rule: { kind: "chapterComplete", chapterId: "ch-1" } },
      { id: "chapter-ch-2", name: "Async", glyph: "numeral", rule: { kind: "chapterComplete", chapterId: "ch-2" } },
      { id: "path-complete", name: "Path Complete", glyph: "award", rule: { kind: "pathComplete" } },
    ]);

    expect(badges[1]).toMatchObject({
      description: "Complete all 2 Steps in Ownership.",
      ruleLabel: "Unlocks when you complete all 2 Steps in Ownership.",
    });
    expect(badges[2]).toMatchObject({
      description: "Complete all 1 Step in Async.",
      ruleLabel: "Unlocks when you complete all 1 Step in Async.",
    });

    expect(badges.every(b => b.earnedAt === null)).toBe(true);
    expect(badges[0].progress).toBeNull();
    expect(badges[1].progress).toEqual({ done: 0, total: 2 });
    expect(badges[2].progress).toEqual({ done: 0, total: 1 });
    expect(badges[3].progress).toEqual({ done: 0, total: 3 });
  });

  it("unlocks First Step on the earliest completion and tracks chapter & path progress", () => {
    const completed = new Map<string, CompletionRecord>([
      ["s-2", makeCompletion("s-2", "2026-11-10T10:00:00.000Z")],
      ["s-1", makeCompletion("s-1", "2026-11-05T08:00:00.000Z")],
    ]);

    const badges = derivePathBadges(makePath(), completed);

    expect(badges[0].earnedAt).toBe("2026-11-05T08:00:00.000Z");
    expect(badges[1].earnedAt).toBe("2026-11-10T10:00:00.000Z");
    expect(badges[1].progress).toEqual({ done: 2, total: 2 });
    expect(badges[2].earnedAt).toBeNull();
    expect(badges[2].progress).toEqual({ done: 0, total: 1 });
    expect(badges[3].earnedAt).toBeNull();
    expect(badges[3].progress).toEqual({ done: 2, total: 3 });
  });

  it("unlocks Path Complete using the latest completion timestamp once every Step is done", () => {
    const completed = new Map<string, CompletionRecord>([
      ["s-1", makeCompletion("s-1", "2026-11-05T08:00:00.000Z")],
      ["s-2", makeCompletion("s-2", "2026-11-10T10:00:00.000Z")],
      ["s-3", makeCompletion("s-3", "2026-11-15T18:30:00.000Z")],
    ]);

    const badges = derivePathBadges(makePath(), completed);

    expect(badges[0].earnedAt).toBe("2026-11-05T08:00:00.000Z");
    expect(badges[1].earnedAt).toBe("2026-11-10T10:00:00.000Z");
    expect(badges[2].earnedAt).toBe("2026-11-15T18:30:00.000Z");
    expect(badges[3].earnedAt).toBe("2026-11-15T18:30:00.000Z");
    expect(badges[3].progress).toEqual({ done: 3, total: 3 });
  });
});
