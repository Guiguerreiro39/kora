import { z } from "@hono/zod-openapi";

import {
  BlueprintRetryReasonSchema,
  ChapterRepairReasonSchema,
  GenerationChapterStatusSchema,
  IntakeGenerationChapterProgressSchema,
  IntakeGenerationProgressSchema,
} from "@/core/intake-generation-progress";
import { AI_OPERATIONS, DraftPathSchema, IntakeBriefSchema, StructurePreferenceSchema } from "@/core/ports/ai.port";

export {
  BlueprintRetryReasonSchema,
  ChapterRepairReasonSchema,
  GenerationChapterStatusSchema,
  IntakeGenerationChapterProgressSchema,
  IntakeGenerationProgressSchema,
};

export const IntakeStatusSchema = z.enum(["in_progress", "completed", "discarded"]).openapi("IntakeStatus");
export const IntakeGenerationStatusSchema = z.enum(["idle", "generating", "failed"]).openapi("IntakeGenerationStatus");
export const IntakeGenerationStageSchema = z.enum([
  "planning_blueprint",
  "expanding_chapters",
  "verifying_resources",
  "repairing_chapters",
]).openapi("IntakeGenerationStage");
export const IntakeMessageRoleSchema = z.enum(["user", "assistant"]).openapi("IntakeMessageRole");
export const AiOperationSchema = z.enum(AI_OPERATIONS).openapi("AiOperation");

export const IntakeIdParamsSchema = z.object({
  intakeId: z.string().min(1).openapi({
    param: { name: "intakeId", in: "path" },
    example: "6f8a1e30-2c7d-4e5b-9f1a-3b4c5d6e7f80",
  }),
});

export const IntakeMessageViewSchema = z.object({
  id: z.string(),
  role: IntakeMessageRoleSchema,
  content: z.string(),
  orderIndex: z.number().int(),
  createdAt: z.iso.datetime(),
}).openapi("IntakeMessageView");

export const ListIntakesQuerySchema = z.object({
  status: z.enum(["in_progress", "completed", "discarded", "all"]).optional(),
});

export const IntakeSummaryViewSchema = z.object({
  id: z.string(),
  topic: z.string(),
  status: IntakeStatusSchema,
  messageCount: z.number().int(),
  hasDraftPath: z.boolean(),
  draftPathTitle: z.string().nullable(),
  generationStatus: IntakeGenerationStatusSchema,
  generationStage: IntakeGenerationStageSchema.nullable(),
  generationChaptersCompleted: z.number().int().nullable(),
  generationChaptersTotal: z.number().int().nullable(),
  generationAttempts: z.number().int(),
  generationError: z.string().nullable(),
  generationStartedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).openapi("IntakeSummaryView");

export const IntakeListViewSchema = z.object({
  intakes: z.array(IntakeSummaryViewSchema),
}).openapi("IntakeListView");

export const IntakeViewSchema = z.object({
  id: z.string(),
  topic: z.string(),
  status: IntakeStatusSchema,
  brief: IntakeBriefSchema.nullable(),
  draftPath: DraftPathSchema.nullable(),
  generationStatus: IntakeGenerationStatusSchema,
  generationStage: IntakeGenerationStageSchema.nullable(),
  generationChaptersCompleted: z.number().int().nullable(),
  generationChaptersTotal: z.number().int().nullable(),
  generationProgress: IntakeGenerationProgressSchema.nullable(),
  generationAttempts: z.number().int(),
  generationError: z.string().nullable(),
  generationStartedAt: z.iso.datetime().nullable(),
  messages: z.array(IntakeMessageViewSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).openapi("IntakeView");

export const CreateIntakeBodySchema = z.object({
  topic: z.string().trim().min(1, "Topic is required").max(300),
  experience: z.string().trim().max(100).optional(),
  pace: z.string().trim().max(100).optional(),
  focus: z.string().trim().max(100).optional(),
}).openapi("CreateIntakeBody");

export const PostIntakeMessageBodySchema = z.object({
  content: z.string().trim().min(1, "Message cannot be empty").max(4000),
}).openapi("PostIntakeMessageBody");

export const GenerateDraftPathBodySchema = z.object({
  instruction: z.string().trim().max(1000).optional(),
  structurePreference: StructurePreferenceSchema.optional(),
}).openapi("GenerateDraftPathBody");

export const UrlVerificationSummarySchema = z.object({
  checked: z.number().int(),
  kept: z.number().int(),
  dropped: z.number().int(),
}).openapi("UrlVerificationSummary");

export const GenerateDraftPathResponseSchema = z.object({
  intake: IntakeViewSchema,
  draftPath: DraftPathSchema,
  verificationSummary: UrlVerificationSummarySchema,
}).openapi("GenerateDraftPathResponse");

export const StartPathResponseSchema = z.object({
  pathId: z.string(),
  intakeId: z.string(),
  title: z.string(),
  description: z.string(),
}).openapi("StartPathResponse");

export const AiOperationQuotaStatusSchema = z.object({
  operation: AiOperationSchema,
  label: z.string(),
  used: z.number().int(),
  limit: z.number().int(),
  remaining: z.number().int(),
  resetAt: z.iso.datetime().nullable(),
}).openapi("AiOperationQuotaStatus");

export const AiQuotaOverviewSchema = z.object({
  windowMinutes: z.number().int(),
  quotas: z.array(AiOperationQuotaStatusSchema),
}).openapi("AiQuotaOverview");
