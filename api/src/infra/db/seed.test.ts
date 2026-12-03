import { afterEach, describe, expect, it } from "vitest";

import { parseEnv } from "@/env";
import { createBetterAuth } from "@/infra/auth";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { user as userTable } from "@/infra/db/schema";
import { requireLearnerCredentials, seedLearner } from "@/infra/db/seed";

describe("learner seeding", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("creates the Learner on first run with working Better Auth credentials", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    cleanups.push(close);
    await migrateDatabase(db);

    const seedAuth = createBetterAuth(env, db, { allowSignUp: true });
    const result = await seedLearner({
      db,
      auth: seedAuth,
      email: "learner@example.com",
      password: "CorrectHorseBattery1!",
    });

    expect(result).toEqual({
      status: "created",
      email: "learner@example.com",
    });

    const rows = await db.select().from(userTable);
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe("learner@example.com");
    expect(rows[0].name).toBe("Learner");

    const appAuth = createBetterAuth(env, db);
    const signIn = await appAuth.api.signInEmail({
      body: {
        email: "learner@example.com",
        password: "CorrectHorseBattery1!",
      },
    });
    expect(signIn.user.email).toBe("learner@example.com");
    expect(signIn.token).toBeTruthy();
  });

  it("skips on subsequent runs without overwriting the Learner password", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    cleanups.push(close);
    await migrateDatabase(db);

    const seedAuth = createBetterAuth(env, db, { allowSignUp: true });
    const first = await seedLearner({
      db,
      auth: seedAuth,
      email: "learner@example.com",
      password: "OriginalPassword123!",
    });
    expect(first).toEqual({
      status: "created",
      email: "learner@example.com",
    });

    const second = await seedLearner({
      db,
      auth: seedAuth,
      email: "learner@example.com",
      password: "DifferentPassword456!",
    });
    expect(second).toEqual({
      status: "skipped",
      email: "learner@example.com",
    });

    expect(await db.select().from(userTable)).toHaveLength(1);

    const appAuth = createBetterAuth(env, db);
    const signInOriginal = await appAuth.api.signInEmail({
      body: {
        email: "learner@example.com",
        password: "OriginalPassword123!",
      },
    });
    expect(signInOriginal.user.email).toBe("learner@example.com");

    await expect(appAuth.api.signInEmail({
      body: {
        email: "learner@example.com",
        password: "DifferentPassword456!",
      },
    })).rejects.toThrow();
  });

  it("normalizes email casing when checking for an existing Learner", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    cleanups.push(close);
    await migrateDatabase(db);

    const seedAuth = createBetterAuth(env, db, { allowSignUp: true });
    const first = await seedLearner({
      db,
      auth: seedAuth,
      email: "Me@Example.com",
      password: "OriginalPassword123!",
    });
    expect(first).toEqual({
      status: "created",
      email: "me@example.com",
    });

    const second = await seedLearner({
      db,
      auth: seedAuth,
      email: "me@example.com",
      password: "OriginalPassword123!",
    });
    expect(second).toEqual({
      status: "skipped",
      email: "me@example.com",
    });

    expect(await db.select().from(userTable)).toHaveLength(1);
  });

  it("allows seeding the founding Learner even when another Learner already exists", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    cleanups.push(close);
    await migrateDatabase(db);

    const seedAuth = createBetterAuth(env, db, { allowSignUp: true, bypassInviteCode: true });
    const first = await seedLearner({
      db,
      auth: seedAuth,
      email: "learner@example.com",
      password: "CorrectHorseBattery1!",
    });
    expect(first).toEqual({
      status: "created",
      email: "learner@example.com",
    });

    const second = await seedLearner({
      db,
      auth: seedAuth,
      email: "other@example.com",
      password: "CorrectHorseBattery1!",
    });
    expect(second).toEqual({
      status: "created",
      email: "other@example.com",
    });

    const rows = await db.select().from(userTable);
    expect(rows).toHaveLength(2);
    expect(rows.map(r => r.email).sort()).toEqual(["learner@example.com", "other@example.com"]);
  });

  it("requires both LEARNER_EMAIL and LEARNER_PASSWORD in requireLearnerCredentials", () => {
    const expectedMessage = "LEARNER_EMAIL and LEARNER_PASSWORD must be set to seed the Learner";

    expect(() => requireLearnerCredentials({
      LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: "CorrectHorseBattery1!",
    })).toThrow(new Error(expectedMessage));

    expect(() => requireLearnerCredentials({
      LEARNER_EMAIL: "learner@example.com",
      LEARNER_PASSWORD: undefined,
    })).toThrow(new Error(expectedMessage));

    expect(requireLearnerCredentials({
      LEARNER_EMAIL: "learner@example.com",
      LEARNER_PASSWORD: "CorrectHorseBattery1!",
    })).toEqual({
      email: "learner@example.com",
      password: "CorrectHorseBattery1!",
    });
  });
});
