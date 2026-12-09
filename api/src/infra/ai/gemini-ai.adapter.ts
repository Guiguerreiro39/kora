import type { TextStreamPart, ToolSet } from "ai";

import type {
  AiPort,
  GeneratedQuizQuestion,
  GenerateDraftPathInput,
  GenerateQuizInput,
  IntakeBrief,
  IntakeStreamEvent,
  RawDraftPath,
  StreamChapterSummaryInput,
  StreamIntakeReplyInput,
} from "@/core/ports/ai.port";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import {
  generateText,
  isStepCount,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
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
import { buildChapterSummaryPrompt } from "@/infra/ai/prompts/chapter-summary.prompts";
import { buildDraftPathPrompt } from "@/infra/ai/prompts/draft-path.prompts";
import {
  buildIntakeOpenerPrompt,
  buildIntakePrompt,
  buildIntakeScopingPrompt,
} from "@/infra/ai/prompts/intake.prompts";
import { buildQuizPrompt } from "@/infra/ai/prompts/quiz.prompts";

export interface GeminiAiAdapterConfig {
  apiKey?: string;
  fastModel: string;
  strongModel: string;
}

const TriggerDraftGenerationInputSchema = z.object({
  reason: z.string().trim().min(1).max(300).optional(),
});

// Flat schema without .superRefine() so AI SDK v7 JSON Schema conversion succeeds on Gemini.
const RawGeneratedQuizQuestionSchema = z.object({
  prompt: z.string().min(1).max(1000),
  selectionMode: z.enum(QUIZ_SELECTION_MODES),
  options: z.array(z.string().min(1).max(400)).min(2).max(6),
  correctIndices: z.array(z.number().int().min(0)).min(1),
  explanation: z.string().min(1).max(1500),
});

const RawGeneratedQuizResponseSchema = z.object({
  questions: z.array(RawGeneratedQuizQuestionSchema).min(4).max(5),
});

function tryParseJsonObject(text: string): unknown | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === "object") {
      return parsed;
    }
  }
  catch {
    // Fall through to alternate extraction strategies
  }
  return undefined;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const direct = tryParseJsonObject(trimmed);
  if (direct !== undefined) {
    return direct;
  }

  let candidate = trimmed;
  if (trimmed.startsWith("```")) {
    const afterStart = trimmed.indexOf("\n");
    const fenceEnd = afterStart !== -1 ? trimmed.lastIndexOf("```") : -1;
    if (afterStart !== -1 && fenceEnd > afterStart) {
      candidate = trimmed.slice(afterStart + 1, fenceEnd).trim();
      const unfenced = tryParseJsonObject(candidate);
      if (unfenced !== undefined) {
        return unfenced;
      }
    }
  }

  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("Model output did not contain a JSON object");
  }

  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

async function* yieldTextDeltas(stream: AsyncIterable<TextStreamPart<ToolSet>>): AsyncIterable<string> {
  for await (const part of stream) {
    if (part.type === "text-delta" && part.text.length > 0) {
      yield part.text;
    }
    else if (part.type === "error") {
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
          : buildIntakePrompt({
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

      const result = streamText({
        model: google(config.fastModel),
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
      }

      while (pendingBriefs.length > 0) {
        const brief = pendingBriefs.shift()!;
        yield { type: "brief", brief };
      }
    },

    async generateDraftPath(input: GenerateDraftPathInput): Promise<RawDraftPath> {
      const google = requireGoogleProvider();
      const prompt = buildDraftPathPrompt(input);

      const { text } = await generateText({
        model: google(config.strongModel),
        instructions: prompt.instructions,
        prompt: prompt.prompt,
        tools: {
          google_search: google.tools.googleSearch({}),
        },
        abortSignal: input.signal,
      });

      try {
        const parsed = extractJsonObject(text);
        return RawDraftPathSchema.parse(parsed);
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
        model: google(config.fastModel),
        instructions: prompt.instructions,
        prompt: prompt.prompt,
        abortSignal: input.signal,
      });

      yield* yieldTextDeltas(result.stream);
    },
  };
}
