import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { parseEnv } from "@/env";
import { createBetterAuth } from "@/infra/auth";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzlePathRepository } from "@/infra/db/repositories/drizzle-path.repository";
import {
  completion as completionTable,
  path as pathTable,
  user as userTable,
} from "@/infra/db/schema";
import { requireLearnerCredentials, resolveOptionalLearnerCredentials, seedLearner } from "@/infra/db/seed";

describe("learner and founding AppSec Path seeding", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("creates the founding Learner and seeds the rebuilt AppSec Path with Study Briefs, quiz/manual modes, grounded Resources, and 0 XP", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    cleanups.push(close);
    await migrateDatabase(db);

    const seedAuth = createBetterAuth(env, db, { allowSignUp: true, bypassInviteCode: true });
    const result = await seedLearner({
      db,
      auth: seedAuth,
      email: "learner@example.com",
      password: "CorrectHorseBattery1!",
    });

    expect(result).toMatchObject({
      status: "created",
      email: "learner@example.com",
      appSecPathStatus: "created",
    });

    const repo = createDrizzlePathRepository(db);
    const paths = await repo.listByLearner(result.learnerId);
    expect(paths).toHaveLength(1);

    const appSecPath = paths[0];
    expect(appSecPath.title).toBe("Application Security");
    expect(appSecPath.status).toBe("active");
    expect(appSecPath.chapters).toHaveLength(4);

    const allSteps = appSecPath.chapters.flatMap(ch => ch.steps);
    expect(allSteps.length).toBe(48);
    expect(allSteps.every(s => s.studyBriefMarkdown.trim().length >= 40)).toBe(true);
    expect(allSteps.some(s => s.completionMode === "quiz")).toBe(true);
    expect(allSteps.some(s => s.completionMode === "manual")).toBe(true);

    const allResources = allSteps.flatMap(s => s.resources);
    expect(allResources.length).toBeGreaterThan(20);
    expect(allResources.every(r => r.url.startsWith("https://"))).toBe(true);

    // Starts cleanly at 0 XP (zero completions)
    const completions = await db.select().from(completionTable);
    expect(completions).toHaveLength(0);

    // Founding Learner can sign in with Better Auth credentials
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

  it("is idempotent on subsequent runs without overwriting password, duplicating the AppSec Path, or clearing completions", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    cleanups.push(close);
    await migrateDatabase(db);

    const seedAuth = createBetterAuth(env, db, { allowSignUp: true, bypassInviteCode: true });
    const first = await seedLearner({
      db,
      auth: seedAuth,
      email: "Me@Example.com",
      password: "OriginalPassword123!",
    });
    expect(first.status).toBe("created");
    expect(first.appSecPathStatus).toBe("created");

    const repo = createDrizzlePathRepository(db);
    const [seededPath] = await repo.listByLearner(first.learnerId);
    const firstStepId = seededPath.chapters[0].steps[0].id;
    await repo.upsertCompletion(first.learnerId, firstStepId, new Date("2026-11-20T12:00:00.000Z"), "manual");

    const second = await seedLearner({
      db,
      auth: seedAuth,
      email: "me@example.com",
      password: "DifferentPassword456!",
    });
    expect(second).toMatchObject({
      status: "skipped",
      email: "me@example.com",
      learnerId: first.learnerId,
      appSecPathStatus: "skipped",
    });

    expect(await db.select().from(userTable)).toHaveLength(1);
    expect(await db.select().from(pathTable)).toHaveLength(1);
    expect(await repo.listCompletionsByLearner(first.learnerId)).toHaveLength(1);

    const appAuth = createBetterAuth(env, db);
    const signInOriginal = await appAuth.api.signInEmail({
      body: {
        email: "me@example.com",
        password: "OriginalPassword123!",
      },
    });
    expect(signInOriginal.user.email).toBe("me@example.com");
    await expect(appAuth.api.signInEmail({
      body: {
        email: "me@example.com",
        password: "DifferentPassword456!",
      },
    })).rejects.toThrow();
  });

  it("never seeds the AppSec Path for newly registered Learners who sign up through Better Auth", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    cleanups.push(close);
    await migrateDatabase(db);

    const seedAuth = createBetterAuth(env, db, { allowSignUp: true, bypassInviteCode: true });
    await seedLearner({
      db,
      auth: seedAuth,
      email: "founder@example.com",
      password: "CorrectHorseBattery1!",
    });

    const appAuth = createBetterAuth(env, db);
    const signUp = await appAuth.api.signUpEmail({
      body: {
        email: "newcomer@example.com",
        password: "NewcomerPassword123!",
        name: "Newcomer",
      },
    });

    const repo = createDrizzlePathRepository(db);
    expect(await repo.listByLearner(signUp.user.id)).toEqual([]);

    const founderRow = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.email, "founder@example.com"))
      .limit(1);
    expect(await repo.listByLearner(founderRow[0].id)).toHaveLength(1);
  });

  it("prefers SEED_LEARNER_EMAIL over LEARNER_EMAIL and requires email + password in requireLearnerCredentials", () => {
    const expectedMessage = "LEARNER_EMAIL (or SEED_LEARNER_EMAIL) and LEARNER_PASSWORD must be set to seed the Learner";

    expect(() => requireLearnerCredentials({
      LEARNER_EMAIL: undefined,
      SEED_LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: "CorrectHorseBattery1!",
    })).toThrow(new Error(expectedMessage));

    expect(() => requireLearnerCredentials({
      LEARNER_EMAIL: "learner@example.com",
      SEED_LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: undefined,
    })).toThrow(new Error(expectedMessage));

    expect(requireLearnerCredentials({
      LEARNER_EMAIL: "learner@example.com",
      SEED_LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: "CorrectHorseBattery1!",
    })).toEqual({
      email: "learner@example.com",
      password: "CorrectHorseBattery1!",
    });

    expect(requireLearnerCredentials({
      LEARNER_EMAIL: "fallback@example.com",
      SEED_LEARNER_EMAIL: "founder@example.com",
      LEARNER_PASSWORD: "CorrectHorseBattery1!",
    })).toEqual({
      email: "founder@example.com",
      password: "CorrectHorseBattery1!",
    });
  });

  it("resolves optional credentials cleanly in resolveOptionalLearnerCredentials", () => {
    const expectedMessage = "LEARNER_EMAIL (or SEED_LEARNER_EMAIL) and LEARNER_PASSWORD must be set to seed the Learner";

    expect(resolveOptionalLearnerCredentials({
      LEARNER_EMAIL: undefined,
      SEED_LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: undefined,
    })).toBeNull();

    expect(() => resolveOptionalLearnerCredentials({
      LEARNER_EMAIL: "learner@example.com",
      SEED_LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: undefined,
    })).toThrow(new Error(expectedMessage));

    expect(() => resolveOptionalLearnerCredentials({
      LEARNER_EMAIL: undefined,
      SEED_LEARNER_EMAIL: "founder@example.com",
      LEARNER_PASSWORD: undefined,
    })).toThrow(new Error(expectedMessage));

    expect(() => resolveOptionalLearnerCredentials({
      LEARNER_EMAIL: undefined,
      SEED_LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: "CorrectHorseBattery1!",
    })).toThrow(new Error(expectedMessage));

    expect(resolveOptionalLearnerCredentials({
      LEARNER_EMAIL: "learner@example.com",
      SEED_LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: "CorrectHorseBattery1!",
    })).toEqual({
      email: "learner@example.com",
      password: "CorrectHorseBattery1!",
    });

    expect(resolveOptionalLearnerCredentials({
      LEARNER_EMAIL: "fallback@example.com",
      SEED_LEARNER_EMAIL: "founder@example.com",
      LEARNER_PASSWORD: "CorrectHorseBattery1!",
    })).toEqual({
      email: "founder@example.com",
      password: "CorrectHorseBattery1!",
    });
  });
});
