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
    return `Got it—I can adjust your ${input.existingDraft.title} Draft Path based on that feedback. Click Generate now whenever you want me to rebuild the plan, or Start Path when you are ready.`;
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

function buildDefaultDraftPath(input: GenerateDraftPathInput): RawDraftPath {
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
      return [
        {
          prompt: `Which principle best captures the goal of "${input.stepTitle}"?`,
          selectionMode: "single",
          options: [
            "Understanding core mechanics and verifying assumptions systematically",
            "Skipping fundamentals in favor of copying unverified snippets",
            "Relying exclusively on memorized syntax without mental models",
            "Ignoring failure modes until production",
          ],
          correctIndices: [0],
          explanation: "Building clear mental models and verifying assumptions systematically is the core objective.",
        },
      ];
    },

    async* streamChapterSummary(input: StreamChapterSummaryInput): AsyncIterable<string> {
      if (options.streamChapterSummary) {
        yield* options.streamChapterSummary(input);
        return;
      }
      const markdown = `## ${input.chapterTitle}\n\n- Covered ${input.steps.length} Steps in ${input.pathTitle}.\n`;
      for (const chunk of splitIntoChunks(markdown)) {
        yield chunk;
      }
    },
  };
}
