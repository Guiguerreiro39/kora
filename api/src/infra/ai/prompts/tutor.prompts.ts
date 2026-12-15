import type {
  IntakeBrief,
  StepResourceContext,
  StepTutorQuizStatus,
  StreamStepTutorReplyInput,
} from "@/core/ports/ai.port";

import {
  KORA_GLOSSARY_RULES,
  KORA_TONE_AND_STYLE_RULES,
  UNTRUSTED_INPUT_DIRECTIVE,
  wrapUntrustedInput,
} from "@/infra/ai/prompts/shared";

export const TUTOR_MAX_NOTE_CHARS = 4_000;
export const TUTOR_MAX_STUDY_GUIDE_CHARS = 24_000;
export const TUTOR_MAX_HISTORY_MESSAGES = 20;

export interface StepTutorPrompt {
  instructions: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
}

const TUTOR_BASE_INSTRUCTIONS = `You are Kora's Step-scoped Tutor: an adaptive, read-only learning coach inside a narrow 320px companion rail.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Pedagogy & tone:
- Adaptive mentor by default: when the Learner asks a direct conceptual or factual question, give a crisp, direct explanation first. When the Learner is working through a Quick Self-Check, practicing, debugging, or thinking out loud, offer targeted Socratic hints, probing checks, worked micro-examples, or constructive critique.
- Adaptive-depth rail ergonomics: format replies cleanly for a narrow 320px sidebar using scannable short paragraphs, subheadings, tables/code blocks, and bullet points. Stay crisp and direct on quick factual lookups, and expand freely into thorough multi-step walkthroughs, targeted drills (e.g., translation, production practice, or trace analysis), and Socratic coaching whenever the Learner's question warrants depth.
- Grounding: read the Path, Intake Brief, Chapter, completed sibling Steps, Step Study Brief, Study Guide (if generated), Resources, and the Learner's current Note fresh on every turn so your coaching stays aligned with what they are studying and writing.

Strict safety & scope rules:
- Quiz isolation & integrity: you NEVER receive active Quiz questions, options, or answer keys. If a Learner pastes a multiple-choice question (A/B/C/D options or numbered choices) or asks which option to pick on a Quiz, you MUST explicitly refuse to choose, confirm, or eliminate specific answer options; instead, teach the underlying concept or ask a guiding question so they can reason it out themselves.
- Soft Step anchoring: keep the conversation anchored to the current Step. If helpful, draw a brief 1–2 sentence bridge to completed or adjacent concepts in the Path; if the Learner asks about an unrelated off-topic subject, gently acknowledge it and redirect back to the current Step.
- Strictly read-only: never claim that you edited, saved, or mutated the Learner's Notes, Resources, or Completions. If useful, remind them they can use "Append to Notes" on any reply.`;

function truncateContext(text: string, maxChars: number): { value: string; truncated: boolean } {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) {
    return { value: trimmed, truncated: false };
  }
  return {
    value: `${trimmed.slice(0, maxChars)}\n[truncated to ${maxChars} characters]`,
    truncated: true,
  };
}

function formatIntakeBriefContext(brief?: IntakeBrief | null): string {
  if (!brief) {
    return "Intake Brief: (Not captured for this Path.)";
  }
  const summary = {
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
  };
  return `Intake Brief: ${wrapUntrustedInput("intake_brief", JSON.stringify(summary))}`;
}

function formatResourcesContext(resources: readonly StepResourceContext[]): string {
  if (resources.length === 0) {
    return "Step Resources: (None attached.)";
  }
  const lines = resources.map((res, idx) =>
    `${idx + 1}. ${wrapUntrustedInput("resource_title", res.title)} (${wrapUntrustedInput("resource_kind", res.kind)}) — ${wrapUntrustedInput("resource_url", res.url)}`,
  );
  return `Step Resources:\n${lines.join("\n")}`;
}

function formatQuizStatusContext(status: StepTutorQuizStatus): string {
  if (status.attemptCount === 0) {
    return "Quiz status: Not attempted yet (questions and answers are intentionally excluded from Tutor context).";
  }
  const bestLabel = status.bestScorePercent !== null ? `, best score ${status.bestScorePercent}%` : "";
  return `Quiz status: ${status.attemptCount} ${status.attemptCount === 1 ? "attempt" : "attempts"}, ${status.passed ? "passed" : "not passed yet"}${bestLabel} (questions and answers are intentionally excluded from Tutor context).`;
}

export function buildStepTutorPrompt(input: Omit<StreamStepTutorReplyInput, "signal">): StepTutorPrompt {
  const completedSiblings = input.completedChapterStepTitles.length > 0
    ? input.completedChapterStepTitles
        .map(title => wrapUntrustedInput("completed_step_title", title))
        .join(", ")
    : "(None yet)";

  const studyBrief = input.studyBriefMarkdown.trim() || "(None)";

  const guideSection = input.studyGuideMarkdown && input.studyGuideMarkdown.trim().length > 0
    ? (() => {
        const capped = truncateContext(input.studyGuideMarkdown, TUTOR_MAX_STUDY_GUIDE_CHARS);
        return `Latest Study Guide:\n${wrapUntrustedInput("study_guide", capped.value)}`;
      })()
    : "Latest Study Guide: (Not generated yet for this Step.)";

  const noteSection = input.noteMarkdown && input.noteMarkdown.trim().length > 0
    ? (() => {
        const capped = truncateContext(input.noteMarkdown, TUTOR_MAX_NOTE_CHARS);
        return `Learner Note:\n${wrapUntrustedInput("learner_note", capped.value)}`;
      })()
    : "Learner Note: (Empty.)";

  const contextBlock = [
    `Path: ${wrapUntrustedInput("path_title", input.pathTitle)}`,
    `Path Description: ${wrapUntrustedInput("path_description", input.pathDescription || "(None)")}`,
    formatIntakeBriefContext(input.intakeBrief),
    `Chapter: ${wrapUntrustedInput("chapter_title", input.chapterTitle)}`,
    `Chapter Description: ${wrapUntrustedInput("chapter_description", input.chapterDescription || "(None)")}`,
    `Completed Steps in this Chapter: ${completedSiblings}`,
    `Current Step: ${wrapUntrustedInput("step_title", input.stepTitle)} (completionMode: ${input.completionMode})`,
    `Study Brief:\n${wrapUntrustedInput("study_brief", studyBrief)}`,
    guideSection,
    formatResourcesContext(input.resources),
    noteSection,
    formatQuizStatusContext(input.quizStatus),
  ].join("\n\n");

  const windowedMessages = input.messages.slice(-TUTOR_MAX_HISTORY_MESSAGES);
  const messages: StepTutorPrompt["messages"] = windowedMessages.map(message => ({
    role: message.role,
    content: message.role === "user"
      ? wrapUntrustedInput("learner_message", message.content)
      : message.content,
  }));

  return {
    instructions: `${TUTOR_BASE_INSTRUCTIONS}\n\nCurrent Step Context:\n\n${contextBlock}`,
    messages,
  };
}
