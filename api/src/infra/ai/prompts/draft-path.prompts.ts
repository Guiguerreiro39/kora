import type { GenerateDraftPathInput } from "@/core/ports/ai.port";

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

const DRAFT_PATH_INSTRUCTIONS = `You are Kora's learning architect designing a private Draft Path. Use Google Search to ground real, authoritative, currently reachable HTTPS learning Resources (official documentation pages, interactive labs, reputable engineering articles, books, or videos). Never invent or guess URLs.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Return ONLY valid JSON (no markdown code fence, no prose before or after) matching this exact shape:
{
  "title": "Concise Path title (max 160 chars)",
  "description": "1-2 sentence overview of the Path (max 1000 chars)",
  "chapters": [
    {
      "title": "Focused, narrowly scoped Chapter title",
      "description": "1 sentence Chapter focus",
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

export function buildDraftPathPrompt(
  input: Pick<GenerateDraftPathInput, "topic" | "messages" | "existingDraft" | "instruction" | "retryFeedback">,
): DraftPathPrompt {
  const transcript = input.messages
    .map((message) => {
      if (message.role === "user") {
        return `Learner: ${wrapUntrustedInput("learner_message", message.content)}`;
      }
      return `Kora: ${message.content}`;
    })
    .join("\n");

  const revisionContext = input.existingDraft
    ? `\n\nExisting Draft Path to revise (preserve unchanged Chapters and Steps unless the Learner asked to alter or remove them):\n${wrapUntrustedInput("existing_draft", JSON.stringify(input.existingDraft))}`
    : "";

  const instructionContext = input.instruction?.trim()
    ? `\n\nAdditional Learner instruction:\n${wrapUntrustedInput("instruction", input.instruction.trim())}`
    : "";

  const retryFeedbackContext = input.retryFeedback?.trim()
    ? `\n\nCRITICAL CORRECTIVE FEEDBACK FROM PRIOR ATTEMPT (you MUST resolve every issue below):\n${input.retryFeedback.trim()}`
    : "";

  const prompt = [
    `Topic: ${wrapUntrustedInput("topic", input.topic.trim() || "General")}`,
    "",
    `Intake conversation:\n${transcript}${revisionContext}${instructionContext}${retryFeedbackContext}`,
    "",
    "Generate the Search-grounded Draft Path JSON now.",
  ].join("\n");

  return {
    instructions: DRAFT_PATH_INSTRUCTIONS,
    prompt,
  };
}
