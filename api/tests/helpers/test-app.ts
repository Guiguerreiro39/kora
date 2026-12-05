import type { AuthUser } from "@/core/ports/auth";
import type { EnvOverrides } from "@/env";
import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";

import { createApp } from "@/app";
import { parseEnv } from "@/env";
import { createBetterAuth } from "@/infra/auth";
import { createContainer } from "@/infra/container";
import { migrateDatabase } from "@/infra/db/migrate";
import { user as userTable } from "@/infra/db/schema";

export interface SeedUserOptions {
  email?: string;
  password?: string;
  name?: string;
  image?: string | null;
  timezone?: string;
}

export interface SeededUserResult {
  user: AuthUser;
  cookie: string;
  cookieHeaders: Record<string, string>;
}

function extractCookieHeader(headers: Headers): string {
  return headers
    .getSetCookie()
    .map(cookie => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

export async function createTestApp(
  envOverrides?: EnvOverrides,
  depsOverrides?: Partial<Parameters<typeof createApp>[0]>,
) {
  const env = parseEnv({
    NODE_ENV: "test",
    DATABASE_URL: ":memory:",
    LOG_LEVEL: "silent",
    ...envOverrides,
  });

  const container = createContainer(env);
  try {
    await migrateDatabase(container.db);
  }
  catch (err) {
    await container.close();
    throw err;
  }

  const deps: Parameters<typeof createApp>[0] = {
    ...container,
    ...depsOverrides,
    isShuttingDown: depsOverrides?.isShuttingDown ?? container.isShuttingDown ?? (() => false),
  };

  const app = createApp(deps);
  const client = testClient(app);
  const seedAuth = createBetterAuth(env, container.db, { allowSignUp: true, bypassInviteCode: true });

  async function seedUser(options?: SeedUserOptions): Promise<SeededUserResult> {
    const email = options?.email ?? `user-${crypto.randomUUID()}@example.com`;
    const password = options?.password ?? "Password123!";
    const name = options?.name ?? "Test User";

    const signUp = await seedAuth.api.signUpEmail({
      body: {
        email,
        password,
        name,
        ...(typeof options?.image === "string" ? { image: options.image } : {}),
        ...(typeof options?.timezone === "string" ? { timezone: options.timezone } : {}),
      },
      returnHeaders: true,
    });

    const userId = signUp.response.user.id;
    if (options?.image === null) {
      await container.db
        .update(userTable)
        .set({ image: null })
        .where(eq(userTable.id, userId));
    }

    const cookie = extractCookieHeader(signUp.headers);
    const cookieHeaders = { cookie };
    const session = await container.auth.getSession(new Headers(cookieHeaders));

    if (!session) {
      throw new Error(`Failed to resolve seeded session for ${email}`);
    }

    return {
      user: session.user,
      cookie,
      cookieHeaders,
    };
  }

  return {
    app,
    client,
    container,
    env,
    seedUser,
    cleanup: async () => {
      await container.close();
    },
  };
}
