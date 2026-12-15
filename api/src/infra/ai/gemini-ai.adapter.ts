import type { TextStreamPart, ToolSet } from "ai";

import type {
  AiPort,
  GeneratedQuizQuestion,
  GenerateDraftPathInput,
  GenerateQuizInput,
  IntakeBrief,
  IntakeStreamEvent,
  RawDraftPath,
  ResourceDossier,
  RetrieveDraftResourcesInput,
  RetrievedResourceSource,
  StreamChapterSummaryInput,
  StreamIntakeReplyInput,
  StreamStepTutorReplyInput,
  StreamStudyGuideInput,
} from "@/core/ports/ai.port";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import {
  generateText,
  InvalidToolInputError,
  isStepCount,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  NoSuchToolError,
  Output,
  streamText,
  tool,
} from "ai";
import { z } from "zod";

import { ServiceUnavailableError } from "@/core/errors";
import {
  createSeededIntakeBrief,
  GeneratedQuizQuestionsSchema,
  IntakeBriefPatchSchema,
  mergeIntakeBrief,
  QUIZ_SELECTION_MODES,
  RawDraftPathSchema,
} from "@/core/ports/ai.port";
import { isSafeHttpsUrl } from "@/core/ports/url-reachability.port";
import { buildChapterSummaryPrompt } from "@/infra/ai/prompts/chapter-summary.prompts";
import {
  buildDraftPathSearchPrompt,
  buildDraftPathSynthesisPrompt,
} from "@/infra/ai/prompts/draft-path.prompts";
import {
  buildIntakeOpenerPrompt,
  buildIntakeReviewPrompt,
  buildIntakeScopingPrompt,
} from "@/infra/ai/prompts/intake.prompts";
import { buildQuizPrompt } from "@/infra/ai/prompts/quiz.prompts";
import { buildStudyGuidePrompt } from "@/infra/ai/prompts/study-guide.prompts";
import { buildStepTutorPrompt } from "@/infra/ai/prompts/tutor.prompts";

export interface GeminiAiAdapterConfig {
  apiKey?: string;
  fastModel: string;
  strongModel: string;
}

const TriggerDraftGenerationInputSchema = z.object({
  reason: z.string().trim().min(1).max(300).optional(),
});

const RequestDraftRevisionInputSchema = z.object({
  instruction: z.string().trim().min(1).max(1000),
});

// Lightweight structural schema without nested length/integer bounds so Gemini's
// constrained-decoding FSM compiles cleanly; strict domain bounds are enforced
// immediately afterward via RawDraftPathSchema.parse(result.output).
const GeminiDraftResourceOutputSchema = z.object({
  title: z.string(),
  url: z.string(),
  kind: z.enum(["docs", "article", "lab", "video", "book", "course"]),
});

const GeminiDraftStepOutputSchema = z.object({
  title: z.string(),
  studyBriefMarkdown: z.string(),
  xp: z.number().int(),
  completionMode: z.enum(["quiz", "manual"]),
  resources: z.array(GeminiDraftResourceOutputSchema),
});

const GeminiDraftChapterOutputSchema = z.object({
  key: z.string(),
  title: z.string(),
  description: z.string(),
  prerequisiteKeys: z.array(z.string()),
  steps: z.array(GeminiDraftStepOutputSchema),
});

const GeminiDraftPathOutputSchema = z.object({
  title: z.string(),
  description: z.string(),
  chapters: z.array(GeminiDraftChapterOutputSchema),
});

// Lightweight structural schema without nested length/count bounds so Gemini's
// constrained-decoding FSM compiles cleanly; strict domain bounds and index invariants
// are enforced immediately afterward via GeneratedQuizQuestionsSchema.parse().
const RawGeneratedQuizQuestionSchema = z.object({
  prompt: z.string(),
  selectionMode: z.enum(QUIZ_SELECTION_MODES),
  options: z.array(z.string()),
  correctIndices: z.array(z.number().int()),
  explanation: z.string(),
});

const RawGeneratedQuizResponseSchema = z.object({
  questions: z.array(RawGeneratedQuizQuestionSchema),
});

function extractGroundingSources(
  sources: ReadonlyArray<{ sourceType: string; url?: string; title?: string }>,
  providerMetadata: Record<string, unknown> | undefined,
): RetrievedResourceSource[] {
  const seen = new Set<string>();
  const collected: RetrievedResourceSource[] = [];

  const addCandidate = (rawUrl: unknown, rawTitle: unknown) => {
    if (typeof rawUrl !== "string") {
      return;
    }
    const url = rawUrl.trim();
    if (!url || !isSafeHttpsUrl(url) || seen.has(url)) {
      return;
    }
    seen.add(url);
    const title = typeof rawTitle === "string" && rawTitle.trim().length > 0
      ? rawTitle.trim()
      : url;
    collected.push({ title, url });
  };

  for (const source of sources) {
    if (source.sourceType === "url") {
      addCandidate(source.url, source.title);
    }
  }

  const googleMeta = providerMetadata?.google;
  if (googleMeta && typeof googleMeta === "object") {
    const groundingMeta = (googleMeta as { groundingMetadata?: unknown }).groundingMetadata;
    if (groundingMeta && typeof groundingMeta === "object") {
      const chunks = (groundingMeta as { groundingChunks?: unknown }).groundingChunks;
      if (Array.isArray(chunks)) {
        for (const chunk of chunks) {
          if (chunk && typeof chunk === "object") {
            const web = (chunk as { web?: unknown }).web;
            if (web && typeof web === "object") {
              addCandidate(
                (web as { uri?: unknown }).uri,
                (web as { title?: unknown }).title,
              );
            }
          }
        }
      }
    }
  }

  return collected;
}

async function* yieldTextDeltas(stream: AsyncIterable<TextStreamPart<ToolSet>>): AsyncIterable<string> {
  for await (const part of stream) {
    if (part.type === "text-delta" && part.text.length > 0) {
      yield part.text;
    }
    else if (part.type === "error" || part.type === "tool-error") {
      throw part.error instanceof Error ? part.error : new Error(String(part.error));
    }
  }
}

export function createGeminiAiAdapter(config: GeminiAiAdapterConfig): AiPort {
  function requireGoogleProvider() {
    if (!config.apiKey) {
      throw new ServiceUnavailableError(
        "AI generation is not configured on this server (missing GOOGLE_GENERATIVE_AI_API_KEY).",
        { code: "AI_NOT_CONFIGURED" },
      );
    }
    return createGoogleGenerativeAI({ apiKey: config.apiKey });
  }

  async function retrieveDraftResources(input: RetrieveDraftResourcesInput): Promise<ResourceDossier> {
    const google = requireGoogleProvider();
    const prompt = buildDraftPathSearchPrompt(input);

    const result = await generateText({
      model: google(config.fastModel),
      instructions: prompt.instructions,
      prompt: prompt.prompt,
      tools: {
        google_search: google.tools.googleSearch({}),
      },
      abortSignal: input.signal,
    });

    const sources = extractGroundingSources(result.sources, result.providerMetadata);
    return {
      summaryText: result.text,
      sources,
    };
  }

  return {
    async* streamIntakeReply(input: StreamIntakeReplyInput): AsyncIterable<IntakeStreamEvent> {
      const google = requireGoogleProvider();
      const prompt = input.phase === "opener"
        ? buildIntakeOpenerPrompt({ topic: input.topic, brief: input.brief })
        : input.phase === "scoping"
          ? buildIntakeScopingPrompt({
              topic: input.topic,
              brief: input.brief,
              messages: input.messages,
            })
          : buildIntakeReviewPrompt({
              topic: input.topic,
              brief: input.brief,
              messages: input.messages,
              existingDraft: input.existingDraft,
            });

      let currentBrief: IntakeBrief = input.brief ?? createSeededIntakeBrief();
      const pendingBriefs: IntakeBrief[] = [];

      const updateIntakeBriefTool = tool({
        description: "Update fields on the Learner's live Intake Brief as new information is learned or clarified.",
        inputSchema: IntakeBriefPatchSchema,
        execute: async (patch) => {
          currentBrief = input.onUpdateBrief
            ? await input.onUpdateBrief(patch)
            : mergeIntakeBrief(currentBrief, patch);
          pendingBriefs.push(currentBrief);
          return { brief: currentBrief };
        },
      });

      const tools: ToolSet = {
        update_intake_brief: updateIntakeBriefTool,
      };

      if (input.phase === "scoping") {
        tools.trigger_draft_generation = tool({
          description:
            "Start asynchronous Draft Path generation ONLY after the Learner explicitly confirms readiness or asks to skip ahead in chat.",
          inputSchema: TriggerDraftGenerationInputSchema,
          execute: async (args) => {
            if (!input.onTriggerDraftGeneration) {
              return {
                ok: false,
                code: "GENERATION_UNAVAILABLE",
                message: "Draft Path generation cannot be triggered from this turn.",
              };
            }
            return input.onTriggerDraftGeneration(args);
          },
        });
      }
      else if (input.phase === "review") {
        tools.request_draft_revision = tool({
          description:
            "Start asynchronous Draft Path revision ONLY when the Learner explicitly asks to change, add, drop, reorder, shorten, or refocus Chapters, Steps, or Resources. NEVER call for curiosity questions.",
          inputSchema: RequestDraftRevisionInputSchema,
          execute: async (args) => {
            if (!input.onRequestDraftRevision) {
              return {
                ok: false,
                code: "REVISION_UNAVAILABLE",
                message: "Draft Path revision cannot be triggered from this turn.",
              };
            }
            return input.onRequestDraftRevision(args);
          },
        });
      }

      const result = streamText({
        model: google(config.strongModel),
        instructions: prompt.instructions,
        messages: prompt.messages,
        tools,
        stopWhen: isStepCount(4),
        onStepEnd: () => {
          // Hook for AI SDK v7 multi-step tool execution lifecycle
        },
        abortSignal: input.signal,
      });

      for await (const part of result.stream) {
        while (pendingBriefs.length > 0) {
          const brief = pendingBriefs.shift()!;
          yield { type: "brief", brief };
        }

        if (part.type === "text-delta" && part.text.length > 0) {
          yield { type: "chunk", delta: part.text };
        }
        else if (part.type === "error") {
          throw part.error instanceof Error ? part.error : new Error(String(part.error));
        }
        else if (part.type === "tool-error") {
          // Allow AI SDK multi-step tool loop to self-correct malformed model tool inputs,
          // while aborting immediately on server/execution failures from tool execute().
          if (!InvalidToolInputError.isInstance(part.error) && !NoSuchToolError.isInstance(part.error)) {
            throw part.error instanceof Error ? part.error : new Error(String(part.error));
          }
        }
      }

      while (pendingBriefs.length > 0) {
        const brief = pendingBriefs.shift()!;
        yield { type: "brief", brief };
      }
    },

    retrieveDraftResources,

    async generateDraftPath(input: GenerateDraftPathInput): Promise<RawDraftPath> {
      const google = requireGoogleProvider();
      const dossier = input.resourceDossier ?? (await retrieveDraftResources(input));
      const prompt = buildDraftPathSynthesisPrompt({
        ...input,
        resourceDossier: dossier,
      });

      let result;
      try {
        result = await generateText({
          model: google(config.strongModel),
          instructions: prompt.instructions,
          prompt: prompt.prompt,
          output: Output.object({ schema: GeminiDraftPathOutputSchema }),
          abortSignal: input.signal,
        });
      }
      catch (err) {
        if (NoObjectGeneratedError.isInstance(err) || NoOutputGeneratedError.isInstance(err)) {
          throw new ServiceUnavailableError("AI returned an invalid Draft Path payload. Please try again.", {
            code: "AI_INVALID_OUTPUT",
            cause: err,
          });
        }
        throw err;
      }

      try {
        return RawDraftPathSchema.parse(result.output);
      }
      catch (err) {
        throw new ServiceUnavailableError("AI returned an invalid Draft Path payload. Please try again.", {
          code: "AI_INVALID_OUTPUT",
          cause: err,
        });
      }
    },

    async generateQuiz(input: GenerateQuizInput): Promise<GeneratedQuizQuestion[]> {
      const google = requireGoogleProvider();
      const prompt = buildQuizPrompt(input);

      let result;
      try {
        result = await generateText({
          model: google(config.strongModel),
          instructions: prompt.instructions,
          prompt: prompt.prompt,
          output: Output.object({ schema: RawGeneratedQuizResponseSchema }),
          abortSignal: input.signal,
        });
      }
      catch (err) {
        if (NoObjectGeneratedError.isInstance(err) || NoOutputGeneratedError.isInstance(err)) {
          throw new ServiceUnavailableError("AI returned an invalid Quiz payload. Please try again.", {
            code: "AI_INVALID_OUTPUT",
            cause: err,
          });
        }
        throw err;
      }

      try {
        return GeneratedQuizQuestionsSchema.parse(result.output?.questions);
      }
      catch (err) {
        throw new ServiceUnavailableError("AI returned an invalid Quiz payload. Please try again.", {
          code: "AI_INVALID_OUTPUT",
          cause: err,
        });
      }
    },

    async* streamChapterSummary(input: StreamChapterSummaryInput): AsyncIterable<string> {
      const google = requireGoogleProvider();
      const prompt = buildChapterSummaryPrompt(input);

      const result = streamText({
        model: google(config.strongModel),
        instructions: prompt.instructions,
        prompt: prompt.prompt,
        abortSignal: input.signal,
      });

      yield* yieldTextDeltas(result.stream);
    },

    async* streamStudyGuide(input: StreamStudyGuideInput): AsyncIterable<string> {
      const google = requireGoogleProvider();
      const prompt = buildStudyGuidePrompt(input);

      const result = streamText({
        model: google(config.strongModel),
        instructions: prompt.instructions,
        prompt: prompt.prompt,
        abortSignal: input.signal,
      });

      yield* yieldTextDeltas(result.stream);
    },

    async* streamStepTutorReply(input: StreamStepTutorReplyInput): AsyncIterable<string> {
      const google = requireGoogleProvider();
      const prompt = buildStepTutorPrompt(input);

      const result = streamText({
        model: google(config.strongModel),
        instructions: prompt.instructions,
        messages: prompt.messages,
        abortSignal: input.signal,
      });

      yield* yieldTextDeltas(result.stream);
    },
  };
}
