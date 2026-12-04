import { z } from "@hono/zod-openapi";

export const StepNoteParamsSchema = z.object({
  stepId: z.string().min(1),
});

export const PathNotesParamsSchema = z.object({
  pathId: z.string().min(1),
});

export const StepNoteSchema = z.object({
  contentMarkdown: z.string(),
  updatedAt: z.iso.datetime(),
}).openapi("StepNote");

export const StepNoteResponseSchema = z.object({
  stepId: z.string(),
  note: z.union([StepNoteSchema, z.null()]),
}).openapi("StepNoteResponse");

export const PutStepNoteBodySchema = z.object({
  contentMarkdown: z.string().max(100_000, "Note cannot exceed 100,000 characters"),
}).openapi("PutStepNoteBody");

export const PathNoteItemSchema = z.object({
  stepId: z.string(),
  stepNumber: z.number().int(),
  stepOrderIndex: z.number().int(),
  stepTitle: z.string(),
  contentMarkdown: z.string(),
  updatedAt: z.iso.datetime(),
}).openapi("PathNoteItem");

export const PathNotesChapterSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  orderIndex: z.number().int(),
  title: z.string(),
  notes: z.array(PathNoteItemSchema),
}).openapi("PathNotesChapter");

export const PathNotesPathSchema = z.object({
  id: z.string(),
  title: z.string(),
}).openapi("PathNotesPath");

export const PathNotesViewSchema = z.object({
  path: PathNotesPathSchema,
  totalNotes: z.number().int(),
  chapters: z.array(PathNotesChapterSchema),
}).openapi("PathNotesView");

export type StepNoteResponseDto = z.infer<typeof StepNoteResponseSchema>;
export type PutStepNoteBodyDto = z.infer<typeof PutStepNoteBodySchema>;
export type PathNotesViewDto = z.infer<typeof PathNotesViewSchema>;
