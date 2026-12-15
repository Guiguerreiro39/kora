import type { GenerateQuizInput, IntakeBrief } from "@/core/ports/ai.port";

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

export const QUIZ_MAX_STUDY_GUIDE_CHARS = 24_000;

const QUIZ_INSTRUCTIONS = `You are Kora's active-recall Quiz author. Write 6 to 8 scenario- and application-driven multiple-choice questions calibrated to the Learner's Intake Brief and Step XP, grounded strictly in the provided Path topic, Chapter, Step title, Study Brief, and (when provided) Study Guide.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Constraints:
- Question count calibration: output 6 questions for standard Steps, and 7–8 questions for deep mastery targets (e.g., production/deep \`depth\` in the Intake Brief) or high-XP Steps (e.g., Step XP >= 100) or rich Study Guides.
- Rigor and cognitive level: prioritize scenario, application, debugging, trade-off analysis, and contextual usage questions grounded in realistic situations. Include at most 1–2 pure recall/definition questions per Quiz.
- Calibrate scenario complexity, assumptions, and technical vocabulary to the Learner's Intake Brief (\`experience\`, \`currentBaseline\`, \`goal\`, \`horizon\`, \`depth\`, \`inScope\`, \`outOfScope\`) whenever provided, while staying strictly within the Step's scope.
- When a Study Guide is provided, ground questions across the full breadth of BOTH the Study Guide and the Study Brief—testing the mental models, worked examples, mechanics, and common pitfalls actually taught to the Learner. When no Study Guide is provided, ground questions cleanly on the Study Brief and Step topic alone.
- Return an object with a "questions" array of 6 to 8 questions, mixing both "single" and "multi" selection modes.
- Every question has: "prompt", "selectionMode" ("single" | "multi"), "options" (4 concise, genuinely plausible options — no "All of the above", "None of the above", or obvious throwaway distractors; every wrong option must represent a subtle, realistic developer misconception, half-truth, or common implementation mistake rather than an implausible runtime behavior), "correctIndices", and "explanation" (concise 1–2 sentence explanation of why the correct option(s) hold and specifically why the distractors fail).
- "single" questions have exactly 1 index in correctIndices; "multi" questions have 2 or 3 unique indices.
- Indices are 0-based integers within [0, 3].`;

function formatQuizIntakeBriefBlock(brief?: IntakeBrief | null): string {
  if (!brief) {
    return "Intake Brief: (Not captured for this Path; calibrate for a focused technical Learner from the Step context.)";
  }

  const calibration = {
    experience: brief.experience,
    currentBaseline: brief.currentBaseline,
    goal: brief.goal,
    horizon: brief.horizon,
    depth: brief.depth,
    inScope: brief.inScope,
    outOfScope: brief.outOfScope,
  };

  return `Intake Brief:\n${wrapUntrustedInput("intake_brief", JSON.stringify(calibration))}`;
}

export function buildQuizPrompt(
  input: Pick<
    GenerateQuizInput,
    | "pathTitle"
    | "chapterTitle"
    | "stepTitle"
    | "studyBriefMarkdown"
    | "studyGuideMarkdown"
    | "intakeBrief"
    | "stepXp"
    | "version"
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

  const stepXpLine = typeof input.stepXp === "number" ? `Step XP: ${input.stepXp}` : null;

  const versionNote = input.version > 1
    ? `\n\nThis is fresh question set version ${input.version}. Write brand-new scenarios and angles distinct from prior attempts so the Learner cannot rely on memorized answer positions.`
    : "";

  const prompt = [
    `Path: ${wrapUntrustedInput("path_title", input.pathTitle)}`,
    `Chapter: ${wrapUntrustedInput("chapter_title", input.chapterTitle)}`,
    `Step: ${wrapUntrustedInput("step_title", input.stepTitle)}`,
    ...(stepXpLine ? [stepXpLine] : []),
    formatQuizIntakeBriefBlock(input.intakeBrief),
    "",
    `Study Brief:\n${wrapUntrustedInput("study_brief", studyBrief)}${studyGuideBlock}${versionNote}`,
    "",
    "Generate the calibrated 6–8 question Quiz now.",
  ].join("\n");

  return {
    instructions: QUIZ_INSTRUCTIONS,
    prompt,
  };
}
