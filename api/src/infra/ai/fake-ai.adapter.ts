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

function buildAdaptiveReply(input: StreamIntakeReplyInput): string {
  const topicLabel = input.topic.trim() || "this topic";
  const userTurns = input.messages.filter(m => m.role === "user").length;

  if (input.existingDraft) {
    return `Understood—I am updating your ${input.existingDraft.title} Draft Path based on your request now. Review the revised plan and let me know if you want further adjustments, or click Start Path when ready.`;
  }

  if (userTurns <= 1) {
    return `Great choice—${topicLabel} is very rewarding. What concrete goal or outcome do you want to reach by the end of this Path?`;
  }
  if (userTurns === 2) {
    return `That gives me a clear target. Roughly how many hours per week can you dedicate, and do you want a quick practical overview or deep mastery?`;
  }
  if (userTurns === 3) {
    return `Understood. Which resource styles do you prefer—official documentation, hands-on interactive labs, concise articles, or video walkthroughs?`;
  }
  return `Thanks, I have everything I need to put together a tailored ${topicLabel} Draft Path with Study Briefs, verified Resources, and a mix of Quiz and hands-on Steps.`;
}

function normalizeTopicTitle(rawTopic: string): string {
  const cleaned = rawTopic.trim();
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

  const chapters = existing.chapters.map(ch => ({
    title: ch.title,
    description: ch.description,
    steps: ch.steps.map(step => ({
      title: step.title,
      studyBriefMarkdown: step.studyBriefMarkdown,
      xp: step.xp,
      completionMode: step.completionMode,
      resources: step.resources.map(res => ({ ...res })),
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
            studyBriefMarkdown: `Build a clear mental model of how ${topicTitle} works from first principles. Focus on the core terminology, architecture boundaries, and the primary failure modes practitioners watch for.`,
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
            studyBriefMarkdown: `Compare the most common patterns used in ${topicTitle} and understand when each choice pays off versus when it adds unnecessary complexity.`,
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
            studyBriefMarkdown: `Trace realistic failure cases, diagnose bottlenecks methodically, and verify fixes using repeatable checks instead of guesswork.`,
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
            studyBriefMarkdown: `Put everything together by shipping a focused, self-contained project that exercises the key concepts from Chapter 1 and Chapter 2. Document your design decisions and trade-offs.`,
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
