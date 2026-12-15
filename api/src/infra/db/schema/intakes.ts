import { relations } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { timestamps, uuidPk } from "../helpers";
import { user } from "./auth";

export const INTAKE_STATUSES = ["in_progress", "completed", "discarded"] as const;
export type IntakeStatus = (typeof INTAKE_STATUSES)[number];

export const GENERATION_STATUSES = ["idle", "generating", "failed"] as const;
export type IntakeGenerationStatus = (typeof GENERATION_STATUSES)[number];

export const GENERATION_STAGES = [
  "planning_blueprint",
  "expanding_chapters",
  "verifying_resources",
  "repairing_chapters",
] as const;
export type IntakeGenerationStage = (typeof GENERATION_STAGES)[number];

export const INTAKE_MESSAGE_ROLES = ["user", "assistant"] as const;
export type IntakeMessageRole = (typeof INTAKE_MESSAGE_ROLES)[number];

export const AI_USAGE_OPERATIONS = [
  "intake_chat",
  "draft_path",
  "quiz_generate",
  "chapter_summary",
  "study_guide",
  "step_tutor",
] as const;
export type AiUsageOperation = (typeof AI_USAGE_OPERATIONS)[number];

export const intake = pgTable("intake", {
  id: uuidPk(),
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  topic: text().notNull().default(""),
  status: text({ enum: INTAKE_STATUSES }).notNull().default("in_progress"),
  briefJson: text(),
  draftPathJson: text(),
  generationStatus: text({ enum: GENERATION_STATUSES }).notNull().default("idle"),
  generationStage: text({ enum: GENERATION_STAGES }),
  generationChaptersCompleted: integer(),
  generationChaptersTotal: integer(),
  generationProgressJson: text(),
  generationAttempts: integer().notNull().default(0),
  generationError: text(),
  generationStartedAt: timestamp({ withTimezone: true, mode: "date" }),
  ...timestamps(),
}, table => [
  index("intake_learner_id_idx").on(table.learnerId),
  index("intake_learner_status_idx").on(table.learnerId, table.status),
  index("intake_learner_generation_idx").on(table.learnerId, table.generationStatus),
]);

export const intakeMessage = pgTable("intake_message", {
  id: uuidPk(),
  intakeId: text()
    .notNull()
    .references(() => intake.id, { onDelete: "cascade" }),
  role: text({ enum: INTAKE_MESSAGE_ROLES }).notNull(),
  content: text().notNull(),
  orderIndex: integer().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
}, table => [
  index("intake_message_intake_order_idx").on(table.intakeId, table.orderIndex),
]);

export const aiUsageEvent = pgTable("ai_usage_event", {
  id: uuidPk(),
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  operation: text({ enum: AI_USAGE_OPERATIONS }).notNull(),
  createdAt: timestamp({ withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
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
