import { relations, sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { timestamps, uuidPk } from "../helpers";
import { user } from "./auth";
import { intake } from "./intakes";

export const PATH_STATUSES = ["active", "archived"] as const;
export type PathStatus = (typeof PATH_STATUSES)[number];

export const STEP_COMPLETION_MODES = ["quiz", "manual"] as const;
export type StepCompletionMode = (typeof STEP_COMPLETION_MODES)[number];

export const COMPLETION_METHODS = ["quiz", "manual", "override"] as const;
export type CompletionMethod = (typeof COMPLETION_METHODS)[number];

export const path = pgTable("path", {
  id: uuidPk(),
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  intakeId: text().references(() => intake.id, { onDelete: "set null" }),
  title: text().notNull(),
  description: text().notNull().default(""),
  status: text({ enum: PATH_STATUSES }).notNull().default("active"),
  ...timestamps(),
}, table => [
  index("path_learner_id_idx").on(table.learnerId),
  index("path_learner_status_idx").on(table.learnerId, table.status),
  index("path_intake_id_idx").on(table.intakeId),
  uniqueIndex("path_intake_id_unique_idx").on(table.intakeId).where(sql`${table.intakeId} is not null`),
]);

export const chapter = pgTable("chapter", {
  id: uuidPk(),
  pathId: text()
    .notNull()
    .references(() => path.id, { onDelete: "cascade" }),
  orderIndex: integer().notNull(),
  title: text().notNull(),
  description: text().notNull().default(""),
  summaryMarkdown: text(),
  summaryGeneratedAt: timestamp({ withTimezone: true, mode: "date" }),
}, table => [
  index("chapter_path_order_idx").on(table.pathId, table.orderIndex),
]);

export const chapterPrerequisite = pgTable("chapter_prerequisite", {
  chapterId: text()
    .notNull()
    .references(() => chapter.id, { onDelete: "cascade" }),
  prerequisiteChapterId: text()
    .notNull()
    .references(() => chapter.id, { onDelete: "cascade" }),
}, table => [
  primaryKey({ columns: [table.chapterId, table.prerequisiteChapterId] }),
  index("chapter_prerequisite_prereq_idx").on(table.prerequisiteChapterId),
  check("chapter_prerequisite_no_self_loop", sql`${table.chapterId} <> ${table.prerequisiteChapterId}`),
]);

export const step = pgTable("step", {
  id: uuidPk(),
  chapterId: text()
    .notNull()
    .references(() => chapter.id, { onDelete: "cascade" }),
  orderIndex: integer().notNull(),
  title: text().notNull(),
  studyBriefMarkdown: text().notNull().default(""),
  studyGuideMarkdown: text(),
  studyGuideGeneratedAt: timestamp({ withTimezone: true, mode: "date" }),
  xp: integer().notNull(),
  completionMode: text({ enum: STEP_COMPLETION_MODES }).notNull().default("quiz"),
}, table => [
  index("step_chapter_order_idx").on(table.chapterId, table.orderIndex),
]);

export const resource = pgTable("resource", {
  id: uuidPk(),
  stepId: text()
    .notNull()
    .references(() => step.id, { onDelete: "cascade" }),
  orderIndex: integer().notNull(),
  title: text().notNull(),
  url: text().notNull(),
  kind: text().notNull().default("article"),
  ogImageUrl: text(),
}, table => [
  index("resource_step_order_idx").on(table.stepId, table.orderIndex),
]);

export const completion = pgTable("completion", {
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  stepId: text()
    .notNull()
    .references(() => step.id, { onDelete: "cascade" }),
  method: text({ enum: COMPLETION_METHODS }).notNull().default("manual"),
  completedAt: timestamp({ withTimezone: true, mode: "date" }).notNull(),
}, table => [
  primaryKey({ columns: [table.learnerId, table.stepId] }),
  index("completion_learner_id_idx").on(table.learnerId),
  index("completion_step_id_idx").on(table.stepId),
]);

export const pathRelations = relations(path, ({ one, many }) => ({
  learner: one(user, {
    fields: [path.learnerId],
    references: [user.id],
  }),
  intake: one(intake, {
    fields: [path.intakeId],
    references: [intake.id],
  }),
  chapters: many(chapter),
}));

export const chapterRelations = relations(chapter, ({ one, many }) => ({
  path: one(path, {
    fields: [chapter.pathId],
    references: [path.id],
  }),
  steps: many(step),
  prerequisites: many(chapterPrerequisite, { relationName: "chapterPrerequisites" }),
  dependents: many(chapterPrerequisite, { relationName: "chapterDependents" }),
}));

export const chapterPrerequisiteRelations = relations(chapterPrerequisite, ({ one }) => ({
  chapter: one(chapter, {
    fields: [chapterPrerequisite.chapterId],
    references: [chapter.id],
    relationName: "chapterPrerequisites",
  }),
  prerequisiteChapter: one(chapter, {
    fields: [chapterPrerequisite.prerequisiteChapterId],
    references: [chapter.id],
    relationName: "chapterDependents",
  }),
}));

export const stepRelations = relations(step, ({ one, many }) => ({
  chapter: one(chapter, {
    fields: [step.chapterId],
    references: [chapter.id],
  }),
  resources: many(resource),
  completions: many(completion),
}));

export const resourceRelations = relations(resource, ({ one }) => ({
  step: one(step, {
    fields: [resource.stepId],
    references: [step.id],
  }),
}));

export const completionRelations = relations(completion, ({ one }) => ({
  learner: one(user, {
    fields: [completion.learnerId],
    references: [user.id],
  }),
  step: one(step, {
    fields: [completion.stepId],
    references: [step.id],
  }),
}));
