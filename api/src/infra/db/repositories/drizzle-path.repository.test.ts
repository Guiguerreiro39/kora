import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzlePathRepository } from "@/infra/db/repositories/drizzle-path.repository";
import { user as userTable } from "@/infra/db/schema";
import { definePathRepositoryContract } from "../../../../tests/contracts/path-repository.contract";

definePathRepositoryContract("Drizzle / libSQL", async () => {
  const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
  const { db, close } = createDb(env);
  await migrateDatabase(db);

  return {
    repo: createDrizzlePathRepository(db),
    async createLearner(email: string) {
      const [inserted] = await db
        .insert(userTable)
        .values({ name: "Learner", email })
        .returning({ id: userTable.id });
      return inserted.id;
    },
    cleanup: close,
  };
});
