import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { boolean, pgTable, text } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { BadRequestError, ConflictError, ValidationError } from "@/core/errors";
import { parseEnv } from "@/env";
import { createDb, isPgliteDb } from "@/infra/db/client";
import { normalizeDbError } from "@/infra/db/errors";
import { timestamps, uuidPk } from "@/infra/db/helpers";
import { migrateDatabase } from "@/infra/db/migrate";
import { chapter, chapterPrerequisite, completion, path as pathTable, resource, step, user } from "@/infra/db/schema";

describe("database kernel", () => {
  it("runs PostgreSQL migrations on :memory: PGlite, probes via ping, and enforces cascades", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, client, ping, close } = createDb(env);

    expect(isPgliteDb(db)).toBe(true);
    await migrateDatabase(db);
    await expect(ping()).resolves.toBeUndefined();

    const tables = await client.query<{ table_schema: string; table_name: string }>(
      `SELECT table_schema, table_name
       FROM information_schema.tables
       WHERE (table_schema = 'public' AND table_name IN (
         'user', 'session', 'account', 'verification',
         'path', 'chapter', 'chapter_prerequisite', 'step', 'resource', 'completion',
         'intake', 'intake_message', 'ai_usage_event',
         'step_note', 'step_quiz', 'step_tutor_message', 'quiz_attempt'
       ))
          OR (table_schema = 'drizzle' AND table_name = '__drizzle_migrations')
       ORDER BY table_schema, table_name`,
    );
    expect(tables.rows).toEqual([
      { table_schema: "drizzle", table_name: "__drizzle_migrations" },
      { table_schema: "public", table_name: "account" },
      { table_schema: "public", table_name: "ai_usage_event" },
      { table_schema: "public", table_name: "chapter" },
      { table_schema: "public", table_name: "chapter_prerequisite" },
      { table_schema: "public", table_name: "completion" },
      { table_schema: "public", table_name: "intake" },
      { table_schema: "public", table_name: "intake_message" },
      { table_schema: "public", table_name: "path" },
      { table_schema: "public", table_name: "quiz_attempt" },
      { table_schema: "public", table_name: "resource" },
      { table_schema: "public", table_name: "session" },
      { table_schema: "public", table_name: "step" },
      { table_schema: "public", table_name: "step_note" },
      { table_schema: "public", table_name: "step_quiz" },
      { table_schema: "public", table_name: "step_tutor_message" },
      { table_schema: "public", table_name: "user" },
      { table_schema: "public", table_name: "verification" },
    ]);

    const getColumns = async (tableName: string) => {
      const result = await client.query<{ column_name: string; data_type: string }>(
        `SELECT column_name, data_type
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1
         ORDER BY ordinal_position`,
        [tableName],
      );
      return result.rows;
    };

    expect((await getColumns("path")).map(row => row.column_name)).toEqual([
      "id",
      "learner_id",
      "intake_id",
      "title",
      "description",
      "status",
      "created_at",
      "updated_at",
    ]);

    expect((await getColumns("chapter")).map(row => row.column_name)).toEqual([
      "id",
      "path_id",
      "order_index",
      "title",
      "description",
      "summary_markdown",
      "summary_generated_at",
    ]);

    expect((await getColumns("chapter_prerequisite")).map(row => row.column_name)).toEqual([
      "chapter_id",
      "prerequisite_chapter_id",
    ]);

    expect((await getColumns("step")).map(row => row.column_name)).toEqual([
      "id",
      "chapter_id",
      "order_index",
      "title",
      "study_brief_markdown",
      "xp",
      "completion_mode",
      "study_guide_markdown",
      "study_guide_generated_at",
    ]);

    expect((await getColumns("resource")).map(row => row.column_name)).toEqual([
      "id",
      "step_id",
      "order_index",
      "title",
      "url",
      "kind",
      "og_image_url",
    ]);

    expect((await getColumns("completion")).map(row => row.column_name)).toEqual([
      "learner_id",
      "step_id",
      "method",
      "completed_at",
    ]);

    const userColumns = await getColumns("user");
    expect(userColumns.find(c => c.column_name === "email_verified")?.data_type).toBe("boolean");
    expect(userColumns.find(c => c.column_name === "created_at")?.data_type).toBe("timestamp with time zone");

    // Verify native boolean and timestamptz round-trip plus cascade deletion from path -> chapter -> step -> resource + completion
    const [learner] = await db.insert(user).values({
      name: "Cascade Learner",
      email: "cascade@example.com",
    }).returning();
    expect(learner.emailVerified).toBe(false);
    expect(learner.createdAt).toBeInstanceOf(Date);

    const [insertedPath] = await db.insert(pathTable).values({
      learnerId: learner.id,
      title: "Cascade Path",
      description: "Test",
    }).returning();
    const [insertedChapter] = await db.insert(chapter).values({
      pathId: insertedPath.id,
      orderIndex: 0,
      title: "Chapter 1",
    }).returning();
    const [insertedStep] = await db.insert(step).values({
      chapterId: insertedChapter.id,
      orderIndex: 0,
      title: "Step 1",
      studyBriefMarkdown: "Brief",
      xp: 50,
      completionMode: "quiz",
    }).returning();
    await db.insert(resource).values({
      stepId: insertedStep.id,
      orderIndex: 0,
      title: "Docs",
      url: "https://example.com/docs",
      kind: "docs",
    });
    await db.insert(completion).values({
      learnerId: learner.id,
      stepId: insertedStep.id,
      method: "manual",
      completedAt: new Date("2026-11-19T12:00:00.000Z"),
    });

    await db.delete(pathTable).where(eq(pathTable.id, insertedPath.id));
    expect(await db.select().from(chapter)).toHaveLength(0);
    expect(await db.select().from(step)).toHaveLength(0);
    expect(await db.select().from(resource)).toHaveLength(0);
    expect(await db.select().from(completion)).toHaveLength(0);

    await close();
    expect(client.closed).toBe(true);
    await expect(ping()).rejects.toThrow();
  });

  it("supports uuidPk, snake_case casing, timestamptz columns, native booleans, $onUpdate, and PG constraint normalization", async () => {
    const sampleParents = pgTable("sample_parents", {
      id: uuidPk(),
      slug: text().notNull().unique(),
      active: boolean().notNull().default(true),
      ...timestamps(),
    });

    const sampleChildren = pgTable("sample_children", {
      id: uuidPk(),
      parentId: text()
        .notNull()
        .references(() => sampleParents.id),
      title: text().notNull(),
      ...timestamps(),
    });

    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, client, close } = createDb(env);

    try {
      await client.query(`
        CREATE TABLE sample_parents (
          id TEXT PRIMARY KEY NOT NULL,
          slug TEXT NOT NULL UNIQUE,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT sample_parents_slug_nonempty CHECK (length(slug) > 0)
        )
      `);
      await client.query(`
        CREATE TABLE sample_children (
          id TEXT PRIMARY KEY NOT NULL,
          parent_id TEXT NOT NULL REFERENCES sample_parents(id),
          title TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);

      const [inserted] = await db.insert(sampleParents).values({ slug: "alpha" }).returning();
      expect(inserted.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
      expect(inserted.active).toBe(true);
      expect(inserted.createdAt).toBeInstanceOf(Date);
      expect(inserted.updatedAt).toBeInstanceOf(Date);

      await new Promise(resolve => setTimeout(resolve, 10));
      const [updated] = await db
        .update(sampleParents)
        .set({ slug: "alpha-2" })
        .where(eq(sampleParents.id, inserted.id))
        .returning();

      expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(inserted.updatedAt.getTime());

      // 23505 unique_violation
      let uniqueErr: unknown;
      try {
        await db.insert(sampleParents).values({ slug: "alpha-2" });
      }
      catch (err) {
        uniqueErr = err;
      }
      expect(normalizeDbError(uniqueErr)).toBeInstanceOf(ConflictError);

      // 23503 foreign_key_violation
      let fkErr: unknown;
      try {
        await db.insert(sampleChildren).values({ parentId: "non-existent", title: "child" });
      }
      catch (err) {
        fkErr = err;
      }
      expect(normalizeDbError(fkErr)).toBeInstanceOf(BadRequestError);

      // 23502 not_null_violation
      let notNullErr: unknown;
      try {
        await client.query("INSERT INTO sample_parents (id, slug) VALUES ($1, $2)", [crypto.randomUUID(), null]);
      }
      catch (err) {
        notNullErr = err;
      }
      expect(normalizeDbError(notNullErr)).toBeInstanceOf(ValidationError);

      // 23514 check_violation
      let checkErr: unknown;
      try {
        await db.insert(sampleParents).values({ slug: "" });
      }
      catch (err) {
        checkErr = err;
      }
      expect(normalizeDbError(checkErr)).toBeInstanceOf(ValidationError);
    }
    finally {
      await close();
    }
  });

  it("normalizes PostgreSQL constraint error codes cleanly", () => {
    expect(normalizeDbError({ code: "23505" })).toBeInstanceOf(ConflictError);
    expect(normalizeDbError({ code: "23503" })).toBeInstanceOf(BadRequestError);
    expect(normalizeDbError({ code: "23502" })).toBeInstanceOf(ValidationError);
    expect(normalizeDbError({ code: "23514" })).toBeInstanceOf(ValidationError);

    const generic = new Error("connection lost");
    expect(normalizeDbError(generic)).toBe(generic);
  });

  it("backfills linear prerequisites in migration 0003 and enforces no-self-loop and cascade constraints", async () => {
    const sourceMigrations = path.resolve(process.cwd(), "src/infra/db/migrations");
    const preUpgradeDir = mkdtempSync(path.join(os.tmpdir(), "kora-pre-0003-"));
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, client, close } = createDb(env);

    try {
      cpSync(sourceMigrations, preUpgradeDir, { recursive: true });
      const journalPath = path.join(preUpgradeDir, "meta/_journal.json");
      const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
        entries: Array<{ idx: number; tag: string }>;
      };
      for (const entry of journal.entries.filter(item => item.idx >= 3)) {
        rmSync(path.join(preUpgradeDir, `${entry.tag}.sql`), { force: true });
      }
      journal.entries = journal.entries.filter(item => item.idx < 3);
      writeFileSync(journalPath, JSON.stringify(journal, null, 2));

      await migrateDatabase(db, preUpgradeDir);

      const learnerId = "learner-backfill";
      const pathAId = "path-linear-multi";
      const pathBId = "path-single";
      await client.query(
        `INSERT INTO "user" ("id", "name", "email") VALUES ($1, $2, $3)`,
        [learnerId, "Backfill Learner", "backfill@example.com"],
      );
      await client.query(
        `INSERT INTO "path" ("id", "learner_id", "title", "description", "status")
         VALUES ($1, $2, 'Path A', '', 'active'), ($3, $2, 'Path B', '', 'active')`,
        [pathAId, learnerId, pathBId],
      );
      await client.query(
        `INSERT INTO "chapter" ("id", "path_id", "order_index", "title", "description")
         VALUES
           ('ch-3', $1, 2, 'Third', ''),
           ('ch-1', $1, 0, 'First', ''),
           ('ch-2', $1, 1, 'Second', ''),
           ('ch-solo', $2, 0, 'Solo', '')`,
        [pathAId, pathBId],
      );

      await migrateDatabase(db);

      const edges = await db.select().from(chapterPrerequisite);
      expect(
        edges.sort((a, b) => a.chapterId.localeCompare(b.chapterId)),
      ).toEqual([
        { chapterId: "ch-2", prerequisiteChapterId: "ch-1" },
        { chapterId: "ch-3", prerequisiteChapterId: "ch-2" },
      ]);

      // Self-loop CHECK constraint
      let selfLoopErr: unknown;
      try {
        await db.insert(chapterPrerequisite).values({
          chapterId: "ch-1",
          prerequisiteChapterId: "ch-1",
        });
      }
      catch (err) {
        selfLoopErr = err;
      }
      expect(normalizeDbError(selfLoopErr)).toBeInstanceOf(ValidationError);

      // Cascade deletion on prerequisite Chapter removes dependent edge
      await db.delete(chapter).where(eq(chapter.id, "ch-2"));
      const remaining = await db.select().from(chapterPrerequisite);
      expect(remaining).toEqual([]);
    }
    finally {
      rmSync(preUpgradeDir, { recursive: true, force: true });
      await close();
    }
  });
});
