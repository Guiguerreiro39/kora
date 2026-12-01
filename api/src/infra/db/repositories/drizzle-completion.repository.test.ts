import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzleCompletionRepository } from "@/infra/db/repositories/drizzle-completion.repository";
import { defineCompletionRepositoryContract } from "../../../../tests/contracts/completion-repository.contract";

defineCompletionRepositoryContract("DrizzleCompletionRepository", async () => {
  const env = parseEnv({
    NODE_ENV: "test",
    DATABASE_URL: ":memory:",
  });
  const { db, close } = createDb(env);

  try {
    await migrateDatabase(db);
  }
  catch (err) {
    await close();
    throw err;
  }

  return {
    repository: createDrizzleCompletionRepository(db),
    cleanup: close,
  };
});
