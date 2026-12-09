import { describe, expect, it } from "vitest";

import { ConflictError, NotFoundError } from "@/core/errors";
import { createSeededIntakeBrief, mergeIntakeBrief } from "@/core/ports/ai.port";
import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzleIntakeRepository } from "@/infra/db/repositories/drizzle-intake.repository";
import { intake as intakeTable, user as userTable } from "@/infra/db/schema";

describe("drizzle IntakeRepository", () => {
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

      const seededBrief = createSeededIntakeBrief({
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
      });
      const created = await repo.create({
        learnerId: learner.id,
        topic: "Distributed Consensus",
        brief: seededBrief,
      });
      expect(created.messages).toEqual([]);
      expect(created.brief).toEqual(seededBrief);

      const firstMsg = await repo.appendMessage(created.id, "assistant", "Hello, let's plan your path.");
      expect(firstMsg.orderIndex).toBe(0);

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

  it("persists IntakeBrief updates, supports concurrent-safe appendOpenerMessageIfEmpty, and deserializes legacy null briefJson", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);

    try {
      await migrateDatabase(db);
      const repo = createDrizzleIntakeRepository(db);
      const [learner] = await db
        .insert(userTable)
        .values({ name: "Brief Learner", email: "brief-repo@example.com" })
        .returning({ id: userTable.id });

      const created = await repo.create({
        learnerId: learner.id,
        topic: "PostgreSQL tuning",
        brief: createSeededIntakeBrief({ experience: "Beginner" }),
      });

      const updatedBrief = mergeIntakeBrief(created.brief, {
        goal: "Diagnose slow SQL queries using EXPLAIN ANALYZE",
        inScope: ["B-Tree indexes", "Vacuum tuning"],
      });
      const afterBrief = await repo.updateBrief(learner.id, created.id, updatedBrief);
      expect(afterBrief?.brief?.goal).toBe("Diagnose slow SQL queries using EXPLAIN ANALYZE");
      expect(afterBrief?.brief?.experience).toBe("Beginner");
      expect(afterBrief?.brief?.inScope).toEqual(["B-Tree indexes", "Vacuum tuning"]);

      // Concurrent appendOpenerMessageIfEmpty calls only insert once
      const results = await Promise.all([
        repo.appendOpenerMessageIfEmpty(created.id, "Opener A"),
        repo.appendOpenerMessageIfEmpty(created.id, "Opener B"),
      ]);
      const inserted = results.filter(Boolean);
      expect(inserted).toHaveLength(1);
      expect(inserted[0]?.orderIndex).toBe(0);

      // Subsequent call returns null without inserting
      expect(await repo.appendOpenerMessageIfEmpty(created.id, "Opener C")).toBeNull();
      const reloaded = await repo.findByIdForLearner(learner.id, created.id);
      expect(reloaded?.messages).toHaveLength(1);

      // Legacy row with briefJson = null deserializes cleanly to brief: null
      const legacyId = crypto.randomUUID();
      await db.insert(intakeTable).values({
        id: legacyId,
        learnerId: learner.id,
        topic: "Legacy Topic",
        status: "completed",
        briefJson: null,
      });
      const legacy = await repo.findByIdForLearner(learner.id, legacyId);
      expect(legacy?.brief).toBeNull();
    }
    finally {
      await close();
    }
  });

  it("merges concurrent patchBrief calls atomically without clobbering sibling fields", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);

    try {
      await migrateDatabase(db);
      const repo = createDrizzleIntakeRepository(db);
      const [learner] = await db
        .insert(userTable)
        .values({ name: "Patch Brief Learner", email: "patch-brief@example.com" })
        .returning({ id: userTable.id });

      const created = await repo.create({
        learnerId: learner.id,
        topic: "Distributed Systems",
        brief: createSeededIntakeBrief({ experience: "Intermediate" }),
      });

      await Promise.all([
        repo.patchBrief(learner.id, created.id, { goal: "Understand Raft consensus" }),
        repo.patchBrief(learner.id, created.id, { pace: "5–8h", focus: "Hands-on" }),
        repo.patchBrief(learner.id, created.id, { inScope: ["Leader election", "Log replication"] }),
      ]);

      const reloaded = await repo.findByIdForLearner(learner.id, created.id);
      expect(reloaded?.brief).toMatchObject({
        experience: "Intermediate",
        goal: "Understand Raft consensus",
        pace: "5–8h",
        focus: "Hands-on",
        inScope: ["Leader election", "Log replication"],
      });

      await repo.discard(learner.id, created.id);
      const afterDiscard = await repo.patchBrief(learner.id, created.id, { goal: "Ignored" });
      expect(afterDiscard).toBeNull();
    }
    finally {
      await close();
    }
  });
});
