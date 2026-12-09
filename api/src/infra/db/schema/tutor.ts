import { relations } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { uuidPk } from "../helpers";
import { user } from "./auth";
import { step } from "./paths";

export const STEP_TUTOR_MESSAGE_ROLES = ["user", "assistant"] as const;
export type StepTutorMessageRole = (typeof STEP_TUTOR_MESSAGE_ROLES)[number];

export const stepTutorMessage = pgTable("step_tutor_message", {
  id: uuidPk(),
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  stepId: text()
    .notNull()
    .references(() => step.id, { onDelete: "cascade" }),
  role: text({ enum: STEP_TUTOR_MESSAGE_ROLES }).notNull(),
  content: text().notNull(),
  orderIndex: integer().notNull(),
  createdAt: timestamp({ withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
}, table => [
  index("step_tutor_message_learner_step_order_idx").on(table.learnerId, table.stepId, table.orderIndex),
  index("step_tutor_message_step_id_idx").on(table.stepId),
]);

export const stepTutorMessageRelations = relations(stepTutorMessage, ({ one }) => ({
  learner: one(user, {
    fields: [stepTutorMessage.learnerId],
    references: [user.id],
  }),
  step: one(step, {
    fields: [stepTutorMessage.stepId],
    references: [step.id],
  }),
}));
