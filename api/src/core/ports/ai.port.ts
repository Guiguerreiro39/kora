import { z } from "@hono/zod-openapi";

import {
  allocateUniqueChapterKey,
  DRAFT_CHAPTER_KEY_REGEX,
  validateDraftPathTopology,
} from "@/core/path-graph";
import { isSafeHttpsUrl } from "@/core/ports/url-reachability.port";

export const AI_OPERATIONS = [
  "intake_chat",
  "draft_path",
  "quiz_generate",
  "chapter_summary",
  "study_guide",
  "step_tutor",
] as const;

export type AiOperation = (typeof AI_OPERATIONS)[number];

export const STRUCTURE_PREFERENCES = ["linear", "branching"] as const;
export type StructurePreference = (typeof STRUCTURE_PREFERENCES)[number];
export const StructurePreferenceSchema = z.enum(STRUCTURE_PREFERENCES).openapi("StructurePreference");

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
  key: z.string().trim().regex(DRAFT_CHAPTER_KEY_REGEX, {
    message: "Chapter key must be lowercase kebab-case",
  }),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(600).default(""),
  prerequisiteKeys: z.array(
    z.string().trim().regex(DRAFT_CHAPTER_KEY_REGEX, {
      message: "Prerequisite key must be lowercase kebab-case",
    }),
  ).max(20).default([]),
  steps: z.array(DraftStepSchema).min(1).max(30),
}).openapi("DraftChapter");

export const DraftPathSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(1000),
  chapters: z.array(DraftChapterSchema).min(1).max(20),
}).openapi("DraftPath");

export type DraftResource = z.infer<typeof DraftResourceSchema>;
export type DraftStep = z.infer<typeof DraftStepSchema>;
export type DraftChapter = z.infer<typeof DraftChapterSchema>;
export type DraftPath = z.infer<typeof DraftPathSchema>;

export const DRAFT_CHAPTER_BLUEPRINT_ACTIONS = ["unchanged", "revised", "added"] as const;
export type DraftChapterBlueprintAction = (typeof DRAFT_CHAPTER_BLUEPRINT_ACTIONS)[number];

export const DraftChapterBlueprintSchema = z.object({
  key: z.string().trim().regex(DRAFT_CHAPTER_KEY_REGEX, {
    message: "Chapter key must be lowercase kebab-case",
  }),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(600).default(""),
  prerequisiteKeys: z.array(
    z.string().trim().min(1),
  ).max(20).default([]),
  targetStepCount: z.number().int().min(1).max(30),
  subtopics: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  action: z.enum(DRAFT_CHAPTER_BLUEPRINT_ACTIONS).optional(),
});

export const DraftPathBlueprintSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(1000),
  chapters: z.array(DraftChapterBlueprintSchema).min(1).max(20),
});

export type DraftChapterBlueprint = z.infer<typeof DraftChapterBlueprintSchema>;
export type DraftPathBlueprint = z.infer<typeof DraftPathBlueprintSchema>;

/**
 * Unverified Draft Path returned directly from an AI model prior to
 * UrlReachabilityPort filtering and DAG topology validation.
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
  key: z.string().trim().regex(DRAFT_CHAPTER_KEY_REGEX, {
    message: "Chapter key must be lowercase kebab-case",
  }).describe("Unique kebab-case identifier for this Chapter within the Draft Path (preserve existing keys when revising)."),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(600).default(""),
  prerequisiteKeys: z.array(
    z.string().trim().min(1),
  ).max(20).default([]).describe("Unique kebab-case keys of Prerequisite Chapters that must complete before this Chapter unlocks ([] for root Chapters)."),
  steps: z.array(RawDraftStepSchema).min(1).max(30),
});

export const RawDraftPathSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(1000),
  chapters: z.array(RawDraftChapterSchema).min(1).max(20),
});

export type RawDraftChapter = z.infer<typeof RawDraftChapterSchema>;
export type RawDraftPath = z.infer<typeof RawDraftPathSchema>;

/**
 * Parses a stored `draftPathJson` payload while preserving backward compatibility
 * for pre-Spec-3 linear drafts whose Chapters omit `key` and/or `prerequisiteKeys`.
 * An explicit `prerequisiteKeys: []` always denotes a root Chapter.
 */
export function parseStoredDraftPath(raw: unknown): DraftPath | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const record = raw as { title?: unknown; description?: unknown; chapters?: unknown };
  if (!Array.isArray(record.chapters)) {
    return null;
  }

  const needsBackfill = record.chapters.some((chapter) => {
    if (!chapter || typeof chapter !== "object") {
      return true;
    }
    const ch = chapter as { key?: unknown; prerequisiteKeys?: unknown };
    return (
      typeof ch.key !== "string"
      || !DRAFT_CHAPTER_KEY_REGEX.test(ch.key.trim())
      || !Array.isArray(ch.prerequisiteKeys)
    );
  });

  let normalizedCandidate: unknown = raw;
  if (needsBackfill) {
    const usedKeys = new Set<string>();
    const assignedKeys: string[] = record.chapters.map((chapter, index) => {
      if (!chapter || typeof chapter !== "object") {
        return allocateUniqueChapterKey("", usedKeys, index + 1);
      }
      const ch = chapter as { key?: unknown; title?: unknown };
      const rawKey = typeof ch.key === "string" ? ch.key.trim() : "";
      if (rawKey && DRAFT_CHAPTER_KEY_REGEX.test(rawKey) && !usedKeys.has(rawKey)) {
        usedKeys.add(rawKey);
        return rawKey;
      }
      const title = typeof ch.title === "string" ? ch.title : "";
      return allocateUniqueChapterKey(title, usedKeys, index + 1);
    });

    normalizedCandidate = {
      ...record,
      chapters: record.chapters.map((chapter, index) => {
        if (!chapter || typeof chapter !== "object") {
          return chapter;
        }
        const ch = chapter as Record<string, unknown>;
        const key = assignedKeys[index]!;
        const prerequisiteKeys = Array.isArray(ch.prerequisiteKeys)
          ? ch.prerequisiteKeys
          : index === 0
            ? []
            : [assignedKeys[index - 1]!];
        return {
          ...ch,
          key,
          prerequisiteKeys,
        };
      }),
    };
  }

  const parsed = DraftPathSchema.safeParse(normalizedCandidate);
  if (!parsed.success) {
    return null;
  }

  const topology = validateDraftPathTopology(parsed.data.chapters);
  if (!topology.ok) {
    return null;
  }

  return parsed.data;
}

export const IntakeBriefSchema = z.object({
  experience: z.string().trim().min(1).max(100).nullable().default(null),
  pace: z.string().trim().min(1).max(100).nullable().default(null),
  focus: z.string().trim().min(1).max(100).nullable().default(null),
  goal: z.string().trim().min(1).max(400).nullable().default(null),
  currentBaseline: z.string().trim().min(1).max(400).nullable().default(null),
  horizon: z.string().trim().min(1).max(200).nullable().default(null),
  depth: z.string().trim().min(1).max(200).nullable().default(null),
  inScope: z.array(z.string().trim().min(1).max(200)).max(25).default([]),
  outOfScope: z.array(z.string().trim().min(1).max(200)).max(25).default([]),
  constraints: z.array(z.string().trim().min(1).max(200)).max(12).default([]),
  preferredFormats: z.array(z.string().trim().min(1).max(100)).max(12).default([]),
  structurePreference: StructurePreferenceSchema.nullable().default(null),
  readyToGenerate: z.boolean().default(false),
}).openapi("IntakeBrief");

export type IntakeBrief = z.infer<typeof IntakeBriefSchema>;

// Flat patch schema for Gemini tool calling (no .superRefine() so AI SDK v7 JSON Schema conversion succeeds).
export const IntakeBriefPatchSchema = z.object({
  experience: z.string().trim().min(1).max(100).nullable().optional().describe("Single concise string for experience level (e.g. Beginner, Intermediate, Advanced)."),
  pace: z.string().trim().min(1).max(100).nullable().optional().describe("Single concise string for weekly time commitment (e.g. 5-8h)."),
  focus: z.string().trim().min(1).max(100).nullable().optional().describe("Single concise string for learning focus (e.g. Hands-on, Conceptual, Balanced)."),
  goal: z.string().trim().min(1).max(400).nullable().optional().describe("Single concise string summarizing the Learner's end goal (must be a string, not an array)."),
  currentBaseline: z.string().trim().min(1).max(400).nullable().optional().describe("Single concise string summarizing what the Learner already knows and specific gaps/weak spots (must be a string, not an array)."),
  horizon: z.string().trim().min(1).max(200).nullable().optional().describe("Single concise string for the Learner's target timeline or horizon (e.g. '6 weeks', '3 months', 'by Q3')."),
  depth: z.string().trim().min(1).max(200).nullable().optional().describe("Single concise string for target mastery depth (e.g. 'foundational overview', 'working fluency', 'production-ready mastery')."),
  inScope: z.array(z.string().trim().min(1).max(200)).max(25).optional().describe("Array of specific sub-domains/topics/skills explicitly in scope (up to 25)."),
  outOfScope: z.array(z.string().trim().min(1).max(200)).max(25).optional().describe("Array of topics/skills explicitly out of scope (up to 25)."),
  constraints: z.array(z.string().trim().min(1).max(200)).max(12).optional().describe("Array of practical constraints (e.g. time, tooling, format restrictions)."),
  preferredFormats: z.array(z.string().trim().min(1).max(100)).max(12).optional().describe("Array of preferred Resource formats (e.g. docs, labs, articles, videos, books)."),
  structurePreference: StructurePreferenceSchema.nullable().optional().describe("Optional Path structure preference ('linear' or 'branching'), set only if the Learner explicitly expresses one."),
  readyToGenerate: z.boolean().optional().describe("Boolean indicating whether goal, granular currentBaseline, horizon, depth, and concrete inScope are settled enough to generate a Draft Path (or the Learner asked to skip ahead)."),
});

export type IntakeBriefPatch = z.infer<typeof IntakeBriefPatchSchema>;

function normalizeOptionalBriefScalar(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeBriefList(items: readonly string[] | undefined, maxItemLen: number, maxItems = 12): string[] {
  if (!items || items.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim().slice(0, maxItemLen);
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(trimmed);
    if (result.length >= maxItems) {
      break;
    }
  }
  return result;
}

export function createSeededIntakeBrief(seed?: {
  experience?: string | null;
  pace?: string | null;
  focus?: string | null;
  structurePreference?: StructurePreference | null;
}): IntakeBrief {
  return IntakeBriefSchema.parse({
    experience: normalizeOptionalBriefScalar(seed?.experience),
    pace: normalizeOptionalBriefScalar(seed?.pace),
    focus: normalizeOptionalBriefScalar(seed?.focus),
    structurePreference: seed?.structurePreference ?? null,
  });
}

export function mergeIntakeBrief(current: IntakeBrief | null | undefined, patch: IntakeBriefPatch): IntakeBrief {
  const base = current ?? createSeededIntakeBrief();
  const resolveScalar = (
    patchValue: string | null | undefined,
    existingValue: string | null,
  ): string | null => {
    if (patchValue === undefined) {
      return existingValue;
    }
    return normalizeOptionalBriefScalar(patchValue);
  };

  return IntakeBriefSchema.parse({
    experience: resolveScalar(patch.experience, base.experience),
    pace: resolveScalar(patch.pace, base.pace),
    focus: resolveScalar(patch.focus, base.focus),
    goal: resolveScalar(patch.goal, base.goal),
    currentBaseline: resolveScalar(patch.currentBaseline, base.currentBaseline),
    horizon: resolveScalar(patch.horizon, base.horizon),
    depth: resolveScalar(patch.depth, base.depth),
    inScope: patch.inScope !== undefined ? normalizeBriefList(patch.inScope, 200, 25) : base.inScope,
    outOfScope: patch.outOfScope !== undefined ? normalizeBriefList(patch.outOfScope, 200, 25) : base.outOfScope,
    constraints: patch.constraints !== undefined ? normalizeBriefList(patch.constraints, 200, 12) : base.constraints,
    preferredFormats: patch.preferredFormats !== undefined
      ? normalizeBriefList(patch.preferredFormats, 100, 12)
      : base.preferredFormats,
    structurePreference: patch.structurePreference !== undefined
      ? patch.structurePreference
      : base.structurePreference,
    readyToGenerate: patch.readyToGenerate !== undefined ? patch.readyToGenerate : base.readyToGenerate,
  });
}

export interface IntakeConversationMessage {
  role: "user" | "assistant";
  content: string;
}

export type IntakeStreamPhase = "opener" | "scoping" | "review";

export type TriggerGenerationToolResult
  = | { ok: true; generationStatus: "generating" }
    | { ok: false; code: string; message: string };

export type IntakeStreamEvent
  = | { type: "chunk"; delta: string }
    | { type: "brief"; brief: IntakeBrief };

export interface StreamIntakeReplyInput {
  phase: IntakeStreamPhase;
  topic: string;
  brief?: IntakeBrief | null;
  messages: readonly IntakeConversationMessage[];
  existingDraft?: DraftPath | null;
  onUpdateBrief?: (patch: IntakeBriefPatch) => Promise<IntakeBrief>;
  onTriggerDraftGeneration?: (args?: { reason?: string }) => Promise<TriggerGenerationToolResult>;
  onRequestDraftRevision?: (args: { instruction: string }) => Promise<TriggerGenerationToolResult>;
  signal?: AbortSignal;
}

export interface RetrievedResourceSource {
  title: string;
  url: string;
}

export interface ResourceDossier {
  summaryText: string;
  sources: RetrievedResourceSource[];
}

export interface RetrieveDraftResourcesInput {
  topic: string;
  brief?: IntakeBrief | null;
  messages: readonly IntakeConversationMessage[];
  existingDraft?: DraftPath | null;
  instruction?: string;
  retryFeedback?: string;
  signal?: AbortSignal;
}

export interface GenerateDraftPathInput {
  topic: string;
  brief?: IntakeBrief | null;
  messages: readonly IntakeConversationMessage[];
  existingDraft?: DraftPath | null;
  instruction?: string;
  resourceDossier?: ResourceDossier;
  retryFeedback?: string;
  signal?: AbortSignal;
}

export interface PlanDraftPathBlueprintInput {
  topic: string;
  brief?: IntakeBrief | null;
  messages: readonly IntakeConversationMessage[];
  existingDraft?: DraftPath | null;
  instruction?: string;
  retryFeedback?: string;
  signal?: AbortSignal;
}

export interface RetrieveChapterResourcesInput {
  topic: string;
  brief?: IntakeBrief | null;
  blueprint: DraftPathBlueprint;
  chapter: DraftChapterBlueprint;
  existingChapter?: DraftChapter | null;
  instruction?: string;
  retryFeedback?: string;
  signal?: AbortSignal;
}

export interface GenerateDraftChapterInput {
  topic: string;
  brief?: IntakeBrief | null;
  messages: readonly IntakeConversationMessage[];
  blueprint: DraftPathBlueprint;
  chapter: DraftChapterBlueprint;
  existingChapter?: DraftChapter | null;
  instruction?: string;
  resourceDossier?: ResourceDossier;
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
  .min(6)
  .max(8);

/**
 * Persisted Quiz rows created before Spec #139 may hold 4–5 questions while still
 * preserving all per-question invariants. Keep AI generation strict (6–8) above.
 */
export const StoredQuizQuestionsSchema = z
  .array(GeneratedQuizQuestionSchema)
  .min(1)
  .max(8);

export type GeneratedQuizQuestion = z.infer<typeof GeneratedQuizQuestionSchema>;

export interface GenerateQuizInput {
  pathTitle: string;
  chapterTitle: string;
  stepTitle: string;
  studyBriefMarkdown: string;
  studyGuideMarkdown?: string | null;
  intakeBrief?: IntakeBrief | null;
  stepXp?: number;
  version: number;
  signal?: AbortSignal;
}

export interface StreamChapterSummaryInput {
  pathTitle: string;
  chapterTitle: string;
  chapterDescription: string;
  intakeBrief?: IntakeBrief | null;
  steps: ReadonlyArray<{
    title: string;
    studyBriefMarkdown: string;
    studyGuideMarkdown?: string | null;
    noteMarkdown?: string | null;
  }>;
  signal?: AbortSignal;
}

export interface StepResourceContext {
  title: string;
  url: string;
  kind: string;
}

export interface StreamStudyGuideInput {
  pathTitle: string;
  pathDescription: string;
  intakeBrief?: IntakeBrief | null;
  chapterTitle: string;
  chapterDescription: string;
  stepTitle: string;
  stepXp?: number;
  studyBriefMarkdown: string;
  completionMode: "quiz" | "manual";
  resources: readonly StepResourceContext[];
  signal?: AbortSignal;
}

export interface TutorConversationMessage {
  role: "user" | "assistant";
  content: string;
}

export interface StepTutorQuizStatus {
  attemptCount: number;
  passed: boolean;
  bestScorePercent: number | null;
}

export interface StreamStepTutorReplyInput {
  pathTitle: string;
  pathDescription: string;
  intakeBrief?: IntakeBrief | null;
  chapterTitle: string;
  chapterDescription: string;
  completedChapterStepTitles: readonly string[];
  stepTitle: string;
  studyBriefMarkdown: string;
  studyGuideMarkdown?: string | null;
  completionMode: "quiz" | "manual";
  resources: readonly StepResourceContext[];
  noteMarkdown?: string | null;
  quizStatus: StepTutorQuizStatus;
  messages: readonly TutorConversationMessage[];
  signal?: AbortSignal;
}

export interface AiPort {
  streamIntakeReply: (input: StreamIntakeReplyInput) => AsyncIterable<IntakeStreamEvent>;
  planDraftPathBlueprint: (input: PlanDraftPathBlueprintInput) => Promise<DraftPathBlueprint>;
  retrieveChapterResources: (input: RetrieveChapterResourcesInput) => Promise<ResourceDossier>;
  generateDraftChapter: (input: GenerateDraftChapterInput) => Promise<RawDraftChapter>;
  retrieveDraftResources: (input: RetrieveDraftResourcesInput) => Promise<ResourceDossier>;
  generateDraftPath: (input: GenerateDraftPathInput) => Promise<RawDraftPath>;
  generateQuiz: (input: GenerateQuizInput) => Promise<GeneratedQuizQuestion[]>;
  streamChapterSummary: (input: StreamChapterSummaryInput) => AsyncIterable<string>;
  streamStudyGuide: (input: StreamStudyGuideInput) => AsyncIterable<string>;
  streamStepTutorReply: (input: StreamStepTutorReplyInput) => AsyncIterable<string>;
}
