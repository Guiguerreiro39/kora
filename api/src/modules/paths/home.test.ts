import type { HomeViewDto } from "@/modules/paths/paths.schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chapter as chapterTable,
  path as pathTable,
  quizAttempt as quizAttemptTable,
  stepNote as stepNoteTable,
  stepQuiz as stepQuizTable,
  step as stepTable,
  stepTutorMessage as stepTutorMessageTable,
  user as userTable,
} from "@/infra/db/schema";
import { createTestApp } from "../../../tests/helpers/test-app";

describe("home API (GET /api/v1/home)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  async function setup() {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    return ctx;
  }

  it("rejects unauthenticated requests with 401", async () => {
    const ctx = await setup();

    const res = await ctx.app.request("/api/v1/home");
    expect(res.status).toBe(401);
  });

  it("returns empty totals, zero streak, empty paths, and null continueStudying/closestBadge for a brand-new Learner", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({
      email: "home-fresh@example.com",
      name: "Ada Lovelace",
      timezone: "America/New_York",
    });

    const res = await ctx.app.request("/api/v1/home", {
      headers: learner.cookieHeaders,
    });
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body).toEqual({
      totals: {
        xp: 0,
        activePathCount: 0,
        archivedPathCount: 0,
        activeStepsDone: 0,
        activeStepsTotal: 0,
        activeBadgesEarned: 0,
        activeBadgesTotal: 0,
        stepsCompletedThisWeek: 0,
      },
      streak: {
        current: 0,
        longest: 0,
        thisWeekCounted: false,
        weekClosesAt: "2026-12-07T05:00:00.000Z",
        weeks: expect.any(Array),
      },
      paths: [],
      continueStudying: null,
      allActivePathsComplete: false,
      closestBadge: null,
      attention: {
        failedQuizzes: [],
        pendingChapterSummaries: [],
      },
      recentActivity: [],
    });
    expect(body.streak.weeks).toHaveLength(12);
  });

  it("ranks active Paths by most recent Learner activity across Completions, Quiz Attempts, Notes, Tutor messages, Study Guides, Chapter Summaries, and Path updates", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-activity@example.com", timezone: "UTC" });
    const otherLearner = await ctx.seedUser({ email: "home-other@example.com", timezone: "UTC" });

    const makeSimplePath = (learnerId: string, title: string, stepTitle: string, xp: number) =>
      ctx.container.pathRepository.create({
        learnerId,
        title,
        description: `${title} description`,
        chapters: [
          {
            orderIndex: 0,
            title: `${title} Ch 1`,
            description: "Chapter 1",
            steps: [
              {
                orderIndex: 0,
                title: `${stepTitle} 1`,
                studyBriefMarkdown: `Brief for **${stepTitle} 1**.`,
                xp,
                completionMode: "quiz",
                resources: [],
              },
              {
                orderIndex: 1,
                title: `${stepTitle} 2`,
                studyBriefMarkdown: `Brief for ${stepTitle} 2.`,
                xp,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      });

    const pathA = await makeSimplePath(learner.user.id, "Path Alpha", "Alpha Step", 50);
    const pathB = await makeSimplePath(learner.user.id, "Path Beta", "Beta Step", 75);
    const pathC = await makeSimplePath(learner.user.id, "Path Gamma", "Gamma Step", 100);
    // Foreign learner's path must never leak
    const otherPath = await makeSimplePath(otherLearner.user.id, "Other Path", "Other Step", 500);
    await ctx.container.pathRepository.upsertCompletion(
      otherLearner.user.id,
      otherPath.chapters[0]!.steps[0]!.id,
      new Date("2026-12-03T11:59:00.000Z"),
      "manual",
    );

    // Normalize baseline timestamps to the past
    const t0 = new Date("2026-11-01T10:00:00.000Z");
    await ctx.container.db
      .update(pathTable)
      .set({ createdAt: t0, updatedAt: t0 });

    const getHome = async () => {
      const res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
      expect(res.status).toBe(200);
      return await res.json() as HomeViewDto;
    };

    // 1. Completion on Path A -> Path A becomes top
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathA.chapters[0]!.steps[0]!.id,
      new Date("2026-12-01T10:00:00.000Z"),
      "manual",
    );
    let home = await getHome();
    expect(home.paths.map(p => p.id)[0]).toBe(pathA.id);
    expect(home.continueStudying).toMatchObject({
      pathId: pathA.id,
      pathTitle: "Path Alpha",
      chapterId: pathA.chapters[0]!.id,
      chapterTitle: "Path Alpha Ch 1",
      chapterDone: 1,
      chapterTotal: 2,
      stepId: pathA.chapters[0]!.steps[1]!.id,
      stepNumber: 2,
      stepTitle: "Alpha Step 2",
      studyBriefMarkdown: "Brief for Alpha Step 2.",
      xp: 50,
      completionMode: "manual",
      openBranchCount: 1,
    });
    expect(home.totals.xp).toBe(50);

    // 2. Note update on Path B -> Path B overtakes Path A
    await ctx.container.db.insert(stepNoteTable).values({
      learnerId: learner.user.id,
      stepId: pathB.chapters[0]!.steps[0]!.id,
      contentMarkdown: "Key takeaways",
      updatedAt: new Date("2026-12-02T08:00:00.000Z"),
    });
    home = await getHome();
    expect(home.paths.map(p => p.id)).toEqual([pathB.id, pathA.id, pathC.id]);
    expect(home.continueStudying?.pathId).toBe(pathB.id);
    expect(home.paths[0]!.lastActivityAt).toBe("2026-12-02T08:00:00.000Z");

    // 3. Quiz Attempt on Path C -> Path C overtakes Path B
    const [quizRow] = await ctx.container.db.insert(stepQuizTable).values({
      stepId: pathC.chapters[0]!.steps[0]!.id,
      learnerId: learner.user.id,
      version: 1,
      questionsJson: "[]",
      createdAt: new Date("2026-12-02T09:00:00.000Z"),
    }).returning({ id: stepQuizTable.id });
    await ctx.container.db.insert(quizAttemptTable).values({
      quizId: quizRow!.id,
      stepId: pathC.chapters[0]!.steps[0]!.id,
      learnerId: learner.user.id,
      answersJson: "[]",
      scorePercent: 50,
      passed: false,
      createdAt: new Date("2026-12-02T09:30:00.000Z"),
    });
    home = await getHome();
    expect(home.paths.map(p => p.id)).toEqual([pathC.id, pathB.id, pathA.id]);
    expect(home.continueStudying?.pathId).toBe(pathC.id);

    // 4. Tutor message on Path A -> Path A overtakes Path C
    await ctx.container.db.insert(stepTutorMessageTable).values({
      learnerId: learner.user.id,
      stepId: pathA.chapters[0]!.steps[1]!.id,
      role: "user",
      content: "Explain this step",
      orderIndex: 0,
      createdAt: new Date("2026-12-02T11:00:00.000Z"),
    });
    home = await getHome();
    expect(home.paths.map(p => p.id)).toEqual([pathA.id, pathC.id, pathB.id]);

    // 5. Study Guide generation on Path B -> Path B overtakes Path A
    await ctx.container.db
      .update(stepTable)
      .set({
        studyGuideMarkdown: "# Guide",
        studyGuideGeneratedAt: new Date("2026-12-02T14:00:00.000Z"),
      })
      .where(eq(stepTable.id, pathB.chapters[0]!.steps[0]!.id));
    home = await getHome();
    expect(home.paths.map(p => p.id)).toEqual([pathB.id, pathA.id, pathC.id]);

    // 6. Chapter Summary generation on Path C -> Path C overtakes Path B
    await ctx.container.db
      .update(chapterTable)
      .set({
        summaryMarkdown: "# Summary",
        summaryGeneratedAt: new Date("2026-12-02T18:00:00.000Z"),
      })
      .where(eq(chapterTable.id, pathC.chapters[0]!.id));
    home = await getHome();
    expect(home.paths.map(p => p.id)).toEqual([pathC.id, pathB.id, pathA.id]);
    expect(home.paths[0]!.lastActivityAt).toBe("2026-12-02T18:00:00.000Z");

    // 7. Path updatedAt on Path A -> Path A overtakes Path C
    await ctx.container.db
      .update(pathTable)
      .set({ updatedAt: new Date("2026-12-03T09:00:00.000Z") })
      .where(eq(pathTable.id, pathA.id));
    home = await getHome();
    expect(home.paths.map(p => p.id)).toEqual([pathA.id, pathC.id, pathB.id]);
    expect(home.paths[0]!.lastActivityAt).toBe("2026-12-03T09:00:00.000Z");
  });

  it("picks the most recently active open Branch on a branching Path and falls back to the primary frontier", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-branch@example.com", timezone: "UTC" });

    const branchingPath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Systems Engineering",
      description: "Diamond branching path",
      chapters: [
        {
          key: "foundations",
          orderIndex: 0,
          title: "Foundations",
          description: "Base",
          prerequisiteKeys: [],
          steps: [
            {
              orderIndex: 0,
              title: "Memory model",
              studyBriefMarkdown: "Learn memory.",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
        {
          key: "branch-a",
          orderIndex: 1,
          title: "Networking Branch",
          description: "Sockets",
          prerequisiteKeys: ["foundations"],
          steps: [
            {
              orderIndex: 0,
              title: "TCP handshake",
              studyBriefMarkdown: "Learn TCP.",
              xp: 50,
              completionMode: "quiz",
              resources: [],
            },
          ],
        },
        {
          key: "branch-b",
          orderIndex: 2,
          title: "Storage Branch",
          description: "LSM trees",
          prerequisiteKeys: ["foundations"],
          steps: [
            {
              orderIndex: 0,
              title: "Write-ahead log",
              studyBriefMarkdown: "Learn WAL.",
              xp: 75,
              completionMode: "quiz",
              resources: [],
            },
          ],
        },
        {
          key: "capstone",
          orderIndex: 3,
          title: "Capstone",
          description: "Merge both branches",
          prerequisiteKeys: ["branch-a", "branch-b"],
          steps: [
            {
              orderIndex: 0,
              title: "Build KV store",
              studyBriefMarkdown: "Combine network and storage.",
              xp: 100,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    // Complete Foundations -> unlocks both Networking Branch (primary) and Storage Branch
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      branchingPath.chapters[0]!.steps[0]!.id,
      new Date("2026-12-01T10:00:00.000Z"),
      "manual",
    );

    const getHome = async () => {
      const res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
      expect(res.status).toBe(200);
      return await res.json() as HomeViewDto;
    };

    // Without branch-specific activity, falls back to primary frontier (Networking Branch)
    let home = await getHome();
    expect(home.continueStudying).toMatchObject({
      pathId: branchingPath.id,
      chapterId: branchingPath.chapters[1]!.id,
      chapterTitle: "Networking Branch",
      stepId: branchingPath.chapters[1]!.steps[0]!.id,
      stepTitle: "TCP handshake",
      openBranchCount: 2,
    });
    expect(home.paths[0]!.currentStepTitle).toBe("TCP handshake");
    expect(home.paths[0]!.openBranchCount).toBe(2);

    // Save a Note in Storage Branch -> Continue studying switches to Storage Branch
    await ctx.container.db.insert(stepNoteTable).values({
      learnerId: learner.user.id,
      stepId: branchingPath.chapters[2]!.steps[0]!.id,
      contentMarkdown: "WAL guarantees durability.",
      updatedAt: new Date("2026-12-02T15:00:00.000Z"),
    });

    home = await getHome();
    expect(home.continueStudying).toMatchObject({
      pathId: branchingPath.id,
      chapterId: branchingPath.chapters[2]!.id,
      chapterTitle: "Storage Branch",
      stepId: branchingPath.chapters[2]!.steps[0]!.id,
      stepTitle: "Write-ahead log",
      xp: 75,
      openBranchCount: 2,
    });
    expect(home.paths[0]!.currentStepTitle).toBe("Write-ahead log");
  });

  it("excludes archived Paths from active metrics, paths, continueStudying, and closestBadge while preserving global XP and Streak", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-archive@example.com", timezone: "UTC" });

    const activePath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Active Track",
      description: "Active",
      status: "active",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "First",
          steps: [
            { orderIndex: 0, title: "S1", studyBriefMarkdown: "B1", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 1, title: "S2", studyBriefMarkdown: "B2", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    const archivedPath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Archived Track",
      description: "Archived",
      status: "archived",
      chapters: [
        {
          orderIndex: 0,
          title: "Old Ch",
          description: "Old",
          steps: [
            { orderIndex: 0, title: "Old S1", studyBriefMarkdown: "B", xp: 100, completionMode: "manual", resources: [] },
            { orderIndex: 1, title: "Old S2", studyBriefMarkdown: "B", xp: 100, completionMode: "manual", resources: [] },
            { orderIndex: 2, title: "Old S3", studyBriefMarkdown: "B", xp: 100, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    // Archived path has 2/3 done (200 XP) — 1 completion last week, 1 this week
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      archivedPath.chapters[0]!.steps[0]!.id,
      new Date("2026-11-25T10:00:00.000Z"),
      "manual",
    );
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      archivedPath.chapters[0]!.steps[1]!.id,
      new Date("2026-12-01T10:00:00.000Z"),
      "manual",
    );
    // Active path has 1/2 done (50 XP) this week
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      activePath.chapters[0]!.steps[0]!.id,
      new Date("2026-12-01T09:00:00.000Z"),
      "manual",
    );

    const res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    expect(res.status).toBe(200);
    const home = await res.json() as HomeViewDto;

    // Global totals include archived path
    expect(home.totals.xp).toBe(250);
    expect(home.totals.activePathCount).toBe(1);
    expect(home.totals.archivedPathCount).toBe(1);
    expect(home.streak.current).toBe(2);
    expect(home.streak.thisWeekCounted).toBe(true);

    // Active-Path-scoped totals exclude archived path
    expect(home.totals.activeStepsDone).toBe(1);
    expect(home.totals.activeStepsTotal).toBe(2);
    // Active path has 3 badges (first-step earned, ch1 unearned, path-complete unearned)
    expect(home.totals.activeBadgesEarned).toBe(1);
    expect(home.totals.activeBadgesTotal).toBe(3);
    // Only 1 completion this week on active paths (the archived completion this week is excluded)
    expect(home.totals.stepsCompletedThisWeek).toBe(1);

    expect(home.paths.map(p => p.id)).toEqual([activePath.id]);
    expect(home.continueStudying?.pathId).toBe(activePath.id);
    // Archived path had 2/3 (higher ratio), but must be excluded from closestBadge!
    expect(home.closestBadge?.pathId).toBe(activePath.id);
  });

  it("handles allActivePathsComplete and skips completed Paths when picking continueStudying", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-complete@example.com", timezone: "UTC" });

    const donePath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Finished Track",
      description: "Done",
      chapters: [
        {
          orderIndex: 0,
          title: "Only Chapter",
          description: "Done",
          steps: [
            { orderIndex: 0, title: "Only Step", studyBriefMarkdown: "Brief", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });
    const openPath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Open Track",
      description: "Still open",
      chapters: [
        {
          orderIndex: 0,
          title: "Start Chapter",
          description: "Open",
          steps: [
            { orderIndex: 0, title: "First Open Step", studyBriefMarkdown: "Brief", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    // Normalize baseline timestamps to the past so completion recency deterministically ranks donePath first
    const baseline = new Date("2026-11-01T10:00:00.000Z");
    await ctx.container.db
      .update(pathTable)
      .set({ createdAt: baseline, updatedAt: baseline });

    // Most recently active path is donePath, while openPath is older
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      donePath.chapters[0]!.steps[0]!.id,
      new Date("2026-12-02T11:00:00.000Z"),
      "manual",
    );

    let res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    let home = await res.json() as HomeViewDto;
    expect(home.paths.map(p => p.id)).toEqual([donePath.id, openPath.id]);
    expect(home.continueStudying?.pathId).toBe(openPath.id);
    expect(home.allActivePathsComplete).toBe(false);

    // Complete openPath too -> allActivePathsComplete becomes true
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      openPath.chapters[0]!.steps[0]!.id,
      new Date("2026-12-02T11:30:00.000Z"),
      "manual",
    );

    res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    home = await res.json() as HomeViewDto;
    expect(home.continueStudying).toBeNull();
    expect(home.allActivePathsComplete).toBe(true);
    expect(home.closestBadge).toBeNull();
    expect(home.totals.activeBadgesEarned).toBe(home.totals.activeBadgesTotal);
  });

  it("selects closestBadge by highest done/total ratio, tie-breaking by fewest remaining Steps then Path recency, with chapterNumber for numeral badges", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-badge@example.com", timezone: "UTC" });

    // Path 1 (older): Ch 1 has 4 steps (2 done -> 2/4 = 50%, 2 remaining)
    const pathOlder = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Older Path",
      description: "Older",
      chapters: [
        {
          orderIndex: 0,
          title: "Four Steps Chapter",
          description: "4 steps",
          steps: [
            { orderIndex: 0, title: "S1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 1, title: "S2", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 2, title: "S3", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 3, title: "S4", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    // Path 2 (newer): Ch 1 (1/1 done), Ch 2 has 2 steps (1 done -> 1/2 = 50%, 1 remaining)
    const pathNewer = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Newer Path",
      description: "Newer",
      chapters: [
        {
          orderIndex: 0,
          title: "Warmup",
          description: "1 step",
          steps: [
            { orderIndex: 0, title: "W1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
        {
          orderIndex: 1,
          title: "Deep Dive",
          description: "2 steps",
          steps: [
            { orderIndex: 0, title: "D1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 1, title: "D2", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    // Complete 2/4 on Older Path -> ratio 0.5, remaining 2
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathOlder.chapters[0]!.steps[0]!.id,
      new Date("2026-12-01T10:00:00.000Z"),
      "manual",
    );
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathOlder.chapters[0]!.steps[1]!.id,
      new Date("2026-12-01T11:00:00.000Z"),
      "manual",
    );

    // Complete W1 on Newer Path -> Path Complete is 1/3 (33%), Deep Dive is 0/2 (0%)
    // So Older Path Ch1 (2/4 = 50%) beats Newer Path (1/3 = 33%)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathNewer.chapters[0]!.steps[0]!.id,
      new Date("2026-12-02T09:00:00.000Z"),
      "manual",
    );

    let res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    let home = await res.json() as HomeViewDto;
    expect(home.closestBadge).toMatchObject({
      pathId: pathOlder.id,
      pathTitle: "Older Path",
      chapterNumber: 1,
      badge: {
        id: `chapter-${pathOlder.chapters[0]!.id}`,
        glyph: "numeral",
        progress: { done: 2, total: 4 },
      },
    });

    // Now complete D1 on Newer Path -> Path Complete is 2/3 (66.7%, remaining 1) which beats Deep Dive (1/2 = 50%, remaining 1)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathNewer.chapters[1]!.steps[0]!.id,
      new Date("2026-12-02T10:00:00.000Z"),
      "manual",
    );

    res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    home = await res.json() as HomeViewDto;
    expect(home.closestBadge).toMatchObject({
      pathId: pathNewer.id,
      pathTitle: "Newer Path",
      chapterNumber: null,
      badge: {
        id: "path-complete",
        glyph: "award",
        progress: { done: 2, total: 3 },
      },
    });

    // Also verify tie-breaking on equal ratio (50%): 1/2 (1 remaining) beats 2/4 (2 remaining)
    // Add another chapter to pathNewer or test with two fresh paths of 2 steps vs 4 steps:
    const pathTieTwo = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Tie Two",
      description: "Tie",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch A",
          description: "2 steps",
          steps: [
            { orderIndex: 0, title: "A1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 1, title: "A2", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
        {
          orderIndex: 1,
          title: "Ch B",
          description: "4 steps",
          steps: [
            { orderIndex: 0, title: "B1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 1, title: "B2", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 2, title: "B3", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 3, title: "B4", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });
    // Finish pathNewer so its 2/3 badge is earned
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathNewer.chapters[1]!.steps[1]!.id,
      new Date("2026-12-02T10:30:00.000Z"),
      "manual",
    );
    // Complete 1/2 in Tie Two Ch A (ratio 50%, 1 remaining) vs Older Path Ch 1 (ratio 50%, 2 remaining)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathTieTwo.chapters[0]!.steps[0]!.id,
      new Date("2026-12-01T08:00:00.000Z"),
      "manual",
    );

    res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    home = await res.json() as HomeViewDto;
    expect(home.closestBadge).toMatchObject({
      pathId: pathTieTwo.id,
      chapterNumber: 1,
      badge: {
        id: `chapter-${pathTieTwo.chapters[0]!.id}`,
        progress: { done: 1, total: 2 },
      },
    });
  });

  it("computes stepsCompletedThisWeek in the Learner timezone", async () => {
    vi.useFakeTimers();
    // Monday 2026-12-07 02:00 UTC:
    // - In America/New_York (UTC-5): Sunday 2026-12-06 21:00 -> still week of 2026-11-30!
    // - In Asia/Tokyo (UTC+9): Monday 2026-12-07 11:00 -> already week of 2026-12-07!
    vi.setSystemTime(new Date("2026-12-07T02:00:00.000Z"));

    const ctx = await setup();
    const nyLearner = await ctx.seedUser({ email: "ny@example.com", timezone: "America/New_York" });
    const tokyoLearner = await ctx.seedUser({ email: "tokyo@example.com", timezone: "Asia/Tokyo" });

    for (const learner of [nyLearner, tokyoLearner]) {
      const created = await ctx.container.pathRepository.create({
        learnerId: learner.user.id,
        title: "TZ Path",
        description: "TZ",
        chapters: [
          {
            orderIndex: 0,
            title: "Ch 1",
            description: "Ch 1",
            steps: [
              { orderIndex: 0, title: "S1", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            ],
          },
        ],
      });
      // Completed on Sunday 2026-12-06 at 10:00 UTC:
      // - In America/New_York: Sunday 05:00 -> week of 2026-11-30 (SAME week as now!)
      // - In Asia/Tokyo: Sunday 19:00 -> week of 2026-11-30 (PREVIOUS week compared to now!)
      await ctx.container.pathRepository.upsertCompletion(
        learner.user.id,
        created.chapters[0]!.steps[0]!.id,
        new Date("2026-12-06T10:00:00.000Z"),
        "manual",
      );
    }

    const nyHome = await (await ctx.client.api.v1.home.$get(undefined, { headers: nyLearner.cookieHeaders })).json() as HomeViewDto;
    const tokyoHome = await (await ctx.client.api.v1.home.$get(undefined, { headers: tokyoLearner.cookieHeaders })).json() as HomeViewDto;

    expect(nyHome.totals.stepsCompletedThisWeek).toBe(1);
    expect(nyHome.streak.thisWeekCounted).toBe(true);
    expect(tokyoHome.totals.stepsCompletedThisWeek).toBe(0);
    expect(tokyoHome.streak.thisWeekCounted).toBe(false);
  });

  it("merges completions, earned badges, updated notes, and failed quiz attempts into recentActivity sorted newest-first and capped at 5", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-recent@example.com", timezone: "UTC" });

    const pathA = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Systems Design",
      description: "Distributed systems",
      chapters: [
        {
          orderIndex: 0,
          title: "Replication",
          description: "Leaders and followers",
          steps: [
            { orderIndex: 0, title: "Leader election", studyBriefMarkdown: "Brief", xp: 50, completionMode: "quiz", resources: [] },
            { orderIndex: 1, title: "Quorum reads", studyBriefMarkdown: "Brief", xp: 75, completionMode: "manual", resources: [] },
          ],
        },
        {
          orderIndex: 1,
          title: "Partitioning",
          description: "Sharding",
          steps: [
            { orderIndex: 0, title: "Consistent hashing", studyBriefMarkdown: "Brief", xp: 100, completionMode: "quiz", resources: [] },
          ],
        },
      ],
    });

    const pathB = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "SQL Tuning",
      description: "Query plans",
      chapters: [
        {
          orderIndex: 0,
          title: "Indexes",
          description: "B-Trees",
          steps: [
            { orderIndex: 0, title: "Composite indexes", studyBriefMarkdown: "Brief", xp: 60, completionMode: "quiz", resources: [] },
          ],
        },
      ],
    });

    const stepA1 = pathA.chapters[0]!.steps[0]!;
    const stepA2 = pathA.chapters[0]!.steps[1]!;
    const stepA3 = pathA.chapters[1]!.steps[0]!;
    const stepB1 = pathB.chapters[0]!.steps[0]!;

    // Event 1 (oldest, dropped by 5-item cap): Completion (quiz) on A1 at 10:00 -> also earns "First Step" at 10:00
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      stepA1.id,
      new Date("2026-12-01T10:00:00.000Z"),
      "quiz",
    );

    // Event 2 (11:00): Updated Note on B1
    await ctx.container.db.insert(stepNoteTable).values({
      learnerId: learner.user.id,
      stepId: stepB1.id,
      contentMarkdown: "Left-prefix index rule",
      updatedAt: new Date("2026-12-02T11:00:00.000Z"),
    });

    // Event 3 (12:00): Failed Quiz attempt (40%) on A3
    const [quizA3] = await ctx.container.db.insert(stepQuizTable).values({
      stepId: stepA3.id,
      learnerId: learner.user.id,
      version: 1,
      questionsJson: "[]",
      createdAt: new Date("2026-12-03T11:55:00.000Z"),
    }).returning({ id: stepQuizTable.id });
    await ctx.container.db.insert(quizAttemptTable).values({
      quizId: quizA3!.id,
      stepId: stepA3.id,
      learnerId: learner.user.id,
      answersJson: "[]",
      scorePercent: 40,
      passed: false,
      createdAt: new Date("2026-12-03T12:00:00.000Z"),
    });

    // Event 4 & 5 (13:00): Completion (manual) on A2 -> finishes Chapter 1 ("Replication") earning badge at 13:00
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      stepA2.id,
      new Date("2026-12-04T13:00:00.000Z"),
      "manual",
    );

    // Event 6 (newest, 14:00): Override completion on A3 -> also finishes Path A ("Path Complete") at 14:00
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      stepA3.id,
      new Date("2026-12-05T10:00:00.000Z"),
      "override",
    );

    const res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    expect(res.status).toBe(200);
    const home = await res.json() as HomeViewDto;

    // 2026-12-05T10:00: completed_step (A3, override), earned_badge (Partitioning), earned_badge (Path Complete)
    // 2026-12-04T13:00: completed_step (A2, manual), earned_badge (Replication)
    // Total >= 5, so capped strictly at 5 newest items!
    expect(home.recentActivity).toHaveLength(5);
    expect(home.recentActivity[0]).toEqual({
      kind: "completed_step",
      pathId: pathA.id,
      pathTitle: "Systems Design",
      stepId: stepA3.id,
      stepTitle: "Consistent hashing",
      method: "override",
      xp: 100,
      occurredAt: "2026-12-05T10:00:00.000Z",
    });

    // Check timestamps are monotonically non-increasing
    const timestamps = home.recentActivity.map(item => Date.parse(item.occurredAt));
    for (let i = 1; i < timestamps.length; i += 1) {
      expect(timestamps[i]!).toBeLessThanOrEqual(timestamps[i - 1]!);
    }

    // Now test with exactly 4 distinct-timestamp events (1 of each kind) so all 4 kinds are visible
    const learnerFour = await ctx.seedUser({ email: "home-four-kinds@example.com", timezone: "UTC" });
    const fourPath = await ctx.container.pathRepository.create({
      learnerId: learnerFour.user.id,
      title: "Compiler Basics",
      description: "Lexing and parsing",
      chapters: [
        {
          orderIndex: 0,
          title: "Frontend",
          description: "Tokens",
          steps: [
            { orderIndex: 0, title: "Build a lexer", studyBriefMarkdown: "Brief", xp: 50, completionMode: "quiz", resources: [] },
            { orderIndex: 1, title: "Recursive descent", studyBriefMarkdown: "Brief", xp: 75, completionMode: "quiz", resources: [] },
          ],
        },
      ],
    });
    const fStep1 = fourPath.chapters[0]!.steps[0]!;
    const fStep2 = fourPath.chapters[0]!.steps[1]!;

    // 10:00: Completion (quiz) on Step 1 -> also earns "First Step" badge at 10:00
    await ctx.container.pathRepository.upsertCompletion(
      learnerFour.user.id,
      fStep1.id,
      new Date("2026-12-04T10:00:00.000Z"),
      "quiz",
    );
    // 11:00: Failed quiz (60%) on Step 2
    const [fQuiz] = await ctx.container.db.insert(stepQuizTable).values({
      stepId: fStep2.id,
      learnerId: learnerFour.user.id,
      version: 1,
      questionsJson: "[]",
      createdAt: new Date("2026-12-04T10:55:00.000Z"),
    }).returning({ id: stepQuizTable.id });
    await ctx.container.db.insert(quizAttemptTable).values({
      quizId: fQuiz!.id,
      stepId: fStep2.id,
      learnerId: learnerFour.user.id,
      answersJson: "[]",
      scorePercent: 60,
      passed: false,
      createdAt: new Date("2026-12-04T11:00:00.000Z"),
    });
    // 12:00: Updated Note on Step 2
    await ctx.container.db.insert(stepNoteTable).values({
      learnerId: learnerFour.user.id,
      stepId: fStep2.id,
      contentMarkdown: "Watch out for left recursion",
      updatedAt: new Date("2026-12-04T12:00:00.000Z"),
    });

    const fourRes = await ctx.client.api.v1.home.$get(undefined, { headers: learnerFour.cookieHeaders });
    expect(fourRes.status).toBe(200);
    const fourHome = await fourRes.json() as HomeViewDto;

    expect(fourHome.recentActivity).toEqual([
      {
        kind: "updated_note",
        pathId: fourPath.id,
        pathTitle: "Compiler Basics",
        stepId: fStep2.id,
        stepTitle: "Recursive descent",
        occurredAt: "2026-12-04T12:00:00.000Z",
      },
      {
        kind: "failed_quiz",
        pathId: fourPath.id,
        pathTitle: "Compiler Basics",
        stepId: fStep2.id,
        stepTitle: "Recursive descent",
        scorePercent: 60,
        occurredAt: "2026-12-04T11:00:00.000Z",
      },
      {
        kind: "completed_step",
        pathId: fourPath.id,
        pathTitle: "Compiler Basics",
        stepId: fStep1.id,
        stepTitle: "Build a lexer",
        method: "quiz",
        xp: 50,
        occurredAt: "2026-12-04T10:00:00.000Z",
      },
      {
        kind: "earned_badge",
        pathId: fourPath.id,
        pathTitle: "Compiler Basics",
        badgeId: "first-step",
        badgeTitle: "First Step",
        occurredAt: "2026-12-04T10:00:00.000Z",
      },
    ]);
  });

  it("deduplicates passed Quiz Attempts into a single completed_step (method: 'quiz') item while keeping failed attempts", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-quiz-dedup@example.com", timezone: "UTC" });

    const createdPath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "AppSec Labs",
      description: "Web security",
      chapters: [
        {
          orderIndex: 0,
          title: "Injection",
          description: "SQLi",
          steps: [
            { orderIndex: 0, title: "SQL injection", studyBriefMarkdown: "Brief", xp: 50, completionMode: "quiz", resources: [] },
            { orderIndex: 1, title: "SSRF", studyBriefMarkdown: "Brief", xp: 50, completionMode: "quiz", resources: [] },
          ],
        },
      ],
    });
    const step1 = createdPath.chapters[0]!.steps[0]!;

    // Generate a real Quiz via HTTP, fail once, then pass once
    const quizRes = await ctx.app.request(`/api/v1/paths/${createdPath.id}/steps/${step1.id}/quiz`, {
      method: "GET",
      headers: learner.cookieHeaders,
    });
    expect(quizRes.status).toBe(200);
    const quiz = await quizRes.json() as { id: string; questions: Array<{ options: string[] }> };

    // Submit a real failing attempt (4/6 = 67%) via HTTP at 10:00
    vi.setSystemTime(new Date("2026-12-05T10:00:00.000Z"));
    const failAnswers = [[0], [0, 2], [1], [0], [3], [1, 2]];
    const failRes = await ctx.app.request(
      `/api/v1/paths/${createdPath.id}/steps/${step1.id}/quiz/attempts`,
      {
        method: "POST",
        headers: { ...learner.cookieHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ quizId: quiz.id, answers: failAnswers }),
      },
    );
    expect(failRes.status).toBe(200);
    const failBody = await failRes.json() as { passed: boolean; scorePercent: number };
    expect(failBody.passed).toBe(false);
    expect(failBody.scorePercent).toBe(67);

    // Submit a real passing quiz attempt (6/6 = 100%) via HTTP at 11:00
    vi.setSystemTime(new Date("2026-12-05T11:00:00.000Z"));
    const passingAnswers = [[0], [0, 2], [1], [1, 3], [0], [1, 2]];
    const passRes = await ctx.app.request(
      `/api/v1/paths/${createdPath.id}/steps/${step1.id}/quiz/attempts`,
      {
        method: "POST",
        headers: { ...learner.cookieHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ quizId: quiz.id, answers: passingAnswers }),
      },
    );
    expect(passRes.status).toBe(200);
    const passBody = await passRes.json() as { passed: boolean };
    expect(passBody.passed).toBe(true);

    // Also submit a second passed practice attempt later — must STILL not emit any standalone passed-quiz entry
    vi.setSystemTime(new Date("2026-12-05T11:30:00.000Z"));
    const practiceRes = await ctx.app.request(
      `/api/v1/paths/${createdPath.id}/steps/${step1.id}/quiz/attempts`,
      {
        method: "POST",
        headers: { ...learner.cookieHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ quizId: quiz.id, answers: passingAnswers }),
      },
    );
    expect(practiceRes.status).toBe(200);

    const homeRes = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    expect(homeRes.status).toBe(200);
    const home = await homeRes.json() as HomeViewDto;

    // Should contain: completed_step (method: "quiz"), earned_badge ("First Step"), and failed_quiz (67%) — NO passed_quiz duplicate!
    expect(home.recentActivity).toEqual([
      {
        kind: "completed_step",
        pathId: createdPath.id,
        pathTitle: "AppSec Labs",
        stepId: step1.id,
        stepTitle: "SQL injection",
        method: "quiz",
        xp: 50,
        occurredAt: "2026-12-05T11:00:00.000Z",
      },
      {
        kind: "earned_badge",
        pathId: createdPath.id,
        pathTitle: "AppSec Labs",
        badgeId: "first-step",
        badgeTitle: "First Step",
        occurredAt: "2026-12-05T11:00:00.000Z",
      },
      {
        kind: "failed_quiz",
        pathId: createdPath.id,
        pathTitle: "AppSec Labs",
        stepId: step1.id,
        stepTitle: "SQL injection",
        scorePercent: 67,
        occurredAt: "2026-12-05T10:00:00.000Z",
      },
    ]);
  });

  it("excludes all Completions, Badges, Notes, and Quiz Attempts from archived Paths and foreign Learners in recentActivity", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-recent-archive@example.com", timezone: "UTC" });
    const otherLearner = await ctx.seedUser({ email: "home-recent-foreign@example.com", timezone: "UTC" });

    const activePath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Active Course",
      description: "Active",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "First",
          steps: [
            { orderIndex: 0, title: "Active Step 1", studyBriefMarkdown: "Brief", xp: 50, completionMode: "quiz", resources: [] },
            { orderIndex: 1, title: "Active Step 2", studyBriefMarkdown: "Brief", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    const otherPath = await ctx.container.pathRepository.create({
      learnerId: otherLearner.user.id,
      title: "Other Learner Course",
      description: "Foreign",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "First",
          steps: [
            { orderIndex: 0, title: "Foreign Step", studyBriefMarkdown: "Brief", xp: 100, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    const s1 = activePath.chapters[0]!.steps[0]!;
    const s2 = activePath.chapters[0]!.steps[1]!;

    // Seed all 4 event types on activePath
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      s1.id,
      new Date("2026-12-05T09:00:00.000Z"),
      "manual",
    );
    await ctx.container.db.insert(stepNoteTable).values({
      learnerId: learner.user.id,
      stepId: s2.id,
      contentMarkdown: "Active note",
      updatedAt: new Date("2026-12-05T10:00:00.000Z"),
    });
    const [quizRow] = await ctx.container.db.insert(stepQuizTable).values({
      stepId: s1.id,
      learnerId: learner.user.id,
      version: 1,
      questionsJson: "[]",
      createdAt: new Date("2026-12-05T08:50:00.000Z"),
    }).returning({ id: stepQuizTable.id });
    await ctx.container.db.insert(quizAttemptTable).values({
      quizId: quizRow!.id,
      stepId: s1.id,
      learnerId: learner.user.id,
      answersJson: "[]",
      scorePercent: 25,
      passed: false,
      createdAt: new Date("2026-12-05T08:55:00.000Z"),
    });

    // Seed foreign learner activity (must never leak)
    await ctx.container.pathRepository.upsertCompletion(
      otherLearner.user.id,
      otherPath.chapters[0]!.steps[0]!.id,
      new Date("2026-12-05T11:50:00.000Z"),
      "manual",
    );

    // Before archiving: all 4 activePath events appear, zero foreign events
    let res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    let home = await res.json() as HomeViewDto;
    expect(home.recentActivity).toHaveLength(4);
    expect(home.recentActivity.every(item => item.pathId === activePath.id)).toBe(true);

    // Archive activePath via HTTP PATCH -> all its events immediately disappear from recentActivity
    const archiveRes = await ctx.app.request(`/api/v1/paths/${activePath.id}`, {
      method: "PATCH",
      headers: { ...learner.cookieHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "archived" }),
    });
    expect(archiveRes.status).toBe(200);

    res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
    home = await res.json() as HomeViewDto;
    expect(home.recentActivity).toEqual([]);
  });

  it("returns attention.failedQuizzes only for unlocked incomplete Steps on active Paths whose latest Quiz Attempt failed, sorted most recent first", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-failed-quiz@example.com", timezone: "UTC" });
    const otherLearner = await ctx.seedUser({ email: "home-failed-quiz-other@example.com", timezone: "UTC" });

    const pathA = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "AppSec Fundamentals",
      description: "Active path A",
      chapters: [
        {
          orderIndex: 0,
          title: "Core Attacks",
          description: "Ch 1",
          steps: [
            { orderIndex: 0, title: "SQL Injection", studyBriefMarkdown: "", xp: 50, completionMode: "quiz", resources: [] },
            { orderIndex: 1, title: "SSRF Defense", studyBriefMarkdown: "", xp: 50, completionMode: "quiz", resources: [] },
          ],
        },
        {
          orderIndex: 1,
          title: "Locked Chapter",
          description: "Ch 2",
          steps: [
            { orderIndex: 0, title: "Advanced Exploit", studyBriefMarkdown: "", xp: 75, completionMode: "quiz", resources: [] },
          ],
        },
      ],
    });

    const pathB = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Distributed Systems",
      description: "Active path B",
      chapters: [
        {
          orderIndex: 0,
          title: "Consensus",
          description: "Ch 1",
          steps: [
            { orderIndex: 0, title: "Raft Leader Election", studyBriefMarkdown: "", xp: 50, completionMode: "quiz", resources: [] },
          ],
        },
      ],
    });

    const archivedPath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Archived Security",
      description: "Archived",
      status: "archived",
      chapters: [
        {
          orderIndex: 0,
          title: "Old Ch",
          description: "Old",
          steps: [
            { orderIndex: 0, title: "Old Quiz Step", studyBriefMarkdown: "", xp: 50, completionMode: "quiz", resources: [] },
          ],
        },
      ],
    });

    const insertQuizAttempt = async (
      learnerId: string,
      stepId: string,
      version: number,
      scorePercent: number,
      passed: boolean,
      createdAt: Date,
    ) => {
      const [quiz] = await ctx.container.db
        .insert(stepQuizTable)
        .values({
          stepId,
          learnerId,
          version,
          questionsJson: "[]",
          createdAt,
        })
        .returning({ id: stepQuizTable.id });
      await ctx.container.db.insert(quizAttemptTable).values({
        quizId: quiz!.id,
        stepId,
        learnerId,
        answersJson: "[]",
        scorePercent,
        passed,
        createdAt,
      });
    };

    const stepA1 = pathA.chapters[0]!.steps[0]!; // unlocked, incomplete
    const stepA2 = pathA.chapters[0]!.steps[1]!; // locked (stepA1 incomplete)
    const stepALockedCh = pathA.chapters[1]!.steps[0]!; // locked chapter
    const stepB1 = pathB.chapters[0]!.steps[0]!; // unlocked, incomplete
    const stepArchived = archivedPath.chapters[0]!.steps[0]!; // archived path

    // stepA1 has two failed attempts — latest (60% at 10:00) should win over older (25% at 08:00)
    await insertQuizAttempt(learner.user.id, stepA1.id, 1, 25, false, new Date("2026-12-02T08:00:00.000Z"));
    await insertQuizAttempt(learner.user.id, stepA1.id, 2, 60, false, new Date("2026-12-02T10:00:00.000Z"));
    // stepB1 failed more recently (40% at 11:30) -> should sort before stepA1
    await insertQuizAttempt(learner.user.id, stepB1.id, 1, 40, false, new Date("2026-12-02T11:30:00.000Z"));
    // Locked steps & archived path & foreign learner attempts must be excluded
    await insertQuizAttempt(learner.user.id, stepA2.id, 1, 20, false, new Date("2026-12-02T11:45:00.000Z"));
    await insertQuizAttempt(learner.user.id, stepALockedCh.id, 1, 10, false, new Date("2026-12-02T11:50:00.000Z"));
    await insertQuizAttempt(learner.user.id, stepArchived.id, 1, 30, false, new Date("2026-12-02T11:55:00.000Z"));
    await insertQuizAttempt(otherLearner.user.id, stepA1.id, 1, 15, false, new Date("2026-12-02T11:59:00.000Z"));

    const getHome = async () => {
      const res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
      expect(res.status).toBe(200);
      return await res.json() as HomeViewDto;
    };

    let home = await getHome();
    expect(home.attention.failedQuizzes).toEqual([
      {
        pathId: pathB.id,
        pathTitle: "Distributed Systems",
        stepId: stepB1.id,
        stepTitle: "Raft Leader Election",
        lastScorePercent: 40,
        attemptedAt: "2026-12-02T11:30:00.000Z",
      },
      {
        pathId: pathA.id,
        pathTitle: "AppSec Fundamentals",
        stepId: stepA1.id,
        stepTitle: "SQL Injection",
        lastScorePercent: 60,
        attemptedAt: "2026-12-02T10:00:00.000Z",
      },
    ]);

    // Completing stepA1 via passing Quiz removes stepA1 AND unlocks stepA2 (which had a failed attempt!)
    await insertQuizAttempt(learner.user.id, stepA1.id, 3, 100, true, new Date("2026-12-03T09:00:00.000Z"));
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      stepA1.id,
      new Date("2026-12-03T09:00:00.000Z"),
      "quiz",
    );
    home = await getHome();
    expect(home.attention.failedQuizzes.map(item => item.stepId)).toEqual([stepA2.id, stepB1.id]);

    // Completing stepA2 via override removes stepA2 (and finishes Ch 1, unlocking stepALockedCh!)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      stepA2.id,
      new Date("2026-12-03T09:30:00.000Z"),
      "override",
    );
    home = await getHome();
    expect(home.attention.failedQuizzes.map(item => item.stepId)).toEqual([stepALockedCh.id, stepB1.id]);

    // Completing stepALockedCh manually removes it from failedQuizzes
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      stepALockedCh.id,
      new Date("2026-12-03T09:45:00.000Z"),
      "manual",
    );
    home = await getHome();
    expect(home.attention.failedQuizzes.map(item => item.stepId)).toEqual([stepB1.id]);

    // Archiving pathB removes stepB1 from failedQuizzes
    await ctx.container.pathRepository.updateStatusForLearner(learner.user.id, pathB.id, "archived");
    home = await getHome();
    expect(home.attention.failedQuizzes).toEqual([]);
  });

  it("returns attention.pendingChapterSummaries for 100%-complete active Chapters lacking a summary, sorted most recent first and capped to 2", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "home-summaries@example.com", timezone: "UTC" });

    const pathA = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Compilers",
      description: "Active path A",
      chapters: [
        {
          orderIndex: 0,
          title: "Lexing & Scanning",
          description: "Ch 1",
          steps: [
            { orderIndex: 0, title: "Tokenization", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 1, title: "Regex DFAs", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
        {
          orderIndex: 1,
          title: "Parsing",
          description: "Ch 2",
          steps: [
            { orderIndex: 0, title: "Recursive Descent", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
        {
          orderIndex: 2,
          title: "Type Checking",
          description: "Ch 3",
          steps: [
            { orderIndex: 0, title: "Unification", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
            { orderIndex: 1, title: "Hindley-Milner", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    const pathB = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Graphics",
      description: "Active path B",
      chapters: [
        {
          orderIndex: 0,
          title: "Rasterization",
          description: "Ch 1",
          steps: [
            { orderIndex: 0, title: "Triangle Fill", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    const archivedPath = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Old Archived Path",
      description: "Archived",
      status: "archived",
      chapters: [
        {
          orderIndex: 0,
          title: "Archived Done Chapter",
          description: "Done",
          steps: [
            { orderIndex: 0, title: "Old Step", studyBriefMarkdown: "", xp: 50, completionMode: "manual", resources: [] },
          ],
        },
      ],
    });

    // Complete pathA Ch 1 (2 steps: max completedAt = 2026-12-01T15:00:00.000Z)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathA.chapters[0]!.steps[0]!.id,
      new Date("2026-12-01T10:00:00.000Z"),
      "manual",
    );
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathA.chapters[0]!.steps[1]!.id,
      new Date("2026-12-01T15:00:00.000Z"),
      "manual",
    );

    // Complete pathA Ch 2 (completedAt = 2026-12-02T12:00:00.000Z)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathA.chapters[1]!.steps[0]!.id,
      new Date("2026-12-02T12:00:00.000Z"),
      "manual",
    );

    // Partially complete pathA Ch 3 (1/2 done -> must NOT appear)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathA.chapters[2]!.steps[0]!.id,
      new Date("2026-12-03T11:00:00.000Z"),
      "manual",
    );

    // Complete pathB Ch 1 (most recent: 2026-12-03T08:00:00.000Z)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathB.chapters[0]!.steps[0]!.id,
      new Date("2026-12-03T08:00:00.000Z"),
      "manual",
    );

    // Complete archived path Ch 1 (even more recent: 2026-12-03T11:30:00.000Z -> must be excluded)
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      archivedPath.chapters[0]!.steps[0]!.id,
      new Date("2026-12-03T11:30:00.000Z"),
      "manual",
    );

    const getHome = async () => {
      const res = await ctx.client.api.v1.home.$get(undefined, { headers: learner.cookieHeaders });
      expect(res.status).toBe(200);
      return await res.json() as HomeViewDto;
    };

    // 3 eligible completed chapters without summaries -> top 2 returned (pathB Ch 1, pathA Ch 2)
    let home = await getHome();
    expect(home.attention.pendingChapterSummaries).toEqual([
      {
        pathId: pathB.id,
        pathTitle: "Graphics",
        chapterId: pathB.chapters[0]!.id,
        chapterTitle: "Rasterization",
        completedAt: "2026-12-03T08:00:00.000Z",
      },
      {
        pathId: pathA.id,
        pathTitle: "Compilers",
        chapterId: pathA.chapters[1]!.id,
        chapterTitle: "Parsing",
        completedAt: "2026-12-02T12:00:00.000Z",
      },
    ]);

    // Generate summary for pathB Ch 1 -> pathB Ch 1 disappears, pathA Ch 1 surfaces behind pathA Ch 2
    await ctx.container.db
      .update(chapterTable)
      .set({
        summaryMarkdown: "# Rasterization Summary",
        summaryGeneratedAt: new Date("2026-12-03T11:45:00.000Z"),
      })
      .where(eq(chapterTable.id, pathB.chapters[0]!.id));

    home = await getHome();
    expect(home.attention.pendingChapterSummaries).toEqual([
      {
        pathId: pathA.id,
        pathTitle: "Compilers",
        chapterId: pathA.chapters[1]!.id,
        chapterTitle: "Parsing",
        completedAt: "2026-12-02T12:00:00.000Z",
      },
      {
        pathId: pathA.id,
        pathTitle: "Compilers",
        chapterId: pathA.chapters[0]!.id,
        chapterTitle: "Lexing & Scanning",
        completedAt: "2026-12-01T15:00:00.000Z",
      },
    ]);
  });

  it("falls back to UTC instead of crashing with 500 when the stored user timezone is invalid", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const email = "invalid-tz@example.com";
    const password = "password-123456";
    const learner = await ctx.seedUser({ email, password, timezone: "UTC" });
    await ctx.container.db
      .update(userTable)
      .set({ timezone: "Mars/Olympus" })
      .where(eq(userTable.id, learner.user.id));

    const signInRes = await ctx.app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    expect(signInRes.status).toBe(200);
    const cookieHeader = signInRes.headers
      .getSetCookie()
      .map(cookie => cookie.split(";")[0])
      .join("; ");

    const res = await ctx.app.request("/api/v1/home", {
      headers: { cookie: cookieHeader },
    });
    expect(res.status).toBe(200);
    const body = await res.json() as HomeViewDto;
    expect(body.streak.weekClosesAt).toBe("2026-12-07T00:00:00.000Z");
  });
});
