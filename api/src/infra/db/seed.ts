import type { Env } from "@/env";
import type { AppAuth } from "@/infra/auth";
import type { AppDatabase } from "@/infra/db/client";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { and, eq } from "drizzle-orm";

import { createLogger } from "@/core/logger";
import { loadEnv } from "@/env";
import { createBetterAuth } from "@/infra/auth";
import { createDb } from "@/infra/db/client";
import { createDrizzlePathRepository } from "@/infra/db/repositories/drizzle-path.repository";
import { path as pathTable, user as userTable } from "@/infra/db/schema";
import { APPSEC_SEED_PATH_TITLE, buildAppSecSeedPath } from "@/infra/db/seed-appsec-path";

export interface SeedLearnerInput {
  db: AppDatabase;
  auth: AppAuth;
  email: string;
  password: string;
}

export interface SeedLearnerResult {
  status: "created" | "skipped";
  email: string;
  learnerId: string;
  appSecPathStatus: "created" | "skipped";
}

const MISSING_CREDENTIALS_MESSAGE
  = "LEARNER_EMAIL (or SEED_LEARNER_EMAIL) and LEARNER_PASSWORD must be set to seed the Learner";
const KNOWN_CLI_ERROR_MESSAGES = new Set([
  MISSING_CREDENTIALS_MESSAGE,
]);

export function resolveOptionalLearnerCredentials(
  env: Pick<Env, "LEARNER_EMAIL" | "SEED_LEARNER_EMAIL" | "LEARNER_PASSWORD">,
): { email: string; password: string } | null {
  const email = env.SEED_LEARNER_EMAIL ?? env.LEARNER_EMAIL;
  if (!email && !env.LEARNER_PASSWORD) {
    return null;
  }
  if (!email || !env.LEARNER_PASSWORD) {
    throw new Error(MISSING_CREDENTIALS_MESSAGE);
  }
  return {
    email,
    password: env.LEARNER_PASSWORD,
  };
}

export function requireLearnerCredentials(
  env: Pick<Env, "LEARNER_EMAIL" | "SEED_LEARNER_EMAIL" | "LEARNER_PASSWORD">,
): { email: string; password: string } {
  const credentials = resolveOptionalLearnerCredentials(env);
  if (!credentials) {
    throw new Error(MISSING_CREDENTIALS_MESSAGE);
  }
  return credentials;
}

async function ensureFoundingAppSecPath(
  db: AppDatabase,
  learnerId: string,
): Promise<"created" | "skipped"> {
  const existingPath = await db
    .select({ id: pathTable.id })
    .from(pathTable)
    .where(and(eq(pathTable.learnerId, learnerId), eq(pathTable.title, APPSEC_SEED_PATH_TITLE)))
    .limit(1);

  if (existingPath.length > 0) {
    return "skipped";
  }

  const repo = createDrizzlePathRepository(db);
  await repo.create(buildAppSecSeedPath(learnerId));
  return "created";
}

export async function seedLearner(input: SeedLearnerInput): Promise<SeedLearnerResult> {
  const { db, auth, password } = input;
  const email = input.email.trim().toLowerCase();

  const existing = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, email))
    .limit(1);

  let status: "created" | "skipped";
  let learnerId: string;

  if (existing.length > 0) {
    status = "skipped";
    learnerId = existing[0].id;
  }
  else {
    const signUp = await auth.api.signUpEmail({
      body: {
        email,
        password,
        name: "Learner",
      },
    });
    status = "created";
    learnerId = signUp.user.id;
  }

  const appSecPathStatus = await ensureFoundingAppSecPath(db, learnerId);

  return { status, email, learnerId, appSecPathStatus };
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
  const ifConfigured = process.argv.includes("--if-configured");
  let closeDb: (() => Promise<void>) | undefined;

  try {
    const credentials = ifConfigured
      ? resolveOptionalLearnerCredentials(env)
      : requireLearnerCredentials(env);

    if (!credentials) {
      logger.info("No Learner credentials configured, skipping seed");
    }
    else {
      const { db, close } = createDb(env);
      closeDb = close;
      const auth = createBetterAuth(env, db, { allowSignUp: true, bypassInviteCode: true });
      const result = await seedLearner({ db, auth, ...credentials });
      logger.info(
        { email: result.email, appSecPathStatus: result.appSecPathStatus },
        result.status === "created" ? "Learner created" : "Learner already exists, skipped",
      );
    }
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
