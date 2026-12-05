import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";

import { BadRequestError, ConflictError, ValidationError } from "@/core/errors";
import { parseEnv } from "@/env";
import { createDb } from "@/infra/db/client";
import { normalizeDbError } from "@/infra/db/errors";
import { timestamps, uuidPk } from "@/infra/db/helpers";
import { migrateDatabase } from "@/infra/db/migrate";
import { chapter, completion, path as pathTable, resource, step, user } from "@/infra/db/schema";

describe("database kernel", () => {
  it("runs multi-Path and auth migrations on :memory:, probes via ping, and enforces cascades", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:" });
    const { db, client, ping, close } = createDb(env);

    await migrateDatabase(db);
    await expect(ping()).resolves.toBeUndefined();

    const tables = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('__drizzle_migrations', 'user', 'session', 'account', 'verification', 'path', 'chapter', 'step', 'resource', 'completion', 'intake', 'intake_message', 'ai_usage_event') ORDER BY name",
    );
    expect(tables.rows.map(row => row.name)).toEqual([
      "__drizzle_migrations",
      "account",
      "ai_usage_event",
      "chapter",
      "completion",
      "intake",
      "intake_message",
      "path",
      "resource",
      "session",
      "step",
      "user",
      "verification",
    ]);

    const pathColumns = await client.execute("PRAGMA table_info('path')");
    expect(pathColumns.rows.map(row => row.name)).toEqual([
      "id",
      "learner_id",
      "title",
      "description",
      "status",
      "created_at",
      "updated_at",
      "intake_id",
    ]);

    const chapterColumns = await client.execute("PRAGMA table_info('chapter')");
    expect(chapterColumns.rows.map(row => row.name)).toEqual([
      "id",
      "path_id",
      "order_index",
      "title",
      "description",
      "summary_markdown",
      "summary_generated_at",
    ]);

    const stepColumns = await client.execute("PRAGMA table_info('step')");
    expect(stepColumns.rows.map(row => row.name)).toEqual([
      "id",
      "chapter_id",
      "order_index",
      "title",
      "study_brief_markdown",
      "xp",
      "completion_mode",
    ]);

    const resourceColumns = await client.execute("PRAGMA table_info('resource')");
    expect(resourceColumns.rows.map(row => row.name)).toEqual([
      "id",
      "step_id",
      "order_index",
      "title",
      "url",
      "kind",
      "og_image_url",
    ]);

    const completionColumns = await client.execute("PRAGMA table_info('completion')");
    expect(completionColumns.rows.map(row => row.name)).toEqual([
      "learner_id",
      "step_id",
      "method",
      "completed_at",
    ]);

    // Verify cascade deletion from path -> chapter -> step -> resource + completion
    const [learner] = await db.insert(user).values({
      name: "Cascade Learner",
      email: "cascade@example.com",
    }).returning();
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
    await expect(ping()).rejects.toThrow();
  });

  it("sets WAL mode and busy_timeout=5000 on file: databases", async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "hono-starter-db-"));
    const dbPath = path.join(tmpDir, "test.db");
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: `file:${dbPath}` });
    const { client, ping, close } = createDb(env);

    try {
      await ping();
      const journal = await client.execute("PRAGMA journal_mode");
      const busyTimeout = await client.execute("PRAGMA busy_timeout");
      const foreignKeys = await client.execute("PRAGMA foreign_keys");

      expect(String(journal.rows[0]?.journal_mode).toLowerCase()).toBe("wal");
      expect(Number(busyTimeout.rows[0]?.timeout)).toBe(5000);
      expect(Number(foreignKeys.rows[0]?.foreign_keys)).toBe(1);
    }
    finally {
      await close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("supports uuidPk, snake_case casing, timestamp_ms columns, and $onUpdate", async () => {
    const sampleParents = sqliteTable("sample_parents", {
      id: uuidPk(),
      slug: text().notNull().unique(),
      ...timestamps(),
    });

    const sampleChildren = sqliteTable("sample_children", {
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
      await client.execute(`
        CREATE TABLE sample_parents (
          id TEXT PRIMARY KEY NOT NULL,
          slug TEXT NOT NULL UNIQUE,
          created_at INTEGER DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
          updated_at INTEGER DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL
        )
      `);
      await client.execute(`
        CREATE TABLE sample_children (
          id TEXT PRIMARY KEY NOT NULL,
          parent_id TEXT NOT NULL REFERENCES sample_parents(id),
          title TEXT NOT NULL,
          created_at INTEGER DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL,
          updated_at INTEGER DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER)) NOT NULL
        )
      `);

      const [inserted] = await db.insert(sampleParents).values({ slug: "alpha" }).returning();
      expect(inserted.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
      expect(inserted.createdAt).toBeInstanceOf(Date);
      expect(inserted.updatedAt).toBeInstanceOf(Date);

      await new Promise(resolve => setTimeout(resolve, 10));
      const [updated] = await db
        .update(sampleParents)
        .set({ slug: "alpha-2" })
        .where(eq(sampleParents.id, inserted.id))
        .returning();

      expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(inserted.updatedAt.getTime());

      // Verify constraint error normalization from real SQLite Drizzle queries
      let uniqueErr: unknown;
      try {
        await db.insert(sampleParents).values({ slug: "alpha-2" });
      }
      catch (err) {
        uniqueErr = err;
      }
      expect(normalizeDbError(uniqueErr)).toBeInstanceOf(ConflictError);

      let fkErr: unknown;
      try {
        await db.insert(sampleChildren).values({ parentId: "non-existent", title: "child" });
      }
      catch (err) {
        fkErr = err;
      }
      expect(normalizeDbError(fkErr)).toBeInstanceOf(BadRequestError);
    }
    finally {
      await close();
    }
  });

  it("normalizes SQLite and PostgreSQL constraint error codes cleanly", () => {
    expect(normalizeDbError({ code: "23505" })).toBeInstanceOf(ConflictError);
    expect(normalizeDbError({ code: "23503" })).toBeInstanceOf(BadRequestError);
    expect(normalizeDbError({ code: "23502" })).toBeInstanceOf(ValidationError);
    expect(normalizeDbError({ code: "23514" })).toBeInstanceOf(ValidationError);
    expect(normalizeDbError({ code: "SQLITE_CONSTRAINT", extendedCode: "SQLITE_CONSTRAINT_NOTNULL" })).toBeInstanceOf(ValidationError);
    expect(normalizeDbError({ code: "SQLITE_CONSTRAINT", extendedCode: "SQLITE_CONSTRAINT_CHECK" })).toBeInstanceOf(ValidationError);

    const generic = new Error("connection lost");
    expect(normalizeDbError(generic)).toBe(generic);
  });
});
