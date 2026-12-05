import type {
  AiPort,
  GeneratedQuizQuestion,
  GenerateDraftPathInput,
  GenerateQuizInput,
  RawDraftPath,
  StreamChapterSummaryInput,
  StreamIntakeReplyInput,
} from "@/core/ports/ai.port";

export interface FakeAiAdapterOptions {
  streamIntakeReply?: (input: StreamIntakeReplyInput) => AsyncIterable<string>;
  generateDraftPath?: (input: GenerateDraftPathInput) => Promise<RawDraftPath>;
  generateQuiz?: (input: GenerateQuizInput) => Promise<GeneratedQuizQuestion[]>;
  streamChapterSummary?: (input: StreamChapterSummaryInput) => AsyncIterable<string>;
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

const PROPER_LANGUAGE_WORDS = new Set([
  "arabic",
  "chinese",
  "dutch",
  "english",
  "french",
  "german",
  "greek",
  "hebrew",
  "hindi",
  "italian",
  "japanese",
  "korean",
  "latin",
  "mandarin",
  "polish",
  "portuguese",
  "russian",
  "spanish",
  "swedish",
  "turkish",
  "vietnamese",
]);

const TOPIC_LEAD_IN_RE = /^(?:(?:i(?:'d| would)? (?:want|like|love|need) to|i(?:'m| am) (?:trying|looking|hoping) to|help me|teach me|can you (?:help me|teach me)|how (?:do i|can i|to)) )?(?:improve|get better at|level up(?: (?:in|at|on))?|brush up on|sharpen|strengthen|practice|work on|learn(?: about| how to)?|study(?: for)?|understand|master|pick up|dive into|explore|get into|start learning|prepare for|prep for) (?:my )?(\S.*)$/i;
const CONVERSATIONAL_SENTENCE_RE = /\b(?:i|i'm|i'd|i've|my|me|we|our)\b|^(?:how|what|why|can|could|should)\b|\?$/i;

function formatSubjectLabel(raw: string): string {
  const cleaned = raw.trim().replace(/^my\s+/i, "").replace(/[.!?]+$/g, "").trim();
  if (!cleaned) {
    return "";
  }
  const words = cleaned.split(/\s+/);
  if (words.length === 1 && cleaned === cleaned.toLowerCase()) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  return words
    .map((word) => {
      const lower = word.toLowerCase();
      if (PROPER_LANGUAGE_WORDS.has(lower) && word === lower) {
        return word.charAt(0).toUpperCase() + word.slice(1);
      }
      return word;
    })
    .join(" ");
}

function extractCleanSubject(rawTopic: string): string {
  const cleaned = rawTopic.trim().replace(/\s+/g, " ").replace(/[.!]+$/g, "").trim();
  if (!cleaned) {
    return "";
  }
  const matched = cleaned.match(TOPIC_LEAD_IN_RE);
  if (matched?.[1]) {
    const subject = formatSubjectLabel(matched[1]);
    if (subject) {
      return subject;
    }
  }
  if (cleaned.length > 65 || CONVERSATIONAL_SENTENCE_RE.test(cleaned)) {
    return "";
  }
  return formatSubjectLabel(cleaned);
}

interface ParsedStepOneOptions {
  experience: string | null;
  pace: string | null;
  focus: string | null;
}

function parseStepOneOptions(text: string): ParsedStepOneOptions {
  const expExplicit = text.match(/\bexperience:\s*([^.\n,]+)/i)?.[1]?.trim() ?? null;
  const expTailored = text.match(/\b(beginner|intermediate|advanced)\s+experience\b/i)?.[1]?.trim() ?? null;
  const paceExplicit = text.match(/\bweekly pace:\s*([^.\n,]+)/i)?.[1]?.trim() ?? null;
  const paceTailored = text.match(/\b(\d+\s*[–-]\s*\d+h|\d+h\+)\s+per\s+week\b/i)?.[1]?.trim() ?? null;
  const focusExplicit = text.match(/\blearning focus:\s*([^.\n,]+)/i)?.[1]?.trim() ?? null;
  const focusTailored = text.match(/\b(hands-on|conceptual|balanced)\s+focus\b/i)?.[1]?.trim() ?? null;

  return {
    experience: expExplicit ?? expTailored,
    pace: paceExplicit ?? paceTailored,
    focus: focusExplicit ?? focusTailored,
  };
}

function stripContextDirectives(text: string): string {
  return text
    .replace(/\bexperience:\s*[^.\n]+\.?/gi, "")
    .replace(/\bweekly pace:\s*[^.\n]+\.?/gi, "")
    .replace(/\blearning focus:\s*[^.\n]+\.?/gi, "")
    .trim();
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

function buildAdaptiveReply(input: StreamIntakeReplyInput): string {
  const subject = extractCleanSubject(input.topic);
  const topicPhrase = subject || "this topic";
  const userMessages = input.messages.filter(m => m.role === "user");
  const userTurns = userMessages.length;

  if (input.existingDraft) {
    return `Understood—I am updating your ${input.existingDraft.title} Draft Path based on your request now. Review the revised plan and let me know if you want further adjustments, or click Start Path when ready.`;
  }

  const allText = input.messages.map(m => m.content).join("\n");
  const userText = userMessages.map(m => m.content).join("\n");
  const initialOptions = parseStepOneOptions(allText);

  const hasExperience = Boolean(initialOptions.experience)
    || /\b(?:beginner|intermediate|advanced|new to|starting from scratch|years? of experience|background|familiar with|use .+ daily|know .+ well)\b/i.test(userText);
  const hasPace = Boolean(initialOptions.pace)
    || /\b\d+(?:\s*[-–—]\s*\d+)?\+?\s*(?:h|hrs?|hours?)(?:\s*(?:\/|per|a)\s*(?:week|wk|day))?\b/i.test(userText);
  const hasFocus = Boolean(initialOptions.focus)
    || /\b(?:hands-on|conceptual|balanced|deep mastery|quick practical|overview|practical|theory|projects?)\b/i.test(userText);
  const hasResources = /\b(?:docs|documentation|labs?|articles?|videos?|books?|interactive|tutorials?|courses?|guides?|flashcards|podcasts?)\b/i.test(userText);

  const latestUserMessage = userMessages.at(-1)?.content ?? "";
  const latestOptions = parseStepOneOptions(latestUserMessage);
  const latestRemainder = stripContextDirectives(latestUserMessage);
  const isLatestPureContextMessage = latestRemainder.length === 0
    && Boolean(latestOptions.experience || latestOptions.pace || latestOptions.focus);

  if (isLatestPureContextMessage) {
    const parts: string[] = [];
    if (latestOptions.experience) {
      parts.push(`${latestOptions.experience.toLowerCase()} level`);
    }
    if (latestOptions.pace) {
      parts.push(`${latestOptions.pace} per week`);
    }
    if (latestOptions.focus) {
      parts.push(`a ${latestOptions.focus.toLowerCase()} focus`);
    }
    const pathLabel = subject ? `your ${subject} Path` : "this Path";
    if (!hasExperience) {
      return `Got it—we'll shape ${pathLabel} around ${joinNaturalList(parts)}. What is your current background, and what concrete outcome do you want to reach?`;
    }
    return `Got it—we'll tailor ${pathLabel} for ${joinNaturalList(parts)}. What concrete goal or outcome do you want to reach by the end of this Path?`;
  }

  const substantiveUserMessages = userMessages
    .map(m => stripContextDirectives(m.content))
    .filter(text => text.length > 0);
  const hasGoal = substantiveUserMessages.length >= 2
    || substantiveUserMessages.some(text =>
      /\b(?:want to|goal|outcome|able to|build|diagnose|pass|prepare|reach|speak|read|ship|master|understand|fluent|jlpt|cert|interview|deploy)\b/i.test(text),
    );

  if (userTurns >= 4) {
    return `Thanks, I have everything I need to put together a tailored ${topicPhrase} Draft Path with Study Briefs, verified Resources, and a mix of Quiz and hands-on Steps.`;
  }

  if (!hasGoal) {
    return subject
      ? `Great—that gives me a clear picture of your starting point with ${subject}. What concrete goal or outcome do you want to reach by the end of this Path?`
      : "Great—that gives me a clear picture of your starting point. What concrete goal or outcome do you want to reach by the end of this Path?";
  }

  if (!hasPace && !hasFocus) {
    return "That gives me a clear target. Roughly how many hours per week can you dedicate, and do you want a quick practical overview or deep mastery?";
  }

  if (!hasPace) {
    return "That gives me a clear target. Roughly how many hours per week can you dedicate to this Path?";
  }

  if (!hasFocus) {
    return "That gives me a clear target. Would you prefer hands-on practice, conceptual depth, or a balanced mix?";
  }

  if (!hasResources) {
    return "Understood. Which resource styles do you prefer—official documentation, hands-on interactive labs, concise articles, or video walkthroughs?";
  }

  return `Thanks, I have everything I need to put together a tailored ${topicPhrase} Draft Path with Study Briefs, verified Resources, and a mix of Quiz and hands-on Steps.`;
}

function normalizeTopicTitle(rawTopic: string): string {
  const subject = extractCleanSubject(rawTopic);
  const cleaned = subject || rawTopic.trim();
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
    title: ch.title,
    description: ch.description,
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

  let mutated = false;

  // Pattern 1: drop/remove/skip Chapter N
  const dropMatch = lower.match(/\b(?:drop|remove|skip|delete)\s+chapter\s+(\d+)\b/);
  if (dropMatch && chapters.length > 1) {
    const chapterIndex = Number.parseInt(dropMatch[1], 10) - 1;
    if (chapterIndex >= 0 && chapterIndex < chapters.length) {
      chapters.splice(chapterIndex, 1);
      mutated = true;
    }
  }

  // Pattern 2: add a hands-on project/lab/step (optionally targeting Chapter N)
  if (/\b(?:add|include|make)\b/.test(lower) && /\b(?:hands-on|project|lab|deliverable|practical)\b/.test(lower)) {
    const targetMatch = lower.match(/\bchapter\s+(\d+)\b/);
    const requestedIdx = targetMatch ? Number.parseInt(targetMatch[1], 10) - 1 : chapters.length - 1;
    const targetIdx = Math.max(0, Math.min(chapters.length - 1, requestedIdx));
    const targetChapter = chapters[targetIdx];
    targetChapter.steps.push({
      title: `Hands-on project: ${targetChapter.title}`,
      studyBriefMarkdown: `Apply ${targetChapter.title} concepts in a concrete, verifiable hands-on project based on your request: ${instruction}.`,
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

  // Fallback general refinement so any instruction produces a visible, deterministic revision
  if (!mutated && instruction.length > 0) {
    const lastChapter = chapters[chapters.length - 1];
    const summaryLabel = instruction.length > 80 ? `${instruction.slice(0, 77).trim()}...` : instruction;
    lastChapter.steps.push({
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

function buildDefaultDraftPath(input: GenerateDraftPathInput): RawDraftPath {
  if (input.existingDraft) {
    return reviseExistingDraftPath(input);
  }

  const topicTitle = normalizeTopicTitle(
    input.topic || input.messages.find(m => m.role === "user")?.content || "Focused Study",
  );
  const slug = slugify(topicTitle);

  return {
    title: topicTitle,
    description: `A structured learning Path for ${topicTitle}, pairing concise Study Briefs, verified documentation, active-recall Quizzes, and a hands-on capstone deliverable.`,
    chapters: [
      {
        title: "Core Mental Models",
        description: `Establish the vocabulary, core abstractions, and foundational mechanics of ${topicTitle}.`,
        steps: [
          {
            title: `Foundations of ${topicTitle}`,
            studyBriefMarkdown: `Read the "${topicTitle} official overview" doc section and "${topicTitle} architecture notes" article to map core terminology, architecture boundaries, and primary failure modes, then summarize three invariants in your Notes.`,
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                title: `${topicTitle} official overview`,
                url: `https://developer.mozilla.org/en-US/docs/${slug}`,
                kind: "docs",
              },
              {
                title: `${topicTitle} architecture notes`,
                url: `https://web.dev/learn/${slug}`,
                kind: "article",
              },
            ],
          },
          {
            title: `Core patterns & trade-offs`,
            studyBriefMarkdown: `Work through the "${topicTitle} reference guide" article to compare the main design patterns and write down when each trade-off pays off versus adds complexity.`,
            xp: 75,
            completionMode: "quiz",
            resources: [
              {
                title: `${topicTitle} reference guide`,
                url: `https://martinfowler.com/articles/${slug}.html`,
                kind: "article",
              },
            ],
          },
        ],
      },
      {
        title: "Applied Practice",
        description: `Apply ${topicTitle} to realistic scenarios and ship a concrete deliverable.`,
        steps: [
          {
            title: `Debugging and edge cases in ${topicTitle}`,
            studyBriefMarkdown: `Study the "${topicTitle} troubleshooting handbook" guide to trace common failure cases and list repeatable diagnostic checks you can run before guessing.`,
            xp: 75,
            completionMode: "quiz",
            resources: [
              {
                title: `${topicTitle} troubleshooting handbook`,
                url: `https://owasp.org/www-community/${slug}`,
                kind: "docs",
              },
            ],
          },
          {
            title: `Build a small ${topicTitle} project`,
            studyBriefMarkdown: `Complete the "${topicTitle} project checklist" lab exercise by shipping a focused, self-contained project that applies the concepts from Chapter 1 and documents your design trade-offs.`,
            xp: 125,
            completionMode: "manual",
            resources: [
              {
                title: `${topicTitle} project checklist`,
                url: `https://github.com/topics/${slug}`,
                kind: "lab",
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildDefaultChapterSummary(input: StreamChapterSummaryInput): string {
  const stepLines = input.steps.map((step, index) => {
    const firstLine = step.studyBriefMarkdown.trim().split("\n")[0] ?? "";
    const briefSnippet = firstLine.length > 160 ? `${firstLine.slice(0, 157).trim()}...` : firstLine;
    return briefSnippet
      ? `- **Step ${index + 1}: ${step.title}** — ${briefSnippet}`
      : `- **Step ${index + 1}: ${step.title}**`;
  });

  const noteSteps = input.steps.filter(s => s.noteMarkdown && s.noteMarkdown.trim().length > 0);
  const notesBlock = noteSteps.length > 0
    ? [
        "### From Your Notes",
        ...noteSteps.map(s => `- **${s.title}**: ${s.noteMarkdown!.trim()}`),
      ].join("\n")
    : "";

  const stepWord = input.steps.length === 1 ? "Step" : "Steps";
  const sections = [
    `## ${input.chapterTitle}`,
    `Synthesized from ${input.steps.length} ${stepWord} in **${input.pathTitle}**.`,
    ["### Key Takeaways", ...stepLines].join("\n"),
    [
      "### Mental Models",
      `- Treat **${input.chapterTitle}** as a connected progression: verify each Step's core mechanics before layering complexity.`,
    ].join("\n"),
    ...(notesBlock ? [notesBlock] : []),
    [
      "### Common Pitfalls",
      `- Treating Steps in **${input.chapterTitle}** as isolated facts instead of checking how assumptions hold across edge cases.`,
    ].join("\n"),
  ];

  return sections.join("\n\n");
}

export function createFakeAiAdapter(options: FakeAiAdapterOptions = {}): AiPort {
  return {
    async* streamIntakeReply(input: StreamIntakeReplyInput): AsyncIterable<string> {
      if (options.streamIntakeReply) {
        yield* options.streamIntakeReply(input);
        return;
      }
      const reply = buildAdaptiveReply(input);
      for (const chunk of splitIntoChunks(reply)) {
        yield chunk;
      }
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

      return [
        {
          prompt: `Which principle best captures the core goal of "${stepLabel}" in ${chapterLabel}?${setTag}`,
          selectionMode: "single",
          options: [
            "Understanding core mechanics and verifying assumptions systematically",
            "Skipping fundamentals in favor of copying unverified snippets",
            "Relying exclusively on memorized syntax without mental models",
            "Ignoring failure modes until production",
          ],
          correctIndices: [0],
          explanation: `Building accurate mental models for "${stepLabel}" lets you reason about edge cases instead of guessing.`,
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
          explanation: "Verifying boundary conditions and capturing trade-offs turn passive reading into durable recall.",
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
  };
}
