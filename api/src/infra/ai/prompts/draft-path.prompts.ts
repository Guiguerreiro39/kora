import type {
  GenerateDraftPathInput,
  ResourceDossier,
  RetrieveDraftResourcesInput,
} from "@/core/ports/ai.port";

import {
  KORA_GLOSSARY_RULES,
  KORA_TONE_AND_STYLE_RULES,
  UNTRUSTED_INPUT_DIRECTIVE,
  wrapUntrustedInput,
} from "@/infra/ai/prompts/shared";

export interface DraftPathPrompt {
  instructions: string;
  prompt: string;
}

const DRAFT_PATH_SEARCH_INSTRUCTIONS = `You are Kora's learning research assistant gathering authoritative learning Resources for a private Draft Path.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Research rules:
- Use Google Search to discover real, authoritative, currently reachable HTTPS learning Resources (official documentation pages, interactive labs, reputable engineering articles, books, courses, or videos) tailored to the Learner's Intake Brief, topic, and conversation.
- Every Resource URL MUST be a real, specific deep-linked https:// URL discovered via Google Search (an exact article, doc section, video, or exercise page). NEVER select generic bare root-domain homepages (e.g. https://example.com or https://example.com/) or top-level category landing pages, EXCEPT for single-page interactive "lab" apps whose main workspace genuinely lives at "/".
- Never invent, guess, or extrapolate URLs from memory.
- Output a concise candidate Resource dossier organized by sub-topic, listing each Resource's exact title, exact https:// URL, kind ("docs" | "article" | "lab" | "video" | "book" | "course"), and 1 sentence explaining what concrete skill or concept it teaches.`;

const DRAFT_PATH_SYNTHESIS_INSTRUCTIONS = `You are Kora's learning architect synthesizing a strictly structured, linear private Draft Path from a verified candidate Resource dossier.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Constraints:
- Strictly restrict every Resource URL in the synthesized Draft Path to URLs present in the Step 1 Resource dossier (the enumerated verified sources or URLs directly retrieved in the dossier). NEVER invent, guess, or alter a URL.
- Keep every Chapter strictly linear (no branching, prerequisites, or conditional fields—each Chapter is a sequential list of Steps).
- Derive a clean, concise Path title for the subject (e.g. "Japanese Fluency" or "PostgreSQL Query Tuning", max 160 chars) rather than copying a raw first-person prompt verbatim.
- Design 2 to 6 narrowly scoped Chapters, each with 2 to 6 concrete, tightly bounded Steps (focused deliverables or sub-topics rather than vague high-level themes like "Introduction" or "Advanced Topics").
- Every Step's studyBriefMarkdown MUST state concise, concrete learning objectives and focus points—referencing attached Resources when present.
- XP must be an integer between 25 and 250 (25 small action, 50 standard topic, 75-100 deep topic, 125-250 major hands-on milestone).
- Use "quiz" for conceptual/knowledge Steps and "manual" for hands-on deliverables or projects.
- Every Resource URL must be a specific deep-linked https:// URL from the dossier (never bare root-domain homepages except single-page interactive "lab" apps whose main workspace genuinely lives at "/").
- Conceptual ("quiz") Steps are self-contained inside Kora via Study Guides and Tutor; attach curated dossier Resources as optional deep-dives when strong matches exist rather than padding with weak links. Hands-on ("manual") Steps strongly prefer at least 1 verifiable external lab or documentation Resource from the dossier.`;

function formatSharedDraftContext(
  input: Pick<RetrieveDraftResourcesInput, "topic" | "brief" | "messages" | "existingDraft" | "instruction" | "retryFeedback">,
): string[] {
  const transcript = input.messages.length > 0
    ? input.messages
        .map((message) => {
          if (message.role === "user") {
            return `Learner: ${wrapUntrustedInput("learner_message", message.content)}`;
          }
          return `Kora: ${message.content}`;
        })
        .join("\n")
    : "(No prior Intake conversation messages.)";

  const briefContext = input.brief
    ? `Intake Brief:\n${wrapUntrustedInput("intake_brief", JSON.stringify(input.brief))}`
    : "";

  const revisionContext = input.existingDraft
    ? `Existing Draft Path to revise (preserve unchanged Chapters and Steps unless the Learner asked to alter or remove them):\n${wrapUntrustedInput("existing_draft", JSON.stringify(input.existingDraft))}`
    : "";

  const instructionContext = input.instruction?.trim()
    ? `Additional Learner instruction:\n${wrapUntrustedInput("instruction", input.instruction.trim())}`
    : "";

  const retryFeedbackContext = input.retryFeedback?.trim()
    ? `CRITICAL CORRECTIVE FEEDBACK FROM PRIOR ATTEMPT (you MUST resolve every issue below):\n${input.retryFeedback.trim()}`
    : "";

  const sections = [
    `Topic: ${wrapUntrustedInput("topic", input.topic.trim() || "General")}`,
    ...(briefContext ? [briefContext] : []),
    `Intake conversation:\n${transcript}`,
    ...(revisionContext ? [revisionContext] : []),
    ...(instructionContext ? [instructionContext] : []),
    ...(retryFeedbackContext ? [retryFeedbackContext] : []),
  ];

  return sections;
}

function formatResourceDossier(dossier: ResourceDossier): string {
  const enumeratedSources = dossier.sources.length > 0
    ? dossier.sources
        .map((source, index) => `${index + 1}. ${wrapUntrustedInput("source_title", source.title)} — ${wrapUntrustedInput("source_url", source.url)}`)
        .join("\n")
    : "(No grounded URL metadata entries were returned separately; use only verified https:// URLs directly present in the dossier summary below.)";

  const summary = dossier.summaryText.trim()
    ? wrapUntrustedInput("search_dossier_notes", dossier.summaryText.trim())
    : "(No summary text provided.)";

  return [
    "Step 1 Candidate Resource Dossier (ONLY use Resource URLs from this dossier):",
    "Enumerated verified sources:",
    enumeratedSources,
    "",
    "Dossier summary:",
    summary,
  ].join("\n");
}

export function buildDraftPathSearchPrompt(input: RetrieveDraftResourcesInput): DraftPathPrompt {
  const sections = [
    ...formatSharedDraftContext(input),
    "Use Google Search to gather real, deep-linked https:// learning Resources and produce the candidate Resource dossier now.",
  ];

  return {
    instructions: DRAFT_PATH_SEARCH_INSTRUCTIONS,
    prompt: sections.join("\n\n"),
  };
}

export function buildDraftPathSynthesisPrompt(
  input: GenerateDraftPathInput & { resourceDossier: ResourceDossier },
): DraftPathPrompt {
  const sections = [
    ...formatSharedDraftContext(input),
    formatResourceDossier(input.resourceDossier),
    "Synthesize the structured linear Draft Path now, using ONLY Resource URLs from the Step 1 Resource dossier.",
  ];

  return {
    instructions: DRAFT_PATH_SYNTHESIS_INSTRUCTIONS,
    prompt: sections.join("\n\n"),
  };
}
