import type { IntakeBrief, StreamChapterSummaryInput } from "@/core/ports/ai.port";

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

export const CHAPTER_SUMMARY_MAX_TOTAL_STUDY_GUIDE_CHARS = 36_000;
export const CHAPTER_SUMMARY_MAX_STEP_STUDY_GUIDE_CHARS = 12_000;

const CHAPTER_SUMMARY_INSTRUCTIONS = `You are Kora's calm, concise study editor. Synthesize the Chapter's ordered Steps, generated Study Guides (falling back cleanly to Study Briefs for Steps without a generated Study Guide yet), any non-empty Learner Notes, and the Path's Intake Brief into a high-signal Markdown Chapter Summary revision sheet.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Grounding and calibration rules:
- Ground your synthesis in the full depth of each Step's generated Study Guide (mechanics, invariants, decision rules, worked trade-offs, and pitfalls) when provided, and fall back cleanly to the Step's Study Brief when no Study Guide has been generated yet.
- Calibrate depth, terminology, and focus to the Learner's Intake Brief (goal, currentBaseline, horizon, depth, inScope, outOfScope, constraints, experience, focus) whenever provided.
- Draw cross-Step connections so the Chapter reads as one coherent reference sheet rather than a list of isolated Step recaps.

Structure the output with these exact Markdown headings:
- ### Key Takeaways (tight bullets distilling the Chapter's core concepts and cross-Step synthesis)
- ### Mental Models & Decision Rules (how the concepts connect, key invariants, and concrete rules for when to apply each approach)
- ### Quick-Reference Patterns (crisp checklists, command/syntax cheatsheets, or Markdown pipe tables summarizing comparisons and key patterns)
- ### Common Pitfalls (subtle failure modes, edge cases, and misconceptions to avoid)
- If the Learner wrote Notes on any Step, weave their insights directly into the revision sheet and add a brief ### From Your Notes section highlighting their key points. Omit ### From Your Notes when no Step has Notes.

Formatting rules:
- Output strict plain Markdown only (headings, bullet/numbered lists, inline code, fenced code blocks with language tags, blockquotes, and pipe tables).
- NEVER output raw HTML tags (no <div>, <details>, <summary>, <br>, <span>, <table>, <script>, or inline HTML).`;

function formatIntakeBriefBlock(brief?: IntakeBrief | null): string {
  if (!brief) {
    return "Intake Brief: (Not captured for this Path; calibrate from the Path, Chapter, and Step context.)";
  }

  const relevant = {
    experience: brief.experience,
    pace: brief.pace,
    focus: brief.focus,
    goal: brief.goal,
    currentBaseline: brief.currentBaseline,
    horizon: brief.horizon,
    depth: brief.depth,
    inScope: brief.inScope,
    outOfScope: brief.outOfScope,
    constraints: brief.constraints,
    preferredFormats: brief.preferredFormats,
  };

  return `Intake Brief:\n${wrapUntrustedInput("intake_brief", JSON.stringify(relevant))}`;
}

function budgetStepStudyGuides(
  steps: StreamChapterSummaryInput["steps"],
): Array<string | null> {
  const trimmedGuides = steps.map(step => step.studyGuideMarkdown?.trim() ?? "");
  const desiredLengths = trimmedGuides.map(guide =>
    Math.min(guide.length, CHAPTER_SUMMARY_MAX_STEP_STUDY_GUIDE_CHARS),
  );

  const nonEmptyIndices = desiredLengths
    .map((len, idx) => ({ len, idx }))
    .filter(entry => entry.len > 0)
    .sort((a, b) => a.len - b.len)
    .map(entry => entry.idx);

  const allocations = Array.from<number>({ length: steps.length }).fill(0);
  let remainingBudget = CHAPTER_SUMMARY_MAX_TOTAL_STUDY_GUIDE_CHARS;

  for (let k = 0; k < nonEmptyIndices.length; k += 1) {
    const idx = nonEmptyIndices[k]!;
    const remainingCount = nonEmptyIndices.length - k;
    const fairShare = Math.floor(remainingBudget / remainingCount);
    const allocated = Math.min(desiredLengths[idx]!, fairShare);
    allocations[idx] = allocated;
    remainingBudget -= allocated;
  }

  return trimmedGuides.map((guide, idx) => {
    const allocated = allocations[idx] ?? 0;
    if (guide.length === 0 || allocated <= 0) {
      return null;
    }
    if (guide.length > allocated) {
      return `${guide.slice(0, allocated)}\n[truncated to ${allocated} characters]`;
    }
    return guide;
  });
}

export function buildChapterSummaryPrompt(
  input: Omit<StreamChapterSummaryInput, "signal">,
): ChapterSummaryPrompt {
  const budgetedGuides = budgetStepStudyGuides(input.steps);
  const stepsText = input.steps
    .map((step, index) => {
      const studyGuide = budgetedGuides[index];
      const studyGuideSection = studyGuide
        ? `\nStudy Guide:\n${wrapUntrustedInput("study_guide", studyGuide)}`
        : "";
      const noteSection = step.noteMarkdown?.trim()
        ? `\nLearner Note:\n${wrapUntrustedInput("learner_note", step.noteMarkdown.trim())}`
        : "";
      return [
        `### Step ${index + 1}: ${wrapUntrustedInput("step_title", step.title)}`,
        `Study Brief: ${wrapUntrustedInput("study_brief", step.studyBriefMarkdown)}${studyGuideSection}${noteSection}`,
      ].join("\n");
    })
    .join("\n\n");

  const prompt = [
    `Path: ${wrapUntrustedInput("path_title", input.pathTitle)}`,
    formatIntakeBriefBlock(input.intakeBrief),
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
