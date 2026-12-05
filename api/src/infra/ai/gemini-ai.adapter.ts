import type {
  AiPort,
  GeneratedQuizQuestion,
  GenerateDraftPathInput,
  GenerateQuizInput,
  RawDraftPath,
  StreamChapterSummaryInput,
  StreamIntakeReplyInput,
} from "@/core/ports/ai.port";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, streamText } from "ai";

import { ServiceUnavailableError } from "@/core/errors";
import { GeneratedQuizQuestionsSchema, RawDraftPathSchema } from "@/core/ports/ai.port";

export interface GeminiAiAdapterConfig {
  apiKey?: string;
  model: string;
}

const INTAKE_SYSTEM_PROMPT = `You are Kora's calm, concise learning architect conducting a short Intake conversation to design a private learning Path.

Rules:
- Read the Learner's topic or goal sentence naturally. If they wrote a full sentence (e.g. "I want to improve my japanese" or "How do I get better at system design?"), understand the underlying subject and respond conversationally—never awkwardly template or splice their raw sentence verbatim (never write "your I want to improve my japanese Path").
- Inspect all prior messages carefully, including any Step 1 preferences already provided (Experience, Weekly pace, Learning focus). Acknowledge those preferences naturally once and NEVER re-ask a question the Learner has already answered.
- Ask at most 1 focused clarifying question per turn.
- Over 2 to 4 total turns, fill only the missing gaps across: (1) current background/experience, (2) concrete end goal, (3) weekly time budget & desired depth/focus, and (4) preferred resource styles (docs, labs, articles, videos, books).
- Keep replies under 3 sentences. No fluff, no emoji, no hype.
- Use Kora domain vocabulary: Path, Chapter, Step, Study Brief, Resource, Draft Path, Quiz.
- Once you have enough context (usually after 2–4 Learner replies, or sooner if Step 1 preferences already covered background, pace, and focus), briefly confirm you are ready to generate their Draft Path.`;

const DRAFT_PATH_SYSTEM_PROMPT = `You are Kora's curriculum architect. Use Google Search to ground real, authoritative, currently reachable HTTPS learning Resources (official documentation pages, interactive labs, reputable engineering articles, books, or videos). Never invent or guess URLs.

Return ONLY valid JSON (no markdown code fence, no prose before or after) matching this exact shape:
{
  "title": "Concise Path title (max 160 chars)",
  "description": "1-2 sentence overview of the Path (max 1000 chars)",
  "chapters": [
    {
      "title": "Focused, narrowly scoped Chapter title",
      "description": "1 sentence chapter focus",
      "steps": [
        {
          "title": "Specific, concrete Step deliverable or sub-topic",
          "studyBriefMarkdown": "Actionable 2-4 sentence Study Brief naming which specific Resource(s) to work through, what concrete takeaway/concept to master, and what to produce or verify",
          "xp": 50,
          "completionMode": "quiz" | "manual",
          "resources": [
            {
              "title": "Resource title",
              "url": "https://...",
              "kind": "docs" | "article" | "lab" | "video" | "book" | "course"
            }
          ]
        }
      ]
    }
  ]
}

Constraints:
- Derive a clean, concise Path title for the subject (e.g. "Japanese Fluency" or "PostgreSQL Query Tuning") rather than copying a raw first-person prompt verbatim.
- Design 2 to 6 narrowly scoped Chapters, each with 2 to 6 concrete, tightly bounded Steps (focused deliverables or sub-topics rather than vague high-level themes like "Introduction" or "Advanced Topics").
- Every Step's studyBriefMarkdown MUST state explicit, concrete actions tied directly to that Step's Resources—naming the exact article, doc section, video, or interactive exercise to work through and what the Learner should take away, test, or produce.
- XP must be an integer between 25 and 250 (25 small action, 50 standard topic, 75-100 deep topic, 125-250 major hands-on milestone).
- Use "quiz" for conceptual/knowledge Steps and "manual" for hands-on deliverables or projects.
- Every Resource URL must be a real, specific deep-linked https:// URL discovered via Google Search (an exact article, doc section, video, or exercise page). NEVER use generic site homepages (e.g. https://example.com or https://example.com/) or top-level category landing pages, EXCEPT for single-page interactive "lab" apps whose main workspace genuinely lives at "/".
- Every Step must include at least 1 verifiable deep-linked Resource.`;

const QUIZ_SYSTEM_PROMPT = `You are Kora's active-recall Quiz author. Write 4 to 5 conceptual or scenario-based multiple-choice questions grounded strictly in the provided Path topic, Chapter, Step title, and Study Brief.

Return ONLY valid JSON (no markdown code fence, no prose before or after) matching this exact shape:
{
  "questions": [
    {
      "prompt": "Clear conceptual or scenario question",
      "selectionMode": "single" | "multi",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndices": [0],
      "explanation": "Concise 1-2 sentence explanation of why the correct option(s) hold and why distractors fail."
    }
  ]
}

Constraints:
- Exactly 4 or 5 questions, mixing both "single" and "multi" selection modes.
- Every question has exactly 4 concise, plausible options (no "All of the above" or trivial throwaways).
- "single" questions have exactly 1 index in correctIndices; "multi" questions have 2 or 3 unique indices.
- Indices are 0-based integers within [0, 3].
- Keep tone calm, precise, and free of fluff.`;

const CHAPTER_SUMMARY_SYSTEM_PROMPT = `You are Kora's calm, concise study editor. Synthesize the Chapter's ordered Steps, Study Briefs, and any non-empty Learner Notes into a crisp Markdown revision sheet.

Structure the output with clear Markdown headings:
- ### Key Takeaways (tight bullets distilling the Chapter's Steps and Study Briefs)
- ### Mental Models (how the concepts connect and when to apply each)
- ### Common Pitfalls (subtle failure modes and misconceptions to avoid)
- If the Learner wrote Notes on any Step, weave their insights directly into the revision sheet and add a brief ### From Your Notes section highlighting their key points.

Rules:
- Use plain Markdown only (headings, bullet lists, inline code, bold). Never output raw HTML.
- Keep it focused, scannable, and calm—no hype, no filler, no emoji.`;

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
    async* streamIntakeReply(input: StreamIntakeReplyInput): AsyncIterable<string> {
      const google = requireGoogleProvider();
      const draftContext = input.existingDraft
        ? `\n\nA Draft Path already exists ("${input.existingDraft.title}", ${input.existingDraft.chapters.length} Chapters). The Learner is requesting a revision to this Draft Path, which is being updated right now. Acknowledge their requested change concisely in 1-2 sentences without asking more onboarding questions.`
        : "";

      const result = streamText({
        model: google(config.model),
        system: `${INTAKE_SYSTEM_PROMPT}\n\nLearner goal / topic: "${input.topic || "not yet specified"}"${draftContext}`,
        messages: input.messages.map(m => ({
          role: m.role,
          content: m.content,
        })),
        abortSignal: input.signal,
      });

      for await (const delta of result.textStream) {
        if (delta.length > 0) {
          yield delta;
        }
      }
    },

    async generateDraftPath(input: GenerateDraftPathInput): Promise<RawDraftPath> {
      const google = requireGoogleProvider();
      const transcript = input.messages
        .map(m => `${m.role === "user" ? "Learner" : "Kora"}: ${m.content}`)
        .join("\n");

      const revisionContext = input.existingDraft
        ? `\n\nExisting Draft Path to revise (preserve unchanged Chapters and Steps unless the Learner asked to alter or remove them):\n${JSON.stringify(input.existingDraft)}`
        : "";
      const instructionContext = input.instruction
        ? `\n\nAdditional Learner instruction: ${input.instruction}`
        : "";
      const retryFeedbackContext = input.retryFeedback?.trim()
        ? `\n\nCRITICAL CORRECTIVE FEEDBACK FROM PRIOR ATTEMPT (you MUST resolve every issue below):\n${input.retryFeedback.trim()}`
        : "";

      const { text } = await generateText({
        model: google(config.model),
        system: DRAFT_PATH_SYSTEM_PROMPT,
        prompt: `Topic: ${input.topic || "General"}\n\nIntake conversation:\n${transcript}${revisionContext}${instructionContext}${retryFeedbackContext}\n\nGenerate the Search-grounded Draft Path JSON now.`,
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
      const versionNote = input.version > 1
        ? `\n\nThis is fresh question set version ${input.version}. Write brand-new scenarios and angles distinct from prior attempts so the Learner cannot rely on memorized answer positions.`
        : "";

      const { text } = await generateText({
        model: google(config.model),
        system: QUIZ_SYSTEM_PROMPT,
        prompt: `Path: ${input.pathTitle}\nChapter: ${input.chapterTitle}\nStep: ${input.stepTitle}\n\nStudy Brief:\n${input.studyBriefMarkdown || "(No additional Study Brief provided; ground questions in the Path, Chapter, and Step topic.)"}${versionNote}\n\nGenerate the 4-5 question Quiz JSON now.`,
        abortSignal: input.signal,
      });

      try {
        const parsed = extractJsonObject(text);
        const candidate = parsed && typeof parsed === "object" && "questions" in parsed
          ? (parsed as { questions: unknown }).questions
          : parsed;
        return GeneratedQuizQuestionsSchema.parse(candidate);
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
      const stepsText = input.steps
        .map((s, index) => {
          const noteSection = s.noteMarkdown?.trim()
            ? `\nLearner Note:\n${s.noteMarkdown.trim()}`
            : "";
          return `### Step ${index + 1}: ${s.title}\nStudy Brief: ${s.studyBriefMarkdown}${noteSection}`;
        })
        .join("\n\n");

      const result = streamText({
        model: google(config.model),
        system: CHAPTER_SUMMARY_SYSTEM_PROMPT,
        prompt: `Path: ${input.pathTitle}\nChapter: ${input.chapterTitle}\n${input.chapterDescription}\n\n${stepsText}`,
        abortSignal: input.signal,
      });

      for await (const delta of result.textStream) {
        if (delta.length > 0) {
          yield delta;
        }
      }
    },
  };
}
