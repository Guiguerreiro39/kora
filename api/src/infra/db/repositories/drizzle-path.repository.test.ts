import { describe, expect, it } from "vitest";
import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzlePathRepository } from "@/infra/db/repositories/drizzle-path.repository";
import {
  chapterPrerequisite as chapterPrerequisiteTable,
  chapter as chapterTable,
  completion as completionTable,
  path as pathTable,
  resource as resourceTable,
  step as stepTable,
  user as userTable,
} from "@/infra/db/schema";
import { definePathRepositoryContract } from "../../../../tests/contracts/path-repository.contract";

definePathRepositoryContract("Drizzle / PostgreSQL", async () => {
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

describe("drizzle PathRepository cascade integrity", () => {
  it("leaves zero orphan chapter, prerequisite, step, resource, or completion rows when deleting a Path", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    try {
      await migrateDatabase(db);
      const repo = createDrizzlePathRepository(db);
      const [learner] = await db
        .insert(userTable)
        .values({ name: "Learner", email: "cascade@example.com" })
        .returning({ id: userTable.id });

      const created = await repo.create({
        learnerId: learner.id,
        title: "Cascade Path",
        description: "Verify FK cascades",
        chapters: [
          {
            key: "ch-1",
            orderIndex: 0,
            title: "Chapter 1",
            description: "",
            prerequisiteKeys: [],
            steps: [
              {
                orderIndex: 0,
                title: "Step 1",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "manual",
                resources: [
                  {
                    orderIndex: 0,
                    title: "Resource 1",
                    url: "https://example.com/1",
                    kind: "docs",
                  },
                ],
              },
            ],
          },
          {
            key: "ch-2",
            orderIndex: 1,
            title: "Chapter 2",
            description: "",
            prerequisiteKeys: ["ch-1"],
            steps: [
              {
                orderIndex: 0,
                title: "Step 2",
                studyBriefMarkdown: "Brief 2",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      });

      const stepId = created.chapters[0].steps[0].id;
      await repo.upsertCompletion(learner.id, stepId, new Date("2026-11-20T10:00:00.000Z"), "manual");

      expect(await db.select().from(chapterPrerequisiteTable)).toHaveLength(1);
      expect(await repo.deleteForLearner(learner.id, created.id)).toBe(true);

      expect(await db.select().from(pathTable)).toEqual([]);
      expect(await db.select().from(chapterTable)).toEqual([]);
      expect(await db.select().from(chapterPrerequisiteTable)).toEqual([]);
      expect(await db.select().from(stepTable)).toEqual([]);
      expect(await db.select().from(resourceTable)).toEqual([]);
      expect(await db.select().from(completionTable)).toEqual([]);
    }
    finally {
      await close();
    }
  });

  it("never lets upsertCompletion downgrade or removeCompletion delete a sticky quiz completion", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    try {
      await migrateDatabase(db);
      const [learner] = await db
        .insert(userTable)
        .values({ name: "Sticky Learner", email: "sticky-guard@example.com" })
        .returning({ id: userTable.id });
      const repo = createDrizzlePathRepository(db);
      const created = await repo.create({
        learnerId: learner.id,
        title: "Sticky Guard Path",
        description: "Verify sticky quiz SQL guards",
        chapters: [
          {
            orderIndex: 0,
            title: "Chapter 1",
            description: "",
            steps: [
              {
                orderIndex: 0,
                title: "Quiz Step",
                studyBriefMarkdown: "Brief",
                xp: 50,
                completionMode: "quiz",
                resources: [],
              },
            ],
          },
        ],
      });

      const stepId = created.chapters[0]!.steps[0]!.id;
      const quizAt = new Date("2026-11-20T10:00:00.000Z");
      expect(await repo.upsertCompletion(learner.id, stepId, quizAt, "quiz")).toBe(true);

      // Concurrent tickStep(override=true) must not downgrade method='quiz'
      const downgraded = await repo.upsertCompletion(
        learner.id,
        stepId,
        new Date("2026-11-21T10:00:00.000Z"),
        "override",
      );
      expect(downgraded).toBe(false);

      // Concurrent untickStep must not delete method='quiz'
      await repo.removeCompletion(learner.id, stepId);

      const completions = await repo.listCompletionsByLearner(learner.id);
      expect(completions).toHaveLength(1);
      expect(completions[0]).toMatchObject({
        stepId,
        method: "quiz",
        completedAt: quizAt,
      });
    }
    finally {
      await close();
    }
  });
});
