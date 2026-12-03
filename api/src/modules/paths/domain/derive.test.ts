import type { CompletionRecord, PathRecord } from "@/modules/paths/domain/types";
import { describe, expect, it } from "vitest";
import { derivePathList, derivePathProgress } from "@/modules/paths/domain/derive";

const NOW = new Date("2026-12-02T12:00:00.000Z");

function buildFixtures(): { activePath: PathRecord; archivedPath: PathRecord } {
  const created = new Date("2026-10-01T00:00:00.000Z");
  const activePath: PathRecord = {
    id: "path-appsec",
    learnerId: "learner-1",
    title: "Application Security",
    description: "Master web security",
    status: "active",
    createdAt: created,
    updatedAt: created,
    chapters: [
      {
        id: "ch-1",
        orderIndex: 0,
        title: "Learn the attacks",
        description: "Core web vulns",
        steps: [
          {
            id: "st-1",
            orderIndex: 0,
            title: "SQL injection",
            studyBriefMarkdown: "Understand parameterized queries and SQLi.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                id: "res-1",
                orderIndex: 0,
                title: "PortSwigger SQLi",
                url: "https://portswigger.net/web-security/sql-injection",
                kind: "lab",
              },
            ],
          },
          {
            id: "st-2",
            orderIndex: 1,
            title: "Run Juice Shop",
            studyBriefMarkdown: "Run OWASP Juice Shop locally.",
            xp: 100,
            completionMode: "manual",
            resources: [],
          },
        ],
      },
      {
        id: "ch-2",
        orderIndex: 1,
        title: "Prove it",
        description: "Hands-on milestones",
        steps: [
          {
            id: "st-3",
            orderIndex: 0,
            title: "Pass BSCP",
            studyBriefMarkdown: "Earn BSCP certification.",
            xp: 250,
            completionMode: "manual",
            resources: [],
          },
        ],
      },
    ],
  };

  const archivedPath: PathRecord = {
    id: "path-rust",
    learnerId: "learner-1",
    title: "Rust Foundations",
    description: "Archived systems path",
    status: "archived",
    createdAt: created,
    updatedAt: created,
    chapters: [
      {
        id: "ch-rust-1",
        orderIndex: 0,
        title: "Ownership",
        description: "Memory safety",
        steps: [
          {
            id: "st-rust-1",
            orderIndex: 0,
            title: "Borrowing",
            studyBriefMarkdown: "Learn borrow rules.",
            xp: 75,
            completionMode: "quiz",
            resources: [],
          },
        ],
      },
    ],
  };

  return { activePath, archivedPath };
}

describe("derivePathProgress and derivePathList", () => {
  it("computes per-Path XP, global total XP across active + archived Paths, and global Streak across all Paths", () => {
    const { activePath, archivedPath } = buildFixtures();
    const completions: CompletionRecord[] = [
      // Completed last week in archived Path
      {
        learnerId: "learner-1",
        stepId: "st-rust-1",
        method: "quiz",
        completedAt: new Date("2026-11-25T15:00:00.000Z"),
      },
      // Completed this week in active Path
      {
        learnerId: "learner-1",
        stepId: "st-1",
        method: "manual",
        completedAt: new Date("2026-12-01T15:00:00.000Z"),
      },
    ];

    const view = derivePathProgress(activePath, [activePath, archivedPath], completions, NOW, "Europe/Lisbon");

    // Per-Path totals reflect only activePath
    expect(view.totals).toEqual({
      xp: 50,
      xpTotal: 400,
      done: 1,
      total: 3,
    });
    // Learner global totals include archivedPath XP (50 + 75 = 125)
    expect(view.learnerTotals).toEqual({
      xp: 125,
      activePathCount: 1,
      archivedPathCount: 1,
    });
    // Global streak combines last week (archivedPath) + this week (activePath) = 2 weeks
    expect(view.streak.current).toBe(2);
    expect(view.streak.thisWeekCounted).toBe(true);
    expect(view.streak.weekClosesAt).toBe("2026-12-07T00:00:00.000Z");

    // Current step is the first uncompleted step in activePath
    expect(view.current).toEqual({ chapterId: "ch-1", stepId: "st-2" });
    expect(view.chapters[0].isCurrent).toBe(true);
    expect(view.chapters[1].isCurrent).toBe(false);

    // Step view preserves studyBriefMarkdown, completionMode, completionMethod, and resource domain
    expect(view.chapters[0].steps[0]).toMatchObject({
      id: "st-1",
      number: 1,
      completionMode: "quiz",
      completionMethod: "manual",
      completedAt: "2026-12-01T15:00:00.000Z",
      studyBriefMarkdown: "Understand parameterized queries and SQLi.",
      resources: [
        {
          id: "res-1",
          domain: "portswigger.net",
          kind: "lab",
        },
      ],
    });
    expect(view.chapters[0].steps[1].completedAt).toBeNull();
    expect(view.chapters[0].steps[1].completionMethod).toBeNull();

    // Per-Path badges only reflect activePath
    expect(view.badges.find(b => b.id === "first-step")?.earnedAt).toBe("2026-12-01T15:00:00.000Z");
    expect(view.badges.find(b => b.id === "path-complete")?.progress).toEqual({ done: 1, total: 3 });
  });

  it("filters Path list by status while preserving global XP and Streak across all non-deleted Paths", () => {
    const { activePath, archivedPath } = buildFixtures();
    const completions: CompletionRecord[] = [
      {
        learnerId: "learner-1",
        stepId: "st-rust-1",
        method: "quiz",
        completedAt: new Date("2026-11-25T15:00:00.000Z"),
      },
      {
        learnerId: "learner-1",
        stepId: "st-1",
        method: "manual",
        completedAt: new Date("2026-12-01T15:00:00.000Z"),
      },
    ];

    const activeList = derivePathList([activePath, archivedPath], completions, NOW, "UTC", "active");
    expect(activeList.paths).toHaveLength(1);
    expect(activeList.paths[0]).toMatchObject({
      id: "path-appsec",
      done: 1,
      total: 3,
      xp: 50,
      xpTotal: 400,
      chapterCount: 2,
      currentStepTitle: "Run Juice Shop",
    });
    expect(activeList.totals).toEqual({
      xp: 125,
      activePathCount: 1,
      archivedPathCount: 1,
    });
    expect(activeList.streak.current).toBe(2);

    const archivedList = derivePathList([activePath, archivedPath], completions, NOW, "UTC", "archived");
    expect(archivedList.paths.map(p => p.id)).toEqual(["path-rust"]);
    expect(archivedList.paths[0].currentStepTitle).toBeNull();

    const allList = derivePathList([activePath, archivedPath], completions, NOW, "UTC", "all");
    expect(allList.paths.map(p => p.id)).toEqual(["path-appsec", "path-rust"]);
  });

  it("handles a Learner with zero Paths cleanly", () => {
    const list = derivePathList([], [], NOW, "America/New_York", "active");
    expect(list.paths).toEqual([]);
    expect(list.totals).toEqual({ xp: 0, activePathCount: 0, archivedPathCount: 0 });
    expect(list.streak.current).toBe(0);
    expect(list.streak.weekClosesAt).toBe("2026-12-07T05:00:00.000Z");
  });
});
