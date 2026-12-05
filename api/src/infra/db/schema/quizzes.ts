import { relations } from "drizzle-orm";
import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { uuidPk } from "../helpers";
import { user } from "./auth";
import { step } from "./paths";

export const stepQuiz = pgTable("step_quiz", {
  id: uuidPk(),
  stepId: text()
    .notNull()
    .references(() => step.id, { onDelete: "cascade" }),
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  version: integer().notNull(),
  questionsJson: text().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
}, table => [
  uniqueIndex("step_quiz_learner_step_version_uidx").on(
    table.learnerId,
    table.stepId,
    table.version,
  ),
  index("step_quiz_learner_step_idx").on(table.learnerId, table.stepId),
]);

export const quizAttempt = pgTable("quiz_attempt", {
  id: uuidPk(),
  quizId: text()
    .notNull()
    .references(() => stepQuiz.id, { onDelete: "cascade" }),
  stepId: text()
    .notNull()
    .references(() => step.id, { onDelete: "cascade" }),
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  answersJson: text().notNull(),
  scorePercent: integer().notNull(),
  passed: boolean().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
}, table => [
  index("quiz_attempt_learner_step_created_idx").on(
    table.learnerId,
    table.stepId,
    table.createdAt,
  ),
  index("quiz_attempt_quiz_id_idx").on(table.quizId),
]);

export const stepQuizRelations = relations(stepQuiz, ({ one, many }) => ({
  learner: one(user, {
    fields: [stepQuiz.learnerId],
    references: [user.id],
  }),
  step: one(step, {
    fields: [stepQuiz.stepId],
    references: [step.id],
  }),
  attempts: many(quizAttempt),
}));

export const quizAttemptRelations = relations(quizAttempt, ({ one }) => ({
  quiz: one(stepQuiz, {
    fields: [quizAttempt.quizId],
    references: [stepQuiz.id],
  }),
  learner: one(user, {
    fields: [quizAttempt.learnerId],
    references: [user.id],
  }),
  step: one(step, {
    fields: [quizAttempt.stepId],
    references: [step.id],
  }),
}));
