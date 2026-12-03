import { afterEach, describe, expect, it } from "vitest";

import { AUTH_SECURITY } from "@/core/openapi";
import { completion } from "@/infra/db/schema";
import { createTestApp } from "../../../tests/helpers/test-app";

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

describe("get /api/v1/progress", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("returns 401 with the canonical error envelope without a session", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const res = await ctx.client.api.v1.progress.$get();

    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      error: {
        code: "UNAUTHORIZED",
        message: expect.any(String),
        requestId: expect.any(String),
      },
    });
  });

  it("returns empty progress for an authenticated Learner when no Completions exist", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const seeded = await ctx.seedUser({ email: "learner@example.com" });

    const res = await ctx.client.api.v1.progress.$get(undefined, {
      headers: seeded.cookieHeaders,
    });

    expect(res.status).toBe(200);
    if (res.status === 200) {
      const body = await res.json();
      expect(body.totals).toEqual({ xp: 0, done: 0, total: 48 });
      expect(body.current).toEqual({
        phaseId: "p1-learn-the-attacks",
        stepId: "apprentice-sql-injection",
      });
    }
  });

  it("returns derived progress reflecting rows stored in the completion table", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const seeded = await ctx.seedUser({ email: "learner@example.com" });
    const completedAt = new Date("2026-01-15T10:00:00.000Z");

    await ctx.container.db.insert(completion).values(
      FIRST_EIGHT_P1_STEP_IDS.map(stepId => ({
        stepId,
        completedAt,
      })),
    );

    const res = await ctx.client.api.v1.progress.$get(undefined, {
      headers: seeded.cookieHeaders,
    });

    expect(res.status).toBe(200);
    if (res.status === 200) {
      const body = await res.json();
      expect(body.totals).toEqual({ xp: 400, done: 8, total: 48 });
      expect(body.phases[0].done).toBe(8);
      expect(body.phases[0].total).toBe(28);
      expect(body.current).toEqual({
        phaseId: "p1-learn-the-attacks",
        stepId: "apprentice-ssrf",
      });
    }
  });

  it("registers /api/v1/progress and named ProgressView schema in /doc", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const res = await ctx.app.request("/doc");
    expect(res.status).toBe(200);

    const doc = await res.json() as {
      paths?: Record<string, {
        get?: {
          security?: unknown;
          responses?: Record<string, {
            content?: Record<string, {
              schema?: { $ref?: string };
            }>;
          }>;
        };
      }>;
      components?: {
        schemas?: Record<string, unknown>;
      };
    };

    const getProgress = doc.paths?.["/api/v1/progress"]?.get;
    expect(getProgress?.security).toEqual(AUTH_SECURITY);
    expect(getProgress?.responses?.["200"]?.content?.["application/json"]?.schema).toEqual({
      $ref: "#/components/schemas/ProgressView",
    });
    expect(doc.components?.schemas?.ProgressView).toBeDefined();
  });

  it("derives streak.weekClosesAt using the authenticated Learner's stored timezone", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const tokyoLearner = await ctx.seedUser({ email: "tokyo@example.com", timezone: "Asia/Tokyo" });
    const nyLearner = await ctx.seedUser({ email: "ny@example.com", timezone: "America/New_York" });

    const tokyoRes = await ctx.client.api.v1.progress.$get(undefined, { headers: tokyoLearner.cookieHeaders });
    const nyRes = await ctx.client.api.v1.progress.$get(undefined, { headers: nyLearner.cookieHeaders });

    expect(tokyoRes.status).toBe(200);
    expect(nyRes.status).toBe(200);
    if (tokyoRes.status === 200 && nyRes.status === 200) {
      const tokyoBody = await tokyoRes.json();
      const nyBody = await nyRes.json();
      // Tokyo (UTC+9) closes on Sunday 15:00 UTC; New York (UTC-5/UTC-4) closes on Monday 04:00 or 05:00 UTC.
      expect(tokyoBody.streak.weekClosesAt).not.toBe(nyBody.streak.weekClosesAt);
      expect(new Date(tokyoBody.streak.weekClosesAt).getUTCHours()).toBe(15);
      expect([4, 5]).toContain(new Date(nyBody.streak.weekClosesAt).getUTCHours());
    }
  });
});

const SSRF_STEP_ID = "apprentice-ssrf";
const XXE_STEP_ID = "apprentice-xxe";
const MOCKUP_COMPLETED_AT = new Date("2026-11-19T12:00:00.000Z");

async function seedMockupState(ctx: Awaited<ReturnType<typeof createTestApp>>) {
  const seeded = await ctx.seedUser({ email: "learner@example.com" });
  await ctx.container.db.insert(completion).values(
    FIRST_EIGHT_P1_STEP_IDS.map(stepId => ({
      stepId,
      completedAt: MOCKUP_COMPLETED_AT,
    })),
  );
  return seeded;
}

async function requestCompletion(
  ctx: Awaited<ReturnType<typeof createTestApp>>,
  method: "PUT" | "DELETE",
  stepId: string,
  options?: { cookieHeaders?: Record<string, string>; body?: unknown },
) {
  const headers = new Headers(options?.cookieHeaders);
  const init: RequestInit = { method, headers };
  if (options?.body !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(options.body);
  }
  return ctx.app.request(`/api/v1/completions/${stepId}`, init);
}

describe("put and delete /api/v1/completions/{stepId}", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("returns 401 without a session", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const putRes = await requestCompletion(ctx, "PUT", SSRF_STEP_ID);
    expect(putRes.status).toBe(401);
    expect(await putRes.json()).toMatchObject({
      error: {
        code: "UNAUTHORIZED",
        message: expect.any(String),
        requestId: expect.any(String),
      },
    });

    const deleteRes = await requestCompletion(ctx, "DELETE", SSRF_STEP_ID);
    expect(deleteRes.status).toBe(401);
    expect(await deleteRes.json()).toMatchObject({
      error: {
        code: "UNAUTHORIZED",
        message: expect.any(String),
        requestId: expect.any(String),
      },
    });
  });

  it("returns 404 for an unknown stepId", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const seeded = await ctx.seedUser({ email: "learner@example.com" });

    const putRes = await requestCompletion(ctx, "PUT", "not-a-real-step", {
      cookieHeaders: seeded.cookieHeaders,
    });
    expect(putRes.status).toBe(404);
    expect(await putRes.json()).toMatchObject({
      error: { code: "NOT_FOUND", requestId: expect.any(String) },
    });

    const deleteRes = await requestCompletion(ctx, "DELETE", "not-a-real-step", {
      cookieHeaders: seeded.cookieHeaders,
    });
    expect(deleteRes.status).toBe(404);
    expect(await deleteRes.json()).toMatchObject({
      error: { code: "NOT_FOUND", requestId: expect.any(String) },
    });
  });

  it("puts step 9 on the mockup state and returns xpDelta 50, totals 450 and 9/48, and current step 10", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const seeded = await seedMockupState(ctx);

    const res = await requestCompletion(ctx, "PUT", SSRF_STEP_ID, {
      cookieHeaders: seeded.cookieHeaders,
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      xpDelta: number;
      newlyEarnedBadgeIds: unknown;
      streakChanged: boolean;
      view: {
        totals: { xp: number; done: number; total: number };
        current: { phaseId: string; stepId: string } | null;
        phases: Array<{ steps: Array<{ id: string; completedAt: string | null }> }>;
      };
    };
    expect(body.xpDelta).toBe(50);
    expect(body.newlyEarnedBadgeIds).toEqual([]);
    expect(body.streakChanged).toBe(true);
    expect(body.view.totals).toEqual({ xp: 450, done: 9, total: 48 });
    expect(body.view.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: XXE_STEP_ID,
    });
    const stored = body.view.phases[0].steps.find(step => step.id === SSRF_STEP_ID)?.completedAt;

    const second = await requestCompletion(ctx, "PUT", SSRF_STEP_ID, {
      cookieHeaders: seeded.cookieHeaders,
    });
    expect(second.status).toBe(200);
    const secondBody = await second.json() as {
      xpDelta: number;
      view: {
        totals: { xp: number; done: number; total: number };
        phases: Array<{ steps: Array<{ id: string; completedAt: string | null }> }>;
      };
    };
    expect(secondBody.xpDelta).toBe(0);
    expect(secondBody.view.totals).toEqual({ xp: 450, done: 9, total: 48 });
    expect(secondBody.view.phases[0].steps.find(step => step.id === SSRF_STEP_ID)?.completedAt).toBe(stored);
  });

  it("deletes step 9, restores the mockup, and treats a second delete as a 200 no-op", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const seeded = await seedMockupState(ctx);
    await requestCompletion(ctx, "PUT", SSRF_STEP_ID, { cookieHeaders: seeded.cookieHeaders });

    const res = await requestCompletion(ctx, "DELETE", SSRF_STEP_ID, {
      cookieHeaders: seeded.cookieHeaders,
    });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      xpDelta: number;
      newlyEarnedBadgeIds: unknown;
      streakChanged: boolean;
      view: {
        totals: { xp: number; done: number; total: number };
        current: { phaseId: string; stepId: string } | null;
      };
    };
    expect(body.xpDelta).toBe(-50);
    expect(body.newlyEarnedBadgeIds).toEqual([]);
    expect(body.streakChanged).toBe(true);
    expect(body.view.totals).toEqual({ xp: 400, done: 8, total: 48 });
    expect(body.view.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: SSRF_STEP_ID,
    });

    const second = await requestCompletion(ctx, "DELETE", SSRF_STEP_ID, {
      cookieHeaders: seeded.cookieHeaders,
    });
    expect(second.status).toBe(200);
    const secondBody = await second.json() as { xpDelta: number; view: { totals: { xp: number; done: number; total: number } } };
    expect(secondBody.xpDelta).toBe(0);
    expect(secondBody.view.totals).toEqual({ xp: 400, done: 8, total: 48 });
  });

  it("stores a past completedAt exactly and returns 422 for a future completedAt", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const seeded = await seedMockupState(ctx);
    const past = "2026-11-19T11:00:00.000Z";
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const stored = await requestCompletion(ctx, "PUT", SSRF_STEP_ID, {
      cookieHeaders: seeded.cookieHeaders,
      body: { completedAt: past },
    });
    expect(stored.status).toBe(200);
    const storedBody = await stored.json() as {
      view: { phases: Array<{ steps: Array<{ id: string; completedAt: string | null }> }> };
    };
    expect(storedBody.view.phases[0].steps.find(step => step.id === SSRF_STEP_ID)?.completedAt).toBe(past);

    const rejected = await requestCompletion(ctx, "PUT", SSRF_STEP_ID, {
      cookieHeaders: seeded.cookieHeaders,
      body: { completedAt: future },
    });
    expect(rejected.status).toBe(422);
    expect(await rejected.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR", requestId: expect.any(String) },
    });
  });

  it("returns 422 for a completedAt before 2020-01-01T00:00:00Z and accepts the first instant of 2020", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const seeded = await seedMockupState(ctx);

    for (const completedAt of ["0001-01-01T00:00:00.000Z", "2019-12-31T23:59:59.999Z", "2020-01-01T00:00:00+01:00"]) {
      const res = await requestCompletion(ctx, "PUT", SSRF_STEP_ID, {
        cookieHeaders: seeded.cookieHeaders,
        body: { completedAt },
      });
      expect(res.status, completedAt).toBe(422);
      expect(await res.json()).toMatchObject({
        error: { code: "VALIDATION_ERROR", requestId: expect.any(String) },
      });
    }

    const ok = await requestCompletion(ctx, "PUT", SSRF_STEP_ID, {
      cookieHeaders: seeded.cookieHeaders,
      body: { completedAt: "2020-01-01T00:00:00.000Z" },
    });
    expect(ok.status).toBe(200);
  });

  it("fills the streak fields on a tick and reports streakChanged once", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const seeded = await seedMockupState(ctx);
    interface Body {
      streakChanged: boolean;
      view: { streak: { current: number; thisWeekCounted: boolean; weekClosesAt: string; weeks: unknown[] } };
    }

    const first = await requestCompletion(ctx, "PUT", SSRF_STEP_ID, { cookieHeaders: seeded.cookieHeaders });
    const firstBody = await first.json() as Body;
    expect(firstBody.streakChanged).toBe(true);
    expect(firstBody.view.streak.thisWeekCounted).toBe(true);
    expect(firstBody.view.streak.current).toBeGreaterThanOrEqual(1);
    expect(firstBody.view.streak.weeks).toHaveLength(12);
    expect(new Date(firstBody.view.streak.weekClosesAt).getTime()).toBeGreaterThan(Date.now());

    const second = await requestCompletion(ctx, "PUT", SSRF_STEP_ID, { cookieHeaders: seeded.cookieHeaders });
    expect((await second.json() as Body).streakChanged).toBe(false);
  });

  it("registers the completion routes and CompletionResult in /doc", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const res = await ctx.app.request("/doc");
    expect(res.status).toBe(200);
    const doc = await res.json() as {
      paths?: Record<string, { put?: unknown; delete?: unknown }>;
      components?: { schemas?: Record<string, unknown> };
    };
    expect(doc.paths?.["/api/v1/completions/{stepId}"]?.put).toBeDefined();
    expect(doc.paths?.["/api/v1/completions/{stepId}"]?.delete).toBeDefined();
    expect(doc.components?.schemas?.CompletionResult).toBeDefined();
  });

  it("keeps the BadgeProgress and CurrentStep components non-nullable", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);
    const res = await ctx.app.request("/doc");
    const doc = await res.json() as { components?: { schemas?: Record<string, { nullable?: boolean }> } };

    expect(doc.components?.schemas?.BadgeProgress).toBeDefined();
    expect(doc.components?.schemas?.BadgeProgress.nullable).toBeUndefined();
    expect(doc.components?.schemas?.CurrentStep.nullable).toBeUndefined();
  });
});
