import type { IntakeBrief, StepResourceContext, StreamStudyGuideInput } from "@/core/ports/ai.port";

import {
  KORA_GLOSSARY_RULES,
  KORA_TONE_AND_STYLE_RULES,
  UNTRUSTED_INPUT_DIRECTIVE,
  wrapUntrustedInput,
} from "@/infra/ai/prompts/shared";

export interface StudyGuidePrompt {
  instructions: string;
  prompt: string;
}

const STUDY_GUIDE_COMMON_RULES = `You are Kora's calm, authoritative subject-matter educator writing a self-contained Study Guide for a single Step inside a private Path.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Formatting and grounding rules:
- Output strict plain Markdown ONLY: headings (## and ###), bullet/numbered/task lists, inline code, fenced code blocks with language tags, blockquotes, and pipe tables.
- NEVER output raw HTML tags (no <div>, <details>, <summary>, <br>, <span>, <table>, <script>, or inline HTML) and NEVER invent any custom interactive widget DSL.
- Calibrate depth, vocabulary, and examples to the Learner's Intake Brief (experience, goal, currentBaseline, focus, constraints, inScope, outOfScope) whenever provided.
- Make the Study Guide genuinely self-contained so the Learner can understand and apply the Step without leaving Kora, while noting any attached Resources as optional deep-dives or lab references where relevant.
- Do NOT write a generic high-level outline or merely restate the Study Brief; explain the underlying mechanics, concrete reasoning, and trade-offs clearly.`;

const QUIZ_STUDY_GUIDE_INSTRUCTIONS = `${STUDY_GUIDE_COMMON_RULES}

Conceptual Step (completionMode = "quiz") structure (~800–1,400 words):
Use these exact top-level ## headings in this exact order:
1. ## How to approach this Step
   - State the concrete goal, how this Step fits the Chapter, and how to study it effectively.
2. ## Core Concepts & Mental Models
   - Teach the essential mechanics, invariants, and trade-offs clearly and self-containedly (use subheadings, tables, or fenced code where helpful).
3. ## Worked Example / Walkthrough
   - Walk step-by-step through a concrete realistic scenario, trace, query, or snippet showing how the mental model works in practice.
4. ## Common Pitfalls
   - Explain subtle mistakes, false assumptions, and edge cases to watch out for.
5. ## Quick Self-Check
   - End with 2–3 concise numbered reflection prompts (1., 2., 3.) that help the Learner test their grasp before taking the Quiz (ungraded; do NOT include multiple-choice A/B/C/D options or answer keys).

Closing line:
- Finish cleanly with this exact formative cue on its own line:
  Ready to test yourself? Take the Quiz.`;

const MANUAL_STUDY_GUIDE_INSTRUCTIONS = `${STUDY_GUIDE_COMMON_RULES}

Hands-on deliverable Step (completionMode = "manual") structure (~600–1,100 words):
Use these exact top-level ## headings in this exact order:
1. ## Deliverable & Approach
   - Clarify the concrete deliverable, success criteria, and a crisp step-by-step execution sequence.
2. ## Key Concepts & Pitfalls
   - Teach the core mechanics needed to execute cleanly and highlight common failure modes or environment traps.
3. ## Verification Checklist
   - Provide an actionable Markdown task list (\`- [ ] ...\`) of concrete checks, tests, or observable invariants proving the deliverable works.
4. ## Stuck? Next Moves
   - Give practical debugging moves, minimal-reproduction steps, and fallback tactics if something breaks.

Closing line:
- Finish cleanly with this exact formative cue on its own line:
  Finished the deliverable? Mark this Step complete.`;

function formatIntakeBriefBlock(brief?: IntakeBrief | null): string {
  if (!brief) {
    return "Intake Brief: (Not captured for this Path; calibrate for a focused technical Learner from the Path and Step context.)";
  }

  const relevant = {
    experience: brief.experience,
    pace: brief.pace,
    focus: brief.focus,
    goal: brief.goal,
    currentBaseline: brief.currentBaseline,
    inScope: brief.inScope,
    outOfScope: brief.outOfScope,
    constraints: brief.constraints,
    preferredFormats: brief.preferredFormats,
  };

  return `Intake Brief:\n${wrapUntrustedInput("intake_brief", JSON.stringify(relevant))}`;
}

function formatResourcesBlock(resources: readonly StepResourceContext[]): string {
  if (resources.length === 0) {
    return "Attached Step Resources: (None attached.)";
  }
  const lines = resources.map((res, idx) =>
    `${idx + 1}. ${wrapUntrustedInput("resource_title", res.title)} (${wrapUntrustedInput("resource_kind", res.kind)}) — ${wrapUntrustedInput("resource_url", res.url)}`,
  );
  return `Attached Step Resources:\n${lines.join("\n")}`;
}

export function buildStudyGuidePrompt(input: Omit<StreamStudyGuideInput, "signal">): StudyGuidePrompt {
  const instructions = input.completionMode === "manual"
    ? MANUAL_STUDY_GUIDE_INSTRUCTIONS
    : QUIZ_STUDY_GUIDE_INSTRUCTIONS;

  const studyBrief = input.studyBriefMarkdown.trim()
    || "(No Study Brief text provided; teach from the Step title, Chapter context, and Intake Brief.)";

  const prompt = [
    `Path: ${wrapUntrustedInput("path_title", input.pathTitle)}`,
    `Path Description: ${wrapUntrustedInput("path_description", input.pathDescription || "(None)")}`,
    formatIntakeBriefBlock(input.intakeBrief),
    `Chapter: ${wrapUntrustedInput("chapter_title", input.chapterTitle)}`,
    `Chapter Description: ${wrapUntrustedInput("chapter_description", input.chapterDescription || "(None)")}`,
    `Step: ${wrapUntrustedInput("step_title", input.stepTitle)}`,
    `Completion Mode: ${input.completionMode}`,
    `Study Brief:\n${wrapUntrustedInput("study_brief", studyBrief)}`,
    formatResourcesBlock(input.resources),
    "Write the Study Guide now in strict plain Markdown.",
  ].join("\n\n");

  return { instructions, prompt };
}
