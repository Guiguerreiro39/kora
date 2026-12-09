import type { GenerateQuizInput } from "@/core/ports/ai.port";

import {
  KORA_GLOSSARY_RULES,
  KORA_TONE_AND_STYLE_RULES,
  UNTRUSTED_INPUT_DIRECTIVE,
  wrapUntrustedInput,
} from "@/infra/ai/prompts/shared";

export interface QuizPrompt {
  instructions: string;
  prompt: string;
}

export const QUIZ_MAX_STUDY_GUIDE_CHARS = 12_000;

const QUIZ_INSTRUCTIONS = `You are Kora's active-recall Quiz author. Write 4 to 5 conceptual or scenario-based multiple-choice questions grounded strictly in the provided Path topic, Chapter, Step title, Study Brief, and (when provided) Study Guide.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Constraints:
- When a Study Guide is provided, ground questions across BOTH the Study Guide and the Study Brief—testing the mental models, worked examples, mechanics, and common pitfalls actually taught to the Learner. When no Study Guide is provided, ground questions cleanly on the Study Brief and Step topic alone.
- Return an object with a "questions" array of exactly 4 or 5 questions, mixing both "single" and "multi" selection modes.
- Every question has: "prompt", "selectionMode" ("single" | "multi"), "options" (4 concise, plausible options — no "All of the above" or trivial throwaways), "correctIndices", and "explanation" (concise 1-2 sentence explanation of why the correct option(s) hold and why distractors fail).
- "single" questions have exactly 1 index in correctIndices; "multi" questions have 2 or 3 unique indices.
- Indices are 0-based integers within [0, 3].`;

export function buildQuizPrompt(
  input: Pick<
    GenerateQuizInput,
    "pathTitle" | "chapterTitle" | "stepTitle" | "studyBriefMarkdown" | "studyGuideMarkdown" | "version"
  >,
): QuizPrompt {
  const studyBrief = input.studyBriefMarkdown.trim()
    || "(No additional Study Brief provided; ground questions in the Path, Chapter, and Step topic.)";

  const rawGuide = input.studyGuideMarkdown?.trim() ?? "";
  const studyGuideBlock = rawGuide.length > 0
    ? (() => {
        const capped = rawGuide.length > QUIZ_MAX_STUDY_GUIDE_CHARS
          ? `${rawGuide.slice(0, QUIZ_MAX_STUDY_GUIDE_CHARS)}\n[truncated to ${QUIZ_MAX_STUDY_GUIDE_CHARS} characters]`
          : rawGuide;
        return `\nStudy Guide:\n${wrapUntrustedInput("study_guide", capped)}`;
      })()
    : "";

  const versionNote = input.version > 1
    ? `\n\nThis is fresh question set version ${input.version}. Write brand-new scenarios and angles distinct from prior attempts so the Learner cannot rely on memorized answer positions.`
    : "";

  const prompt = [
    `Path: ${wrapUntrustedInput("path_title", input.pathTitle)}`,
    `Chapter: ${wrapUntrustedInput("chapter_title", input.chapterTitle)}`,
    `Step: ${wrapUntrustedInput("step_title", input.stepTitle)}`,
    "",
    `Study Brief:\n${wrapUntrustedInput("study_brief", studyBrief)}${studyGuideBlock}${versionNote}`,
    "",
    "Generate the 4-5 question Quiz now.",
  ].join("\n");

  return {
    instructions: QUIZ_INSTRUCTIONS,
    prompt,
  };
}
