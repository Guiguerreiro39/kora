import type { CompletionRecord, PathRecord } from "@/modules/paths/domain/types";
import { describe, expect, it } from "vitest";
import { derivePathList, derivePathProgress, deriveStepDetail } from "@/modules/paths/domain/derive";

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
        prerequisiteChapterIds: [],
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
                ogImageUrl: null,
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
        prerequisiteChapterIds: ["ch-1"],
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
        prerequisiteChapterIds: [],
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
    expect(view.activeFrontiers).toEqual([{ chapterId: "ch-1", stepId: "st-2" }]);
    expect(view.chapters[0].isCurrent).toBe(true);
    expect(view.chapters[0].lockState).toBe("unlocked");
    expect(view.chapters[1].isCurrent).toBe(false);
    expect(view.chapters[1].lockState).toBe("locked");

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
      openBranchCount: 1,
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
    expect(archivedList.paths[0].openBranchCount).toBe(0);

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

  it("derives sequential lockState across Chapters: completed and first uncompleted Steps are unlocked, later uncompleted Steps are locked", () => {
    const { activePath } = buildFixtures();

    // Zero completions: only st-1 is unlocked; st-2 and st-3 are locked
    const initial = derivePathProgress(activePath, [activePath], [], NOW, "UTC");
    expect(initial.chapters[0].steps.map(s => [s.id, s.lockState])).toEqual([
      ["st-1", "unlocked"],
      ["st-2", "locked"],
    ]);
    expect(initial.chapters[1].steps.map(s => [s.id, s.lockState])).toEqual([
      ["st-3", "locked"],
    ]);

    // st-1 completed: st-1 (completed) and st-2 (first uncompleted) unlocked; st-3 locked
    const afterOne = derivePathProgress(
      activePath,
      [activePath],
      [{ learnerId: "learner-1", stepId: "st-1", method: "quiz", completedAt: new Date("2026-12-01T10:00:00.000Z") }],
      NOW,
      "UTC",
    );
    expect(afterOne.chapters[0].steps.map(s => [s.id, s.lockState])).toEqual([
      ["st-1", "unlocked"],
      ["st-2", "unlocked"],
    ]);
    expect(afterOne.chapters[1].steps.map(s => [s.id, s.lockState])).toEqual([
      ["st-3", "locked"],
    ]);

    // Non-cascading untick case: st-1 uncompleted while st-2 remains completed ->
    // st-1 (first uncompleted) and st-2 (already completed) are unlocked, st-3 is locked
    const gapView = derivePathProgress(
      activePath,
      [activePath],
      [{ learnerId: "learner-1", stepId: "st-2", method: "manual", completedAt: new Date("2026-12-01T10:00:00.000Z") }],
      NOW,
      "UTC",
    );
    expect(gapView.current).toEqual({ chapterId: "ch-1", stepId: "st-1" });
    expect(gapView.chapters[0].steps.map(s => [s.id, s.lockState])).toEqual([
      ["st-1", "unlocked"],
      ["st-2", "unlocked"],
    ]);
    expect(gapView.chapters[1].steps.map(s => [s.id, s.lockState])).toEqual([
      ["st-3", "locked"],
    ]);
  });

  it("derives dedicated Step detail with position, lockState, readable-ahead Study Brief/Resources, and cross-Chapter navigation links", () => {
    const { activePath } = buildFixtures();
    const completions: CompletionRecord[] = [
      {
        learnerId: "learner-1",
        stepId: "st-1",
        method: "override",
        completedAt: new Date("2026-12-01T10:00:00.000Z"),
      },
    ];

    // First Step: no previous, next is st-2
    const step1 = deriveStepDetail(activePath, "st-1", completions);
    expect(step1).not.toBeNull();
    expect(step1).toMatchObject({
      path: { id: "path-appsec", title: "Application Security" },
      chapter: {
        id: "ch-1",
        number: 1,
        totalChapters: 2,
        title: "Learn the attacks",
        done: 1,
        total: 2,
        lockState: "unlocked",
        prerequisiteChapterIds: [],
        prerequisites: [],
      },
      step: {
        id: "st-1",
        number: 1,
        title: "SQL injection",
        lockState: "unlocked",
        completionMode: "quiz",
        completionMethod: "override",
        studyBriefMarkdown: "Understand parameterized queries and SQLi.",
      },
      previousStep: null,
      nextStep: {
        id: "st-2",
        number: 2,
        chapterId: "ch-1",
        chapterNumber: 1,
        chapterTitle: "Learn the attacks",
        title: "Run Juice Shop",
      },
      chapterTransition: null,
    });

    // Locked Step in Chapter 2: still readable with Study Brief, previous links across Chapter boundary to st-2, next is null
    const step3 = deriveStepDetail(activePath, "st-3", completions);
    expect(step3).not.toBeNull();
    expect(step3).toMatchObject({
      chapter: {
        id: "ch-2",
        number: 2,
        totalChapters: 2,
        title: "Prove it",
        done: 0,
        total: 1,
        lockState: "locked",
        prerequisiteChapterIds: ["ch-1"],
        prerequisites: [{ id: "ch-1", title: "Learn the attacks", completed: false }],
      },
      step: {
        id: "st-3",
        number: 1,
        title: "Pass BSCP",
        lockState: "locked",
        completionMode: "manual",
        completionMethod: null,
        completedAt: null,
        studyBriefMarkdown: "Earn BSCP certification.",
      },
      previousStep: {
        id: "st-2",
        number: 2,
        chapterId: "ch-1",
        chapterNumber: 1,
        chapterTitle: "Learn the attacks",
        title: "Run Juice Shop",
      },
      nextStep: null,
      chapterTransition: {
        kind: "other_branches_open",
        chapters: [{ id: "ch-1", title: "Learn the attacks" }],
      },
    });

    // Unknown step returns null
    expect(deriveStepDetail(activePath, "unknown-step", completions)).toBeNull();
  });
});

function buildDiamondBranchingPath(): PathRecord {
  const created = new Date("2026-10-01T00:00:00.000Z");
  return {
    id: "path-diamond",
    learnerId: "learner-1",
    title: "Full-Stack Security",
    description: "Fork-then-merge security curriculum",
    status: "active",
    createdAt: created,
    updatedAt: created,
    chapters: [
      {
        id: "ch-root",
        orderIndex: 0,
        title: "HTTP & Auth Foundations",
        description: "",
        prerequisiteChapterIds: [],
        steps: [
          {
            id: "s-root-1",
            orderIndex: 0,
            title: "HTTP basics",
            studyBriefMarkdown: "Brief",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
          {
            id: "s-root-2",
            orderIndex: 1,
            title: "Session modeling",
            studyBriefMarkdown: "Brief",
            xp: 50,
            completionMode: "manual",
            resources: [],
          },
        ],
      },
      {
        id: "ch-client",
        orderIndex: 1,
        title: "Browser Defense",
        description: "",
        prerequisiteChapterIds: ["ch-root"],
        steps: [
          {
            id: "s-client-1",
            orderIndex: 0,
            title: "XSS mitigation",
            studyBriefMarkdown: "Brief",
            xp: 75,
            completionMode: "manual",
            resources: [],
          },
          {
            id: "s-client-2",
            orderIndex: 1,
            title: "CSP headers",
            studyBriefMarkdown: "Brief",
            xp: 75,
            completionMode: "manual",
            resources: [],
          },
        ],
      },
      {
        id: "ch-api",
        orderIndex: 2,
        title: "API Hardening",
        description: "",
        prerequisiteChapterIds: ["ch-root"],
        steps: [
          {
            id: "s-api-1",
            orderIndex: 0,
            title: "JWT validation",
            studyBriefMarkdown: "Brief",
            xp: 75,
            completionMode: "manual",
            resources: [],
          },
          {
            id: "s-api-2",
            orderIndex: 1,
            title: "Rate limiting",
            studyBriefMarkdown: "Brief",
            xp: 75,
            completionMode: "manual",
            resources: [],
          },
        ],
      },
      {
        id: "ch-capstone",
        orderIndex: 3,
        title: "Security Review Capstone",
        description: "",
        prerequisiteChapterIds: ["ch-client", "ch-api"],
        steps: [
          {
            id: "s-cap-1",
            orderIndex: 0,
            title: "Threat model capstone",
            studyBriefMarkdown: "Brief",
            xp: 150,
            completionMode: "quiz",
            resources: [],
          },
        ],
      },
    ],
  };
}

describe("unified DAG derivation for branching Paths", () => {
  it("enforces strict AND Chapter unlocking, multi-root initial frontiers, and merge gating", () => {
    const diamond = buildDiamondBranchingPath();

    // Multi-root path unlocks both roots immediately
    const multiRoot: PathRecord = {
      ...diamond,
      id: "path-multi-root",
      chapters: [
        diamond.chapters[0]!,
        { ...diamond.chapters[2]!, prerequisiteChapterIds: [] },
      ],
    };
    const multiInitial = derivePathProgress(multiRoot, [multiRoot], [], NOW, "UTC");
    expect(multiInitial.activeFrontiers).toEqual([
      { chapterId: "ch-root", stepId: "s-root-1" },
      { chapterId: "ch-api", stepId: "s-api-1" },
    ]);
    expect(multiInitial.chapters.map(c => c.lockState)).toEqual(["unlocked", "unlocked"]);

    // Diamond: initially only ch-root unlocked
    const initial = derivePathProgress(diamond, [diamond], [], NOW, "UTC");
    expect(initial.chapters.map(c => [c.id, c.lockState])).toEqual([
      ["ch-root", "unlocked"],
      ["ch-client", "locked"],
      ["ch-api", "locked"],
      ["ch-capstone", "locked"],
    ]);

    // After ch-root completes: both ch-client & ch-api unlock simultaneously; capstone stays locked
    const afterRoot = derivePathProgress(
      diamond,
      [diamond],
      [
        { learnerId: "learner-1", stepId: "s-root-1", method: "manual", completedAt: new Date("2026-12-01T10:00:00Z") },
        { learnerId: "learner-1", stepId: "s-root-2", method: "manual", completedAt: new Date("2026-12-01T11:00:00Z") },
      ],
      NOW,
      "UTC",
    );
    expect(afterRoot.chapters.map(c => [c.id, c.lockState])).toEqual([
      ["ch-root", "unlocked"],
      ["ch-client", "unlocked"],
      ["ch-api", "unlocked"],
      ["ch-capstone", "locked"],
    ]);
    expect(afterRoot.activeFrontiers).toEqual([
      { chapterId: "ch-client", stepId: "s-client-1" },
      { chapterId: "ch-api", stepId: "s-api-1" },
    ]);

    // Completing only ch-client leaves ch-capstone locked (strict AND)
    const afterOneBranch = derivePathProgress(
      diamond,
      [diamond],
      [
        { learnerId: "learner-1", stepId: "s-root-1", method: "manual", completedAt: new Date("2026-12-01T10:00:00Z") },
        { learnerId: "learner-1", stepId: "s-root-2", method: "manual", completedAt: new Date("2026-12-01T11:00:00Z") },
        { learnerId: "learner-1", stepId: "s-client-1", method: "manual", completedAt: new Date("2026-12-01T12:00:00Z") },
        { learnerId: "learner-1", stepId: "s-client-2", method: "manual", completedAt: new Date("2026-12-01T13:00:00Z") },
      ],
      NOW,
      "UTC",
    );
    expect(afterOneBranch.chapters.find(c => c.id === "ch-capstone")?.lockState).toBe("locked");

    // Completing ch-api unlocks ch-capstone
    const afterBothBranches = derivePathProgress(
      diamond,
      [diamond],
      [
        { learnerId: "learner-1", stepId: "s-root-1", method: "manual", completedAt: new Date("2026-12-01T10:00:00Z") },
        { learnerId: "learner-1", stepId: "s-root-2", method: "manual", completedAt: new Date("2026-12-01T11:00:00Z") },
        { learnerId: "learner-1", stepId: "s-client-1", method: "manual", completedAt: new Date("2026-12-01T12:00:00Z") },
        { learnerId: "learner-1", stepId: "s-client-2", method: "manual", completedAt: new Date("2026-12-01T13:00:00Z") },
        { learnerId: "learner-1", stepId: "s-api-1", method: "manual", completedAt: new Date("2026-12-01T14:00:00Z") },
        { learnerId: "learner-1", stepId: "s-api-2", method: "manual", completedAt: new Date("2026-12-01T15:00:00Z") },
      ],
      NOW,
      "UTC",
    );
    expect(afterBothBranches.chapters.find(c => c.id === "ch-capstone")?.lockState).toBe("unlocked");
    expect(afterBothBranches.current).toEqual({ chapterId: "ch-capstone", stepId: "s-cap-1" });
  });

  it("ranks activeFrontiers with the 4-tier momentum-first comparator and aligns derivePathList", () => {
    const created = new Date("2026-10-01T00:00:00Z");
    const path: PathRecord = {
      id: "path-momentum",
      learnerId: "learner-1",
      title: "Momentum Test",
      description: "",
      status: "active",
      createdAt: created,
      updatedAt: created,
      chapters: [
        // orderIndex 0: root A completed early -> unlocks deepA
        {
          id: "root-a",
          orderIndex: 0,
          title: "Root A",
          description: "",
          prerequisiteChapterIds: [],
          steps: [{ id: "ra-1", orderIndex: 0, title: "RA1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] }],
        },
        // orderIndex 1: root B completed later -> unlocks deepB
        {
          id: "root-b",
          orderIndex: 1,
          title: "Root B",
          description: "",
          prerequisiteChapterIds: [],
          steps: [{ id: "rb-1", orderIndex: 0, title: "RB1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] }],
        },
        // orderIndex 2: untouched root C (depth 0, prereqMax=null)
        {
          id: "root-c",
          orderIndex: 2,
          title: "Root C",
          description: "",
          prerequisiteChapterIds: [],
          steps: [{ id: "rc-1", orderIndex: 0, title: "RC1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] }],
        },
        // orderIndex 3: deepA unlocked by root-a (depth 1)
        {
          id: "deep-a",
          orderIndex: 3,
          title: "Deep A",
          description: "",
          prerequisiteChapterIds: ["root-a"],
          steps: [
            { id: "da-1", orderIndex: 0, title: "DA1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { id: "da-2", orderIndex: 1, title: "DA2", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
        // orderIndex 4: deepB unlocked by root-b (depth 1, newer prereq than deepA)
        {
          id: "deep-b",
          orderIndex: 4,
          title: "Deep B",
          description: "",
          prerequisiteChapterIds: ["root-b"],
          steps: [{ id: "db-1", orderIndex: 0, title: "DB1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] }],
        },
      ],
    };

    // Tier 2 vs Tier 3 check: root-a done @ T1, root-b done @ T2 (T2 > T1)
    // Open untouched branches: deep-b (prereq T2), deep-a (prereq T1), root-c (prereq null)
    const completionsPrereqMom: CompletionRecord[] = [
      { learnerId: "learner-1", stepId: "ra-1", method: "manual", completedAt: new Date("2026-12-01T10:00:00Z") },
      { learnerId: "learner-1", stepId: "rb-1", method: "manual", completedAt: new Date("2026-12-01T12:00:00Z") },
    ];
    const viewTier2 = derivePathProgress(path, [path], completionsPrereqMom, NOW, "UTC");
    expect(viewTier2.activeFrontiers.map(f => f.chapterId)).toEqual(["deep-b", "deep-a", "root-c"]);
    expect(viewTier2.current).toEqual({ chapterId: "deep-b", stepId: "db-1" });

    // Tier 1 beats Tier 2: starting da-1 at T0 (even older than rb-1!) puts deep-a FIRST
    const withInChapterProgress: CompletionRecord[] = [
      ...completionsPrereqMom,
      { learnerId: "learner-1", stepId: "da-1", method: "manual", completedAt: new Date("2026-12-01T08:00:00Z") },
    ];
    const viewTier1 = derivePathProgress(path, [path], withInChapterProgress, NOW, "UTC");
    expect(viewTier1.activeFrontiers).toEqual([
      { chapterId: "deep-a", stepId: "da-2" },
      { chapterId: "deep-b", stepId: "db-1" },
      { chapterId: "root-c", stepId: "rc-1" },
    ]);
    expect(viewTier1.current).toEqual({ chapterId: "deep-a", stepId: "da-2" });
    expect(viewTier1.chapters.find(c => c.id === "deep-a")?.isCurrent).toBe(true);

    const summaryList = derivePathList([path], withInChapterProgress, NOW, "UTC", "active");
    expect(summaryList.paths[0]).toMatchObject({
      currentStepTitle: "DA2",
      openBranchCount: 3,
    });
  });

  it("preserves downstream Completions and keeps completed Steps unlocked when an upstream prerequisite is unticked", () => {
    const diamond = buildDiamondBranchingPath();
    // Learner finishes ch-root, completes s-client-1 (leaves s-client-2 incomplete), then unticks s-root-2
    const completions: CompletionRecord[] = [
      { learnerId: "learner-1", stepId: "s-root-1", method: "manual", completedAt: new Date("2026-12-01T10:00:00Z") },
      { learnerId: "learner-1", stepId: "s-client-1", method: "manual", completedAt: new Date("2026-12-01T12:00:00Z") },
    ];

    const view = derivePathProgress(diamond, [diamond], completions, NOW, "UTC");
    const rootChapter = view.chapters.find(c => c.id === "ch-root")!;
    const clientChapter = view.chapters.find(c => c.id === "ch-client")!;

    expect(rootChapter.lockState).toBe("unlocked");
    expect(rootChapter.steps[1].lockState).toBe("unlocked");

    // ch-client is re-locked, incomplete s-client-2 is locked, but completed s-client-1 remains unlocked & done
    expect(clientChapter.lockState).toBe("locked");
    expect(clientChapter.done).toBe(1);
    expect(clientChapter.steps.map(s => [s.id, s.lockState, s.completedAt !== null])).toEqual([
      ["s-client-1", "unlocked", true],
      ["s-client-2", "locked", false],
    ]);

    expect(view.activeFrontiers).toEqual([{ chapterId: "ch-root", stepId: "s-root-2" }]);
    expect(view.current).toEqual({ chapterId: "ch-root", stepId: "s-root-2" });
  });

  it("computes unambiguous cross-Chapter previousStep/nextStep links and all 4 chapterTransition kinds", () => {
    const diamond = buildDiamondBranchingPath();

    // 1. Fork transition at ch-root's last Step
    const afterRootDone: CompletionRecord[] = [
      { learnerId: "learner-1", stepId: "s-root-1", method: "manual", completedAt: new Date("2026-12-01T10:00:00Z") },
      { learnerId: "learner-1", stepId: "s-root-2", method: "manual", completedAt: new Date("2026-12-01T11:00:00Z") },
    ];
    const forkDetail = deriveStepDetail(diamond, "s-root-2", afterRootDone)!;
    expect(forkDetail.nextStep).toBeNull();
    expect(forkDetail.chapterTransition).toEqual({
      kind: "fork",
      chapters: [
        { id: "ch-client", title: "Browser Defense" },
        { id: "ch-api", title: "API Hardening" },
      ],
    });

    // Entering ch-client from s-root-2 has unambiguous previousStep back to s-root-2
    const enterBranch = deriveStepDetail(diamond, "s-client-1", afterRootDone)!;
    expect(enterBranch.previousStep).toEqual({
      id: "s-root-2",
      number: 2,
      chapterId: "ch-root",
      chapterNumber: 1,
      chapterTitle: "HTTP & Auth Foundations",
      title: "Session modeling",
    });

    // 2. Waiting on prerequisites when ch-client finishes before ch-api
    const afterClientDone: CompletionRecord[] = [
      ...afterRootDone,
      { learnerId: "learner-1", stepId: "s-client-1", method: "manual", completedAt: new Date("2026-12-01T12:00:00Z") },
      { learnerId: "learner-1", stepId: "s-client-2", method: "manual", completedAt: new Date("2026-12-01T13:00:00Z") },
    ];
    const waitingDetail = deriveStepDetail(diamond, "s-client-2", afterClientDone)!;
    expect(waitingDetail.nextStep).toBeNull();
    expect(waitingDetail.chapterTransition).toEqual({
      kind: "waiting_on_prerequisites",
      chapters: [{ id: "ch-api", title: "API Hardening" }],
      targetChapters: [{ id: "ch-capstone", title: "Security Review Capstone" }],
    });

    // 3. Merge-ready when ch-client is already complete and learner reaches end of ch-api:
    // s-api-2 links unambiguously to s-cap-1!
    const afterBothBranches: CompletionRecord[] = [
      ...afterClientDone,
      { learnerId: "learner-1", stepId: "s-api-1", method: "manual", completedAt: new Date("2026-12-01T14:00:00Z") },
      { learnerId: "learner-1", stepId: "s-api-2", method: "manual", completedAt: new Date("2026-12-01T15:00:00Z") },
    ];
    const mergeReadyDetail = deriveStepDetail(diamond, "s-api-2", afterBothBranches)!;
    expect(mergeReadyDetail.nextStep).toEqual({
      id: "s-cap-1",
      number: 1,
      chapterId: "ch-capstone",
      chapterNumber: 4,
      chapterTitle: "Security Review Capstone",
      title: "Threat model capstone",
    });
    expect(mergeReadyDetail.chapterTransition).toBeNull();

    // Multi-prerequisite merge Step 1 has previousStep === null and lists prerequisite completion states
    const capstoneBeforeDone = deriveStepDetail(diamond, "s-cap-1", afterClientDone)!;
    expect(capstoneBeforeDone.previousStep).toBeNull();
    expect(capstoneBeforeDone.chapter.lockState).toBe("locked");
    expect(capstoneBeforeDone.chapter.prerequisites).toEqual([
      { id: "ch-client", title: "Browser Defense", completed: true },
      { id: "ch-api", title: "API Hardening", completed: false },
    ]);

    // 4. Terminal leaf branch with another open branch vs full path_complete
    const allComplete: CompletionRecord[] = [
      ...afterBothBranches,
      { learnerId: "learner-1", stepId: "s-cap-1", method: "quiz", completedAt: new Date("2026-12-01T16:00:00Z") },
    ];
    const pathCompleteDetail = deriveStepDetail(diamond, "s-cap-1", allComplete)!;
    expect(pathCompleteDetail.nextStep).toBeNull();
    expect(pathCompleteDetail.chapterTransition).toEqual({
      kind: "path_complete",
      chapters: [],
    });

    // Leaf path where two parallel leaf branches exist -> finishing branch 1 reports other_branches_open
    const twoLeaves: PathRecord = {
      ...diamond,
      chapters: diamond.chapters.slice(0, 3),
    };
    const otherBranchesDetail = deriveStepDetail(twoLeaves, "s-client-2", afterClientDone)!;
    expect(otherBranchesDetail.nextStep).toBeNull();
    expect(otherBranchesDetail.chapterTransition).toEqual({
      kind: "other_branches_open",
      chapters: [{ id: "ch-api", title: "API Hardening" }],
    });
  });
});
