import { z } from "@hono/zod-openapi";

export const BLUEPRINT_RETRY_REASONS = [
  "schema_invalid",
  "topology_invalid",
  "readability_invalid",
  "timeout",
  "transient_error",
] as const;

export const BlueprintRetryReasonSchema = z.enum(BLUEPRINT_RETRY_REASONS).openapi("BlueprintRetryReason");
export type BlueprintRetryReason = z.infer<typeof BlueprintRetryReasonSchema>;

export const CHAPTER_REPAIR_REASONS = [
  "verification_quality",
  "expansion_failed",
  "mixed",
] as const;

export const ChapterRepairReasonSchema = z.enum(CHAPTER_REPAIR_REASONS).openapi("ChapterRepairReason");
export type ChapterRepairReason = z.infer<typeof ChapterRepairReasonSchema>;

export const GENERATION_CHAPTER_STATUSES = [
  "pending",
  "reused",
  "expanding",
  "expanded",
  "repairing",
  "ready",
] as const;

export const GenerationChapterStatusSchema = z.enum(GENERATION_CHAPTER_STATUSES).openapi("GenerationChapterStatus");
export type GenerationChapterStatus = z.infer<typeof GenerationChapterStatusSchema>;

export const IntakeGenerationChapterProgressSchema = z.object({
  key: z.string(),
  title: z.string(),
  targetStepCount: z.number().int().min(0),
  stepCount: z.number().int().min(0).nullable(),
  status: GenerationChapterStatusSchema,
}).openapi("IntakeGenerationChapterProgress");

export type IntakeGenerationChapterProgress = z.infer<typeof IntakeGenerationChapterProgressSchema>;

export const IntakeGenerationProgressSchema = z.object({
  draftTitle: z.string().nullable(),
  sourcesFound: z.number().int().min(0),
  totalUrls: z.number().int().min(0).nullable(),
  verifiedUrls: z.number().int().min(0).nullable(),
  keptUrls: z.number().int().min(0).nullable(),
  droppedUrls: z.number().int().min(0).nullable(),
  blueprintRetryReason: BlueprintRetryReasonSchema.nullable(),
  repairingChapterCount: z.number().int().min(0).nullable(),
  repairReason: ChapterRepairReasonSchema.nullable(),
  chapters: z.array(IntakeGenerationChapterProgressSchema),
  updatedAt: z.iso.datetime(),
}).openapi("IntakeGenerationProgress");

export type IntakeGenerationProgress = z.infer<typeof IntakeGenerationProgressSchema>;
