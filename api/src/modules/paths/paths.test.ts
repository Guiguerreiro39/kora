import type { UrlReachabilityPort } from "@/core/ports/url-reachability.port";
import type { PathListViewDto, PathProgressViewDto } from "@/modules/paths/paths.schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeUrlReachabilityAdapter } from "@/infra/ai/fake-url-reachability.adapter";
import { createTestApp } from "../../../tests/helpers/test-app";

describe("paths and completions API", () => {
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

    expect((await ctx.app.request("/api/v1/paths")).status).toBe(401);
    expect((await ctx.app.request("/api/v1/paths/any-id")).status).toBe(401);
    expect((await ctx.app.request("/api/v1/paths/any-id", { method: "PATCH" })).status).toBe(401);
    expect((await ctx.app.request("/api/v1/paths/any-id", { method: "DELETE" })).status).toBe(401);
    expect((await ctx.app.request("/api/v1/paths/any-id/steps/any-step")).status).toBe(401);
    expect((await ctx.app.request("/api/v1/steps/any-step/resources", { method: "POST" })).status).toBe(401);
    expect((await ctx.app.request("/api/v1/steps/any-step/resources/any-res", { method: "DELETE" })).status).toBe(401);
    expect((await ctx.app.request("/api/v1/completions/any-step", { method: "PUT" })).status).toBe(401);
    expect((await ctx.app.request("/api/v1/completions/any-step", { method: "DELETE" })).status).toBe(401);
  });

  it("returns zero Paths and zero totals for a newly registered Learner", async () => {
    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "fresh@example.com", timezone: "America/New_York" });

    const res = await ctx.client.api.v1.paths.$get({ query: {} }, { headers: learner.cookieHeaders });
    expect(res.status).toBe(200);
    const body = await res.json() as PathListViewDto;

    expect(body.paths).toEqual([]);
    expect(body.totals).toEqual({
      xp: 0,
      activePathCount: 0,
      archivedPathCount: 0,
    });
    expect(body.streak.current).toBe(0);
    expect(body.streak.thisWeekCounted).toBe(false);
    expect(body.streak.weeks).toHaveLength(12);
  });

  it("lists active/archived Paths, sums global XP across all non-deleted Paths, and computes global Streak in the Learner timezone", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "multi@example.com", timezone: "Europe/Lisbon" });

    const pathA = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Application Security",
      description: "Web security mastery",
      status: "active",
      chapters: [
        {
          orderIndex: 0,
          title: "Learn the attacks",
          description: "Core attacks",
          steps: [
            {
              orderIndex: 0,
              title: "SQL injection",
              studyBriefMarkdown: "Learn SQLi prevention.",
              xp: 50,
              completionMode: "quiz",
              resources: [
                {
                  orderIndex: 0,
                  title: "PortSwigger SQLi",
                  url: "https://portswigger.net/web-security/sql-injection",
                  kind: "lab",
                },
              ],
            },
            {
              orderIndex: 1,
              title: "Run Juice Shop",
              studyBriefMarkdown: "Practice locally.",
              xp: 100,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    const pathB = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Rust Foundations",
      description: "Archived systems track",
      status: "archived",
      chapters: [
        {
          orderIndex: 0,
          title: "Ownership",
          description: "Borrow checker",
          steps: [
            {
              orderIndex: 0,
              title: "Borrowing",
              studyBriefMarkdown: "Understand lifetimes.",
              xp: 75,
              completionMode: "quiz",
              resources: [],
            },
          ],
        },
      ],
    });

    // Complete archived Path step last week, and active Path step this week
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathB.chapters[0].steps[0].id,
      new Date("2026-11-25T10:00:00.000Z"),
      "quiz",
    );
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathA.chapters[0].steps[0].id,
      new Date("2026-12-01T10:00:00.000Z"),
      "manual",
    );

    const activeRes = await ctx.client.api.v1.paths.$get({ query: {} }, { headers: learner.cookieHeaders });
    expect(activeRes.status).toBe(200);
    const activeBody = await activeRes.json() as PathListViewDto;

    expect(activeBody.paths).toHaveLength(1);
    expect(activeBody.paths[0]).toMatchObject({
      id: pathA.id,
      title: "Application Security",
      done: 1,
      total: 2,
      xp: 50,
      xpTotal: 150,
      chapterCount: 1,
      currentStepTitle: "Run Juice Shop",
    });
    expect(activeBody.totals).toEqual({
      xp: 125,
      activePathCount: 1,
      archivedPathCount: 1,
    });
    expect(activeBody.streak.current).toBe(2);
    expect(activeBody.streak.thisWeekCounted).toBe(true);

    const archivedRes = await ctx.client.api.v1.paths.$get(
      { query: { status: "archived" } },
      { headers: learner.cookieHeaders },
    );
    expect(archivedRes.status).toBe(200);
    const archivedBody = await archivedRes.json() as PathListViewDto;
    expect(archivedBody.paths.map(p => p.id)).toEqual([pathB.id]);

    const detailRes = await ctx.client.api.v1.paths[":pathId"].$get(
      { param: { pathId: pathA.id } },
      { headers: learner.cookieHeaders },
    );
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json() as PathProgressViewDto;
    expect(detail.totals).toEqual({ xp: 50, xpTotal: 150, done: 1, total: 2 });
    expect(detail.learnerTotals).toEqual({ xp: 125, activePathCount: 1, archivedPathCount: 1 });
    expect(detail.streak.current).toBe(2);
    expect(detail.current).toEqual({
      chapterId: pathA.chapters[0].id,
      stepId: pathA.chapters[0].steps[1].id,
    });
    expect(detail.badges.map(b => b.id)).toEqual([
      "first-step",
      `chapter-${pathA.chapters[0].id}`,
      "path-complete",
    ]);
    expect(detail.badges[0].earnedAt).toBe("2026-12-01T10:00:00.000Z");
  });

  it("enforces strict learner_id ownership returning 404 for another Learner's Path or Step", async () => {
    const ctx = await setup();
    const alice = await ctx.seedUser({ email: "alice@example.com" });
    const bob = await ctx.seedUser({ email: "bob@example.com" });

    const alicePath = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      title: "Alice Private Path",
      description: "Secret notes",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Step 1",
              studyBriefMarkdown: "Private brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });
    const aliceStepId = alicePath.chapters[0].steps[0].id;

    // Bob cannot read Alice's Path list item, Path detail, or tick/untick Alice's Step
    const bobList = await ctx.client.api.v1.paths.$get({ query: {} }, { headers: bob.cookieHeaders });
    expect(bobList.status).toBe(200);
    expect((await bobList.json() as PathListViewDto).paths).toEqual([]);

    const bobGet = await ctx.app.request(`/api/v1/paths/${alicePath.id}`, {
      headers: bob.cookieHeaders,
    });
    expect(bobGet.status).toBe(404);

    const bobPut = await ctx.app.request(`/api/v1/completions/${aliceStepId}`, {
      method: "PUT",
      headers: { ...bob.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(bobPut.status).toBe(404);

    const bobDelete = await ctx.app.request(`/api/v1/completions/${aliceStepId}`, {
      method: "DELETE",
      headers: bob.cookieHeaders,
    });
    expect(bobDelete.status).toBe(404);
  });

  it("ticks and unticks Steps with XP deltas, deterministic Badge unlocks, Streak updates, and 422 on future completedAt", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "ticker@example.com", timezone: "UTC" });

    const created = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Tiny Path",
      description: "One chapter",
      chapters: [
        {
          orderIndex: 0,
          title: "Foundations",
          description: "Start here",
          steps: [
            {
              orderIndex: 0,
              title: "Step One",
              studyBriefMarkdown: "Brief 1",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
            {
              orderIndex: 1,
              title: "Step Two",
              studyBriefMarkdown: "Brief 2",
              xp: 100,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    const [step1, step2] = created.chapters[0].steps;

    // Future completedAt rejected with 422
    const futureRes = await ctx.app.request(`/api/v1/completions/${step1.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ completedAt: "2026-12-03T00:00:00.000Z" }),
    });
    expect(futureRes.status).toBe(422);

    // Tick Step 1 -> +50 XP, First Step badge earned, streak becomes 1
    const tick1Res = await ctx.app.request(`/api/v1/completions/${step1.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(tick1Res.status).toBe(200);
    const tick1 = await tick1Res.json();
    expect(tick1.xpDelta).toBe(50);
    expect(tick1.streakChanged).toBe(true);
    expect(tick1.newlyEarnedBadgeIds).toEqual(["first-step"]);
    expect(tick1.view.totals).toEqual({ xp: 50, xpTotal: 150, done: 1, total: 2 });
    expect(tick1.view.learnerTotals.xp).toBe(50);

    // Re-ticking Step 1 without completedAt is idempotent
    const retickRes = await ctx.app.request(`/api/v1/completions/${step1.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(retickRes.status).toBe(200);
    const retick = await retickRes.json();
    expect(retick.xpDelta).toBe(0);
    expect(retick.newlyEarnedBadgeIds).toEqual([]);
    expect(retick.streakChanged).toBe(false);

    // Tick Step 2 -> +100 XP, Chapter Complete + Path Complete badges earned
    const tick2Res = await ctx.app.request(`/api/v1/completions/${step2.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(tick2Res.status).toBe(200);
    const tick2 = await tick2Res.json();
    expect(tick2.xpDelta).toBe(100);
    expect(tick2.newlyEarnedBadgeIds).toEqual([
      `chapter-${created.chapters[0].id}`,
      "path-complete",
    ]);
    expect(tick2.view.current).toBeNull();

    // Untick Step 2 -> -100 XP, Chapter & Path Complete revoked
    const untickRes = await ctx.app.request(`/api/v1/completions/${step2.id}`, {
      method: "DELETE",
      headers: learner.cookieHeaders,
    });
    expect(untickRes.status).toBe(200);
    const untick = await untickRes.json();
    expect(untick.xpDelta).toBe(-100);
    expect(untick.view.totals).toEqual({ xp: 50, xpTotal: 150, done: 1, total: 2 });
    expect(untick.view.badges.find((b: { id: string }) => b.id === "path-complete").earnedAt).toBeNull();
  });

  it("archives and unarchives a Path via PATCH while preserving global XP and Streak, and rejects empty or invalid bodies with 422", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "lifecycle@example.com", timezone: "Europe/Lisbon" });

    const pathA = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "AppSec",
      description: "Active security track",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Step A1",
              studyBriefMarkdown: "Brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    const pathB = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Rust",
      description: "Systems programming",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Step B1",
              studyBriefMarkdown: "Brief",
              xp: 75,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    // Last week completion in pathA, this week completion in pathB -> 2-week global streak, 125 XP
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathA.chapters[0].steps[0].id,
      new Date("2026-11-25T10:00:00.000Z"),
      "manual",
    );
    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      pathB.chapters[0].steps[0].id,
      new Date("2026-12-01T10:00:00.000Z"),
      "manual",
    );

    // Empty PATCH {} -> 422
    const emptyPatch = await ctx.app.request(`/api/v1/paths/${pathA.id}`, {
      method: "PATCH",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(emptyPatch.status).toBe(422);

    // Invalid status -> 422
    const invalidPatch = await ctx.app.request(`/api/v1/paths/${pathA.id}`, {
      method: "PATCH",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ status: "deleted" }),
    });
    expect(invalidPatch.status).toBe(422);

    // Archive pathA -> 200, status becomes archived, XP (125) and Streak (2) preserved
    const archiveRes = await ctx.app.request(`/api/v1/paths/${pathA.id}`, {
      method: "PATCH",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ status: "archived" }),
    });
    expect(archiveRes.status).toBe(200);
    const archivedView = await archiveRes.json() as PathProgressViewDto;
    expect(archivedView.path.status).toBe("archived");
    expect(archivedView.learnerTotals).toEqual({
      xp: 125,
      activePathCount: 1,
      archivedPathCount: 1,
    });
    expect(archivedView.streak.current).toBe(2);
    expect(archivedView.streak.thisWeekCounted).toBe(true);

    // Active list hides pathA, still shows global XP 125 and 2-week Streak
    const activeRes = await ctx.client.api.v1.paths.$get(
      { query: { status: "active" } },
      { headers: learner.cookieHeaders },
    );
    const activeList = await activeRes.json() as PathListViewDto;
    expect(activeList.paths.map(p => p.id)).toEqual([pathB.id]);
    expect(activeList.totals).toEqual({ xp: 125, activePathCount: 1, archivedPathCount: 1 });
    expect(activeList.streak.current).toBe(2);

    // Archived list includes pathA
    const archivedRes = await ctx.client.api.v1.paths.$get(
      { query: { status: "archived" } },
      { headers: learner.cookieHeaders },
    );
    const archivedList = await archivedRes.json() as PathListViewDto;
    expect(archivedList.paths.map(p => p.id)).toEqual([pathA.id]);

    // Unarchive pathA -> restored to active list, XP and Streak still intact
    const unarchiveRes = await ctx.app.request(`/api/v1/paths/${pathA.id}`, {
      method: "PATCH",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ status: "active" }),
    });
    expect(unarchiveRes.status).toBe(200);
    const unarchivedView = await unarchiveRes.json() as PathProgressViewDto;
    expect(unarchivedView.path.status).toBe("active");
    expect(unarchivedView.learnerTotals).toEqual({
      xp: 125,
      activePathCount: 2,
      archivedPathCount: 0,
    });

    const activeAfterRes = await ctx.client.api.v1.paths.$get(
      { query: { status: "active" } },
      { headers: learner.cookieHeaders },
    );
    const activeAfter = await activeAfterRes.json() as PathListViewDto;
    expect(activeAfter.paths.map(p => p.id).sort()).toEqual([pathA.id, pathB.id].sort());
  });

  it("permanently deletes a Path, recalculates global XP and Streak cleanly, and enforces 404 cross-Learner isolation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const alice = await ctx.seedUser({ email: "alice-del@example.com", timezone: "UTC" });
    const bob = await ctx.seedUser({ email: "bob-del@example.com", timezone: "UTC" });

    const pathA = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      title: "AppSec",
      description: "Kept path",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Step A1",
              studyBriefMarkdown: "Brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    const pathB = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      title: "Cloud Security",
      description: "Deleted path",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Step B1",
              studyBriefMarkdown: "Brief",
              xp: 100,
              completionMode: "manual",
              resources: [
                {
                  orderIndex: 0,
                  title: "AWS Docs",
                  url: "https://docs.aws.amazon.com",
                  kind: "docs",
                },
              ],
            },
          ],
        },
      ],
    });

    // Last week in pathB (100 XP), this week in pathA (50 XP) -> 2-week streak, 150 XP
    await ctx.container.pathRepository.upsertCompletion(
      alice.user.id,
      pathB.chapters[0].steps[0].id,
      new Date("2026-11-25T10:00:00.000Z"),
      "manual",
    );
    await ctx.container.pathRepository.upsertCompletion(
      alice.user.id,
      pathA.chapters[0].steps[0].id,
      new Date("2026-12-01T10:00:00.000Z"),
      "manual",
    );

    // Cross-learner PATCH and DELETE return 404 and leave Alice's Path intact
    const bobPatch = await ctx.app.request(`/api/v1/paths/${pathB.id}`, {
      method: "PATCH",
      headers: { ...bob.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ status: "archived" }),
    });
    expect(bobPatch.status).toBe(404);

    const bobDelete = await ctx.app.request(`/api/v1/paths/${pathB.id}`, {
      method: "DELETE",
      headers: bob.cookieHeaders,
    });
    expect(bobDelete.status).toBe(404);

    // Unknown pathId returns 404
    const missingPatch = await ctx.app.request("/api/v1/paths/does-not-exist", {
      method: "PATCH",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ status: "archived" }),
    });
    expect(missingPatch.status).toBe(404);

    const missingDelete = await ctx.app.request("/api/v1/paths/does-not-exist", {
      method: "DELETE",
      headers: alice.cookieHeaders,
    });
    expect(missingDelete.status).toBe(404);

    // Alice deletes pathB -> 200, XP drops from 150 to 50, Streak recalculates from 2 to 1
    const deleteRes = await ctx.app.request(`/api/v1/paths/${pathB.id}`, {
      method: "DELETE",
      headers: alice.cookieHeaders,
    });
    expect(deleteRes.status).toBe(200);
    const deleteBody = await deleteRes.json();
    expect(deleteBody.deletedPathId).toBe(pathB.id);
    expect(deleteBody.totals).toEqual({
      xp: 50,
      activePathCount: 1,
      archivedPathCount: 0,
    });
    expect(deleteBody.streak.current).toBe(1);
    expect(deleteBody.streak.thisWeekCounted).toBe(true);

    // Deleted Path is gone on GET and absent from status=all list
    const getDeleted = await ctx.app.request(`/api/v1/paths/${pathB.id}`, {
      headers: alice.cookieHeaders,
    });
    expect(getDeleted.status).toBe(404);

    const allRes = await ctx.client.api.v1.paths.$get(
      { query: { status: "all" } },
      { headers: alice.cookieHeaders },
    );
    const allList = await allRes.json() as PathListViewDto;
    expect(allList.paths.map(p => p.id)).toEqual([pathA.id]);
    expect(allList.totals.xp).toBe(50);
    expect(allList.streak.current).toBe(1);

    // No orphan completions left behind
    const remainingCompletions = await ctx.container.pathRepository.listCompletionsByLearner(alice.user.id);
    expect(remainingCompletions.map(c => c.stepId)).toEqual([pathA.chapters[0].steps[0].id]);
  });

  it("serves dedicated Step detail with readable-ahead locked Steps and enforces cross-Learner 404 isolation", async () => {
    const ctx = await setup();
    const alice = await ctx.seedUser({ email: "step-alice@example.com" });
    const bob = await ctx.seedUser({ email: "step-bob@example.com" });

    const alicePath = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      title: "AppSec",
      description: "Web security",
      chapters: [
        {
          orderIndex: 0,
          title: "Foundations",
          description: "Basics",
          steps: [
            {
              orderIndex: 0,
              title: "SQL injection",
              studyBriefMarkdown: "## Objectives\n- Learn parameterized queries",
              xp: 50,
              completionMode: "quiz",
              resources: [
                {
                  orderIndex: 0,
                  title: "PortSwigger SQLi",
                  url: "https://portswigger.net/web-security/sql-injection",
                  kind: "lab",
                },
              ],
            },
            {
              orderIndex: 1,
              title: "Run Juice Shop",
              studyBriefMarkdown: "Deploy OWASP Juice Shop locally.",
              xp: 100,
              completionMode: "manual",
              resources: [
                {
                  orderIndex: 0,
                  title: "OWASP Juice Shop",
                  url: "https://owasp.org/www-project-juice-shop/",
                  kind: "docs",
                },
              ],
            },
          ],
        },
      ],
    });

    const [step1, step2] = alicePath.chapters[0].steps;

    const res1 = await ctx.app.request(`/api/v1/paths/${alicePath.id}/steps/${step1.id}`, {
      headers: alice.cookieHeaders,
    });
    expect(res1.status).toBe(200);
    const detail1 = await res1.json();
    expect(detail1).toMatchObject({
      path: { id: alicePath.id, title: "AppSec" },
      chapter: { number: 1, totalChapters: 1, title: "Foundations", done: 0, total: 2 },
      step: {
        id: step1.id,
        number: 1,
        title: "SQL injection",
        xp: 50,
        completionMode: "quiz",
        lockState: "unlocked",
        studyBriefMarkdown: "## Objectives\n- Learn parameterized queries",
        completedAt: null,
        completionMethod: null,
        resources: [{ title: "PortSwigger SQLi", domain: "portswigger.net" }],
      },
      previousStep: null,
      nextStep: { id: step2.id, number: 2, chapterNumber: 1, title: "Run Juice Shop" },
    });

    const res2 = await ctx.app.request(`/api/v1/paths/${alicePath.id}/steps/${step2.id}`, {
      headers: alice.cookieHeaders,
    });
    expect(res2.status).toBe(200);
    const detail2 = await res2.json();
    expect(detail2).toMatchObject({
      step: {
        id: step2.id,
        lockState: "locked",
        studyBriefMarkdown: "Deploy OWASP Juice Shop locally.",
        resources: [{ title: "OWASP Juice Shop", domain: "owasp.org" }],
      },
      previousStep: { id: step1.id, number: 1, chapterNumber: 1, title: "SQL injection" },
      nextStep: null,
    });

    expect(
      (
        await ctx.app.request(`/api/v1/paths/${alicePath.id}/steps/${step1.id}`, {
          headers: bob.cookieHeaders,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await ctx.app.request(`/api/v1/paths/${alicePath.id}/steps/nope`, {
          headers: alice.cookieHeaders,
        })
      ).status,
    ).toBe(404);
  });

  it("enforces sequential locking (409), quiz override (422 vs override:true), sticky quiz completions (409), and non-cascading unticks", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));

    const ctx = await setup();
    const learner = await ctx.seedUser({ email: "prog@example.com", timezone: "UTC" });

    const created = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Hybrid Progression",
      description: "",
      chapters: [
        {
          orderIndex: 0,
          title: "Chapter 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Quiz Step 1",
              studyBriefMarkdown: "Brief 1",
              xp: 50,
              completionMode: "quiz",
              resources: [],
            },
            {
              orderIndex: 1,
              title: "Manual Step 2",
              studyBriefMarkdown: "Brief 2",
              xp: 100,
              completionMode: "manual",
              resources: [],
            },
            {
              orderIndex: 2,
              title: "Quiz Step 3",
              studyBriefMarkdown: "Brief 3",
              xp: 75,
              completionMode: "quiz",
              resources: [],
            },
          ],
        },
      ],
    });

    const [step1, step2, step3] = created.chapters[0].steps;

    const lockedRes = await ctx.app.request(`/api/v1/completions/${step2.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(lockedRes.status).toBe(409);
    expect((await lockedRes.json()).error.code).toBe("STEP_LOCKED");

    const lockedOverrideRes = await ctx.app.request(`/api/v1/completions/${step3.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ override: true }),
    });
    expect(lockedOverrideRes.status).toBe(409);
    expect((await lockedOverrideRes.json()).error.code).toBe("STEP_LOCKED");

    const plainQuizRes = await ctx.app.request(`/api/v1/completions/${step1.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(plainQuizRes.status).toBe(422);
    expect((await plainQuizRes.json()).error.code).toBe("QUIZ_REQUIRED");

    const overrideRes = await ctx.app.request(`/api/v1/completions/${step1.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ override: true }),
    });
    expect(overrideRes.status).toBe(200);
    const overrideBody = await overrideRes.json();
    expect(overrideBody.view.chapters[0].steps[0]).toMatchObject({
      id: step1.id,
      completionMethod: "override",
      lockState: "unlocked",
    });
    expect(overrideBody.view.chapters[0].steps[1].lockState).toBe("unlocked");
    expect(overrideBody.view.chapters[0].steps[2].lockState).toBe("locked");

    const step2Res = await ctx.app.request(`/api/v1/completions/${step2.id}`, {
      method: "PUT",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(step2Res.status).toBe(200);
    const step2Body = await step2Res.json();
    expect(step2Body.view.chapters[0].steps[1].completionMethod).toBe("manual");
    expect(step2Body.view.chapters[0].steps[2].lockState).toBe("unlocked");

    const untick1Res = await ctx.app.request(`/api/v1/completions/${step1.id}`, {
      method: "DELETE",
      headers: learner.cookieHeaders,
    });
    expect(untick1Res.status).toBe(200);
    const untick1Body = await untick1Res.json();
    expect(untick1Body.view.chapters[0].steps[0].completedAt).toBeNull();
    expect(untick1Body.view.chapters[0].steps[0].lockState).toBe("unlocked");
    expect(untick1Body.view.chapters[0].steps[1].completedAt).not.toBeNull();
    expect(untick1Body.view.chapters[0].steps[1].lockState).toBe("unlocked");
    expect(untick1Body.view.chapters[0].steps[2].lockState).toBe("locked");

    await ctx.container.pathRepository.upsertCompletion(
      learner.user.id,
      step1.id,
      new Date("2026-12-02T11:00:00.000Z"),
      "quiz",
    );
    const stickyUntickRes = await ctx.app.request(`/api/v1/completions/${step1.id}`, {
      method: "DELETE",
      headers: learner.cookieHeaders,
    });
    expect(stickyUntickRes.status).toBe(409);
    expect((await stickyUntickRes.json()).error.code).toBe("STICKY_QUIZ_COMPLETION");

    const verifyBody = await (
      await ctx.app.request(`/api/v1/paths/${created.id}/steps/${step1.id}`, {
        headers: learner.cookieHeaders,
      })
    ).json();
    expect(verifyBody.step.completionMethod).toBe("quiz");
  });

  it("supports custom Resource add (201 with https validation) and delete (200) with strict cross-Learner 404 isolation", async () => {
    const ctx = await setup();
    const alice = await ctx.seedUser({ email: "res-alice@example.com" });
    const bob = await ctx.seedUser({ email: "res-bob@example.com" });

    const alicePath = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      title: "AppSec",
      description: "",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Step 1",
              studyBriefMarkdown: "Brief 1",
              xp: 50,
              completionMode: "quiz",
              resources: [],
            },
            {
              orderIndex: 1,
              title: "Step 2 (locked)",
              studyBriefMarkdown: "Brief 2",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    const [step1, step2] = alicePath.chapters[0].steps;

    for (const payload of [
      { title: "HTTP link", url: "http://example.com/insecure" },
      { title: "JS link", url: "javascript:alert(1)" },
      { title: "Malformed", url: "not-a-url" },
      { title: "   ", url: "https://owasp.org/www-community/" },
    ]) {
      const invalidRes = await ctx.app.request(`/api/v1/steps/${step1.id}/resources`, {
        method: "POST",
        headers: { ...alice.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      expect(invalidRes.status).toBe(422);
    }

    expect(
      (
        await ctx.app.request(`/api/v1/steps/${step1.id}/resources`, {
          method: "POST",
          headers: { ...bob.cookieHeaders, "content-type": "application/json" },
          body: JSON.stringify({ title: "Hijack", url: "https://example.com" }),
        })
      ).status,
    ).toBe(404);

    const addRes = await ctx.app.request(`/api/v1/steps/${step2.id}/resources`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        title: "OWASP Top Ten",
        url: "https://owasp.org/www-project-top-ten/",
      }),
    });
    expect(addRes.status).toBe(201);
    const createdResource = await addRes.json();
    expect(createdResource).toMatchObject({
      title: "OWASP Top Ten",
      url: "https://owasp.org/www-project-top-ten/",
      domain: "owasp.org",
      kind: "article",
    });

    expect(
      (
        await ctx.app.request(`/api/v1/steps/${step2.id}/resources/${createdResource.id}`, {
          method: "DELETE",
          headers: bob.cookieHeaders,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await ctx.app.request(`/api/v1/steps/${step1.id}/resources/${createdResource.id}`, {
          method: "DELETE",
          headers: alice.cookieHeaders,
        })
      ).status,
    ).toBe(404);

    const deleteRes = await ctx.app.request(`/api/v1/steps/${step2.id}/resources/${createdResource.id}`, {
      method: "DELETE",
      headers: alice.cookieHeaders,
    });
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ id: createdResource.id, deleted: true });

    const stepAfter = await (
      await ctx.app.request(`/api/v1/paths/${alicePath.id}/steps/${step2.id}`, {
        headers: alice.cookieHeaders,
      })
    ).json();
    expect(stepAfter.step.resources).toEqual([]);
  });

  it("enriches manually added Resources with best-effort ogImageUrl and auto-tags YouTube/Vimeo links as video", async () => {
    const fakeReachability = createFakeUrlReachabilityAdapter({
      outcomes: {
        "https://web.dev/articles/csp": {
          status: 200,
          ogImageUrl: "https://web.dev/static/csp-og.png",
        },
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ": {
          status: 200,
          ogImageUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        },
      },
    });

    const ctx = await createTestApp(undefined, { urlReachability: fakeReachability });
    cleanups.push(ctx.cleanup);

    const alice = await ctx.seedUser({ email: "alice-enrich@example.com" });
    const alicePath = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      title: "AppSec",
      description: "",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Step 1",
              studyBriefMarkdown: "Brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });
    const stepId = alicePath.chapters[0].steps[0].id;

    // 1. Non-video URL defaults to article and persists ogImageUrl
    const articleRes = await ctx.app.request(`/api/v1/steps/${stepId}/resources`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ title: "CSP Guide", url: "https://web.dev/articles/csp" }),
    });
    expect(articleRes.status).toBe(201);
    expect(await articleRes.json()).toMatchObject({
      title: "CSP Guide",
      kind: "article",
      ogImageUrl: "https://web.dev/static/csp-og.png",
    });

    // 2. Video URLs auto-tag kind="video" when omitted
    for (const videoUrl of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/watch/?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ",
      "https://www.youtube.com/shorts/abc123XYZ",
      "https://www.youtube.com/embed/abc123XYZ",
      "https://www.youtube.com/live/abc123XYZ",
      "https://vimeo.com/123456789",
    ]) {
      const videoRes = await ctx.app.request(`/api/v1/steps/${stepId}/resources`, {
        method: "POST",
        headers: { ...alice.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify({ title: "Video Resource", url: videoUrl }),
      });
      expect(videoRes.status).toBe(201);
      const body = await videoRes.json();
      expect(body.kind, `Expected ${videoUrl} to be tagged video`).toBe("video");
    }

    // 3. Explicit kind overrides auto-detection
    const explicitRes = await ctx.app.request(`/api/v1/steps/${stepId}/resources`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({
        title: "Video Transcript Docs",
        url: "https://youtu.be/dQw4w9WgXcQ",
        kind: "docs",
      }),
    });
    expect(explicitRes.status).toBe(201);
    expect((await explicitRes.json()).kind).toBe("docs");
  });

  it("still saves manual Resources with ogImageUrl: null if metadata extraction fails or times out", async () => {
    const observedSignals: AbortSignal[] = [];
    const flakyReachability: UrlReachabilityPort = {
      checkUrls: async () => new Map(),
      extractMetadata: async (url, options) => {
        if (options?.signal) {
          observedSignals.push(options.signal);
        }
        if (url.includes("hang")) {
          return new Promise((_, reject) => {
            options?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Timed out", "TimeoutError"));
            });
          });
        }
        throw new Error("Network failure");
      },
    };

    const ctx = await createTestApp(undefined, { urlReachability: flakyReachability });
    cleanups.push(ctx.cleanup);

    const alice = await ctx.seedUser({ email: "alice-nonfatal@example.com" });
    const alicePath = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      title: "AppSec",
      description: "",
      chapters: [
        {
          orderIndex: 0,
          title: "Ch 1",
          description: "",
          steps: [
            {
              orderIndex: 0,
              title: "Step 1",
              studyBriefMarkdown: "Brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });
    const stepId = alicePath.chapters[0].steps[0].id;

    const throwingRes = await ctx.app.request(`/api/v1/steps/${stepId}/resources`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ title: "Broken Fetch", url: "https://example.com/throws" }),
    });
    expect(throwingRes.status).toBe(201);
    expect(await throwingRes.json()).toMatchObject({
      title: "Broken Fetch",
      kind: "article",
      ogImageUrl: null,
    });
    expect(observedSignals).toHaveLength(1);

    const timeoutRes = await ctx.app.request(`/api/v1/steps/${stepId}/resources`, {
      method: "POST",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({ title: "Slow Page", url: "https://example.com/hang" }),
    });

    expect(timeoutRes.status).toBe(201);
    expect(await timeoutRes.json()).toMatchObject({
      title: "Slow Page",
      kind: "article",
      ogImageUrl: null,
    });
  });

  it("enforces DAG unlocking, activeFrontiers, chapterTransition, Chapter-title badges, and upstream-untick preservation over HTTP", async () => {
    const ctx = await setup();
    const alice = await ctx.seedUser({ email: "dag-alice@example.com" });

    const created = await ctx.container.pathRepository.create({
      learnerId: alice.user.id,
      title: "Branching Path",
      description: "Diamond DAG",
      chapters: [
        {
          key: "foundations",
          orderIndex: 0,
          title: "HTTP Basics",
          description: "",
          prerequisiteKeys: [],
          steps: [
            {
              orderIndex: 0,
              title: "Requests",
              studyBriefMarkdown: "Brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
        {
          key: "xss-track",
          orderIndex: 1,
          title: "Browser Defense",
          description: "",
          prerequisiteKeys: ["foundations"],
          steps: [
            {
              orderIndex: 0,
              title: "CSP rules",
              studyBriefMarkdown: "Brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
            {
              orderIndex: 1,
              title: "Trusted Types",
              studyBriefMarkdown: "Brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
        {
          key: "api-track",
          orderIndex: 2,
          title: "API Auth",
          description: "",
          prerequisiteKeys: ["foundations"],
          steps: [
            {
              orderIndex: 0,
              title: "JWT checks",
              studyBriefMarkdown: "Brief",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
        {
          key: "capstone",
          orderIndex: 3,
          title: "Merge Capstone",
          description: "",
          prerequisiteKeys: ["xss-track", "api-track"],
          steps: [
            {
              orderIndex: 0,
              title: "Final Review",
              studyBriefMarkdown: "Brief",
              xp: 100,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });

    const [rootCh, branchACh, branchBCh, mergeCh] = created.chapters;
    const rootStep = rootCh!.steps[0]!;
    const branchAStep1 = branchACh!.steps[0]!;
    const branchAStep2 = branchACh!.steps[1]!;
    const branchBStep1 = branchBCh!.steps[0]!;
    const mergeStep = mergeCh!.steps[0]!;

    // Complete root Step -> opens fork into Browser Defense & API Auth
    const rootDoneRes = await ctx.app.request(`/api/v1/completions/${rootStep.id}`, {
      method: "PUT",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(rootDoneRes.status).toBe(200);
    const rootDoneBody = await rootDoneRes.json();
    expect(rootDoneBody.view.activeFrontiers).toEqual([
      { chapterId: branchACh!.id, stepId: branchAStep1.id },
      { chapterId: branchBCh!.id, stepId: branchBStep1.id },
    ]);
    expect(rootDoneBody.view.badges.find((b: { id: string }) => b.id === `chapter-${branchACh!.id}`)).toMatchObject({
      description: "Complete all 2 Steps in Browser Defense.",
      ruleLabel: "Unlocks when you complete all 2 Steps in Browser Defense.",
    });

    const forkStepDetailRes = await ctx.app.request(`/api/v1/paths/${created.id}/steps/${rootStep.id}`, {
      headers: alice.cookieHeaders,
    });
    expect(forkStepDetailRes.status).toBe(200);
    expect((await forkStepDetailRes.json()).chapterTransition).toEqual({
      kind: "fork",
      chapters: [
        { id: branchACh!.id, title: "Browser Defense" },
        { id: branchBCh!.id, title: "API Auth" },
      ],
    });

    // Path list summary reflects 2 open branches
    const listRes = await ctx.app.request("/api/v1/paths", { headers: alice.cookieHeaders });
    expect((await listRes.json()).paths[0]).toMatchObject({
      id: created.id,
      openBranchCount: 2,
      currentStepTitle: "CSP rules",
    });

    // Complete API Auth and check waiting_on_prerequisites at end of API Auth
    await ctx.app.request(`/api/v1/completions/${branchBStep1.id}`, {
      method: "PUT",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const apiEndRes = await ctx.app.request(`/api/v1/paths/${created.id}/steps/${branchBStep1.id}`, {
      headers: alice.cookieHeaders,
    });
    expect((await apiEndRes.json()).chapterTransition).toEqual({
      kind: "waiting_on_prerequisites",
      chapters: [{ id: branchACh!.id, title: "Browser Defense" }],
      targetChapters: [{ id: mergeCh!.id, title: "Merge Capstone" }],
    });

    // Merge Capstone remains locked (strict AND)
    const lockedMergeRes = await ctx.app.request(`/api/v1/completions/${mergeStep.id}`, {
      method: "PUT",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(lockedMergeRes.status).toBe(409);

    // Complete branchA Step 1, then untick root Step -> preserves branchA Step 1, re-locks branchA Step 2
    await ctx.app.request(`/api/v1/completions/${branchAStep1.id}`, {
      method: "PUT",
      headers: { ...alice.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const untickRes = await ctx.app.request(`/api/v1/completions/${rootStep.id}`, {
      method: "DELETE",
      headers: alice.cookieHeaders,
    });
    expect(untickRes.status).toBe(200);
    const untickBody = await untickRes.json();
    const updatedBranchA = untickBody.view.chapters.find((c: { id: string }) => c.id === branchACh!.id);
    expect(updatedBranchA.lockState).toBe("locked");
    expect(updatedBranchA.done).toBe(1);
    expect(updatedBranchA.steps.find((s: { id: string }) => s.id === branchAStep1.id)).toMatchObject({
      lockState: "unlocked",
    });
    expect(updatedBranchA.steps.find((s: { id: string }) => s.id === branchAStep2.id).lockState).toBe("locked");
    expect(untickBody.view.current).toEqual({ chapterId: rootCh!.id, stepId: rootStep.id });
  });
});
