import { describe, expect, it } from "vitest";

import { DraftPathSchema, GeneratedQuizQuestionsSchema } from "@/core/ports/ai.port";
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

    await expect(ai.generateQuiz({
      pathTitle: "Distributed Systems",
      chapterTitle: "Consensus",
      stepTitle: "Raft leader election",
      studyBriefMarkdown: "Understand Raft terms, log replication, and split votes.",
      version: 1,
    })).rejects.toMatchObject({
      status: 503,
      code: "AI_NOT_CONFIGURED",
    });
  });

  it("fakeAiAdapter generates deterministic 5-question mixed single/multi Quizzes that vary by version", async () => {
    const ai = createFakeAiAdapter();

    const v1 = await ai.generateQuiz({
      pathTitle: "Application Security",
      chapterTitle: "Learn the attacks",
      stepTitle: "Apprentice labs: SSRF",
      studyBriefMarkdown: "Server-side request forgery coerces a backend into calling internal endpoints.",
      version: 1,
    });

    const parsedV1 = GeneratedQuizQuestionsSchema.parse(v1);
    expect(parsedV1).toHaveLength(5);
    expect(parsedV1.some(q => q.selectionMode === "single")).toBe(true);
    expect(parsedV1.some(q => q.selectionMode === "multi")).toBe(true);
    expect(parsedV1[0].prompt).toContain("Apprentice labs: SSRF");

    const v2 = await ai.generateQuiz({
      pathTitle: "Application Security",
      chapterTitle: "Learn the attacks",
      stepTitle: "Apprentice labs: SSRF",
      studyBriefMarkdown: "Server-side request forgery coerces a backend into calling internal endpoints.",
      version: 2,
    });

    const parsedV2 = GeneratedQuizQuestionsSchema.parse(v2);
    expect(parsedV2).toHaveLength(5);
    expect(parsedV2[0].prompt).not.toBe(parsedV1[0].prompt);
  });
});
