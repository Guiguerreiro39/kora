import { z } from "@hono/zod-openapi";

import { QUIZ_SELECTION_MODES } from "@/core/ports/ai.port";
import { CompletionResultSchema } from "@/modules/paths/paths.schema";

export const QuizSelectionModeSchema = z.enum(QUIZ_SELECTION_MODES).openapi("QuizSelectionMode");

export const QuizQuestionViewSchema = z.object({
  prompt: z.string(),
  selectionMode: QuizSelectionModeSchema,
  options: z.array(z.string()),
}).openapi("QuizQuestionView");

export const QuizAttemptSummarySchema = z.object({
  id: z.string(),
  scorePercent: z.number().int(),
  passed: z.boolean(),
  createdAt: z.iso.datetime(),
}).openapi("QuizAttemptSummary");

export const QuizViewSchema = z.object({
  id: z.string(),
  stepId: z.string(),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  questions: z.array(QuizQuestionViewSchema),
  latestAttempt: z.union([QuizAttemptSummarySchema, z.null()]),
}).openapi("QuizView");

export const QuizStepParamsSchema = z.object({
  pathId: z.string().min(1),
  stepId: z.string().min(1),
});

export const RequestQuizBodySchema = z.object({
  fresh: z.boolean().optional(),
}).openapi("RequestQuizBody");

export const SubmitQuizAttemptBodySchema = z.object({
  quizId: z.string().min(1),
  answers: z.array(z.array(z.number().int().min(0)).max(6)).min(1).max(8),
}).openapi("SubmitQuizAttemptBody");

export const QuizQuestionResultSchema = z.object({
  questionIndex: z.number().int(),
  selectedIndices: z.array(z.number().int()),
  correctIndices: z.array(z.number().int()),
  isCorrect: z.boolean(),
  explanation: z.string(),
}).openapi("QuizQuestionResult");

export const QuizAttemptResultSchema = z.object({
  attemptId: z.string(),
  quizId: z.string(),
  version: z.number().int(),
  scorePercent: z.number().int(),
  correctCount: z.number().int(),
  totalQuestions: z.number().int(),
  passed: z.boolean(),
  practice: z.boolean(),
  results: z.array(QuizQuestionResultSchema),
  completion: z.union([CompletionResultSchema, z.null()]),
}).openapi("QuizAttemptResult");

export type QuizViewDto = z.infer<typeof QuizViewSchema>;
export type QuizAttemptResultDto = z.infer<typeof QuizAttemptResultSchema>;
