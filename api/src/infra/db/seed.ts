import type { Env } from "@/env";
import type { AppAuth } from "@/infra/auth";
import type { AppDatabase } from "@/infra/db/client";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { eq } from "drizzle-orm";

import { createLogger } from "@/core/logger";
import { loadEnv } from "@/env";
import { createBetterAuth } from "@/infra/auth";
import { createDb } from "@/infra/db/client";
import { user as userTable } from "@/infra/db/schema";

export interface SeedLearnerInput {
  db: AppDatabase;
  auth: AppAuth;
  email: string;
  password: string;
}

export interface SeedLearnerResult {
  status: "created" | "skipped";
  email: string;
}

const MISSING_CREDENTIALS_MESSAGE = "LEARNER_EMAIL and LEARNER_PASSWORD must be set to seed the Learner";
const DIFFERENT_USER_EXISTS_MESSAGE = "A user already exists with a different email; refusing to seed a second Learner";
const KNOWN_CLI_ERROR_MESSAGES = new Set([
  MISSING_CREDENTIALS_MESSAGE,
  DIFFERENT_USER_EXISTS_MESSAGE,
]);

export function requireLearnerCredentials(
  env: Pick<Env, "LEARNER_EMAIL" | "LEARNER_PASSWORD">,
): { email: string; password: string } {
  if (!env.LEARNER_EMAIL || !env.LEARNER_PASSWORD) {
    throw new Error(MISSING_CREDENTIALS_MESSAGE);
  }
  return {
    email: env.LEARNER_EMAIL,
    password: env.LEARNER_PASSWORD,
  };
}

export async function seedLearner(input: SeedLearnerInput): Promise<SeedLearnerResult> {
  const { db, auth, password } = input;
  const email = input.email.trim().toLowerCase();

  const existing = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, email))
    .limit(1);

  if (existing.length > 0) {
    return { status: "skipped", email };
  }

  const otherUser = await db
    .select({ id: userTable.id })
    .from(userTable)
    .limit(1);

  if (otherUser.length > 0) {
    throw new Error(DIFFERENT_USER_EXISTS_MESSAGE);
  }

  await auth.api.signUpEmail({
    body: {
      email,
      password,
      name: "Learner",
    },
  });

  return { status: "created", email };
}

function isDirectCliInvocation(): boolean {
  const entrypoint = process.argv[1];
  if (!entrypoint) {
    return false;
  }
  try {
    return pathToFileURL(realpathSync(entrypoint)).href === import.meta.url;
  }
  catch {
    return false;
  }
}

if (isDirectCliInvocation()) {
  const env = loadEnv();
  const logger = createLogger(env);
  let closeDb: (() => Promise<void>) | undefined;

  try {
    const credentials = requireLearnerCredentials(env);
    const { db, close } = createDb(env);
    closeDb = close;
    const auth = createBetterAuth(env, db, { allowSignUp: true });
    const result = await seedLearner({ db, auth, ...credentials });
    logger.info(
      { email: result.email },
      result.status === "created" ? "Learner created" : "Learner already exists, skipped",
    );
  }
  catch (err) {
    if (err instanceof Error && KNOWN_CLI_ERROR_MESSAGES.has(err.message)) {
      logger.error(err.message);
    }
    else {
      logger.error({ err }, "Learner seed failed");
    }
    process.exitCode = 1;
  }
  finally {
    await closeDb?.();
  }
}
