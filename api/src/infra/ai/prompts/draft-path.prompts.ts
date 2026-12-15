import type {
  DraftChapterBlueprint,
  DraftPathBlueprint,
  GenerateDraftChapterInput,
  GenerateDraftPathInput,
  PlanDraftPathBlueprintInput,
  ResourceDossier,
  RetrieveChapterResourcesInput,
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

const DRAFT_PATH_SYNTHESIS_INSTRUCTIONS = `You are Kora's learning architect synthesizing a strictly structured private Draft Path (either a clean linear chain or an acyclic Prerequisite DAG with parallel Branches) from a verified candidate Resource dossier.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Constraints:
- Strictly restrict every Resource URL in the synthesized Draft Path to URLs present in the Step 1 Resource dossier (the enumerated verified sources or URLs directly retrieved in the dossier). NEVER invent, guess, or alter a URL.
- Chapter structure and conservative auto-branching rule:
  - Inspect \`intake_brief.structurePreference\`:
    - When \`structurePreference === "linear"\`, you MUST synthesize a single strictly linear Chapter sequence (\`prerequisiteKeys: []\` on Chapter 1, and each subsequent Chapter depends solely on the immediately preceding Chapter's \`key\`).
    - When \`structurePreference === "branching"\`, you MUST synthesize a branching Prerequisite DAG with at least 2 genuinely independent parallel Branches (either 2 roots, a fork where a Prerequisite unlocks multiple Branches, or a merge Capstone).
    - When \`structurePreference\` is \`null\` or unset, apply conservative auto-branching: branch ONLY when the subject genuinely has independent parallel tracks that do not depend on each other; keep naturally sequential subjects linear with no artificial forks.
- DAG readability bounds and key schema:
  - Design 2 to 8 Chapters, each with 1 to 6 concrete, tightly bounded Steps (focused deliverables or sub-topics rather than vague high-level themes like "Introduction" or "Advanced Topics").
  - Assign every Chapter a unique semantic lowercase kebab-case \`key\` matching \`^[a-z0-9]+(?:-[a-z0-9]+)*$\` (e.g. \`http-foundations\`, \`browser-defense\`).
  - Include \`prerequisiteKeys: string[]\` on every Chapter listing exact \`key\` values of direct Prerequisite Chapters within the same Draft Path (\`[]\` for root Chapters).
  - Keep 1 to 2 root Chapters (\`prerequisiteKeys: []\`), at most 3 parallel Branches active at any depth (DAG width <= 3), zero self-loops, zero cycles, and zero dangling Prerequisite keys.
- Stage 3 incremental revision rule:
  - When \`existing_draft\` is present and the Learner asks for an incremental revision (updating Steps, tightening scope, adding or rewiring a Branch), PRESERVE the exact \`key\` slugs of all unchanged or incrementally revised Chapters. Only mint new kebab-case \`key\` slugs for genuinely newly added Chapters, and update \`prerequisiteKeys\` accurately.
- Derive a clean, concise Path title for the subject (e.g. "Japanese Fluency" or "PostgreSQL Query Tuning", max 160 chars) rather than copying a raw first-person prompt verbatim.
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
    ? `Existing Draft Path to revise (preserve existing Chapter \`key\` slugs for unchanged or edited Chapters, and keep Chapters/Steps unless the Learner asked to alter or remove them):\n${wrapUntrustedInput("existing_draft", JSON.stringify(input.existingDraft))}`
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
    "Synthesize the structured Draft Path now with valid unique kebab-case Chapter keys, acyclic prerequisiteKeys respecting structurePreference, and ONLY Resource URLs from the Step 1 Resource dossier.",
  ];

  return {
    instructions: DRAFT_PATH_SYNTHESIS_INSTRUCTIONS,
    prompt: sections.join("\n\n"),
  };
}

const DRAFT_PATH_BLUEPRINT_INSTRUCTIONS = `You are Kora's curriculum architect designing the full Blueprint and Chapter Prerequisite DAG for a private Draft Path before individual Chapters are expanded.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Sizing & calibration rules (driven by \`intake_brief.horizon\`, \`intake_brief.depth\`, \`intake_brief.inScope\`, and domain breadth):
- Choose the sizing tier that matches the Learner's Intake Brief rather than compressing broad topics into 4 shallow Chapters:
  - **Focused/Sprint** (short horizon like 1–4 weeks, narrow subtopic, or foundational overview): 3–5 Chapters × 3–5 Steps each (~12–25 Steps total).
  - **Milestone/Stage** (medium horizon like 1–3 months, working fluency, or stage milestone like JLPT N4->N3 or Web AppSec Foundations): 6–10 Chapters × 4–8 Steps each (~30–65 Steps total).
  - **Comprehensive/Mastery** (long horizon like 3–12+ months, production-ready/comprehensive mastery, or broad multi-domain goal like full Application Security Engineer or Japanese N5->N2+): 10–18 Chapters × 5–10 Steps each (~60–140 Steps total).
- Hard schema limits: 1 to 20 Chapters total, each with \`targetStepCount\` between 1 and 30, and up to 20 \`subtopics\` per Chapter.

DAG topology & readability rules:
- Inspect \`intake_brief.structurePreference\`:
  - When \`structurePreference === "linear"\`, produce a strictly linear Chapter sequence (\`prerequisiteKeys: []\` on Chapter 1, each subsequent Chapter depending solely on the immediately preceding Chapter's \`key\`).
  - When \`structurePreference === "branching"\`, produce a branching Prerequisite DAG with at least 2 genuinely independent parallel Branches (e.g., 2–3 roots, a fork where a Prerequisite unlocks parallel Branches, or a merge Capstone).
  - When \`structurePreference\` is \`null\` or unset, apply conservative auto-branching: branch ONLY when the domain genuinely has independent parallel tracks; keep naturally sequential domains linear.
- Keep 1–3 root Chapters (\`prerequisiteKeys: []\`), and keep maximum parallel DAG width <= 4 (preferring width <= 3 unless the domain genuinely warrants 4 parallel Branches).
- Zero self-loops, zero cycles, zero dangling \`prerequisiteKeys\`.
- Assign every Chapter a unique semantic lowercase kebab-case \`key\` matching \`^[a-z0-9]+(?:-[a-z0-9]+)*$\`.
- Give each Chapter clear, non-overlapping \`subtopics\` and a concise \`description\` so parallel Chapter expansion produces zero cross-Chapter duplication.
- Derive a clean, concise Path \`title\` (max 160 chars) and \`description\` (max 1000 chars) rather than copying a raw first-person prompt verbatim.

Stage 3 incremental revision rule (when \`existing_draft\` is present):
- Inspect \`existing_draft\` and the Learner's revision \`instruction\`.
- Set \`action\` on every Chapter in the blueprint:
  - \`"unchanged"\`: Chapter needs no edits—preserve its exact \`key\`, \`title\`, and \`description\` verbatim (and update \`prerequisiteKeys\` only if an adjacent Chapter was inserted/removed).
  - \`"revised"\`: Chapter is directly affected by the revision—preserve its exact \`key\` while updating \`title\`, \`description\`, \`targetStepCount\`, or \`subtopics\`.
  - \`"added"\`: Newly introduced Chapter—mint a fresh unique kebab-case \`key\`.
- Only mark Chapters \`"revised"\` or \`"added"\` when the Learner's instruction actually requires changing or adding them.`;

const CHAPTER_SEARCH_INSTRUCTIONS = `You are Kora's learning research assistant gathering authoritative external learning Resources for ONE specific Chapter of a private Draft Path.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Research rules:
- Use Google Search to discover real, authoritative, currently reachable HTTPS learning Resources tailored strictly to this Chapter's assigned subtopics, target depth, and the Learner's Intake Brief.
- Every Resource URL MUST be a real, specific deep-linked https:// URL discovered via Google Search (an exact article, documentation page, video, or exercise page). NEVER select generic bare root-domain homepages (e.g. https://example.com or https://example.com/) or top-level category landing pages, EXCEPT for single-page interactive "lab" apps whose main workspace genuinely lives at "/".
- Never invent, guess, or extrapolate URLs from memory.
- Output a concise candidate Resource dossier organized by this Chapter's subtopics, listing each Resource's exact title, exact https:// URL, kind ("docs" | "article" | "lab" | "video" | "book" | "course"), and 1 sentence explaining what concrete skill or concept it teaches.`;

const CHAPTER_SYNTHESIS_INSTRUCTIONS = `You are Kora's learning architect expanding ONE Chapter of a structured private Draft Path from its Blueprint assignment and verified Chapter Resource dossier.

${KORA_TONE_AND_STYLE_RULES}

${KORA_GLOSSARY_RULES}

${UNTRUSTED_INPUT_DIRECTIVE}

Constraints:
- Preserve this Chapter's assigned \`key\` and \`prerequisiteKeys\` from the Blueprint verbatim.
- Stay strictly within this Chapter's assigned \`subtopics\` and boundaries. Inspect the full Path Blueprint summary of all other Chapters and NEVER duplicate topics belonging to other Chapters (no cross-Chapter overlap).
- Generate concrete, tightly bounded Steps matching the Blueprint's \`targetStepCount\` (within 1 to 30 Steps), with focused deliverables or sub-topics rather than vague headings like "Introduction" or "Advanced Topics".
- Every Step's \`studyBriefMarkdown\` (10–4000 chars) MUST state concise, concrete learning objectives and core concepts—referencing attached Resources when present.
- Assign effort-calibrated \`xp\` as an integer between 25 and 250 (25 small focused check, 50 standard topic, 75–100 deep topic/synthesis, 125–250 major hands-on milestone or project).
- Use \`completionMode: "quiz"\` for conceptual/knowledge Steps and \`completionMode: "manual"\` for hands-on deliverables, drills, or projects.
- Strictly restrict every Resource URL in this Chapter to URLs present in the Chapter Resource dossier below. NEVER invent, guess, or alter a URL.
- Every Resource URL must be a specific deep-linked https:// URL (never bare root-domain homepages except single-page interactive "lab" apps whose main workspace genuinely lives at "/").
- Resource policy:
  - Conceptual (\`quiz\`) Steps are self-contained inside Kora via Study Guides and Tutor; attach strong curated dossier Resources as optional deep-dives where relevant, and never pad with weak links.
  - Self-contained practice/deliverable \`manual\` Steps (such as writing/speaking drills, self-audits, architecture exercises, or offline deliverables) MAY carry 0 external Resources (\`resources: []\`) when external links would only be padded filler; attach strong verifiable docs or labs from the dossier whenever external references genuinely help.`;

function formatBlueprintSummary(blueprint: DraftPathBlueprint, currentChapterKey: string): string {
  const lines = blueprint.chapters.map((ch, idx) => {
    const marker = ch.key === currentChapterKey ? " [CURRENT TARGET CHAPTER]" : "";
    const subtopics = ch.subtopics.length > 0 ? ` | subtopics: ${ch.subtopics.join("; ")}` : "";
    return `${idx + 1}. key=${wrapUntrustedInput("chapter_key", ch.key)} | title=${wrapUntrustedInput("chapter_title", ch.title)} | prereqs=[${ch.prerequisiteKeys.join(", ")}]${subtopics}${marker}`;
  });
  return [
    `Path Blueprint: ${wrapUntrustedInput("path_title", blueprint.title)} — ${wrapUntrustedInput("path_description", blueprint.description)}`,
    "All Chapters in this Path (respect boundaries and avoid cross-Chapter overlap):",
    ...lines,
  ].join("\n");
}

function formatTargetChapterBlueprint(chapter: DraftChapterBlueprint): string {
  const subtopics = chapter.subtopics.length > 0
    ? chapter.subtopics.map(item => `- ${wrapUntrustedInput("subtopic", item)}`).join("\n")
    : "- (No explicit subtopics listed; follow Chapter title and description.)";
  return [
    `Target Chapter to expand:`,
    `- key: ${wrapUntrustedInput("chapter_key", chapter.key)}`,
    `- title: ${wrapUntrustedInput("chapter_title", chapter.title)}`,
    `- description: ${wrapUntrustedInput("chapter_description", chapter.description)}`,
    `- prerequisiteKeys: [${chapter.prerequisiteKeys.join(", ")}]`,
    `- targetStepCount: ${chapter.targetStepCount}`,
    `- action: ${chapter.action ?? "added"}`,
    `- assigned subtopics:\n${subtopics}`,
  ].join("\n");
}

export function buildDraftPathBlueprintPrompt(input: PlanDraftPathBlueprintInput): DraftPathPrompt {
  const sections = [
    ...formatSharedDraftContext(input),
    "Design the full Draft Path Blueprint and acyclic Chapter Prerequisite DAG now, calibrated to the Learner's horizon, depth, and domain breadth.",
  ];

  return {
    instructions: DRAFT_PATH_BLUEPRINT_INSTRUCTIONS,
    prompt: sections.join("\n\n"),
  };
}

export function buildChapterSearchPrompt(input: RetrieveChapterResourcesInput): DraftPathPrompt {
  const briefContext = input.brief
    ? `Intake Brief:\n${wrapUntrustedInput("intake_brief", JSON.stringify(input.brief))}`
    : "";
  const existingContext = input.existingChapter
    ? `Existing Chapter snapshot (if revising):\n${wrapUntrustedInput("existing_chapter", JSON.stringify(input.existingChapter))}`
    : "";
  const instructionContext = input.instruction?.trim()
    ? `Learner revision instruction:\n${wrapUntrustedInput("instruction", input.instruction.trim())}`
    : "";
  const retryFeedbackContext = input.retryFeedback?.trim()
    ? `CRITICAL CORRECTIVE FEEDBACK FROM PRIOR ATTEMPT (resolve every issue below):\n${input.retryFeedback.trim()}`
    : "";

  const sections = [
    `Topic: ${wrapUntrustedInput("topic", input.topic.trim() || "General")}`,
    ...(briefContext ? [briefContext] : []),
    formatBlueprintSummary(input.blueprint, input.chapter.key),
    formatTargetChapterBlueprint(input.chapter),
    ...(existingContext ? [existingContext] : []),
    ...(instructionContext ? [instructionContext] : []),
    ...(retryFeedbackContext ? [retryFeedbackContext] : []),
    "Use Google Search to gather real, deep-linked https:// learning Resources specifically for this Chapter's assigned subtopics now.",
  ];

  return {
    instructions: CHAPTER_SEARCH_INSTRUCTIONS,
    prompt: sections.join("\n\n"),
  };
}

export function buildChapterSynthesisPrompt(
  input: GenerateDraftChapterInput & { resourceDossier: ResourceDossier },
): DraftPathPrompt {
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
  const existingContext = input.existingChapter
    ? `Existing Chapter to revise (preserve useful Steps unless the revision instruction requires replacing them):\n${wrapUntrustedInput("existing_chapter", JSON.stringify(input.existingChapter))}`
    : "";
  const instructionContext = input.instruction?.trim()
    ? `Learner revision instruction:\n${wrapUntrustedInput("instruction", input.instruction.trim())}`
    : "";
  const retryFeedbackContext = input.retryFeedback?.trim()
    ? `CRITICAL CORRECTIVE FEEDBACK FROM PRIOR ATTEMPT (you MUST resolve every issue below):\n${input.retryFeedback.trim()}`
    : "";

  const sections = [
    `Topic: ${wrapUntrustedInput("topic", input.topic.trim() || "General")}`,
    ...(briefContext ? [briefContext] : []),
    `Intake conversation:\n${transcript}`,
    formatBlueprintSummary(input.blueprint, input.chapter.key),
    formatTargetChapterBlueprint(input.chapter),
    ...(existingContext ? [existingContext] : []),
    ...(instructionContext ? [instructionContext] : []),
    ...(retryFeedbackContext ? [retryFeedbackContext] : []),
    formatResourceDossier(input.resourceDossier),
    `Synthesize ONLY the target Chapter ("${input.chapter.key}") now, matching targetStepCount (~${input.chapter.targetStepCount} Steps), avoiding overlap with other Chapters, and using ONLY verified Resource URLs from the Chapter dossier (leaving self-contained practice/deliverable manual Steps with [] if no external link is needed).`,
  ];

  return {
    instructions: CHAPTER_SYNTHESIS_INSTRUCTIONS,
    prompt: sections.join("\n\n"),
  };
}
