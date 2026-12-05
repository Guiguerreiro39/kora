import { relations } from "drizzle-orm";
import { index, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { step } from "./paths";

export const stepNote = pgTable("step_note", {
  learnerId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  stepId: text()
    .notNull()
    .references(() => step.id, { onDelete: "cascade" }),
  contentMarkdown: text().notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: "date" }).notNull(),
}, table => [
  primaryKey({ columns: [table.learnerId, table.stepId] }),
  index("step_note_learner_id_idx").on(table.learnerId),
  index("step_note_step_id_idx").on(table.stepId),
]);

export const stepNoteRelations = relations(stepNote, ({ one }) => ({
  learner: one(user, {
    fields: [stepNote.learnerId],
    references: [user.id],
  }),
  step: one(step, {
    fields: [stepNote.stepId],
    references: [step.id],
  }),
}));
