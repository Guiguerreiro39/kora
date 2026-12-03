import type { AuthPort, AuthSessionResult, AuthUser } from "@/core/ports/auth";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";

import { requireAuth } from "@/core/auth/middlewares";
import { createErrorHandler } from "@/core/errors";
import { createRouter } from "@/core/http";

function createTestUser(overrides?: Partial<AuthUser>): AuthUser {
  const now = new Date("2026-01-01T00:00:00.000Z");
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Test User",
    email: "user@example.com",
    emailVerified: true,
    image: null,
    timezone: "UTC",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createFakeAuthPort(sessionResult: AuthSessionResult | null): AuthPort {
  return {
    getSession: vi.fn(async () => sessionResult),
    updateProfile: async () => {
      throw new Error("Not implemented");
    },
    handler: async () => new Response("ok"),
  };
}

function buildTestRouter(auth: AuthPort) {
  const app = createRouter();
  app.onError(createErrorHandler());
  app.use("/protected/*", requireAuth(auth));
  app.get("/protected/me", (c) => {
    return c.json({
      userId: c.get("user").id,
      sessionId: c.get("session").id,
    });
  });
  return new Hono().route("/", app);
}

describe("core auth middleware", () => {
  it("returns 401 when session is missing", async () => {
    const anonApp = buildTestRouter(createFakeAuthPort(null));
    const anonRes = await anonApp.request("/protected/me");
    expect(anonRes.status).toBe(401);
    expect(await anonRes.json()).toMatchObject({
      error: { code: "UNAUTHORIZED" },
    });
  });

  it("populates user and session from auth.getSession", async () => {
    const user = createTestUser();
    const session = {
      id: "sess-1",
      userId: user.id,
      token: "tok-1",
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      ipAddress: null,
      userAgent: null,
    };
    const app = buildTestRouter(createFakeAuthPort({ user, session }));

    const meRes = await app.request("/protected/me");
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toEqual({
      userId: user.id,
      sessionId: session.id,
    });
  });

  it("reuses an already-set user and session without re-querying auth", async () => {
    const user = createTestUser();
    const session = {
      id: "sess-2",
      userId: user.id,
      token: "tok-2",
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      ipAddress: null,
      userAgent: null,
    };
    const auth = createFakeAuthPort({ user, session });

    const app = createRouter();
    app.onError(createErrorHandler());
    app.use("/protected/*", requireAuth(auth));
    app.use("/protected/*", requireAuth(auth));
    app.get("/protected/me", (c) => {
      return c.json({
        userId: c.get("user").id,
        sessionId: c.get("session").id,
      });
    });

    const res = await app.request("/protected/me");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      userId: user.id,
      sessionId: session.id,
    });
    expect(auth.getSession).toHaveBeenCalledTimes(1);
  });
});
