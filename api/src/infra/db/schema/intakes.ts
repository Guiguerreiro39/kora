import { relations, sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { timestamps, uuidPk } from "../helpers";
import { user } from "./auth";

export const INTAKE_STATUSES = ["in_progress", "completed", "discarded"] as const;
export type IntakeStatus = (typeof INTAKE_STATUSES)[number];

export const GENERATION_STATUSES = ["idle", "generating", "failed"] as const;
export type IntakeGenerationStatus = (typeof GENERATION_STATUSES)[number];

export const INTAKE_MESSAGE_ROLES = ["user", "assistant"] as const;
export type IntakeMessageRole = (typeof INTAKE_MESSAGE_ROLES)[number];

export const AI_USAGE_OPERATIONS = [
  "intake_chat",
  "draft_path",
  "quiz_generate",
  "chapter_summary",
] as const;
export type AiUsageOperation = (typeof AI_USAGE_OPERATIONS)[number];

export const intake = sqliteTable("intake", {
  id: uuidPk(),
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  topic: text().notNull().default(""),
  status: text({ enum: INTAKE_STATUSES }).notNull().default("in_progress"),
  draftPathJson: text(),
  generationStatus: text({ enum: GENERATION_STATUSES }).notNull().default("idle"),
  generationAttempts: integer().notNull().default(0),
  generationError: text(),
  generationStartedAt: integer({ mode: "timestamp_ms" }),
  ...timestamps(),
}, table => [
  index("intake_learner_id_idx").on(table.learnerId),
  index("intake_learner_status_idx").on(table.learnerId, table.status),
  index("intake_learner_generation_idx").on(table.learnerId, table.generationStatus),
]);

export const intakeMessage = sqliteTable("intake_message", {
  id: uuidPk(),
  intakeId: text()
    .notNull()
    .references(() => intake.id, { onDelete: "cascade" }),
  role: text({ enum: INTAKE_MESSAGE_ROLES }).notNull(),
  content: text().notNull(),
  orderIndex: integer().notNull(),
  createdAt: integer({ mode: "timestamp_ms" })
    .notNull()
    .default(sql`(CAST(unixepoch('subsecond') * 1000 AS INTEGER))`),
}, table => [
  index("intake_message_intake_order_idx").on(table.intakeId, table.orderIndex),
]);

export const aiUsageEvent = sqliteTable("ai_usage_event", {
  id: uuidPk(),
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  operation: text({ enum: AI_USAGE_OPERATIONS }).notNull(),
  createdAt: integer({ mode: "timestamp_ms" })
    .notNull()
    .default(sql`(CAST(unixepoch('subsecond') * 1000 AS INTEGER))`),
}, table => [
  index("ai_usage_event_learner_op_created_idx").on(table.learnerId, table.operation, table.createdAt),
]);

export const intakeRelations = relations(intake, ({ one, many }) => ({
  learner: one(user, {
    fields: [intake.learnerId],
    references: [user.id],
  }),
  messages: many(intakeMessage),
}));

export const intakeMessageRelations = relations(intakeMessage, ({ one }) => ({
  intake: one(intake, {
    fields: [intakeMessage.intakeId],
    references: [intake.id],
  }),
}));

export const aiUsageEventRelations = relations(aiUsageEvent, ({ one }) => ({
  learner: one(user, {
    fields: [aiUsageEvent.learnerId],
    references: [user.id],
  }),
}));
