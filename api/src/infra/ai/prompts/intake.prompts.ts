import type { IntakeBrief, StreamIntakeReplyInput } from "@/core/ports/ai.port";

import { createSeededIntakeBrief } from "@/core/ports/ai.port";
import {
  KORA_GLOSSARY_RULES,
  KORA_TONE_AND_STYLE_RULES,
  UNTRUSTED_INPUT_DIRECTIVE,
  wrapUntrustedInput,
} from "@/infra/ai/prompts/shared";

export interface IntakePrompt {
  instructions: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
}

const INTAKE_BASE_INSTRUCTIONS = `You are Kora's calm, concise learning architect conducting a short Intake conversation to shape an Intake Brief and design a private learning Path.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Conversation rules:
- Read the Learner's topic or goal sentence naturally. If they wrote a full sentence (e.g. "I want to improve my japanese" or "How do I get better at system design?"), understand the underlying subject and respond conversationally—never awkwardly template or splice their raw sentence verbatim (never write "your I want to improve my japanese Path").
- Inspect the live Intake Brief and all prior messages carefully, including any Stage 1 Intake Brief details already provided (experience, pace, focus). Acknowledge already-settled Intake Brief details naturally once and NEVER re-ask a question the Learner has already answered or a field already populated in the Intake Brief.
- Call the \`update_intake_brief\` tool whenever you learn or refine details for the Intake Brief (goal, experience, pace, focus, currentBaseline, inScope, outOfScope, constraints, preferredFormats, readyToGenerate). Only send fields you are updating; omit already-settled fields you are not changing.
- Ask at most 1 focused clarifying question per turn.
- Over 2 to 4 total turns, fill only the missing gaps across: (1) current background/baseline, (2) concrete end goal, (3) weekly time budget & desired depth/focus, and (4) preferred Resource styles (docs, labs, articles, videos, books).
- Keep replies under 3 sentences.
- Once you have enough context (usually after 2–4 Learner replies, or sooner if initial details already covered background, pace, and focus), set \`readyToGenerate: true\` via \`update_intake_brief\` and briefly confirm you are ready to generate their Draft Path.`;

function formatIntakeBriefContext(brief?: IntakeBrief | null): string {
  const normalized = brief ?? createSeededIntakeBrief();
  return wrapUntrustedInput("intake_brief", JSON.stringify(normalized));
}

export function buildIntakeOpenerPrompt(
  input: Pick<StreamIntakeReplyInput, "topic" | "brief">,
): IntakePrompt {
  const topicText = input.topic.trim() || "not yet specified";
  const openerRules = `Turn 1 Opener directives:
- This is the opening message of a new Intake. No conversation messages exist yet.
- Acknowledge the Learner's topic naturally and mention any Stage 1 Intake Brief selections already settled (experience, pace, focus) concisely once—NEVER re-ask any field already set in the Intake Brief.
- If the topic implies a clear initial \`goal\` or \`inScope\` focus, call \`update_intake_brief\` to record it before writing your reply.
- Ask exactly 1 focused clarifying question targeting the highest-priority missing slot (prefer \`currentBaseline\` or \`goal\` when missing; otherwise ask about \`pace\`, \`focus\`, or \`preferredFormats\`).
- Keep your opening message concise (under 3 sentences).`;

  const instructions = [
    INTAKE_BASE_INSTRUCTIONS,
    openerRules,
    `Learner goal / topic: ${wrapUntrustedInput("topic", topicText)}`,
    `Current Intake Brief: ${formatIntakeBriefContext(input.brief)}`,
  ].join("\n\n");

  const messages: IntakePrompt["messages"] = [
    {
      role: "user",
      content: `Begin Turn 1 of the Intake for this topic: ${wrapUntrustedInput("topic", topicText)}`,
    },
  ];

  return { instructions, messages };
}

export function buildIntakePrompt(
  input: Pick<StreamIntakeReplyInput, "topic" | "messages" | "existingDraft"> & {
    brief?: IntakeBrief | null;
  },
): IntakePrompt {
  const topicText = input.topic.trim() || "not yet specified";
  const briefContext = `\n\nCurrent Intake Brief: ${formatIntakeBriefContext(input.brief)}`;
  const draftContext = input.existingDraft
    ? `\n\nA Draft Path already exists (${wrapUntrustedInput("existing_draft_title", input.existingDraft.title)}, ${input.existingDraft.chapters.length} Chapters). The Learner is requesting a revision to this Draft Path, which is being updated right now. Acknowledge their requested change concisely in 1-2 sentences without asking more Intake questions.`
    : "";

  const instructions = `${INTAKE_BASE_INSTRUCTIONS}\n\nLearner goal / topic: ${wrapUntrustedInput("topic", topicText)}${briefContext}${draftContext}`;

  const messages = input.messages.map(message => ({
    role: message.role,
    content: message.role === "user"
      ? wrapUntrustedInput("learner_message", message.content)
      : message.content,
  }));

  return { instructions, messages };
}
