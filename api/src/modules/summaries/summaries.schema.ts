import { z } from "@hono/zod-openapi";

export const ChapterSummaryParamsSchema = z.object({
  chapterId: z.string().min(1),
});

export const GenerateChapterSummaryBodySchema = z.object({
  regenerate: z.boolean().optional(),
}).openapi("GenerateChapterSummaryBody");

export const ChapterSummaryViewSchema = z.object({
  chapterId: z.string(),
  summaryMarkdown: z.string().nullable(),
  summaryGeneratedAt: z.iso.datetime().nullable(),
}).openapi("ChapterSummaryView");

export type ChapterSummaryViewDto = z.infer<typeof ChapterSummaryViewSchema>;
export type GenerateChapterSummaryBodyDto = z.infer<typeof GenerateChapterSummaryBodySchema>;
