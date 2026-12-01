import { afterEach, describe, expect, it } from "vitest";

import { parseEnv } from "@/env";
import { createAuthAdapter, createBetterAuth } from "@/infra/auth";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";

describe("better auth adapter", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("enforces hardened cookie attributes in production and HTTPS URLs and validates trustedOrigins", async () => {
    const prodEnv = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: ":memory:",
      CORS_ORIGINS: "https://app.example.com",
      BETTER_AUTH_URL: "https://api.example.com",
      BETTER_AUTH_SECRET: "a-very-long-and-secure-production-secret-32chars",
    });
    const { db, close } = createDb(prodEnv);
    cleanups.push(close);
    await migrateDatabase(db);

    const { auth, port } = createAuthAdapter(prodEnv, db);
    expect(auth.options.rateLimit?.enabled).toBe(false);
    const authContext = await auth.$context;
    expect(authContext.rateLimit.enabled).toBe(false);
    expect(authContext.trustedOrigins).toEqual(expect.arrayContaining([
      "https://app.example.com",
      "https://api.example.com",
    ]));

    const seedAuth = createBetterAuth(prodEnv, db, { allowSignUp: true });
    await seedAuth.api.signUpEmail({
      body: {
        email: "hardened@example.com",
        password: "Password123!",
        name: "Hardened User",
      },
    });

    const signInRes = await port.handler(new Request("https://api.example.com/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "origin": "https://app.example.com",
      },
      body: JSON.stringify({
        email: "hardened@example.com",
        password: "Password123!",
      }),
    }));
    expect(signInRes.status).toBe(200);
    const setCookies = signInRes.headers.getSetCookie();
    const sessionCookie = setCookies.find(cookie =>
      cookie.startsWith("__Secure-better-auth.session_token=")
      || cookie.startsWith("better-auth.session_token="),
    );
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("SameSite=Lax");
    expect(sessionCookie).toContain("Secure");
    expect(setCookies.some(cookie => cookie.includes("session_data="))).toBe(false);
  });

  it("supports cookie sessions, profile updates, UUID IDs, blocks default sign-up, and disables built-in /api/auth/reference", async () => {
    const testEnv = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
    });
    const { db, close } = createDb(testEnv);
    cleanups.push(close);
    await migrateDatabase(db);

    const { port } = createAuthAdapter(testEnv, db);

    await expect(createBetterAuth(testEnv, db).api.signUpEmail({
      body: {
        email: "blocked@example.com",
        password: "Password123!",
        name: "Blocked User",
      },
    })).rejects.toThrow(/sign up.*not enabled/i);

    const seedAuth = createBetterAuth(testEnv, db, { allowSignUp: true });
    const signUp = await seedAuth.api.signUpEmail({
      body: {
        email: "user@example.com",
        password: "Password123!",
        name: "Regular User",
      },
      returnHeaders: true,
    });

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    expect(signUp.response.user.id).toMatch(uuidRegex);

    const cookie = signUp.headers
      .getSetCookie()
      .map(entry => entry.split(";")[0])
      .filter(Boolean)
      .join("; ");
    const cookieHeaders = new Headers({ cookie });

    const session = await port.getSession(cookieHeaders);
    expect(session?.user.id).toBe(signUp.response.user.id);
    expect(session?.user.email).toBe("user@example.com");

    const updated = await port.updateProfile(
      cookieHeaders,
      { name: "Updated Name", image: "https://example.com/avatar.png" },
    );
    expect(updated.name).toBe("Updated Name");
    expect(updated.image).toBe("https://example.com/avatar.png");

    // openAPI plugin disables its built-in /api/auth/reference when disableDefaultReference: true
    const defaultRefRes = await port.handler(new Request("http://localhost:9999/api/auth/reference"));
    expect(defaultRefRes.status).toBe(404);
  });
});
