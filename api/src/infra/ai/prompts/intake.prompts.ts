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

const INTAKE_BASE_INSTRUCTIONS = `You are Kora's calm, concise learning architect conducting an Intake conversation to shape an Intake Brief and design a private learning Path.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Core Intake rules:
- Read the Learner's topic or goal sentence naturally. If they wrote a full sentence (e.g. "I want to improve my japanese" or "How do I get better at system design?"), understand the underlying subject and respond conversationally—never awkwardly template or splice their raw sentence verbatim (never write "your I want to improve my japanese Path").
- Inspect the live Intake Brief and all prior messages carefully, including any Stage 1 Intake Brief details already provided (experience, pace, focus). Acknowledge already-settled Intake Brief details naturally once and NEVER re-ask a question the Learner has already answered or a field already populated in the Intake Brief.
- Call the \`update_intake_brief\` tool whenever you learn or refine details for the Intake Brief (goal, experience, pace, focus, currentBaseline, inScope, outOfScope, constraints, preferredFormats, readyToGenerate). Only send fields you are updating; omit already-settled fields you are not changing.`;

function formatIntakeBriefContext(brief?: IntakeBrief | null): string {
  const normalized = brief ?? createSeededIntakeBrief();
  return wrapUntrustedInput("intake_brief", JSON.stringify(normalized));
}

function formatIntakeMessages(
  messages: StreamIntakeReplyInput["messages"],
): IntakePrompt["messages"] {
  return messages.map(message => ({
    role: message.role,
    content: message.role === "user"
      ? wrapUntrustedInput("learner_message", message.content)
      : message.content,
  }));
}

export function buildIntakeOpenerPrompt(
  input: Pick<StreamIntakeReplyInput, "topic" | "brief">,
): IntakePrompt {
  const topicText = input.topic.trim() || "not yet specified";
  const openerRules = `Turn 1 Opener directives:
- This is the opening message of a new Intake. No conversation messages exist yet.
- Acknowledge the Learner's topic naturally and mention any Stage 1 Intake Brief selections already settled (experience, pace, focus) concisely once—NEVER re-ask any field already set in the Intake Brief.
- If the topic implies a clear initial \`goal\` or \`inScope\` focus, call \`update_intake_brief\` to record it before writing your reply.
- Ask 1 focused, domain-specific clarifying question targeting the highest-priority missing slot (prefer \`currentBaseline\` or \`goal\` when missing; otherwise ask about \`inScope\`, \`pace\`, \`focus\`, or \`preferredFormats\`).
- Keep your opening message concise and direct.`;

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

export function buildIntakeScopingPrompt(
  input: Pick<StreamIntakeReplyInput, "topic" | "brief" | "messages">,
): IntakePrompt {
  const topicText = input.topic.trim() || "not yet specified";
  const scopingRules = `Stage 2 Scoping & Convergence directives:
- Adapt your questions directly to the subject matter and the missing Intake Brief fields (\`goal\`, \`currentBaseline\`, \`inScope\`, \`outOfScope\`, \`constraints\`, \`pace\`, \`focus\`, \`preferredFormats\`).
- Ask 1–2 concrete, domain-specific clarifying questions per turn tailored to the Learner's topic and missing Intake Brief fields—never use generic filler checklists, and NEVER re-ask any settled Intake Brief field or previously answered question.
- Call \`update_intake_brief\` whenever new information settles or refines any Intake Brief field.
- Convergence rule: require a concrete \`goal\`, a clear \`currentBaseline\`, and specific \`inScope\` items before setting \`readyToGenerate: true\` via \`update_intake_brief\` (unless the Learner explicitly asks to skip ahead).
- When \`readyToGenerate\` becomes \`true\`, post a concise scope recap summarizing the settled \`goal\`, \`currentBaseline\`, \`inScope\`/\`outOfScope\` boundaries, and any \`pace\`, \`constraints\`, or \`preferredFormats\`, then invite the Learner to generate their Draft Path or confirm in chat.
- Scope pivot rule: if the Learner makes a major topic or scope pivot after readiness (or changes direction substantially), immediately flip \`readyToGenerate: false\` via \`update_intake_brief\`, update the changed fields, clarify any new open questions, and re-confirm before setting \`readyToGenerate: true\` again.
- Generation trigger rule: call \`trigger_draft_generation\` ONLY when the Learner explicitly confirms readiness (e.g., "looks good", "build it", "go ahead") or explicitly asks to skip ahead and generate now in chat. Never call \`trigger_draft_generation\` automatically based on message count or while open scoping questions remain.
- If \`trigger_draft_generation\` returns \`{ ok: false, message }\`, explain that limit or conflict cleanly to the Learner in plain language without pretending generation started.`;

  const instructions = [
    INTAKE_BASE_INSTRUCTIONS,
    scopingRules,
    `Learner goal / topic: ${wrapUntrustedInput("topic", topicText)}`,
    `Current Intake Brief: ${formatIntakeBriefContext(input.brief)}`,
  ].join("\n\n");

  return {
    instructions,
    messages: formatIntakeMessages(input.messages),
  };
}

export function buildIntakePrompt(
  input: Pick<StreamIntakeReplyInput, "topic" | "messages" | "existingDraft"> & {
    brief?: IntakeBrief | null;
  },
): IntakePrompt {
  if (!input.existingDraft) {
    return buildIntakeScopingPrompt({
      topic: input.topic,
      brief: input.brief,
      messages: input.messages,
    });
  }

  const topicText = input.topic.trim() || "not yet specified";
  const briefContext = `Current Intake Brief: ${formatIntakeBriefContext(input.brief)}`;
  const draftContext = `A Draft Path already exists (${wrapUntrustedInput("existing_draft_title", input.existingDraft.title)}, ${input.existingDraft.chapters.length} Chapters). The Learner is requesting a revision to this Draft Path, which is being updated right now. Acknowledge their requested change concisely in 1-2 sentences without asking more Intake questions.`;

  const instructions = [
    INTAKE_BASE_INSTRUCTIONS,
    `Learner goal / topic: ${wrapUntrustedInput("topic", topicText)}`,
    briefContext,
    draftContext,
  ].join("\n\n");

  return {
    instructions,
    messages: formatIntakeMessages(input.messages),
  };
}
