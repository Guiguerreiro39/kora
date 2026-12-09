import type { StreamChapterSummaryInput } from "@/core/ports/ai.port";

import {
  KORA_GLOSSARY_RULES,
  KORA_TONE_AND_STYLE_RULES,
  UNTRUSTED_INPUT_DIRECTIVE,
  wrapUntrustedInput,
} from "@/infra/ai/prompts/shared";

export interface ChapterSummaryPrompt {
  instructions: string;
  prompt: string;
}

const CHAPTER_SUMMARY_INSTRUCTIONS = `You are Kora's calm, concise study editor. Synthesize the Chapter's ordered Steps, Study Briefs, and any non-empty Learner Notes into a crisp Markdown Chapter Summary revision sheet.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Structure the output with clear Markdown headings:
- ### Key Takeaways (tight bullets distilling the Chapter's Steps and Study Briefs)
- ### Mental Models (how the concepts connect and when to apply each)
- ### Common Pitfalls (subtle failure modes and misconceptions to avoid)
- If the Learner wrote Notes on any Step, weave their insights directly into the revision sheet and add a brief ### From Your Notes section highlighting their key points.

Formatting rules:
- Use plain Markdown only (headings, bullet lists, inline code, bold). Never output raw HTML.`;

export function buildChapterSummaryPrompt(
  input: Pick<StreamChapterSummaryInput, "pathTitle" | "chapterTitle" | "chapterDescription" | "steps">,
): ChapterSummaryPrompt {
  const stepsText = input.steps
    .map((step, index) => {
      const noteSection = step.noteMarkdown?.trim()
        ? `\nLearner Note:\n${wrapUntrustedInput("learner_note", step.noteMarkdown.trim())}`
        : "";
      return [
        `### Step ${index + 1}: ${wrapUntrustedInput("step_title", step.title)}`,
        `Study Brief: ${wrapUntrustedInput("study_brief", step.studyBriefMarkdown)}${noteSection}`,
      ].join("\n");
    })
    .join("\n\n");

  const prompt = [
    `Path: ${wrapUntrustedInput("path_title", input.pathTitle)}`,
    `Chapter: ${wrapUntrustedInput("chapter_title", input.chapterTitle)}`,
    `Description: ${wrapUntrustedInput("chapter_description", input.chapterDescription)}`,
    "",
    stepsText,
  ].join("\n");

  return {
    instructions: CHAPTER_SUMMARY_INSTRUCTIONS,
    prompt,
  };
}
