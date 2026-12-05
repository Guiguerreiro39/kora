import { describe, expect, it } from "vitest";

import { ConflictError, NotFoundError } from "@/core/errors";
import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzleIntakeRepository } from "@/infra/db/repositories/drizzle-intake.repository";
import { user as userTable } from "@/infra/db/schema";

describe("drizzle IntakeRepository appendMessage", () => {
  it("serializes concurrent appendMessage calls with contiguous orderIndex and enforces active status", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);

    try {
      await migrateDatabase(db);
      const repo = createDrizzleIntakeRepository(db);
      const [learner] = await db
        .insert(userTable)
        .values({ name: "Intake Learner", email: "intake-append@example.com" })
        .returning({ id: userTable.id });

      const created = await repo.create({
        learnerId: learner.id,
        topic: "Distributed Consensus",
        initialAssistantMessage: "Hello, let's plan your path.",
      });
      expect(created.messages.map(m => m.orderIndex)).toEqual([0]);

      await new Promise(resolve => setTimeout(resolve, 10));

      const appended = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          repo.appendMessage(created.id, idx % 2 === 0 ? "user" : "assistant", `msg-${idx + 1}`)),
      );

      const sortedIndexes = appended.map(m => m.orderIndex).sort((a, b) => a - b);
      expect(sortedIndexes).toEqual([1, 2, 3, 4, 5]);

      const reloaded = await repo.findByIdForLearner(learner.id, created.id);
      expect(reloaded).not.toBeNull();
      expect(reloaded!.messages.map(m => m.orderIndex)).toEqual([0, 1, 2, 3, 4, 5]);
      expect(reloaded!.updatedAt.getTime()).toBeGreaterThanOrEqual(created.updatedAt.getTime());

      await expect(
        repo.appendMessage(crypto.randomUUID(), "user", "missing"),
      ).rejects.toBeInstanceOf(NotFoundError);

      await repo.discard(learner.id, created.id);
      await expect(
        repo.appendMessage(created.id, "user", "after-discard"),
      ).rejects.toMatchObject({
        constructor: ConflictError,
        code: "INTAKE_NOT_ACTIVE",
      });
    }
    finally {
      await close();
    }
  });
});
