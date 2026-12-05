import { z } from "@hono/zod-openapi";

import { isSafeHttpsUrl } from "@/core/ports/url-reachability.port";

export const AI_OPERATIONS = [
  "intake_chat",
  "draft_path",
  "quiz_generate",
  "chapter_summary",
] as const;

export type AiOperation = (typeof AI_OPERATIONS)[number];

export const DraftResourceSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.string().trim().refine(isSafeHttpsUrl, {
    message: "Resource URL must be a valid https:// URL",
  }),
  kind: z.string().trim().min(1).max(40).default("article"),
  ogImageUrl: z.string().trim().refine(isSafeHttpsUrl, {
    message: "ogImageUrl must be a valid https:// URL",
  }).nullable().default(null),
}).openapi("DraftResource");

export const DraftStepSchema = z.object({
  title: z.string().trim().min(1).max(160),
  studyBriefMarkdown: z.string().trim().min(10).max(4000),
  xp: z.number().int().min(10).max(500),
  completionMode: z.enum(["quiz", "manual"]),
  resources: z.array(DraftResourceSchema).max(8).default([]),
}).openapi("DraftStep");

export const DraftChapterSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(600).default(""),
  steps: z.array(DraftStepSchema).min(1).max(20),
}).openapi("DraftChapter");

export const DraftPathSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(1000),
  chapters: z.array(DraftChapterSchema).min(1).max(12),
}).openapi("DraftPath");

export type DraftResource = z.infer<typeof DraftResourceSchema>;
export type DraftStep = z.infer<typeof DraftStepSchema>;
export type DraftChapter = z.infer<typeof DraftChapterSchema>;
export type DraftPath = z.infer<typeof DraftPathSchema>;

/**
 * Unverified Draft Path returned directly from an AI model prior to
 * UrlReachabilityPort filtering (allows raw URL strings to be inspected & pruned).
 */
export const RawDraftResourceSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.string().trim().min(1).max(2000),
  kind: z.string().trim().min(1).max(40).default("article"),
});

export const RawDraftStepSchema = z.object({
  title: z.string().trim().min(1).max(160),
  studyBriefMarkdown: z.string().trim().min(10).max(4000),
  xp: z.number().int().min(10).max(500),
  completionMode: z.enum(["quiz", "manual"]),
  resources: z.array(RawDraftResourceSchema).max(12).default([]),
});

export const RawDraftChapterSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(600).default(""),
  steps: z.array(RawDraftStepSchema).min(1).max(20),
});

export const RawDraftPathSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(1000),
  chapters: z.array(RawDraftChapterSchema).min(1).max(12),
});

export type RawDraftPath = z.infer<typeof RawDraftPathSchema>;

export interface IntakeConversationMessage {
  role: "user" | "assistant";
  content: string;
}

export interface StreamIntakeReplyInput {
  topic: string;
  messages: readonly IntakeConversationMessage[];
  existingDraft?: DraftPath | null;
  signal?: AbortSignal;
}

export interface GenerateDraftPathInput {
  topic: string;
  messages: readonly IntakeConversationMessage[];
  existingDraft?: DraftPath | null;
  instruction?: string;
  retryFeedback?: string;
  signal?: AbortSignal;
}

export const QUIZ_SELECTION_MODES = ["single", "multi"] as const;
export type QuizSelectionMode = (typeof QUIZ_SELECTION_MODES)[number];

export const GeneratedQuizQuestionSchema = z.object({
  prompt: z.string().trim().min(1).max(1000),
  selectionMode: z.enum(QUIZ_SELECTION_MODES),
  options: z.array(z.string().trim().min(1).max(400)).min(2).max(6),
  correctIndices: z.array(z.number().int().min(0)).min(1),
  explanation: z.string().trim().min(1).max(1500),
}).superRefine((question, ctx) => {
  const unique = new Set(question.correctIndices);
  if (unique.size !== question.correctIndices.length) {
    ctx.addIssue({
      code: "custom",
      path: ["correctIndices"],
      message: "correctIndices must not contain duplicates",
    });
  }
  for (const idx of question.correctIndices) {
    if (idx < 0 || idx >= question.options.length) {
      ctx.addIssue({
        code: "custom",
        path: ["correctIndices"],
        message: `correctIndex ${idx} is out of bounds for ${question.options.length} options`,
      });
    }
  }
  if (question.selectionMode === "single" && question.correctIndices.length !== 1) {
    ctx.addIssue({
      code: "custom",
      path: ["correctIndices"],
      message: "single-select questions must have exactly one correct index",
    });
  }
});

export const GeneratedQuizQuestionsSchema = z
  .array(GeneratedQuizQuestionSchema)
  .min(4)
  .max(5);

export type GeneratedQuizQuestion = z.infer<typeof GeneratedQuizQuestionSchema>;

export interface GenerateQuizInput {
  pathTitle: string;
  chapterTitle: string;
  stepTitle: string;
  studyBriefMarkdown: string;
  version: number;
  signal?: AbortSignal;
}

export interface StreamChapterSummaryInput {
  pathTitle: string;
  chapterTitle: string;
  chapterDescription: string;
  steps: ReadonlyArray<{
    title: string;
    studyBriefMarkdown: string;
    noteMarkdown?: string | null;
  }>;
  signal?: AbortSignal;
}

export interface AiPort {
  streamIntakeReply: (input: StreamIntakeReplyInput) => AsyncIterable<string>;
  generateDraftPath: (input: GenerateDraftPathInput) => Promise<RawDraftPath>;
  generateQuiz: (input: GenerateQuizInput) => Promise<GeneratedQuizQuestion[]>;
  streamChapterSummary: (input: StreamChapterSummaryInput) => AsyncIterable<string>;
}
