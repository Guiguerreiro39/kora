import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const completion = sqliteTable("completion", {
  stepId: text().primaryKey(),
  completedAt: integer({ mode: "timestamp_ms" }).notNull(),
  createdAt: integer({ mode: "timestamp_ms" })
    .notNull()
    .default(sql`(CAST(unixepoch('subsecond') * 1000 AS INTEGER))`),
});
