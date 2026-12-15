import type {
  AiPort,
  DraftChapterBlueprint,
  DraftPathBlueprint,
  GeneratedQuizQuestion,
  GenerateDraftChapterInput,
  GenerateDraftPathInput,
  GenerateQuizInput,
  IntakeBrief,
  IntakeBriefPatch,
  IntakeStreamEvent,
  PlanDraftPathBlueprintInput,
  RawDraftChapter,
  RawDraftPath,
  ResourceDossier,
  RetrieveChapterResourcesInput,
  RetrieveDraftResourcesInput,
  RetrievedResourceSource,
  StreamChapterSummaryInput,
  StreamIntakeReplyInput,
  StreamStepTutorReplyInput,
  StreamStudyGuideInput,
  StructurePreference,
  TriggerGenerationToolResult,
} from "@/core/ports/ai.port";
import { allocateUniqueChapterKey, hasBranchingTopology } from "@/core/path-graph";
import { createSeededIntakeBrief, mergeIntakeBrief } from "@/core/ports/ai.port";

export interface FakeAiAdapterOptions {
  streamIntakeReply?: (input: StreamIntakeReplyInput) => AsyncIterable<IntakeStreamEvent>;
  planDraftPathBlueprint?: (input: PlanDraftPathBlueprintInput) => Promise<DraftPathBlueprint>;
  retrieveChapterResources?: (input: RetrieveChapterResourcesInput) => Promise<ResourceDossier>;
  generateDraftChapter?: (input: GenerateDraftChapterInput) => Promise<RawDraftChapter>;
  retrieveDraftResources?: (input: RetrieveDraftResourcesInput) => Promise<ResourceDossier>;
  generateDraftPath?: (input: GenerateDraftPathInput) => Promise<RawDraftPath>;
  generateQuiz?: (input: GenerateQuizInput) => Promise<GeneratedQuizQuestion[]>;
  streamChapterSummary?: (input: StreamChapterSummaryInput) => AsyncIterable<string>;
  streamStudyGuide?: (input: StreamStudyGuideInput) => AsyncIterable<string>;
  streamStepTutorReply?: (input: StreamStepTutorReplyInput) => AsyncIterable<string>;
}

function splitIntoChunks(text: string): string[] {
  const words = text.split(" ");
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 4) {
    const slice = words.slice(i, i + 4).join(" ");
    chunks.push(i + 4 < words.length ? `${slice} ` : slice);
  }
  return chunks;
}

function joinNaturalList(parts: string[]): string {
  if (parts.length === 0) {
    return "";
  }
  if (parts.length === 1) {
    return parts[0]!;
  }
  if (parts.length === 2) {
    return `${parts[0]} and ${parts[1]}`;
  }
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

function buildOpenerBriefPatch(input: StreamIntakeReplyInput, brief: IntakeBrief): IntakeBriefPatch | null {
  const topic = input.topic.trim();
  if (!topic || brief.goal) {
    return null;
  }
  return {
    goal: topic.slice(0, 400),
  };
}

function buildOpenerReply(input: StreamIntakeReplyInput, brief: IntakeBrief): string {
  const topic = input.topic.trim() || "this topic";
  const contextParts: string[] = [];
  if (brief.experience) {
    contextParts.push(`${brief.experience} experience`);
  }
  if (brief.pace) {
    contextParts.push(`${brief.pace} per week`);
  }
  if (brief.focus) {
    contextParts.push(`a ${brief.focus} focus`);
  }

  const opener = contextParts.length > 0
    ? `Let's design your ${topic} Path, tailored for ${joinNaturalList(contextParts)}.`
    : `Let's design your ${topic} Path.`;

  if (!brief.currentBaseline) {
    return `${opener} What is your current background with it, and what concrete outcome do you want to reach?`;
  }
  if (!brief.pace) {
    return `${opener} Roughly how many hours per week can you dedicate to this Path?`;
  }
  if (!brief.focus) {
    return `${opener} Would you prefer hands-on practice, conceptual depth, or a balanced mix?`;
  }
  return `${opener} What concrete milestone or project do you want to reach by the end of this Path?`;
}

function isGenerationTriggerPhrase(latestMessage: string): boolean {
  const lower = latestMessage.trim().toLowerCase();
  if (!lower || /\b(?:don'?t|do not|not yet|hold off|wait)\b/.test(lower)) {
    return false;
  }
  if (
    /^(?:please\s+)?skip(?:\s+(?:ahead|questions|the\s+questions|scoping|clarifying|to\s+(?:draft|generation|build|the\s+path)))?[!.]*$/.test(
      lower,
    )
  ) {
    return true;
  }
  return /\b(?:looks good|build it|go ahead|start generating|let'?s\s+generate|skip\s+ahead|generate(?:\s+(?:now|it|my|the)\b|\s+draft(?:\s+path)?|\s*$))\b/.test(
    lower,
  );
}

function isScopePivotPhrase(latestMessage: string): boolean {
  const lower = latestMessage.trim().toLowerCase();
  return /\b(?:actually|instead|pivot|switch(?:\s+to)?|change(?:\s+(?:the\s+)?(?:topic|scope|focus|goal))?|different topic|scratch that)\b/.test(
    lower,
  );
}

function extractPace(text: string): string | null {
  const match = text.match(
    /\b(\d+(?:\s*[-–—]\s*\d+)?\+?\s*(?:h|hrs?|hours?)(?:\s*(?:\/|per|a)\s*(?:week|wk|day))?)\b/i,
  );
  return match?.[1]?.trim() ?? null;
}

function extractFocus(text: string): string | null {
  if (/\b(?:hands-on|practical|projects?|labs?)\b/i.test(text)) {
    return "Hands-on";
  }
  if (/\b(?:conceptual|theory|fundamentals|mental models?)\b/i.test(text)) {
    return "Conceptual";
  }
  if (/\bbalanced\b/i.test(text)) {
    return "Balanced";
  }
  return null;
}

function extractHorizon(text: string): string | null {
  const labeled = text.match(
    /\b(?:horizon|timeline)(?:\s+is|\s*:)?\s*([^.,;!?]+)/i,
  );
  if (labeled?.[1]) {
    return labeled[1].trim().slice(0, 200);
  }

  const boundedWindow = text.match(
    /\b(?:over(?:\s+the\s+next)?|within|in(?:\s+the\s+next)?|target(?:ing)?(?:\s+a)?|for(?:\s+a)?)\s+(\d+(?:\s*[-–—]\s*\d+)?\s*(?:days?|weeks?|wks?|months?|mos?)|this\s+(?:quarter|month|semester))\b/i,
  );
  if (boundedWindow?.[1]) {
    return boundedWindow[1].trim().slice(0, 200);
  }

  const sprintOrDeadline = text.match(
    /\b(\d+(?:\s*[-–—]\s*\d+)?[-\s]*(?:day|week|wk|month|mo)s?\s+(?:horizon|timeline|sprint|window|plan)|by\s+(?:the\s+end\s+of\s+)?(?:january|february|march|april|may|june|july|august|september|october|november|december|q[1-4]|next\s+month|end\s+of\s+(?:the\s+)?(?:month|quarter|year)))\b/i,
  );
  return sprintOrDeadline?.[1]?.trim().slice(0, 200) ?? null;
}

function extractDepth(text: string): string | null {
  const labeled = text.match(
    /\bdepth(?:\s+is|\s*:)?\s*([^.,;!?]+)/i,
  );
  if (labeled?.[1]) {
    return labeled[1].trim().slice(0, 200);
  }

  const match = text.match(
    /\b(production[-\s]?ready(?:\s+mastery)?|interview[-\s]?ready|working\s+fluency|conversational\s+fluency|foundational(?:\s+(?:overview|understanding))?|surface\s+overview|deep\s+(?:internal|practical|architectural)\s+(?:mastery|detail|understanding)|comprehensive\s+mastery|operational\s+mastery)\b/i,
  );
  return match?.[1]?.trim().slice(0, 200) ?? null;
}

function extractPreferredFormats(text: string): string[] {
  const formats: string[] = [];
  if (/\b(?:docs|documentation)\b/i.test(text)) {
    formats.push("docs");
  }
  if (/\b(?:labs?|experiments?|exercises?|interactive)\b/i.test(text)) {
    formats.push("labs");
  }
  if (/\b(?:articles?|guides?|tutorials?|blogs?)\b/i.test(text)) {
    formats.push("articles");
  }
  if (/\b(?:videos?|walkthroughs?)\b/i.test(text)) {
    formats.push("videos");
  }
  if (/\bbooks?\b/i.test(text)) {
    formats.push("books");
  }
  return formats;
}

function extractConstraints(text: string): string[] {
  const found: string[] = [];
  const patterns = [
    /\bno\s+videos?\b/gi,
    /\bfree(?:\s+resources?)?\s+only\b/gi,
    /\bevenings?(?:\s+only)?\b/gi,
    /\bweekends?(?:\s+only)?\b/gi,
    /\b(?:under|within)\s+\d+\s+(?:days?|weeks?|months?)\b/gi,
    /\bdeep\s+practical\s+detail\b/gi,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const value = match[0].trim();
      if (value) {
        found.push(value);
      }
    }
  }
  return found;
}

function extractOutOfScope(text: string): string[] {
  const excluded: string[] = [];
  const patterns = [
    /\b(?:skip|avoid|exclude|without|not interested in|out of scope:?)\s+([^.,;!?]+)/gi,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const candidate = match[1]?.trim();
      if (!candidate) {
        continue;
      }
      if (/^(?:ahead|questions|the\s+questions|scoping|clarifying|to\s+(?:draft|generation|build))\b/i.test(candidate)) {
        continue;
      }
      excluded.push(candidate.slice(0, 100));
    }
  }
  return excluded;
}

function extractInScopeItems(text: string): string[] {
  const cleaned = text
    .replace(/\b(?:skip|avoid|exclude|without|not interested in|out of scope:?)\s[^.,;!?]+/gi, "")
    .trim();
  const focusClauses: string[] = [];
  const patterns = [
    /\b(?:understand|cover|covering|focus on|master|diagnose|build|learn(?:ing)?(?:\s+about)?|include|switch(?:\s+to)?|pivot(?:\s+to)?)\s+([^.!?]+)/gi,
  ];
  for (const pattern of patterns) {
    for (const match of cleaned.matchAll(pattern)) {
      const clause = match[1]?.trim();
      if (clause) {
        focusClauses.push(clause);
      }
    }
  }

  const items: string[] = [];
  for (const clause of focusClauses) {
    const withoutTail = clause
      .replace(/\b(?:instead|please|by the end.*|at work.*|(?:over|within)\s+\d+(?:\s*[-–—]\s*\d+)?\s*(?:day|week|wk|month|mo).*|to\s+(?:production[-\s]?ready|foundational|working\s+fluency|conversational|interview[-\s]?ready|comprehensive|operational).*)\b/gi, "")
      .trim();
    const parts = withoutTail
      .split(/\s*(?:,|;|\band\b)\s*/i)
      .map(part => part.replace(/^(?:want to|to|how to|the|a|an|my)\s+/i, "").trim())
      .filter(part => part.length >= 2 && part.length <= 120);
    for (const part of parts) {
      if (!/^(?:hold everyday|pass)\b/i.test(part)) {
        items.push(part);
      }
      else {
        items.push(part.replace(/^(?:hold|pass)\s+/i, "").trim());
      }
    }
  }

  return items.filter(Boolean);
}

function isBaselineStatement(text: string): boolean {
  return /\b(?:i know|i use|i have|i've|i'm|i am|familiar with|experience|beginner|intermediate|advanced|years?|daily|currently|background|never used|new to|worked with|working with|comfortable with|write|writing)\b/i.test(
    text,
  );
}

function extractStructurePreference(text: string): StructurePreference | undefined {
  const lower = text.toLowerCase();
  if (/\b(?:make\s+(?:it|this|the\s+path)\s+linear|linear\s+(?:chain|sequence|structure|instead)|strictly\s+linear|sequential\s+chapters)\b/i.test(lower)) {
    return "linear";
  }
  if (/\b(?:branching|parallel\s+branch(?:es)?|skill\s+tree|split\s+into\s+parallel|non-linear|fork)\b/i.test(lower)) {
    return "branching";
  }
  return undefined;
}

function isGoalStatement(text: string): boolean {
  return /\b(?:want to|goal is|aiming to|looking to|trying to|need to|hope to|pass|diagnose|build|master|learn to|ship|improve)\b/i.test(
    text,
  );
}

function mergeUnique(existing: readonly string[], additions: readonly string[]): string[] {
  const seen = new Set(existing.map(item => item.toLowerCase()));
  const merged = [...existing];
  for (const item of additions) {
    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(trimmed);
    }
  }
  return merged;
}

function buildScopingBriefPatch(input: StreamIntakeReplyInput, brief: IntakeBrief): IntakeBriefPatch | null {
  const userMessages = input.messages.filter(m => m.role === "user");
  const latest = userMessages.at(-1)?.content.trim() ?? "";
  if (!latest) {
    return null;
  }

  const patch: IntakeBriefPatch = {};
  const trigger = isGenerationTriggerPhrase(latest);
  const pivot = isScopePivotPhrase(latest);

  if (!trigger) {
    const pace = extractPace(latest);
    if (pace && (!brief.pace || pivot)) {
      patch.pace = pace.slice(0, 100);
    }

    const focus = extractFocus(latest);
    if (focus && (!brief.focus || pivot)) {
      patch.focus = focus;
    }

    const horizon = extractHorizon(latest);
    if (horizon && (!brief.horizon || pivot)) {
      patch.horizon = horizon;
    }

    const depth = extractDepth(latest);
    if (depth && (!brief.depth || pivot)) {
      patch.depth = depth;
    }

    const structurePref = extractStructurePreference(latest);
    if (structurePref !== undefined) {
      patch.structurePreference = structurePref;
    }

    const formats = extractPreferredFormats(latest);
    if (formats.length > 0) {
      patch.preferredFormats = mergeUnique(brief.preferredFormats, formats);
    }

    const constraints = extractConstraints(latest);
    if (constraints.length > 0) {
      patch.constraints = mergeUnique(brief.constraints, constraints);
    }

    const excluded = extractOutOfScope(latest);
    if (excluded.length > 0) {
      patch.outOfScope = mergeUnique(brief.outOfScope, excluded);
    }

    if (isBaselineStatement(latest) && (!brief.currentBaseline || pivot)) {
      patch.currentBaseline = latest.slice(0, 400);
    }

    if (pivot) {
      patch.goal = latest.slice(0, 400);
      const pivotedScope = extractInScopeItems(latest);
      patch.inScope = pivotedScope;
      patch.readyToGenerate = false;
    }
    else {
      if (isGoalStatement(latest)) {
        patch.goal = latest.slice(0, 400);
      }
      else if (!brief.goal && input.topic.trim()) {
        patch.goal = input.topic.trim().slice(0, 400);
      }

      const scopeItems = extractInScopeItems(latest);
      if (scopeItems.length > 0) {
        patch.inScope = mergeUnique(brief.inScope, scopeItems);
      }

      const candidate = mergeIntakeBrief(brief, patch);
      if (candidate.goal && candidate.currentBaseline && candidate.inScope.length > 0 && !candidate.readyToGenerate) {
        patch.readyToGenerate = true;
      }
    }
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

function isStage3RevisionRequest(latestMessage: string): boolean {
  const lower = latestMessage.trim().toLowerCase();
  if (!lower) {
    return false;
  }
  if (/^(?:why|what|which|is\s+step|are\s+(?:there|any)|does\s+(?:this|chapter|step)|how\s+(?:does|do|is|are|many|long|much))\b/i.test(lower)) {
    return false;
  }
  return /\b(?:drop|remove|skip|delete|add|include|shorten|compact|condense|deeper|change|replace|focus\s+more|make\s+(?:it|this|the)|update|revise|swap|reorder|expand|trim|split|merge|branch|linear)\b/i.test(
    lower,
  );
}

function buildReviewBriefPatch(latestMessage: string, brief: IntakeBrief): IntakeBriefPatch | null {
  const trimmed = latestMessage.trim();
  if (!trimmed) {
    return null;
  }

  const patch: IntakeBriefPatch = {};
  const pace = extractPace(trimmed);
  if (pace) {
    patch.pace = pace.slice(0, 100);
  }

  const focus = extractFocus(trimmed);
  if (focus) {
    patch.focus = focus;
  }

  const horizon = extractHorizon(trimmed);
  if (horizon) {
    patch.horizon = horizon;
  }

  const depth = extractDepth(trimmed);
  if (depth) {
    patch.depth = depth;
  }

  const structurePref = extractStructurePreference(trimmed);
  if (structurePref !== undefined) {
    patch.structurePreference = structurePref;
  }

  const formats = extractPreferredFormats(trimmed);
  if (formats.length > 0) {
    patch.preferredFormats = mergeUnique(brief.preferredFormats, formats);
  }

  const constraints = extractConstraints(trimmed);
  if (constraints.length > 0) {
    patch.constraints = mergeUnique(brief.constraints, constraints);
  }

  const excluded = extractOutOfScope(trimmed);
  if (excluded.length > 0) {
    patch.outOfScope = mergeUnique(brief.outOfScope, excluded);
  }

  const scopeItems = extractInScopeItems(trimmed);
  if (scopeItems.length > 0) {
    patch.inScope = mergeUnique(brief.inScope, scopeItems);
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

function buildStage3QuestionReply(input: StreamIntakeReplyInput, latestUserMessage: string): string {
  const draft = input.existingDraft;
  const topicPhrase = input.topic.trim() || "this topic";
  if (!draft) {
    return `Here are the details for your ${topicPhrase} Draft Path. Ask about any Chapter, Step, or Resource, or tell me what you would like to change.`;
  }

  const lower = latestUserMessage.toLowerCase();
  const chapterMatch = lower.match(/\bchapter\s+(\d+)\b/);
  const matchedByTitle = draft.chapters.find(ch => lower.includes(ch.title.toLowerCase()));
  const stepMatch = lower.match(/\bstep\s+(\d+)\b/);
  const asksAboutResources = /\b(?:resources?|links?|docs?|articles?|videos?|labs?|readings?)\b/.test(lower);
  const titleByKey = new Map(draft.chapters.map(ch => [ch.key, ch.title]));

  const flatSteps = draft.chapters.flatMap(chapter =>
    chapter.steps.map(step => ({
      chapterTitle: chapter.title,
      step,
    })),
  );

  if (stepMatch) {
    const requestedStepNum = Number.parseInt(stepMatch[1], 10);
    const targetChapter = matchedByTitle
      ?? (chapterMatch ? draft.chapters[Number.parseInt(chapterMatch[1], 10) - 1] : undefined);
    const matched = targetChapter
      ? (() => {
          const step = targetChapter.steps[requestedStepNum - 1];
          return step ? { chapterTitle: targetChapter.title, step } : null;
        })()
      : (flatSteps[requestedStepNum - 1] ?? null);

    if (matched) {
      const { chapterTitle, step } = matched;
      const modeLabel = step.completionMode === "manual"
        ? "manual (hands-on practice)"
        : "quiz (active-recall Quiz)";
      const resourceList = step.resources.length > 0
        ? ` Resources: ${step.resources.map(r => `${r.title} (${r.kind})`).join(", ")}.`
        : "";
      return `Step "${step.title}" in "${chapterTitle}" uses completionMode ${modeLabel} for ${step.xp} XP. ${step.studyBriefMarkdown}${resourceList}`;
    }
  }

  const resolvedChapter = matchedByTitle
    ?? (chapterMatch ? draft.chapters[Number.parseInt(chapterMatch[1], 10) - 1] : undefined);
  if (resolvedChapter) {
    if (asksAboutResources) {
      const chapterResources = resolvedChapter.steps.flatMap(step =>
        step.resources.map(res => `${res.title} (${res.kind})`),
      );
      const resourceText = chapterResources.length > 0
        ? chapterResources.join(", ")
        : "no linked Resources yet";
      return `"${resolvedChapter.title}" includes ${resourceText} across ${resolvedChapter.steps.length} ${resolvedChapter.steps.length === 1 ? "Step" : "Steps"}.`;
    }

    const prereqTitles = resolvedChapter.prerequisiteKeys
      .map(key => titleByKey.get(key))
      .filter((title): title is string => Boolean(title));
    const orderContext = prereqTitles.length > 0
      ? ` It unlocks after ${prereqTitles.map(title => `"${title}"`).join(" and ")} so you build on those foundations before practicing "${resolvedChapter.title}".`
      : " It starts unlocked immediately with no Prerequisites.";
    const stepSummary = resolvedChapter.steps
      .map(s => `"${s.title}" (${s.completionMode}, ${s.xp} XP)`)
      .join(", ");
    return `"${resolvedChapter.title}" covers ${resolvedChapter.description || draft.description}${orderContext} Its Steps are: ${stepSummary}.`;
  }

  if (asksAboutResources) {
    const allResources = draft.chapters.flatMap(ch =>
      ch.steps.flatMap(st => st.resources.map(r => `"${ch.title}": ${r.title} (${r.kind})`)),
    );
    if (allResources.length > 0) {
      return `Your "${draft.title}" Draft Path includes these Resources: ${allResources.join("; ")}.`;
    }
  }

  const chapterOverview = draft.chapters
    .map((ch) => {
      const modes = [...new Set(ch.steps.map(s => s.completionMode))].join("/");
      const prereqTitles = ch.prerequisiteKeys
        .map(key => titleByKey.get(key))
        .filter((title): title is string => Boolean(title));
      const unlockLabel = prereqTitles.length > 0
        ? `, requires ${prereqTitles.join(" & ")}`
        : ", starts unlocked";
      return `"${ch.title}" (${ch.steps.length} ${ch.steps.length === 1 ? "Step" : "Steps"}, completionMode: ${modes}${unlockLabel})`;
    })
    .join("; ");
  return `Your "${draft.title}" Draft Path includes ${chapterOverview}. You can inspect any Step's Study Brief or ask me to adjust the structure.`;
}

function buildAdaptiveReply(
  input: StreamIntakeReplyInput,
  brief: IntakeBrief,
  triggerResult: TriggerGenerationToolResult | null,
): string {
  const topicPhrase = input.topic.trim() || "this topic";
  const latestUserMessage = [...input.messages].reverse().find(m => m.role === "user")?.content.trim() ?? "";

  if (input.phase === "review" || input.existingDraft) {
    const title = input.existingDraft?.title ?? topicPhrase;
    if (!isStage3RevisionRequest(latestUserMessage)) {
      return buildStage3QuestionReply(input, latestUserMessage);
    }
    if (triggerResult && !triggerResult.ok) {
      return `I could not update your ${title} Draft Path right now: ${triggerResult.message} Your current Draft Path is unchanged, and you can still ask questions about it or click Start Path.`;
    }
    return `Understood—I am updating your ${title} Draft Path based on your request now. Review the revised plan once ready and let me know if you want further adjustments, or click Start Path when ready.`;
  }

  if (input.phase === "opener") {
    return buildOpenerReply(input, brief);
  }

  if (triggerResult) {
    if (triggerResult.ok) {
      return `Got it—I've started generating your ${topicPhrase} Draft Path now.`;
    }
    return `I could not start generating your ${topicPhrase} Draft Path right now: ${triggerResult.message} You can keep refining your Intake Brief here or try again once a slot is available.`;
  }

  if (isGenerationTriggerPhrase(latestUserMessage)) {
    return `Got it—I am ready to generate your ${topicPhrase} Draft Path now.`;
  }

  if (isScopePivotPhrase(latestUserMessage)) {
    return `Understood—I updated your Intake Brief for the new direction and reopened scoping. What specific subtopics or concrete deliverable should this revised ${topicPhrase} Path cover?`;
  }

  if (brief.readyToGenerate) {
    const recapParts: string[] = [];
    if (brief.goal) {
      recapParts.push(`goal: ${brief.goal}`);
    }
    if (brief.currentBaseline) {
      recapParts.push(`baseline: ${brief.currentBaseline}`);
    }
    if (brief.horizon) {
      recapParts.push(`horizon: ${brief.horizon}`);
    }
    if (brief.depth) {
      recapParts.push(`depth: ${brief.depth}`);
    }
    if (brief.inScope.length > 0) {
      recapParts.push(`in scope: ${brief.inScope.join(", ")}`);
    }
    if (brief.outOfScope.length > 0) {
      recapParts.push(`out of scope: ${brief.outOfScope.join(", ")}`);
    }
    if (brief.pace) {
      recapParts.push(`pace: ${brief.pace}`);
    }
    if (brief.preferredFormats.length > 0) {
      recapParts.push(`formats: ${brief.preferredFormats.join(", ")}`);
    }
    const recapSummary = recapParts.join("; ");
    return `Here is your ${topicPhrase} scope recap (${recapSummary}). Say "looks good" or "go ahead" in chat—or click Generate Draft Path—whenever you want me to build it.`;
  }

  const missingQuestions: string[] = [];
  if (!brief.currentBaseline) {
    missingQuestions.push(`What is your current starting background or hands-on experience with ${topicPhrase}?`);
  }
  if (brief.inScope.length === 0) {
    missingQuestions.push(`Which specific subtopics or skills in ${topicPhrase} should we prioritize, and is anything out of scope?`);
  }
  if (!brief.goal && missingQuestions.length < 2) {
    missingQuestions.push(`What concrete outcome or project do you want to reach by the end of this ${topicPhrase} Path?`);
  }
  if (!brief.horizon && missingQuestions.length < 2) {
    missingQuestions.push("What target timeline or horizon are you aiming for (e.g., 4 weeks, 3 months, or open-ended)?");
  }
  if (!brief.depth && missingQuestions.length < 2) {
    missingQuestions.push("What mastery depth do you want to reach (e.g., foundational overview, working fluency, or production-ready)?");
  }
  if (!brief.pace && missingQuestions.length < 2) {
    missingQuestions.push("Roughly how many hours per week can you dedicate?");
  }
  if (!brief.focus && missingQuestions.length < 2) {
    missingQuestions.push("Would you prefer hands-on practice, conceptual depth, or a balanced mix?");
  }
  if (brief.preferredFormats.length === 0 && missingQuestions.length < 2) {
    missingQuestions.push("Which Resource formats work best for you (official docs, interactive labs, articles, or videos)?");
  }

  if (missingQuestions.length > 0) {
    return missingQuestions.slice(0, 2).join(" ");
  }

  return `Got it. Share any final constraints or topics to emphasize for ${topicPhrase}, or confirm when you are ready to generate.`;
}

function normalizeTopicTitle(rawTopic: string): string {
  const cleaned = rawTopic.trim().replace(/\s+/g, " ").replace(/[.!?]+$/g, "").trim();
  if (!cleaned) {
    return "Focused Learning Path";
  }
  const capped = cleaned.length > 80 ? cleaned.slice(0, 80).trim() : cleaned;
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "topic";
}

function shouldEmitBranchingFixture(input: {
  topic: string;
  brief?: IntakeBrief | null;
}): boolean {
  if (input.brief?.structurePreference === "linear") {
    return false;
  }
  if (input.brief?.structurePreference === "branching") {
    return true;
  }

  const combined = `${input.topic} ${input.brief?.goal ?? ""}`.toLowerCase();
  if (/\b(?:distributed\s+consensus|raft|paxos)\b/.test(combined)) {
    return false;
  }
  return /\b(?:appsec|application\s+security|web\s+security|full[-\s]?stack|cloud\s+security|platform\s+engineering|devops|security\s+engineering)\b/.test(
    combined,
  );
}

function reviseExistingDraftPath(input: GenerateDraftPathInput): RawDraftPath {
  const existing = input.existingDraft!;
  const instruction = (
    input.instruction
    ?? [...input.messages].reverse().find(m => m.role === "user")?.content
    ?? ""
  ).trim();
  const lower = instruction.toLowerCase();
  const slug = slugify(existing.title || input.topic || "study");

  const chapters: RawDraftPath["chapters"] = existing.chapters.map(ch => ({
    key: ch.key,
    title: ch.title,
    description: ch.description,
    prerequisiteKeys: [...ch.prerequisiteKeys],
    steps: ch.steps.map(step => ({
      title: step.title,
      studyBriefMarkdown: step.studyBriefMarkdown,
      xp: step.xp,
      completionMode: step.completionMode,
      resources: step.resources.map(res => ({
        title: res.title,
        url: res.url,
        kind: res.kind,
      })),
    })),
  }));

  const usedKeys = new Set(chapters.map(c => c.key));
  let mutated = false;

  const removeChapterAt = (chapterIndex: number) => {
    const [removed] = chapters.splice(chapterIndex, 1);
    if (!removed) {
      return;
    }
    const replacementPrereqs = removed.prerequisiteKeys;
    for (const ch of chapters) {
      if (ch.prerequisiteKeys.includes(removed.key)) {
        ch.prerequisiteKeys = Array.from(new Set([
          ...ch.prerequisiteKeys.filter(k => k !== removed.key),
          ...replacementPrereqs,
        ]));
      }
    }
  };

  // Pattern 1: explicit structural override (linear <-> branching)
  if (
    (input.brief?.structurePreference === "linear"
      || /\b(?:make\s+(?:it|this|the\s+path)\s+linear|linear\s+instead|flatten\s+to\s+linear)\b/.test(lower))
    && hasBranchingTopology(chapters)
  ) {
    chapters.forEach((ch, idx) => {
      ch.prerequisiteKeys = idx === 0 ? [] : [chapters[idx - 1]!.key];
    });
    mutated = true;
  }
  else if (
    /\badd\s+(?:a\s+)?parallel\s+branch\b/.test(lower)
    && chapters.length < 8
  ) {
    const coveringMatch = /\bcovering\s/i.exec(instruction);
    const coveringRest = coveringMatch
      ? instruction.slice(coveringMatch.index + coveringMatch[0].length).trim()
      : "";
    const branchTitle = coveringRest
      ? normalizeTopicTitle(coveringRest).slice(0, 80)
      : "Specialized Parallel Track";
    const newKey = allocateUniqueChapterKey(branchTitle, usedKeys, chapters.length + 1);
    const anchorPrereq = chapters[0]?.key ? [chapters[0].key] : [];

    chapters.push({
      key: newKey,
      title: branchTitle,
      description: `Parallel Branch focused on ${branchTitle}, studied independently after Core Foundations.`,
      prerequisiteKeys: anchorPrereq,
      steps: [
        {
          title: `Foundations of ${branchTitle}`,
          studyBriefMarkdown: `Study "${branchTitle}" independently alongside sibling Branches, applying concepts through the linked guide and documenting key trade-offs.`,
          xp: 100,
          completionMode: "manual",
          resources: [
            {
              title: `${existing.title} hands-on lab guide`,
              url: `https://github.com/topics/${slug}-project`,
              kind: "lab",
            },
          ],
        },
      ],
    });
    mutated = true;
  }
  else if (
    (input.brief?.structurePreference === "branching"
      || /\bsplit\s+into\s+parallel\b/.test(lower))
    && !hasBranchingTopology(chapters)
  ) {
    if (chapters.length === 2) {
      const branchTitle = "Parallel Hands-On Branch";
      const newKey = allocateUniqueChapterKey(branchTitle, usedKeys, 3);
      chapters.push({
        key: newKey,
        title: branchTitle,
        description: `Parallel practical track unlocked alongside "${chapters[1]!.title}".`,
        prerequisiteKeys: [chapters[0]!.key],
        steps: [
          {
            title: `Applied lab: ${existing.title}`,
            studyBriefMarkdown: `Practice ${existing.title} independently once "${chapters[0]!.title}" is complete.`,
            xp: 100,
            completionMode: "manual",
            resources: [
              {
                title: `${existing.title} hands-on lab guide`,
                url: `https://github.com/topics/${slug}-project`,
                kind: "lab",
              },
            ],
          },
        ],
      });
    }
    else if (chapters.length >= 3) {
      chapters[0]!.prerequisiteKeys = [];
      chapters[1]!.prerequisiteKeys = [chapters[0]!.key];
      chapters[2]!.prerequisiteKeys = [chapters[0]!.key];
      for (let i = 3; i < chapters.length; i += 1) {
        chapters[i]!.prerequisiteKeys = i === 3
          ? [chapters[1]!.key, chapters[2]!.key]
          : [chapters[i - 1]!.key];
      }
    }
    mutated = true;
  }

  // Pattern 2: drop/remove/skip Chapter N
  const dropMatch = lower.match(/\b(?:drop|remove|skip|delete)\s+chapter\s+(\d+)\b/);
  if (dropMatch && chapters.length > 1) {
    const chapterIndex = Number.parseInt(dropMatch[1], 10) - 1;
    if (chapterIndex >= 0 && chapterIndex < chapters.length) {
      removeChapterAt(chapterIndex);
      mutated = true;
    }
  }

  // Resolve explicit Chapter targeting via `Regarding "<Chapter Title>"` or ordinal Chapter reference
  const regardingMatch = instruction.match(/regarding\s+"([^"]+)"/i);
  const targetChapterFromTitle = regardingMatch
    ? chapters.find(ch => ch.title.toLowerCase() === regardingMatch[1]!.trim().toLowerCase())
    : chapters.find(ch => lower.includes(ch.title.toLowerCase()));
  const ordinalMatch = lower.match(/\bchapter\s+(\d+)\b/);
  const fallbackTargetIdx = ordinalMatch
    ? Math.max(0, Math.min(chapters.length - 1, Number.parseInt(ordinalMatch[1], 10) - 1))
    : chapters.length - 1;
  const targetedChapter = targetChapterFromTitle ?? chapters[fallbackTargetIdx]!;

  // Pattern 3: add a hands-on project/lab/step (or capstone step)
  if (!mutated && /\b(?:add|include|make)\b/.test(lower) && /\b(?:hands-on|project|lab|deliverable|practical|capstone)\b/.test(lower)) {
    targetedChapter.steps.push({
      title: `Hands-on project: ${targetedChapter.title}`,
      studyBriefMarkdown: `Apply ${targetedChapter.title} concepts in a concrete, verifiable hands-on project based on your request: ${instruction}.`,
      xp: 125,
      completionMode: "manual",
      resources: [
        {
          title: `${existing.title} hands-on lab guide`,
          url: `https://github.com/topics/${slug}-project`,
          kind: "lab",
        },
      ],
    });
    mutated = true;
  }

  // Pattern 4: go deeper (more Chapters & Steps)
  if (!mutated && /\b(?:go\s+deeper|more\s+chapters|deeper)\b/.test(lower)) {
    if (chapters.length > 1 && chapters.length < 20) {
      const deepTitle = `Deep Dive: ${existing.title}`.slice(0, 80);
      const newKey = allocateUniqueChapterKey(deepTitle, usedKeys, chapters.length + 1);
      const lastKey = chapters[chapters.length - 1]?.key;
      chapters.push({
        key: newKey,
        title: deepTitle,
        description: `Extended deep dive into ${existing.title} edge cases, internals, and applied synthesis.`,
        prerequisiteKeys: lastKey ? [lastKey] : [],
        steps: [
          {
            title: `Internals and edge cases in ${existing.title}`,
            studyBriefMarkdown: `Examine advanced failure modes and architectural edge cases in ${existing.title}.`,
            xp: 100,
            completionMode: "quiz",
            resources: [
              {
                title: `${existing.title} deep-dive reference`,
                url: `https://developer.mozilla.org/en-US/docs/${slug}/refined`,
                kind: "docs",
              },
            ],
          },
          {
            title: `Applied deep-dive project: ${existing.title}`,
            studyBriefMarkdown: `Build and verify a realistic ${existing.title} scenario end to end.`,
            xp: 125,
            completionMode: "manual",
            resources: [
              {
                title: `${existing.title} hands-on lab guide`,
                url: `https://github.com/topics/${slug}-project`,
                kind: "lab",
              },
            ],
          },
        ],
      });
    }
    else {
      targetedChapter.steps.push({
        title: `Deep dive: ${targetedChapter.title}`,
        studyBriefMarkdown: `Explore advanced edge cases and trade-offs in ${targetedChapter.title}.`,
        xp: 100,
        completionMode: "quiz",
        resources: [
          {
            title: `${existing.title} deep-dive reference`,
            url: `https://developer.mozilla.org/en-US/docs/${slug}/refined`,
            kind: "docs",
          },
        ],
      });
    }
    mutated = true;
  }

  // Pattern 5: shorten / make more compact while keeping valid DAG
  if (!mutated && /\b(?:shorten|compact|condense)\b/.test(lower)) {
    if (chapters.length > 3) {
      while (chapters.length > 3) {
        removeChapterAt(chapters.length - 1);
      }
      mutated = true;
    }
    else if (chapters.length > 2) {
      removeChapterAt(chapters.length - 1);
      mutated = true;
    }
    else {
      const trimTarget = [...chapters].reverse().find(ch => ch.steps.length > 1);
      if (trimTarget) {
        trimTarget.steps.pop();
        mutated = true;
      }
    }
  }

  // Fallback general refinement preserving existing Chapter keys
  if (!mutated && instruction.length > 0) {
    const summaryLabel = instruction.length > 80 ? `${instruction.slice(0, 77).trim()}...` : instruction;
    targetedChapter.steps.push({
      title: `Refined focus: ${summaryLabel}`,
      studyBriefMarkdown: `Tailored Step added in response to your refinement request ("${summaryLabel}"). Review the core concepts and verify your understanding before moving on.`,
      xp: 75,
      completionMode: "quiz",
      resources: [
        {
          title: `${existing.title} deep-dive reference`,
          url: `https://developer.mozilla.org/en-US/docs/${slug}/refined`,
          kind: "docs",
        },
      ],
    });
  }

  return {
    title: existing.title,
    description: existing.description,
    chapters,
  };
}

function buildDefaultResourceDossier(input: RetrieveDraftResourcesInput): ResourceDossier {
  const topicTitle = normalizeTopicTitle(
    input.topic || input.brief?.goal || input.messages.find(m => m.role === "user")?.content || "Focused Study",
  );
  const slug = slugify(input.existingDraft?.title || topicTitle);
  const seen = new Set<string>();
  const sources: RetrievedResourceSource[] = [];

  const addSource = (title: string, url: string) => {
    if (seen.has(url)) {
      return;
    }
    seen.add(url);
    sources.push({ title, url });
  };

  if (input.existingDraft) {
    for (const ch of input.existingDraft.chapters) {
      for (const step of ch.steps) {
        for (const res of step.resources) {
          addSource(res.title, res.url);
        }
      }
    }
    addSource(`${input.existingDraft.title} hands-on lab guide`, `https://github.com/topics/${slug}-project`);
    addSource(`${input.existingDraft.title} deep-dive reference`, `https://developer.mozilla.org/en-US/docs/${slug}/refined`);
  }
  else {
    addSource(`${topicTitle} official overview`, `https://developer.mozilla.org/en-US/docs/${slug}`);
    addSource(`${topicTitle} architecture notes`, `https://web.dev/learn/${slug}`);
    addSource(`${topicTitle} reference guide`, `https://martinfowler.com/articles/${slug}.html`);
    addSource(`${topicTitle} troubleshooting handbook`, `https://owasp.org/www-community/${slug}`);
    addSource(`${topicTitle} project checklist`, `https://github.com/topics/${slug}`);

    if (input.brief?.inScope?.length) {
      for (const item of input.brief.inScope.slice(0, 2)) {
        const itemSlug = slugify(item);
        addSource(`${item} guide`, `https://developer.mozilla.org/en-US/docs/${slug}/${itemSlug}`);
      }
    }
  }

  const summaryLines = [`Candidate Resource dossier for ${topicTitle}:`];
  if (input.brief?.goal) {
    summaryLines.push(`Goal: ${input.brief.goal}`);
  }
  if (input.brief?.focus) {
    summaryLines.push(`Focus: ${input.brief.focus}`);
  }
  if (input.brief?.inScope?.length) {
    summaryLines.push(`In scope: ${input.brief.inScope.join(", ")}`);
  }
  if (input.brief?.outOfScope?.length) {
    summaryLines.push(`Out of scope: ${input.brief.outOfScope.join(", ")}`);
  }
  if (input.brief?.structurePreference) {
    summaryLines.push(`Structure preference: ${input.brief.structurePreference}`);
  }
  if (input.instruction?.trim()) {
    summaryLines.push(`Refinement instruction: ${input.instruction.trim()}`);
  }
  for (const source of sources) {
    summaryLines.push(`- ${source.title}: ${source.url}`);
  }

  return {
    summaryText: summaryLines.join("\n"),
    sources,
  };
}

function buildDefaultDraftPath(input: GenerateDraftPathInput): RawDraftPath {
  if (input.existingDraft) {
    return reviseExistingDraftPath(input);
  }

  const topicTitle = normalizeTopicTitle(
    input.topic || input.brief?.goal || input.messages.find(m => m.role === "user")?.content || "Focused Study",
  );
  const slug = slugify(topicTitle);
  const dossierSources = input.resourceDossier?.sources ?? [];

  const pickUrl = (index: number, fallback: string): string => dossierSources[index]?.url ?? fallback;
  const pickTitle = (index: number, fallback: string): string => dossierSources[index]?.title ?? fallback;

  const briefNotes: string[] = [];
  if (input.brief?.goal) {
    briefNotes.push(`Goal: ${input.brief.goal}.`);
  }
  if (input.brief?.focus) {
    briefNotes.push(`Focus: ${input.brief.focus}.`);
  }
  if (input.brief?.inScope?.length) {
    briefNotes.push(`Covers: ${input.brief.inScope.join(", ")}.`);
  }
  if (input.brief?.outOfScope?.length) {
    briefNotes.push(`Excludes: ${input.brief.outOfScope.join(", ")}.`);
  }

  const baseDescription = `A structured learning Path for ${topicTitle}, pairing concise Study Briefs, verified documentation, active-recall Quizzes, and a hands-on capstone deliverable.`;
  const combinedDescription = briefNotes.length > 0
    ? `${baseDescription} ${briefNotes.join(" ")}`
    : baseDescription;
  const description = combinedDescription.length > 1000
    ? `${combinedDescription.slice(0, 997).trim()}...`
    : combinedDescription;

  const rawChapter1Desc = input.brief?.inScope?.length
    ? `Establish the vocabulary, core abstractions, and foundational mechanics of ${topicTitle}, emphasizing ${input.brief.inScope.join(", ")}.`
    : `Establish the vocabulary, core abstractions, and foundational mechanics of ${topicTitle}.`;
  const chapter1Desc = rawChapter1Desc.length > 600
    ? `${rawChapter1Desc.slice(0, 597).trim()}...`
    : rawChapter1Desc;

  if (shouldEmitBranchingFixture({ topic: topicTitle, brief: input.brief })) {
    return {
      title: topicTitle,
      description,
      chapters: [
        {
          key: "core-foundations",
          title: "Core Foundations",
          description: chapter1Desc,
          prerequisiteKeys: [],
          steps: [
            {
              title: `Foundations of ${topicTitle}`,
              studyBriefMarkdown: `Read the "${pickTitle(0, `${topicTitle} official overview`)}" doc section to map core terminology, architecture boundaries, and primary failure modes, then summarize three invariants in your Notes.`,
              xp: 50,
              completionMode: "quiz",
              resources: [
                {
                  title: pickTitle(0, `${topicTitle} official overview`),
                  url: pickUrl(0, `https://developer.mozilla.org/en-US/docs/${slug}`),
                  kind: "docs",
                },
              ],
            },
          ],
        },
        {
          key: "defensive-engineering",
          title: "Defensive Engineering",
          description: `Parallel engineering track covering secure architecture patterns and hardening in ${topicTitle}.`,
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: `Architecture hardening for ${topicTitle}`,
              studyBriefMarkdown: `Study the "${pickTitle(1, `${topicTitle} architecture notes`)}" and "${pickTitle(2, `${topicTitle} reference guide`)}" guides to compare defensive controls and design trade-offs.`,
              xp: 75,
              completionMode: "quiz",
              resources: [
                {
                  title: pickTitle(1, `${topicTitle} architecture notes`),
                  url: pickUrl(1, `https://web.dev/learn/${slug}`),
                  kind: "article",
                },
                {
                  title: pickTitle(2, `${topicTitle} reference guide`),
                  url: pickUrl(2, `https://martinfowler.com/articles/${slug}.html`),
                  kind: "article",
                },
              ],
            },
          ],
        },
        {
          key: "hands-on-verification",
          title: "Hands-On Verification",
          description: `Parallel applied track probing common vulnerabilities and failure scenarios in ${topicTitle}.`,
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: `Failure analysis and defense labs`,
              studyBriefMarkdown: `Work through the "${pickTitle(3, `${topicTitle} troubleshooting handbook`)}" handbook to reproduce common failure modes and document deterministic mitigation checks.`,
              xp: 75,
              completionMode: "manual",
              resources: [
                {
                  title: pickTitle(3, `${topicTitle} troubleshooting handbook`),
                  url: pickUrl(3, `https://owasp.org/www-community/${slug}`),
                  kind: "docs",
                },
              ],
            },
          ],
        },
        {
          key: "capstone-synthesis",
          title: "Capstone Synthesis",
          description: `Merge both parallel Branches to ship and validate a cohesive ${topicTitle} deliverable.`,
          prerequisiteKeys: ["defensive-engineering", "hands-on-verification"],
          steps: [
            {
              title: `Build a small ${topicTitle} project`,
              studyBriefMarkdown: `Complete the "${pickTitle(4, `${topicTitle} project checklist`)}" lab exercise by shipping a self-contained project combining architecture hardening with verification findings.`,
              xp: 125,
              completionMode: "manual",
              resources: [
                {
                  title: pickTitle(4, `${topicTitle} project checklist`),
                  url: pickUrl(4, `https://github.com/topics/${slug}`),
                  kind: "lab",
                },
              ],
            },
          ],
        },
      ],
    };
  }

  return {
    title: topicTitle,
    description,
    chapters: [
      {
        key: "core-mental-models",
        title: "Core Mental Models",
        description: chapter1Desc,
        prerequisiteKeys: [],
        steps: [
          {
            title: `Foundations of ${topicTitle}`,
            studyBriefMarkdown: `Read the "${pickTitle(0, `${topicTitle} official overview`)}" doc section and "${pickTitle(1, `${topicTitle} architecture notes`)}" article to map core terminology, architecture boundaries, and primary failure modes, then summarize three invariants in your Notes.`,
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                title: pickTitle(0, `${topicTitle} official overview`),
                url: pickUrl(0, `https://developer.mozilla.org/en-US/docs/${slug}`),
                kind: "docs",
              },
              {
                title: pickTitle(1, `${topicTitle} architecture notes`),
                url: pickUrl(1, `https://web.dev/learn/${slug}`),
                kind: "article",
              },
            ],
          },
          {
            title: `Core patterns & trade-offs`,
            studyBriefMarkdown: `Work through the "${pickTitle(2, `${topicTitle} reference guide`)}" article to compare the main design patterns and write down when each trade-off pays off versus adds complexity.`,
            xp: 75,
            completionMode: "quiz",
            resources: [
              {
                title: pickTitle(2, `${topicTitle} reference guide`),
                url: pickUrl(2, `https://martinfowler.com/articles/${slug}.html`),
                kind: "article",
              },
            ],
          },
        ],
      },
      {
        key: "applied-practice",
        title: "Applied Practice",
        description: `Apply ${topicTitle} to realistic scenarios and ship a concrete deliverable.`,
        prerequisiteKeys: ["core-mental-models"],
        steps: [
          {
            title: `Debugging and edge cases in ${topicTitle}`,
            studyBriefMarkdown: `Study the "${pickTitle(3, `${topicTitle} troubleshooting handbook`)}" guide to trace common failure cases and list repeatable diagnostic checks you can run before guessing.`,
            xp: 75,
            completionMode: "quiz",
            resources: [
              {
                title: pickTitle(3, `${topicTitle} troubleshooting handbook`),
                url: pickUrl(3, `https://owasp.org/www-community/${slug}`),
                kind: "docs",
              },
            ],
          },
          {
            title: `Build a small ${topicTitle} project`,
            studyBriefMarkdown: `Complete the "${pickTitle(4, `${topicTitle} project checklist`)}" lab exercise by shipping a focused, self-contained project that applies your Core Mental Models and documents your design trade-offs.`,
            xp: 125,
            completionMode: "manual",
            resources: [
              {
                title: pickTitle(4, `${topicTitle} project checklist`),
                url: pickUrl(4, `https://github.com/topics/${slug}`),
                kind: "lab",
              },
            ],
          },
        ],
      },
    ],
  };
}

type FakeScopeTier = "default" | "focused" | "milestone" | "comprehensive";

function resolveFakeScopeTier(brief?: IntakeBrief | null): FakeScopeTier {
  const combined = `${brief?.horizon ?? ""} ${brief?.depth ?? ""}`.trim().toLowerCase();
  if (!combined) {
    return "default";
  }
  if (/\b(?:comprehensive|production[-\s]?ready|mastery|12\s*months?|6\+?\s*months?|1\s*year|n[12])\b/.test(combined)) {
    return "comprehensive";
  }
  if (/\b(?:milestone|working\s+fluency|conversational|stage|3\s*months?|8\s*weeks?|6\s*weeks?|n[34])\b/.test(combined)) {
    return "milestone";
  }
  return "focused";
}

function buildDefaultDraftPathBlueprint(input: PlanDraftPathBlueprintInput): DraftPathBlueprint {
  if (input.existingDraft) {
    const revised = reviseExistingDraftPath({
      topic: input.topic,
      brief: input.brief,
      messages: input.messages,
      existingDraft: input.existingDraft,
      instruction: input.instruction,
      retryFeedback: input.retryFeedback,
      signal: input.signal,
    });
    const origByKey = new Map(input.existingDraft.chapters.map(c => [c.key, c]));
    return {
      title: revised.title,
      description: revised.description,
      chapters: revised.chapters.map((ch) => {
        const orig = origByKey.get(ch.key);
        const action = !orig
          ? "added"
          : (
              orig.title !== ch.title
              || orig.description !== ch.description
              || orig.steps.length !== ch.steps.length
              || JSON.stringify(orig.steps.map(s => s.title)) !== JSON.stringify(ch.steps.map(s => s.title))
            )
              ? "revised"
              : "unchanged";
        return {
          key: ch.key,
          title: ch.title,
          description: ch.description,
          prerequisiteKeys: [...ch.prerequisiteKeys],
          targetStepCount: ch.steps.length,
          subtopics: ch.steps.map(s => s.title).slice(0, 10),
          action,
        };
      }),
    };
  }

  const tier = resolveFakeScopeTier(input.brief);
  const topicTitle = normalizeTopicTitle(
    input.topic || input.brief?.goal || input.messages.find(m => m.role === "user")?.content || "Focused Study",
  );
  const branching = shouldEmitBranchingFixture({ topic: topicTitle, brief: input.brief });

  if (tier === "default") {
    const baseDraft = buildDefaultDraftPath({
      topic: input.topic,
      brief: input.brief,
      messages: input.messages,
    });
    return {
      title: baseDraft.title,
      description: baseDraft.description,
      chapters: baseDraft.chapters.map(ch => ({
        key: ch.key,
        title: ch.title,
        description: ch.description,
        prerequisiteKeys: [...ch.prerequisiteKeys],
        targetStepCount: ch.steps.length,
        subtopics: ch.steps.map(s => s.title),
      })),
    };
  }

  const chapterCount = tier === "focused" ? 4 : tier === "milestone" ? 6 : 10;
  const targetStepCount = tier === "focused" ? 3 : tier === "milestone" ? 4 : 5;
  const scopeSeeds = input.brief?.inScope?.length
    ? input.brief.inScope
    : ["Foundations", "Core Mechanics", "Design Patterns", "Defensive Controls", "Testing & Verification", "Operations", "Advanced Scenarios", "Threat Analysis", "Architecture", "Capstone"];

  const usedKeys = new Set<string>();
  const chapters: DraftChapterBlueprint[] = [];

  for (let idx = 0; idx < chapterCount; idx += 1) {
    const seedLabel = scopeSeeds[idx % scopeSeeds.length]!;
    const title = idx === 0
      ? `Core Foundations of ${topicTitle}`
      : idx === chapterCount - 1
        ? `Capstone Synthesis: ${topicTitle}`
        : `${seedLabel} in ${topicTitle}`;
    const key = allocateUniqueChapterKey(title, usedKeys, idx + 1);
    chapters.push({
      key,
      title: title.slice(0, 160),
      description: `Deep-dive into ${seedLabel} for ${topicTitle}.`.slice(0, 600),
      prerequisiteKeys: [],
      targetStepCount,
      subtopics: [
        `${seedLabel} principles`,
        `${seedLabel} patterns`,
        `${seedLabel} verification`,
      ],
    });
  }

  if (branching) {
    if (chapterCount === 4) {
      chapters[1]!.prerequisiteKeys = [chapters[0]!.key];
      chapters[2]!.prerequisiteKeys = [chapters[0]!.key];
      chapters[3]!.prerequisiteKeys = [chapters[1]!.key, chapters[2]!.key];
    }
    else if (chapterCount === 6) {
      chapters[1]!.prerequisiteKeys = [chapters[0]!.key];
      chapters[2]!.prerequisiteKeys = [chapters[0]!.key];
      chapters[3]!.prerequisiteKeys = [chapters[1]!.key];
      chapters[4]!.prerequisiteKeys = [chapters[2]!.key];
      chapters[5]!.prerequisiteKeys = [chapters[3]!.key, chapters[4]!.key];
    }
    else {
      // 10 chapters: root -> 3 parallel tracks of depth 2 -> integration -> merge -> capstone (maxWidth = 3 <= 4)
      chapters[1]!.prerequisiteKeys = [chapters[0]!.key];
      chapters[2]!.prerequisiteKeys = [chapters[0]!.key];
      chapters[3]!.prerequisiteKeys = [chapters[0]!.key];
      chapters[4]!.prerequisiteKeys = [chapters[1]!.key];
      chapters[5]!.prerequisiteKeys = [chapters[2]!.key];
      chapters[6]!.prerequisiteKeys = [chapters[3]!.key];
      chapters[7]!.prerequisiteKeys = [chapters[4]!.key, chapters[5]!.key];
      chapters[8]!.prerequisiteKeys = [chapters[6]!.key];
      chapters[9]!.prerequisiteKeys = [chapters[7]!.key, chapters[8]!.key];
    }
  }
  else {
    for (let idx = 1; idx < chapters.length; idx += 1) {
      chapters[idx]!.prerequisiteKeys = [chapters[idx - 1]!.key];
    }
  }

  return {
    title: topicTitle,
    description: `A ${tier} learning Path for ${topicTitle} tailored to your Intake Brief.`,
    chapters,
  };
}

function buildDefaultChapterResourceDossier(input: RetrieveChapterResourcesInput): ResourceDossier {
  const topicSlug = slugify(input.blueprint.title || input.topic || "study");
  const chSlug = slugify(input.chapter.key || input.chapter.title);
  const sources: RetrievedResourceSource[] = [
    {
      title: `${input.chapter.title} official docs`,
      url: `https://developer.mozilla.org/en-US/docs/${topicSlug}/${chSlug}`,
    },
    {
      title: `${input.chapter.title} architecture guide`,
      url: `https://web.dev/learn/${topicSlug}/${chSlug}`,
    },
    {
      title: `${input.chapter.title} hands-on lab`,
      url: `https://github.com/topics/${topicSlug}-${chSlug}`,
    },
  ];
  return {
    summaryText: [
      `Chapter Resource dossier for ${input.chapter.title}:`,
      ...sources.map(s => `- ${s.title}: ${s.url}`),
    ].join("\n"),
    sources,
  };
}

function buildDefaultDraftChapter(input: GenerateDraftChapterInput): RawDraftChapter {
  if (input.existingChapter && input.chapter.action === "revised") {
    const revised = reviseExistingDraftPath({
      topic: input.topic,
      brief: input.brief,
      messages: input.messages,
      existingDraft: {
        title: input.blueprint.title,
        description: input.blueprint.description,
        chapters: [input.existingChapter],
      },
      instruction: input.instruction,
      retryFeedback: input.retryFeedback,
      signal: input.signal,
    });
    const revisedChapter = revised.chapters[0];
    if (revisedChapter) {
      return {
        ...revisedChapter,
        key: input.chapter.key,
        prerequisiteKeys: [...input.chapter.prerequisiteKeys],
      };
    }
  }

  const tier = resolveFakeScopeTier(input.brief);
  if (tier === "default" && !input.existingChapter) {
    const baseDraft = buildDefaultDraftPath({
      topic: input.topic,
      brief: input.brief,
      messages: input.messages,
      resourceDossier: input.resourceDossier,
    });
    const match = baseDraft.chapters.find(c => c.key === input.chapter.key);
    if (match) {
      return match;
    }
  }

  const dossierSources = input.resourceDossier?.sources ?? [];
  const topicSlug = slugify(input.blueprint.title || input.topic || "study");
  const chSlug = slugify(input.chapter.key);
  const count = Math.max(1, Math.min(30, input.chapter.targetStepCount));

  const steps: RawDraftChapter["steps"] = [];
  for (let i = 0; i < count; i += 1) {
    const subtopic = input.chapter.subtopics[i % Math.max(1, input.chapter.subtopics.length)] ?? input.chapter.title;
    const isLast = i === count - 1;
    const source = dossierSources[i % Math.max(1, dossierSources.length)];
    steps.push({
      title: isLast ? `Apply ${input.chapter.title}` : `${subtopic} (${i + 1})`,
      studyBriefMarkdown: `Master ${subtopic} within "${input.chapter.title}", verifying core invariants and edge cases.`,
      xp: isLast ? 125 : 50 + (i % 3) * 25,
      completionMode: isLast ? "manual" : "quiz",
      resources: source
        ? [{ title: source.title, url: source.url, kind: isLast ? "lab" : "docs" }]
        : [{
            title: `${input.chapter.title} reference`,
            url: `https://developer.mozilla.org/en-US/docs/${topicSlug}/${chSlug}`,
            kind: isLast ? "lab" : "docs",
          }],
    });
  }

  return {
    key: input.chapter.key,
    title: input.chapter.title,
    description: input.chapter.description,
    prerequisiteKeys: [...input.chapter.prerequisiteKeys],
    steps,
  };
}

function extractChapterStepHighlight(step: StreamChapterSummaryInput["steps"][number]): string {
  const guideLines = (step.studyGuideMarkdown ?? "")
    .split("\n")
    .map(line => line.trim())
    .filter(line => line.length > 0 && !line.startsWith("#"));
  const raw = guideLines[0] ?? (step.studyBriefMarkdown.trim().split("\n")[0] ?? "");
  return raw.length > 160 ? `${raw.slice(0, 157).trim()}...` : raw;
}

function buildDefaultChapterSummary(input: StreamChapterSummaryInput): string {
  const stepLines = input.steps.map((step, index) => {
    const snippet = extractChapterStepHighlight(step);
    return snippet
      ? `- **Step ${index + 1}: ${step.title}** — ${snippet}`
      : `- **Step ${index + 1}: ${step.title}**`;
  });

  const noteSteps = input.steps.filter(s => s.noteMarkdown && s.noteMarkdown.trim().length > 0);
  const notesBlock = noteSteps.length > 0
    ? [
        "### From Your Notes",
        ...noteSteps.map(s => `- **${s.title}**: ${s.noteMarkdown!.trim()}`),
      ].join("\n")
    : "";

  const calibrationBits: string[] = [];
  if (input.intakeBrief?.depth) {
    calibrationBits.push(`depth: ${input.intakeBrief.depth}`);
  }
  if (input.intakeBrief?.goal) {
    calibrationBits.push(`goal: ${input.intakeBrief.goal}`);
  }
  const calibrationSuffix = calibrationBits.length > 0
    ? ` Calibrated for ${calibrationBits.join(", ")}.`
    : "";

  const patternRows = input.steps.map((step, index) => {
    const sourceLabel = step.studyGuideMarkdown?.trim() ? "Study Guide" : "Study Brief";
    return `| Step ${index + 1}: ${step.title} | ${sourceLabel} | Apply core invariant before advancing |`;
  });

  const stepWord = input.steps.length === 1 ? "Step" : "Steps";
  const sections = [
    `## ${input.chapterTitle}`,
    `Synthesized from ${input.steps.length} ${stepWord} in **${input.pathTitle}**.${calibrationSuffix}`,
    ["### Key Takeaways", ...stepLines].join("\n"),
    [
      "### Mental Models & Decision Rules",
      `- Treat **${input.chapterTitle}** as a connected progression: verify each Step's core mechanics before layering complexity.`,
    ].join("\n"),
    [
      "### Quick-Reference Patterns",
      "| Step | Grounding | Decision Rule |",
      "| --- | --- | --- |",
      ...patternRows,
    ].join("\n"),
    ...(notesBlock ? [notesBlock] : []),
    [
      "### Common Pitfalls",
      `- Treating Steps in **${input.chapterTitle}** as isolated facts instead of checking how assumptions hold across edge cases.`,
    ].join("\n"),
  ];

  return sections.join("\n\n");
}

function buildDefaultStudyGuide(input: StreamStudyGuideInput): string {
  const stepLabel = input.stepTitle.trim() || "this Step";
  const chapterLabel = input.chapterTitle.trim() || "this Chapter";
  const briefLine = input.studyBriefMarkdown.trim()
    || `Build clear, practical mastery of ${stepLabel}.`;

  const calibrationParts: string[] = [];
  if (input.intakeBrief?.experience) {
    calibrationParts.push(`calibrated for a ${input.intakeBrief.experience} baseline`);
  }
  if (input.intakeBrief?.goal) {
    calibrationParts.push(`toward your goal (${input.intakeBrief.goal})`);
  }
  if (input.intakeBrief?.focus) {
    calibrationParts.push(`with a ${input.intakeBrief.focus} emphasis`);
  }
  const calibrationText = calibrationParts.length > 0
    ? `This guide is ${calibrationParts.join(", ")}.`
    : `This guide pairs ${chapterLabel} context with concrete invariants so you can study directly inside Kora.`;

  const resourceNote = input.resources.length > 0
    ? `Optional deep-dive References attached to this Step: ${input.resources.map(r => `[${r.title}](${r.url})`).join(", ")}.`
    : "No external Resources are required—everything needed to master this Step is covered below.";

  if (input.completionMode === "manual") {
    return [
      `## Deliverable & Approach`,
      `${briefLine} ${calibrationText}`,
      `1. Review the core invariants for **${stepLabel}** before changing anything.`,
      `2. Build a minimal, isolated reproduction or working skeleton first.`,
      `3. Validate edge cases against the checklist below before marking this Step complete.`,
      `## Key Concepts & Pitfalls`,
      `- **Scope boundary**: Keep your deliverable focused on **${stepLabel}** inside **${chapterLabel}** without over-engineering adjacent subsystems.`,
      `- **Common trap**: Verifying only the happy path hides initialization, ordering, and error-handling bugs.`,
      `- ${resourceNote}`,
      `## Verification Checklist`,
      `- [ ] Core behavior for **${stepLabel}** runs cleanly from a fresh state`,
      `- [ ] Edge cases and failure paths produce explicit, predictable output`,
      `- [ ] Key trade-offs and observations are captured in your Step **Notes**`,
      `## Stuck? Next Moves`,
      `- Shrink the failing scenario to the smallest reproducible input and inspect the state at each boundary.`,
      `- Ask the **Tutor** on the right rail to critique your approach or walk through a failing step.`,
      `Finished the deliverable? Mark this Step complete.`,
    ].join("\n\n");
  }

  return [
    `## How to approach this Step`,
    `${briefLine} ${calibrationText}`,
    `Read through the mental model first, trace the worked example line by line, and test your recall with the self-check prompts before opening the **Quiz**. ${resourceNote}`,
    `## Core Concepts & Mental Models`,
    `**${stepLabel}** establishes a core invariant inside **${chapterLabel}**: separate structural assumptions from runtime inputs, and verify state transitions explicitly rather than relying on implicit defaults.`,
    [
      `| Concept | What it guarantees | Failure when ignored |`,
      `| :--- | :--- | :--- |`,
      `| Explicit invariants | Predictable state transitions | Silent edge-case drift |`,
      `| Boundary checks | Early failure isolation | Cascading downstream errors |`,
    ].join("\n"),
    `## Worked Example / Walkthrough`,
    `Consider validating inputs before applying a state change in **${stepLabel}**:`,
    "```text\n1. Inspect incoming input and current state boundary\n2. Reject invalid transitions before mutating durable state\n3. Verify post-condition invariant holds across retries\n```",
    `Tracing each step explicitly reveals why boundary checks belong at the entry point rather than scattered across callers.`,
    `## Common Pitfalls`,
    `- **Skipping assumptions**: Assuming default settings enforce safety or consistency without checking them.`,
    `- **Confusing symptoms with root causes**: Tweaking multiple parameters at once instead of isolating the violated invariant.`,
    `## Quick Self-Check`,
    `1. In your own words, what invariant does **${stepLabel}** protect inside **${chapterLabel}**?`,
    `2. What happens if a boundary check is skipped or moved after a state mutation?`,
    `3. Which failure mode from the pitfall list is easiest to overlook in real code?`,
    `Ready to test yourself? Take the Quiz.`,
  ].join("\n\n");
}

function isPastedQuizMcq(message: string): boolean {
  const hasOptionLabels = /\bA[).]\s+\S/.test(message) && /\bB[).]\s+\S/.test(message);
  const asksWhichOption = /\b(?:which\s+(?:option|answer|choice|letter)|pick\s+[a-d]|is\s+it\s+[a-d]\s+or\s+[a-d]|give\s+me\s+the\s+answer)\b/i.test(message);
  return hasOptionLabels || asksWhichOption;
}

function buildDefaultStepTutorReply(input: StreamStepTutorReplyInput): string {
  const stepLabel = input.stepTitle.trim() || "this Step";
  const latestUser = [...input.messages].reverse().find(m => m.role === "user")?.content.trim() ?? "";
  const noteSnippet = input.noteMarkdown?.trim()
    ? input.noteMarkdown.trim().slice(0, 120)
    : null;
  const hasGuide = Boolean(input.studyGuideMarkdown && input.studyGuideMarkdown.trim().length > 0);

  if (isPastedQuizMcq(latestUser)) {
    const guideHint = hasGuide
      ? "Review the Core Concepts & Mental Models section in your Study Guide and compare what each assumption guarantees."
      : "Re-read the Study Brief and check which option separates core invariants from shortcuts.";
    return [
      `I can't pick or confirm an A/B/C/D Quiz option for **${stepLabel}**—let's work through the underlying concept instead.`,
      guideHint,
      noteSnippet ? `You already noted "${noteSnippet}"—how does that invariant rule out the distractors?` : `Which assumption in that question would break under edge cases?`,
    ].join("\n\n");
  }

  const lines: string[] = [
    `For **${stepLabel}**: ${input.studyBriefMarkdown.trim() || "focus on verifying the core invariant at each boundary."}`,
  ];

  if (hasGuide) {
    lines.push("Grounded in your current **Study Guide**, trace the entry boundary first, verify the invariant, and check the edge case before moving on.");
  }

  if (noteSnippet) {
    lines.push(`Looking at your **Note** ("${noteSnippet}"), that captures a useful anchor—want to test it against an edge case or failure mode?`);
  }
  else {
    lines.push("What part feels sharpest right now, or which detail would you like to walk through together?");
  }

  return lines.join("\n\n");
}

function extractStudyGuideHeadingCue(studyGuideMarkdown: string | null | undefined): string | null {
  const trimmed = studyGuideMarkdown?.trim();
  if (!trimmed) {
    return null;
  }
  const headingMatch = trimmed.match(/^##[ \t]+(\S[^\r\n]*)$/m);
  if (headingMatch?.[1]) {
    return headingMatch[1].trim().slice(0, 80);
  }
  return trimmed.split("\n")[0]?.trim().slice(0, 80) ?? null;
}

export function createFakeAiAdapter(options: FakeAiAdapterOptions = {}): AiPort {
  return {
    async* streamIntakeReply(input: StreamIntakeReplyInput): AsyncIterable<IntakeStreamEvent> {
      if (options.streamIntakeReply) {
        yield* options.streamIntakeReply(input);
        return;
      }

      let currentBrief = input.brief ?? createSeededIntakeBrief();
      const latestUserMessage = [...input.messages]
        .reverse()
        .find(m => m.role === "user")
        ?.content
        .trim() ?? "";

      const isReview = input.phase === "review" || Boolean(input.existingDraft);
      const isRevision = isReview && isStage3RevisionRequest(latestUserMessage);

      const patch = input.phase === "opener"
        ? buildOpenerBriefPatch(input, currentBrief)
        : isReview
          ? (isRevision ? buildReviewBriefPatch(latestUserMessage, currentBrief) : null)
          : buildScopingBriefPatch(input, currentBrief);

      if (patch) {
        currentBrief = input.onUpdateBrief
          ? await input.onUpdateBrief(patch)
          : mergeIntakeBrief(currentBrief, patch);
        yield { type: "brief", brief: currentBrief };
      }

      let triggerResult: TriggerGenerationToolResult | null = null;
      if (
        input.phase === "scoping"
        && !isReview
        && isGenerationTriggerPhrase(latestUserMessage)
        && input.onTriggerDraftGeneration
      ) {
        triggerResult = await input.onTriggerDraftGeneration({
          reason: `Learner confirmed generation: "${latestUserMessage.slice(0, 120)}"`,
        });
      }
      else if (isRevision && input.onRequestDraftRevision) {
        triggerResult = await input.onRequestDraftRevision({
          instruction: latestUserMessage,
        });
      }

      const reply = buildAdaptiveReply(input, currentBrief, triggerResult);
      for (const chunk of splitIntoChunks(reply)) {
        yield { type: "chunk", delta: chunk };
      }
    },

    async planDraftPathBlueprint(input: PlanDraftPathBlueprintInput): Promise<DraftPathBlueprint> {
      if (options.planDraftPathBlueprint) {
        return options.planDraftPathBlueprint(input);
      }
      return buildDefaultDraftPathBlueprint(input);
    },

    async retrieveChapterResources(input: RetrieveChapterResourcesInput): Promise<ResourceDossier> {
      if (options.retrieveChapterResources) {
        return options.retrieveChapterResources(input);
      }
      return buildDefaultChapterResourceDossier(input);
    },

    async generateDraftChapter(input: GenerateDraftChapterInput): Promise<RawDraftChapter> {
      if (options.generateDraftChapter) {
        return options.generateDraftChapter(input);
      }
      const dossier = input.resourceDossier ?? await buildDefaultChapterResourceDossier({
        topic: input.topic,
        brief: input.brief,
        blueprint: input.blueprint,
        chapter: input.chapter,
        existingChapter: input.existingChapter,
        instruction: input.instruction,
        retryFeedback: input.retryFeedback,
        signal: input.signal,
      });
      return buildDefaultDraftChapter({ ...input, resourceDossier: dossier });
    },

    async retrieveDraftResources(input: RetrieveDraftResourcesInput): Promise<ResourceDossier> {
      if (options.retrieveDraftResources) {
        return options.retrieveDraftResources(input);
      }
      return buildDefaultResourceDossier(input);
    },

    async generateDraftPath(input: GenerateDraftPathInput): Promise<RawDraftPath> {
      if (options.generateDraftPath) {
        return options.generateDraftPath(input);
      }
      return buildDefaultDraftPath(input);
    },

    async generateQuiz(input: GenerateQuizInput): Promise<GeneratedQuizQuestion[]> {
      if (options.generateQuiz) {
        return options.generateQuiz(input);
      }
      const setTag = input.version > 1 ? ` (Fresh set v${input.version})` : "";
      const stepLabel = input.stepTitle.trim() || "this Step";
      const chapterLabel = input.chapterTitle.trim() || "this Chapter";
      const pathLabel = input.pathTitle.trim() || "this Path";
      const guideCue = extractStudyGuideHeadingCue(input.studyGuideMarkdown);
      const guideContext = guideCue
        ? ` [Study Guide: ${guideCue}]`
        : "";
      const guideExplanationNote = guideCue
        ? ` (Grounded in the Study Guide section "${guideCue}".)`
        : "";

      return [
        {
          prompt: `Which principle best captures the core goal of "${stepLabel}" in ${chapterLabel}?${guideContext}${setTag}`,
          selectionMode: "single",
          options: [
            "Understanding core mechanics and verifying assumptions systematically",
            "Skipping fundamentals in favor of copying unverified snippets",
            "Relying exclusively on memorized syntax without mental models",
            "Ignoring failure modes until production",
          ],
          correctIndices: [0],
          explanation: `Building accurate mental models for "${stepLabel}" lets you reason about edge cases instead of guessing.${guideExplanationNote}`,
        },
        {
          prompt: `Select all practices that strengthen mastery while applying "${stepLabel}" across ${pathLabel}.${setTag}`,
          selectionMode: "multi",
          options: [
            "Testing edge cases and boundary conditions deliberately",
            "Assuming default configurations are always safe",
            "Documenting trade-offs and failure modes in your Notes",
            "Avoiding verification once the happy path works",
          ],
          correctIndices: [0, 2],
          explanation: `Verifying boundary conditions and capturing trade-offs turn passive reading into durable recall.${guideExplanationNote}`,
        },
        {
          prompt: `When troubleshooting an unexpected result in "${stepLabel}", what is the most reliable first move?${setTag}`,
          selectionMode: "single",
          options: [
            "Change multiple variables simultaneously until output looks right",
            "Reproduce the failure minimally and inspect the violated invariant",
            "Disable checks so the operation completes without errors",
            "Rewrite unrelated components in the Chapter",
          ],
          correctIndices: [1],
          explanation: "Isolating a minimal reproduction against explicit invariants pinpoints the root cause directly.",
        },
        {
          prompt: `Which two signals indicate that a solution for "${stepLabel}" is ready to ship?${setTag}`,
          selectionMode: "multi",
          options: [
            "It only works on a single hard-coded sample input",
            "Key failure modes are handled explicitly and predictably",
            "Error messages are silently swallowed to keep logs short",
            "Behavior is verified against the objectives in the Study Brief",
          ],
          correctIndices: [1, 3],
          explanation: "Explicit failure handling and verification against the Study Brief objectives confirm genuine readiness.",
        },
        {
          prompt: `How does "${stepLabel}" connect to the rest of "${chapterLabel}"?${setTag}`,
          selectionMode: "single",
          options: [
            "It establishes a foundational concept reused by later Steps in the Chapter",
            "It is an isolated trivia fact unrelated to subsequent Steps",
            "It replaces all later hands-on deliverables automatically",
            "It only applies when working outside the target domain",
          ],
          correctIndices: [0],
          explanation: `Each Step in "${chapterLabel}" builds sequentially so earlier mental models unlock later work.`,
        },
        {
          prompt: `Under time or production constraints while applying "${stepLabel}", which two trade-offs remain sound?${setTag}`,
          selectionMode: "multi",
          options: [
            "Dropping all validation checks to save a few lines of setup",
            "Choosing explicit invariants and observable diagnostics over silent fallbacks",
            "Scoping the fix to the failure mode described in the Study Brief before optimizing further",
            "Mixing unrelated refactors into the same change before verifying behavior",
          ],
          correctIndices: [1, 2],
          explanation: `Explicit diagnostics and scoped fixes preserve reliability while keeping "${stepLabel}" testable.${guideExplanationNote}`,
        },
      ];
    },

    async* streamChapterSummary(input: StreamChapterSummaryInput): AsyncIterable<string> {
      if (options.streamChapterSummary) {
        yield* options.streamChapterSummary(input);
        return;
      }
      const markdown = buildDefaultChapterSummary(input);
      for (const chunk of splitIntoChunks(markdown)) {
        yield chunk;
      }
    },

    async* streamStudyGuide(input: StreamStudyGuideInput): AsyncIterable<string> {
      if (options.streamStudyGuide) {
        yield* options.streamStudyGuide(input);
        return;
      }
      const markdown = buildDefaultStudyGuide(input);
      for (const chunk of splitIntoChunks(markdown)) {
        yield chunk;
      }
    },

    async* streamStepTutorReply(input: StreamStepTutorReplyInput): AsyncIterable<string> {
      if (options.streamStepTutorReply) {
        yield* options.streamStepTutorReply(input);
        return;
      }
      const reply = buildDefaultStepTutorReply(input);
      for (const chunk of splitIntoChunks(reply)) {
        yield chunk;
      }
    },
  };
}
