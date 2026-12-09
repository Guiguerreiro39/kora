import { z } from "@hono/zod-openapi";

export const StepLearningParamsSchema = z.object({
  pathId: z.string().min(1).openapi({
    param: { name: "pathId", in: "path" },
  }),
  stepId: z.string().min(1).openapi({
    param: { name: "stepId", in: "path" },
  }),
});

export const StudyGuideResultSchema = z.object({
  stepId: z.string(),
  studyGuideMarkdown: z.string(),
  studyGuideGeneratedAt: z.iso.datetime(),
}).openapi("StudyGuideResult");

export const StepTutorMessageRoleSchema = z.enum(["user", "assistant"]).openapi("StepTutorMessageRole");

export const StepTutorMessageViewSchema = z.object({
  id: z.string(),
  role: StepTutorMessageRoleSchema,
  content: z.string(),
  orderIndex: z.number().int(),
  createdAt: z.iso.datetime(),
}).openapi("StepTutorMessageView");

export const StepTutorThreadViewSchema = z.object({
  stepId: z.string(),
  messages: z.array(StepTutorMessageViewSchema),
}).openapi("StepTutorThreadView");

export const PostStepTutorMessageBodySchema = z.object({
  content: z.string().trim().min(1, "Message cannot be empty").max(4000),
}).openapi("PostStepTutorMessageBody");

export const ResetStepTutorResultSchema = z.object({
  stepId: z.string(),
  deletedCount: z.number().int(),
}).openapi("ResetStepTutorResult");

export type StudyGuideResultDto = z.infer<typeof StudyGuideResultSchema>;
export type StepTutorMessageViewDto = z.infer<typeof StepTutorMessageViewSchema>;
export type StepTutorThreadViewDto = z.infer<typeof StepTutorThreadViewSchema>;
export type PostStepTutorMessageBodyDto = z.infer<typeof PostStepTutorMessageBodySchema>;
export type ResetStepTutorResultDto = z.infer<typeof ResetStepTutorResultSchema>;
