import { describe, expect, it } from "vitest";

import { DraftPathSchema } from "@/core/ports/ai.port";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
import { createGeminiAiAdapter } from "@/infra/ai/gemini-ai.adapter";

describe("aI adapters", () => {
  it("fakeAiAdapter streams multi-chunk adaptive replies and generates a strict DraftPath", async () => {
    const ai = createFakeAiAdapter();

    const chunks: string[] = [];
    for await (const delta of ai.streamIntakeReply({
      topic: "Rust systems programming",
      messages: [
        { role: "assistant", content: "What is your current experience with Rust?" },
        { role: "user", content: "I know TypeScript well and want to build CLI tools." },
      ],
    })) {
      chunks.push(delta);
    }

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("").length).toBeGreaterThan(20);

    const draft = await ai.generateDraftPath({
      topic: "Rust systems programming",
      messages: [
        { role: "user", content: "I know TypeScript and have 5 hours per week." },
      ],
    });

    const parsed = DraftPathSchema.parse(draft);
    expect(parsed.chapters.length).toBeGreaterThanOrEqual(2);
    expect(parsed.chapters.every(ch => ch.steps.length >= 1)).toBe(true);
    expect(parsed.chapters.flatMap(ch => ch.steps).some(s => s.completionMode === "quiz")).toBe(true);
    expect(parsed.chapters.flatMap(ch => ch.steps).some(s => s.completionMode === "manual")).toBe(true);
  });

  it("fakeAiAdapter streams structured Chapter Summary Markdown reflecting Steps and non-empty Notes", async () => {
    const ai = createFakeAiAdapter();

    const chunks: string[] = [];
    for await (const delta of ai.streamChapterSummary({
      pathTitle: "Distributed Systems",
      chapterTitle: "Consensus Basics",
      chapterDescription: "Understand Raft leader election and log replication.",
      steps: [
        {
          title: "Raft leader election",
          studyBriefMarkdown: "Randomized election timeouts prevent split votes.",
          noteMarkdown: "Remember term numbers are monotonically increasing.",
        },
        {
          title: "Log replication",
          studyBriefMarkdown: "Leaders append entries and commit once replicated to a majority.",
          noteMarkdown: "   ",
        },
      ],
    })) {
      chunks.push(delta);
    }

    const markdown = chunks.join("");
    expect(chunks.length).toBeGreaterThan(2);
    expect(markdown).toContain("Consensus Basics");
    expect(markdown).toContain("Key Takeaways");
    expect(markdown).toContain("Mental Models");
    expect(markdown).toContain("Common Pitfalls");
    expect(markdown).toContain("Raft leader election");
    expect(markdown).toContain("Log replication");
    expect(markdown).toContain("Remember term numbers are monotonically increasing.");
  });

  it("geminiAiAdapter rejects calls cleanly with 503 when GOOGLE_GENERATIVE_AI_API_KEY is missing", async () => {
    const ai = createGeminiAiAdapter({
      model: "gemini-2.5-flash",
      apiKey: undefined,
    });

    await expect(ai.generateDraftPath({
      topic: "Distributed Systems",
      messages: [{ role: "user", content: "Beginner level" }],
    })).rejects.toMatchObject({
      status: 503,
      code: "AI_NOT_CONFIGURED",
    });

    const consumeSummary = async () => {
      for await (const _ of ai.streamChapterSummary({
        pathTitle: "Distributed Systems",
        chapterTitle: "Consensus Basics",
        chapterDescription: "Raft overview.",
        steps: [{ title: "Raft", studyBriefMarkdown: "Leader election." }],
      })) {
        // noop
      }
    };

    await expect(consumeSummary()).rejects.toMatchObject({
      status: 503,
      code: "AI_NOT_CONFIGURED",
    });
  });
});
