import type { AppType } from "@/app";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { hc } from "hono/client";
import { afterEach, describe, expect, it } from "vitest";

import { AUTH_SECURITY } from "@/core/openapi";
import { user } from "@/infra/db/schema";
import { createTestApp } from "../../../tests/helpers/test-app";

function collectTsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath));
    }
    else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      files.push(fullPath);
    }
  }
  return files;
}

function extractCookieHeader(res: Response): string {
  const jar = new Map<string, string>();
  for (const raw of res.headers.getSetCookie()) {
    const [pair] = raw.split(";");
    if (!pair) {
      continue;
    }
    const eqIdx = pair.indexOf("=");
    if (eqIdx <= 0) {
      continue;
    }
    const name = pair.slice(0, eqIdx).trim();
    const value = pair.slice(eqIdx + 1).trim();
    if (value === "" || raw.toLowerCase().includes("max-age=0")) {
      jar.delete(name);
    }
    else {
      jar.set(name, `${name}=${value}`);
    }
  }
  return [...jar.values()].join("; ");
}

describe("auth module, better auth endpoints, and scalar docs", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("keeps src/core and src/modules free of runtime better-auth imports", () => {
    const rootDir = process.cwd();
    const checkedFiles = [
      ...collectTsFiles(path.join(rootDir, "src/core")),
      ...collectTsFiles(path.join(rootDir, "src/modules")),
    ];

    expect(checkedFiles.length).toBeGreaterThan(0);
    for (const filePath of checkedFiles) {
      const source = readFileSync(filePath, "utf8");
      expect(source).not.toMatch(/\bfrom\s+["']better-auth/);
      expect(source).not.toMatch(/\bimport\s+["']better-auth/);
      expect(source).not.toMatch(/\bimport\s*\(\s*["']better-auth/);
      expect(source).not.toMatch(/\brequire\s*\(\s*["']better-auth/);
    }
  });

  it("rejects public sign-up and serves /api/auth/* sign-in, cookie session, and sign-out flows", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const signUpRes = await ctx.app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "alice@example.com",
        password: "Password123!",
        name: "Alice",
      }),
    });
    expect(signUpRes.status).toBe(400);
    expect(await ctx.container.db.select().from(user)).toHaveLength(0);

    await ctx.seedUser({
      email: "alice@example.com",
      password: "Password123!",
    });

    // Sign-in with invalid password -> 401
    const badSignInRes = await ctx.app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "alice@example.com",
        password: "WrongPassword123!",
      }),
    });
    expect(badSignInRes.status).toBe(401);

    // Sign-in via raw HTTP with cookies
    const signInRes = await ctx.app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "alice@example.com",
        password: "Password123!",
      }),
    });
    expect(signInRes.status).toBe(200);
    const cookieHeader = extractCookieHeader(signInRes);
    expect(cookieHeader).toContain("better-auth.session_token=");

    // Cookie auth on /api/auth/get-session
    const cookieSessionRes = await ctx.app.request("/api/auth/get-session", {
      headers: { cookie: cookieHeader },
    });
    expect(cookieSessionRes.status).toBe(200);
    const cookieSessionJson = await cookieSessionRes.json() as { user: { email: string } };
    expect(cookieSessionJson.user.email).toBe("alice@example.com");

    // Sign-out invalidates cookie session
    const signOutRes = await ctx.app.request("/api/auth/sign-out", {
      method: "POST",
      headers: { cookie: cookieHeader },
    });
    expect(signOutRes.status).toBe(200);
    const signedOutMe = await ctx.client.api.v1.me.$get(undefined, {
      headers: { cookie: cookieHeader },
    });
    expect(signedOutMe.status).toBe(401);
  });

  it("issues 90-day sessions on sign-in", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    await ctx.seedUser({
      email: "learner@example.com",
      password: "Password123!",
    });

    const beforeSignInMs = Date.now();
    const signInRes = await ctx.app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "learner@example.com",
        password: "Password123!",
      }),
    });
    expect(signInRes.status).toBe(200);
    const cookieHeader = extractCookieHeader(signInRes);

    const sessionRes = await ctx.app.request("/api/auth/get-session", {
      headers: { cookie: cookieHeader },
    });
    expect(sessionRes.status).toBe(200);
    const sessionBody = await sessionRes.json() as {
      session: { expiresAt: string };
    };

    const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
    const oneMinuteMs = 60 * 1000;
    const expiresAtMs = Date.parse(sessionBody.session.expiresAt);
    expect(Number.isNaN(expiresAtMs)).toBe(false);
    expect(Math.abs(expiresAtMs - (beforeSignInMs + ninetyDaysMs))).toBeLessThanOrEqual(oneMinuteMs);
  });

  it("guards all /api/v1/* routes with requireAuth and returns 401 envelope without a cookie", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const expectedUnauthorized = {
      error: {
        code: "UNAUTHORIZED",
        message: expect.any(String),
        requestId: expect.any(String),
      },
    };

    const unauthMe = await ctx.app.request("/api/v1/me");
    expect(unauthMe.status).toBe(401);
    expect(await unauthMe.json()).toMatchObject(expectedUnauthorized);

    const unauthUnknown = await ctx.app.request("/api/v1/does-not-exist");
    expect(unauthUnknown.status).toBe(401);
    expect(await unauthUnknown.json()).toMatchObject(expectedUnauthorized);

    const seeded = await ctx.seedUser({ email: "authed@example.com" });
    const authedMe = await ctx.app.request("/api/v1/me", {
      headers: seeded.cookieHeaders,
    });
    expect(authedMe.status).toBe(200);
  });

  it("exposes GET and PATCH /api/v1/me with RPC typing, cookie auth, 401/422 guards, and AUTH_SECURITY", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const rpcClient = hc<AppType>("http://localhost", {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => ctx.app.request(input, init),
    });

    // Unauthenticated or invalid cookie -> 401
    const unauthGet = await ctx.client.api.v1.me.$get();
    expect(unauthGet.status).toBe(401);

    const invalidCookieGet = await ctx.client.api.v1.me.$get(undefined, {
      headers: { cookie: "better-auth.session_token=invalid-token" },
    });
    expect(invalidCookieGet.status).toBe(401);

    const unauthPatch = await ctx.client.api.v1.me.$patch({
      json: { name: "Hacker" },
    });
    expect(unauthPatch.status).toBe(401);

    // Valid user with cookie auth
    const seeded = await ctx.seedUser({
      email: "profile@example.com",
      name: "Original Name",
    });

    const meRes = await ctx.client.api.v1.me.$get(undefined, {
      headers: seeded.cookieHeaders,
    });
    expect(meRes.status).toBe(200);
    if (meRes.status === 200) {
      const me = await meRes.json();
      expect(me).toMatchObject({
        id: seeded.user.id,
        email: "profile@example.com",
        name: "Original Name",
        image: null,
      });
    }

    const cookieMeRes = await rpcClient.api.v1.me.$get(undefined, {
      headers: seeded.cookieHeaders,
    });
    expect(cookieMeRes.status).toBe(200);

    // Empty PATCH {} -> 422
    const emptyPatchRes = await ctx.client.api.v1.me.$patch({
      json: {},
    }, {
      headers: seeded.cookieHeaders,
    });
    expect(emptyPatchRes.status).toBe(422);
    expect(await emptyPatchRes.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });

    // Update name and image, then clear image with null
    const updatedRes = await rpcClient.api.v1.me.$patch({
      json: {
        name: "Renamed User",
        image: "https://example.com/pic.png",
      },
    }, {
      headers: seeded.cookieHeaders,
    });
    expect(updatedRes.status).toBe(200);
    if (updatedRes.status === 200) {
      const updated = await updatedRes.json();
      expect(updated.name).toBe("Renamed User");
      expect(updated.image).toBe("https://example.com/pic.png");
    }

    const clearedRes = await ctx.client.api.v1.me.$patch({
      json: { image: null },
    }, {
      headers: seeded.cookieHeaders,
    });
    expect(clearedRes.status).toBe(200);
    if (clearedRes.status === 200) {
      const cleared = await clearedRes.json();
      expect(cleared.name).toBe("Renamed User");
      expect(cleared.image).toBeNull();
    }

    // OpenAPI /doc includes /api/v1/me with AUTH_SECURITY
    const docRes = await ctx.app.request("/doc");
    expect(docRes.status).toBe(200);
    const doc = await docRes.json() as {
      paths?: Record<string, {
        get?: { security?: unknown };
        patch?: { security?: unknown };
      }>;
    };
    expect(doc.paths?.["/api/v1/me"]?.get?.security).toEqual(AUTH_SECURITY);
    expect(doc.paths?.["/api/v1/me"]?.patch?.security).toEqual(AUTH_SECURITY);
  });

  it("serves Better Auth OpenAPI schema and Scalar /reference with multi-source config and scoped CSP", async () => {
    const ctx = await createTestApp({ APP_NAME: "Auth Docs Starter" });
    cleanups.push(ctx.cleanup);

    const authDocRes = await ctx.app.request("/api/auth/open-api/generate-schema");
    expect(authDocRes.status).toBe(200);
    const authDoc = await authDocRes.json() as { openapi: string; paths: Record<string, unknown> };
    expect(authDoc.openapi).toBe("3.1.1");
    expect(Object.keys(authDoc.paths).length).toBeGreaterThan(0);

    const refRes = await ctx.app.request("/reference");
    expect(refRes.status).toBe(200);
    const refCsp = refRes.headers.get("content-security-policy") ?? "";
    expect(refCsp).toContain("https://cdn.jsdelivr.net");
    expect(refCsp).toContain("'unsafe-inline'");

    const html = await refRes.text();
    expect(html).toContain("/doc");
    expect(html).toContain("/api/auth/open-api/generate-schema");
    expect(html).toContain("Auth Docs Starter");

    const externalOrigins = [
      ...new Set(
        [...html.matchAll(/https?:\/\/[^"'\s<>)]+/g)].map(match => new URL(match[0]).origin),
      ),
    ];
    expect(externalOrigins).toEqual(["https://cdn.jsdelivr.net"]);

    // Non-/reference routes retain default secureHeaders without cdn.jsdelivr.net CSP
    const healthRes = await ctx.app.request("/health");
    expect(healthRes.headers.get("content-security-policy")).toBeNull();
  });

  it("returns 404 for disabled password-reset and email-verification paths", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const disabled = [
      { method: "POST", path: "/api/auth/request-password-reset" },
      { method: "POST", path: "/api/auth/reset-password" },
      { method: "GET", path: "/api/auth/verify-email" },
      { method: "POST", path: "/api/auth/send-verification-email" },
    ] as const;

    for (const { method, path: url } of disabled) {
      const res = await ctx.app.request(url, {
        method,
        headers: { "content-type": "application/json" },
        body: method === "GET" ? undefined : "{}",
      });
      expect(res.status, `${method} ${url}`).toBe(404);
    }
  });

  it("gates /api/auth/open-api/generate-schema to non-production", async () => {
    const ctx = await createTestApp({
      NODE_ENV: "production",
      DATABASE_URL: ":memory:",
      BETTER_AUTH_SECRET: "production-secret-at-least-32-chars!",
      BETTER_AUTH_URL: "http://localhost:9999",
    });
    cleanups.push(ctx.cleanup);

    const authDocRes = await ctx.app.request("/api/auth/open-api/generate-schema");
    expect(authDocRes.status).toBe(404);

    const refRes = await ctx.app.request("/reference");
    expect(refRes.status).toBe(200);
    const html = await refRes.text();
    expect(html).toContain("/doc");
    expect(html).not.toContain("/api/auth/open-api/generate-schema");
  });

  it("keeps src/modules/auth free of drizzle-orm and infra imports", () => {
    const authDir = path.join(process.cwd(), "src/modules/auth");
    const files = collectTsFiles(authDir);
    expect(files.length).toBeGreaterThan(0);
    for (const filePath of files) {
      const source = readFileSync(filePath, "utf8");
      expect(source).not.toMatch(/\bdrizzle-orm\b/);
      expect(source).not.toMatch(/@\/infra\//);
    }
  });
});
