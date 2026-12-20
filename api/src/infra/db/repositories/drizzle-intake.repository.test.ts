import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { ConflictError, NotFoundError } from "@/core/errors";
import { createSeededIntakeBrief, mergeIntakeBrief } from "@/core/ports/ai.port";
import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { migrateDatabase } from "@/infra/db/migrate";
import { createDrizzleIntakeRepository } from "@/infra/db/repositories/drizzle-intake.repository";
import {
  chapterPrerequisite as chapterPrerequisiteTable,
  chapter as chapterTable,
  intake as intakeTable,
  user as userTable,
} from "@/infra/db/schema";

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

  it("deserializes legacy pre-Spec-3 draftPathJson as linear and writes chapter_prerequisite rows atomically in startPathTransaction", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);

    try {
      await migrateDatabase(db);
      const repo = createDrizzleIntakeRepository(db);
      const [learner] = await db
        .insert(userTable)
        .values({ name: "DAG Repo Learner", email: "dag-repo@example.com" })
        .returning({ id: userTable.id });

      // 1. Pre-Spec-3 stored draftPathJson omitting key/prerequisiteKeys
      const legacyIntake = await repo.create({
        learnerId: learner.id,
        topic: "Legacy Curriculum",
        brief: createSeededIntakeBrief(),
      });
      await repo.startGeneration({
        learnerId: learner.id,
        intakeId: legacyIntake.id,
        startedAt: new Date(),
        maxConcurrentForLearner: 2,
      });
      await db.update(intakeTable).set({
        generationStatus: "idle",
        draftPathJson: JSON.stringify({
          title: "Legacy Path",
          description: "Stored before Spec 3",
          chapters: [
            {
              title: "Chapter Alpha",
              description: "",
              steps: [
                {
                  title: "Step 1",
                  studyBriefMarkdown: "Read core concepts carefully.",
                  xp: 50,
                  completionMode: "quiz",
                  resources: [],
                },
              ],
            },
            {
              title: "Chapter Beta",
              description: "",
              steps: [
                {
                  title: "Step 2",
                  studyBriefMarkdown: "Build something practical with concepts.",
                  xp: 75,
                  completionMode: "manual",
                  resources: [],
                },
              ],
            },
          ],
        }),
      }).where(eq(intakeTable.id, legacyIntake.id));

      const reloadedLegacy = await repo.findByIdForLearner(learner.id, legacyIntake.id);
      expect(reloadedLegacy?.draftPath?.chapters.map(c => [c.key, c.prerequisiteKeys])).toEqual([
        ["chapter-alpha", []],
        ["chapter-beta", ["chapter-alpha"]],
      ]);

      // 2. Branching DraftPath startPathTransaction + atomic structurePreference brief sync
      const branchingIntake = await repo.create({
        learnerId: learner.id,
        topic: "Application Security",
        brief: createSeededIntakeBrief(),
      });
      const synced = await repo.startGeneration({
        learnerId: learner.id,
        intakeId: branchingIntake.id,
        startedAt: new Date(),
        maxConcurrentForLearner: 2,
        brief: mergeIntakeBrief(branchingIntake.brief, { structurePreference: "branching" }),
      });
      expect(synced?.brief?.structurePreference).toBe("branching");

      const branchingDraft = {
        title: "AppSec Tree",
        description: "Diamond DAG",
        chapters: [
          {
            key: "http-basics",
            title: "HTTP Basics",
            description: "",
            prerequisiteKeys: [],
            steps: [
              {
                title: "Headers",
                studyBriefMarkdown: "Inspect HTTP headers carefully.",
                xp: 50,
                completionMode: "quiz" as const,
                resources: [],
              },
            ],
          },
          {
            key: "xss-track",
            title: "XSS Track",
            description: "",
            prerequisiteKeys: ["http-basics"],
            steps: [
              {
                title: "Reflected XSS",
                studyBriefMarkdown: "Trace sink encoding fixes carefully.",
                xp: 50,
                completionMode: "quiz" as const,
                resources: [],
              },
            ],
          },
          {
            key: "sqli-track",
            title: "SQLi Track",
            description: "",
            prerequisiteKeys: ["http-basics"],
            steps: [
              {
                title: "Parameterized queries",
                studyBriefMarkdown: "Bind parameters everywhere safely.",
                xp: 50,
                completionMode: "quiz" as const,
                resources: [],
              },
            ],
          },
          {
            key: "capstone",
            title: "AppSec Capstone",
            description: "",
            prerequisiteKeys: ["xss-track", "sqli-track"],
            steps: [
              {
                title: "Audit sample app",
                studyBriefMarkdown: "Run full audit on demo app.",
                xp: 125,
                completionMode: "manual" as const,
                resources: [],
              },
            ],
          },
        ],
      };

      await repo.completeGeneration(learner.id, branchingIntake.id, branchingDraft, synced!.generationStartedAt!);
      const started = await repo.startPathTransaction({
        learnerId: learner.id,
        intakeId: branchingIntake.id,
        draftPath: branchingDraft,
      });

      const createdChapters = await db
        .select()
        .from(chapterTable)
        .where(eq(chapterTable.pathId, started.pathId));
      const edges = await db
        .select()
        .from(chapterPrerequisiteTable);

      const idByTitle = new Map(createdChapters.map(c => [c.title, c.id]));
      const prereqsByChapterId = new Map<string, string[]>();
      for (const edge of edges) {
        const list = prereqsByChapterId.get(edge.chapterId) ?? [];
        list.push(edge.prerequisiteChapterId);
        prereqsByChapterId.set(edge.chapterId, list);
      }

      expect(prereqsByChapterId.get(idByTitle.get("HTTP Basics")!) ?? []).toEqual([]);
      expect(prereqsByChapterId.get(idByTitle.get("XSS Track")!)).toEqual([idByTitle.get("HTTP Basics")!]);
      expect(prereqsByChapterId.get(idByTitle.get("SQLi Track")!)).toEqual([idByTitle.get("HTTP Basics")!]);
      expect(new Set(prereqsByChapterId.get(idByTitle.get("AppSec Capstone")!))).toEqual(
        new Set([idByTitle.get("XSS Track")!, idByTitle.get("SQLi Track")!]),
      );
    }
    finally {
      await close();
    }
  });

  it("tracks generation progress stages/counters only while generating and clears them on complete, fail, stale recovery, and discard", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);

    try {
      await migrateDatabase(db);
      const repo = createDrizzleIntakeRepository(db);
      const [learner] = await db
        .insert(userTable)
        .values({ name: "Progress Learner", email: "progress-repo@example.com" })
        .returning({ id: userTable.id });

      const draft = {
        title: "Progress Path",
        description: "Test path",
        chapters: [
          {
            key: "ch-1",
            title: "Chapter 1",
            description: "",
            prerequisiteKeys: [],
            steps: [
              {
                title: "Step 1",
                studyBriefMarkdown: "Read docs and verify invariants.",
                xp: 50,
                completionMode: "quiz" as const,
                resources: [],
              },
            ],
          },
        ],
      };

      const created = await repo.create({
        learnerId: learner.id,
        topic: "AppSec",
        brief: createSeededIntakeBrief(),
      });
      expect(created).toMatchObject({
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
      });

      // Ignored while idle
      await repo.updateGenerationProgress(created.id, {
        stage: "expanding_chapters",
        chaptersCompleted: 1,
        chaptersTotal: 4,
        expectedStartedAt: new Date(),
      });
      const afterIdleUpdate = await repo.findByIdForLearner(learner.id, created.id);
      expect(afterIdleUpdate).toMatchObject({
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
      });

      // startGeneration initializes planning_blueprint with null chapter counters
      const started = await repo.startGeneration({
        learnerId: learner.id,
        intakeId: created.id,
        startedAt: new Date(),
        maxConcurrentForLearner: 2,
      });
      expect(started).toMatchObject({
        generationStatus: "generating",
        generationStage: "planning_blueprint",
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
      });

      // updateGenerationProgress advances stage & chapter counters
      await repo.updateGenerationProgress(created.id, {
        stage: "expanding_chapters",
        chaptersCompleted: 2,
        chaptersTotal: 6,
        expectedStartedAt: started!.generationStartedAt!,
      });
      expect(await repo.findByIdForLearner(learner.id, created.id)).toMatchObject({
        generationStage: "expanding_chapters",
        generationChaptersCompleted: 2,
        generationChaptersTotal: 6,
      });

      // completeGeneration clears progress fields
      const completed = await repo.completeGeneration(learner.id, created.id, draft, started!.generationStartedAt!);
      expect(completed).toMatchObject({
        generationStatus: "idle",
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
      });

      // failGeneration clears progress fields
      const startedForFail = await repo.startGeneration({
        learnerId: learner.id,
        intakeId: created.id,
        startedAt: new Date(),
        maxConcurrentForLearner: 2,
      });
      await repo.updateGenerationProgress(created.id, {
        stage: "verifying_resources",
        chaptersCompleted: 6,
        chaptersTotal: 6,
        expectedStartedAt: startedForFail!.generationStartedAt!,
      });
      const failed = await repo.failGeneration(learner.id, created.id, "Boom", startedForFail!.generationStartedAt!);
      expect(failed).toMatchObject({
        generationStatus: "failed",
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
      });

      // recoverStaleGenerations clears progress fields
      const oldDate = new Date(Date.now() - 1_000_000);
      const startedForStale = await repo.startGeneration({
        learnerId: learner.id,
        intakeId: created.id,
        startedAt: oldDate,
        maxConcurrentForLearner: 2,
      });
      await repo.updateGenerationProgress(created.id, {
        stage: "repairing_chapters",
        chaptersCompleted: 1,
        chaptersTotal: 3,
        expectedStartedAt: startedForStale!.generationStartedAt!,
      });
      const recoveredIds = await repo.recoverStaleGenerations({
        learnerId: learner.id,
        staleBefore: new Date(Date.now() - 500_000),
        errorMessage: "Timed out",
      });
      expect(recoveredIds).toEqual([created.id]);
      expect(await repo.findByIdForLearner(learner.id, created.id)).toMatchObject({
        generationStatus: "failed",
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
      });

      // discard clears progress fields
      const startedForDiscard = await repo.startGeneration({
        learnerId: learner.id,
        intakeId: created.id,
        startedAt: new Date(),
        maxConcurrentForLearner: 2,
      });
      await repo.updateGenerationProgress(created.id, {
        stage: "expanding_chapters",
        chaptersCompleted: 3,
        chaptersTotal: 5,
        expectedStartedAt: startedForDiscard!.generationStartedAt!,
      });
      const discarded = await repo.discard(learner.id, created.id);
      expect(discarded).toMatchObject({
        status: "discarded",
        generationStatus: "idle",
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
      });
    }
    finally {
      await close();
    }
  });

  it("guards startPathTransaction against generating intakes and scopes complete/failGeneration by expectedStartedAt", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, close } = createDb(env);
    try {
      await migrateDatabase(db);
      const [learner] = await db
        .insert(userTable)
        .values({ name: "Concurrency Learner", email: "intake-guards@example.com" })
        .returning({ id: userTable.id });
      const repo = createDrizzleIntakeRepository(db);
      const created = await repo.create({
        learnerId: learner.id,
        topic: "Concurrency Guards",
        brief: createSeededIntakeBrief(),
      });

      const draft1 = {
        title: "Draft Epoch 1",
        description: "First generation draft",
        chapters: [
          {
            key: "ch-1",
            title: "Chapter 1",
            description: "First chapter",
            prerequisiteKeys: [],
            steps: [
              {
                title: "Step 1",
                studyBriefMarkdown: "Learn the fundamentals clearly.",
                xp: 50,
                completionMode: "manual" as const,
                resources: [],
              },
            ],
          },
        ],
      };
      const draft2 = {
        ...draft1,
        title: "Draft Epoch 2",
      };

      const t1 = new Date("2026-12-01T10:00:00.000Z");
      const t2 = new Date("2026-12-01T11:00:00.000Z");

      // Start generation epoch 1 and save an existing draft first, then start epoch 1 revision
      await repo.saveDraftPath(learner.id, created.id, draft1);
      const run1 = await repo.startGeneration({
        learnerId: learner.id,
        intakeId: created.id,
        startedAt: t1,
        maxConcurrentForLearner: 2,
      });
      expect(run1?.generationStatus).toBe("generating");

      // Concurrent startPathTransaction must reject with GENERATION_IN_PROGRESS while generating
      await expect(
        repo.startPathTransaction({
          learnerId: learner.id,
          intakeId: created.id,
          draftPath: draft1,
        }),
      ).rejects.toMatchObject({ code: "GENERATION_IN_PROGRESS" });

      // Stale recovery marks epoch 1 failed, then epoch 2 starts
      await repo.recoverStaleGenerations({
        learnerId: learner.id,
        staleBefore: new Date("2026-12-01T10:30:00.000Z"),
        errorMessage: "Timed out",
      });
      const run2 = await repo.startGeneration({
        learnerId: learner.id,
        intakeId: created.id,
        startedAt: t2,
        maxConcurrentForLearner: 2,
      });
      expect(run2?.generationStartedAt?.toISOString()).toBe(t2.toISOString());

      // Stale epoch 1 cannot complete or fail epoch 2's active generation
      expect(await repo.completeGeneration(learner.id, created.id, draft1, t1)).toBeNull();
      expect(await repo.failGeneration(learner.id, created.id, "Late stale error", t1)).toBeNull();
      expect(await repo.findByIdForLearner(learner.id, created.id)).toMatchObject({
        generationStatus: "generating",
        generationStartedAt: t2,
      });

      // Matching epoch 2 completes cleanly
      const completed2 = await repo.completeGeneration(learner.id, created.id, draft2, t2);
      expect(completed2?.generationStatus).toBe("idle");
      expect(completed2?.draftPath?.title).toBe("Draft Epoch 2");
    }
    finally {
      await close();
    }
  });
});
