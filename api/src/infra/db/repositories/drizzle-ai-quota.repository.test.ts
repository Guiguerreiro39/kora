import { describe, expect, it } from "vitest";

import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzleAiQuotaRepository } from "@/infra/db/repositories/drizzle-ai-quota.repository";
import { user as userTable } from "@/infra/db/schema";

describe("drizzle AiQuotaRepository", () => {
  it("enforces atomic quota reservation across concurrent calls in a transaction", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);

    try {
      await migrateDatabase(db);
      const repo = createDrizzleAiQuotaRepository(db);
      const [learnerA] = await db
        .insert(userTable)
        .values({ name: "Learner A", email: "quota-a@example.com" })
        .returning({ id: userTable.id });
      const [learnerB] = await db
        .insert(userTable)
        .values({ name: "Learner B", email: "quota-b@example.com" })
        .returning({ id: userTable.id });

      const now = new Date("2026-12-05T12:00:00.000Z");
      const since = new Date("2026-12-05T11:00:00.000Z");

      const reservations = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          repo.tryReserveEvent({
            learnerId: learnerA.id,
            operation: "draft_path",
            since,
            limit: 1,
            createdAt: new Date(now.getTime() + idx),
          })),
      );

      const reservedIds = reservations.filter((id): id is string => id !== null);
      expect(reservedIds).toHaveLength(1);
      expect(reservations.filter(id => id === null)).toHaveLength(9);

      const windowA = await repo.countEventsSince(learnerA.id, "draft_path", since);
      expect(windowA.count).toBe(1);

      // Different operation for same learner and same operation for different learner remain available
      const otherOp = await repo.tryReserveEvent({
        learnerId: learnerA.id,
        operation: "intake_chat",
        since,
        limit: 1,
        createdAt: now,
      });
      const otherLearner = await repo.tryReserveEvent({
        learnerId: learnerB.id,
        operation: "draft_path",
        since,
        limit: 1,
        createdAt: now,
      });
      expect(otherOp).toBeTruthy();
      expect(otherLearner).toBeTruthy();

      // Deleting the reserved event frees the slot
      await repo.deleteEvent(reservedIds[0]);
      const reReserved = await repo.tryReserveEvent({
        learnerId: learnerA.id,
        operation: "draft_path",
        since,
        limit: 1,
        createdAt: now,
      });
      expect(reReserved).toBeTruthy();
    }
    finally {
      await close();
    }
  });
});
