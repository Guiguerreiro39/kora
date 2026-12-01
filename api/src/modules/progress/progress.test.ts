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
});
