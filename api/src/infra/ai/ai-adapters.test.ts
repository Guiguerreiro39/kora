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
      fastModel: "gemini-3.5-flash-lite",
      strongModel: "gemini-4-hydrogen",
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

  it("geminiAiAdapter parses valid JSON (raw or outer-fenced) containing embedded Markdown code fences", async () => {
    const validDraftJsonWithCodeFences = JSON.stringify({
      title: "SQL Fundamentals",
      description: "Learn SQL with practical queries.",
      chapters: [
        {
          title: "Queries",
          description: "Basic SELECT queries",
          steps: [
            {
              title: "Filtering with WHERE",
              studyBriefMarkdown: "Use WHERE to filter rows:\n```sql\nSELECT * FROM users WHERE active = 1;\n```",
              xp: 50,
              completionMode: "quiz",
              resources: [{ title: "SQLite Docs", url: "https://sqlite.org/lang_select.html", kind: "docs" }],
            },
            {
              title: "Aggregating with GROUP BY",
              studyBriefMarkdown: "Group rows cleanly:\n```sql\nSELECT role, COUNT(*) FROM users GROUP BY role;\n```",
              xp: 50,
              completionMode: "quiz",
              resources: [{ title: "SQLite Docs", url: "https://sqlite.org/lang_select.html", kind: "docs" }],
            },
          ],
        },
      ],
    }, null, 2);

    const payloads = [
      validDraftJsonWithCodeFences,
      `\`\`\`json\n${validDraftJsonWithCodeFences}\n\`\`\``,
    ];

    const origFetch = globalThis.fetch;
    try {
      for (const payload of payloads) {
        globalThis.fetch = (async () => new Response(JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: payload }],
              },
              finishReason: "STOP",
            },
          ],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 50, totalTokenCount: 60 },
        }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

        const adapter = createGeminiAiAdapter({
          apiKey: "fake-key",
          fastModel: "gemini-3.5-flash-lite",
          strongModel: "gemini-4-hydrogen",
        });
        const parsed = await adapter.generateDraftPath({
          topic: "SQL",
          messages: [{ role: "user", content: "Teach me SQL" }],
        });
        expect(parsed.title).toBe("SQL Fundamentals");
        expect(parsed.chapters[0]?.steps).toHaveLength(2);
      }
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("fakeAiAdapter handles natural goal sentences cleanly and avoids redundant questions when Step 1 preferences exist", async () => {
    const ai = createFakeAiAdapter();

    // Natural sentence prompt should extract "Japanese" rather than splicing "I want to improve my japanese"
    const draft = await ai.generateDraftPath({
      topic: "I want to improve my japanese",
      messages: [
        {
          role: "assistant",
          content: "Got it—let's build a Path to help you improve your Japanese, tailored for Intermediate experience, 5–8h per week, and a Hands-on focus. What concrete outcome or milestone do you want to reach by the end of this Path?",
        },
        {
          role: "user",
          content: "I want to pass JLPT N3 and hold everyday conversations.",
        },
      ],
    });
    expect(draft.title).toBe("Japanese");
    expect(draft.description).not.toContain("I want to improve my japanese");

    // When experience, pace, and focus were already provided, fake AI skips asking hours/week or focus
    const chunks: string[] = [];
    for await (const delta of ai.streamIntakeReply({
      topic: "I want to improve my japanese",
      messages: [
        {
          role: "assistant",
          content: "Got it—let's build a Path to help you improve your Japanese, tailored for Intermediate experience, 5–8h per week, and a Hands-on focus. What concrete outcome or milestone do you want to reach by the end of this Path?",
        },
        {
          role: "user",
          content: "I want to pass JLPT N3 and hold everyday conversations.",
        },
      ],
    })) {
      chunks.push(delta);
    }

    const reply = chunks.join("");
    expect(reply).not.toContain("I want to improve my japanese");
    expect(reply).not.toMatch(/how many hours per week/i);
    expect(reply).toMatch(/resource styles/i);
  });

  it("geminiAiAdapter mandates narrow Steps, Resource-linked Study Briefs, deep-linked URLs (with lab exemption), and forwards retryFeedback", async () => {
    const validDraftJson = JSON.stringify({
      title: "HTTP Caching",
      description: "Master browser and CDN cache headers.",
      chapters: [
        {
          title: "Cache-Control Directives",
          description: "Understand max-age, stale-while-revalidate, and ETag validation.",
          steps: [
            {
              title: "Configure Cache-Control for static vs dynamic assets",
              studyBriefMarkdown: "Read the MDN Cache-Control directive guide to contrast `max-age` with `no-cache`, then inspect response headers on a sample endpoint and document the caching policy you would apply to versioned assets.",
              xp: 50,
              completionMode: "quiz",
              resources: [{ title: "MDN Cache-Control", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control", kind: "docs" }],
            },
          ],
        },
      ],
    });

    const capturedUrls: string[] = [];
    const capturedBodies: string[] = [];
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async (input, init) => {
        capturedUrls.push(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
        capturedBodies.push(typeof init?.body === "string" ? init.body : "");
        return new Response(JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: validDraftJson }],
              },
              finishReason: "STOP",
            },
          ],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 50, totalTokenCount: 60 },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });
      await adapter.generateDraftPath({
        topic: "HTTP Caching",
        messages: [{ role: "user", content: "I know basic HTTP." }],
        retryFeedback: "Step \"Configure Cache-Control\" had 0 valid Resources because https://developer.mozilla.org/ was rejected as a root-domain homepage.",
      });

      expect(capturedUrls).toHaveLength(1);
      expect(capturedUrls[0]).toContain("gemini-4-hydrogen");
      expect(capturedBodies).toHaveLength(1);
      const requestPayload = capturedBodies[0]!;
      const parsedBody = JSON.parse(requestPayload) as Record<string, unknown>;
      expect(parsedBody.systemInstruction).toBeDefined();
      expect(parsedBody.generationConfig).not.toMatchObject({ temperature: expect.anything() });
      expect(requestPayload).toMatch(/narrowly scoped|concrete/i);
      expect(requestPayload).toMatch(/studyBriefMarkdown/i);
      expect(requestPayload).toMatch(/homepage|landing page/i);
      expect(requestPayload).toMatch(/lab/i);
      expect(requestPayload).toContain("Step \\\"Configure Cache-Control\\\" had 0 valid Resources because https://developer.mozilla.org/ was rejected as a root-domain homepage.");
    }
    finally {
      globalThis.fetch = origFetch;
    }

    const receivedFeedbacks: Array<string | undefined> = [];
    const fakeAi = createFakeAiAdapter({
      generateDraftPath: async (input) => {
        receivedFeedbacks.push(input.retryFeedback);
        return createFakeAiAdapter().generateDraftPath(input);
      },
    });
    const draft = await fakeAi.generateDraftPath({
      topic: "HTTP Caching",
      messages: [{ role: "user", content: "Intermediate" }],
      retryFeedback: "Replace dead URL in Step 1",
    });
    expect(receivedFeedbacks).toEqual(["Replace dead URL in Step 1"]);
    expect(DraftPathSchema.parse(draft).chapters.length).toBeGreaterThanOrEqual(2);
  });

  it("geminiAiAdapter routes streaming calls to fastModel via result.stream and instructions", async () => {
    const capturedUrls: string[] = [];
    const capturedBodies: Array<Record<string, unknown>> = [];
    const origFetch = globalThis.fetch;

    const sseBody = (chunks: string[]) => {
      const encoder = new TextEncoder();
      return new ReadableStream({
        start(controller) {
          for (const chunk of chunks) {
            const payload = JSON.stringify({
              candidates: [{ content: { role: "model", parts: [{ text: chunk }] } }],
            });
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          }
          const finalPayload = JSON.stringify({
            candidates: [{ content: { role: "model", parts: [{ text: "" }] }, finishReason: "STOP" }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
          });
          controller.enqueue(encoder.encode(`data: ${finalPayload}\n\n`));
          controller.close();
        },
      });
    };

    try {
      globalThis.fetch = (async (input, init) => {
        capturedUrls.push(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
        capturedBodies.push(typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {});
        return new Response(sseBody(["Hello ", "Learner."]), {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      const intakeChunks: string[] = [];
      for await (const delta of adapter.streamIntakeReply({
        topic: "PostgreSQL",
        messages: [{ role: "user", content: "I know basic SQL." }],
      })) {
        intakeChunks.push(delta);
      }

      const summaryChunks: string[] = [];
      for await (const delta of adapter.streamChapterSummary({
        pathTitle: "PostgreSQL",
        chapterTitle: "Indexing",
        chapterDescription: "B-Tree basics",
        steps: [{ title: "Create Index", studyBriefMarkdown: "Create a B-Tree index." }],
      })) {
        summaryChunks.push(delta);
      }

      expect(intakeChunks.join("")).toBe("Hello Learner.");
      expect(summaryChunks.join("")).toBe("Hello Learner.");
      expect(capturedUrls).toHaveLength(2);
      expect(capturedUrls[0]).toContain("gemini-3.5-flash-lite");
      expect(capturedUrls[1]).toContain("gemini-3.5-flash-lite");

      for (const body of capturedBodies) {
        expect(body.systemInstruction).toBeDefined();
        const genConfig = (body.generationConfig ?? {}) as Record<string, unknown>;
        expect(genConfig.temperature).toBeUndefined();
        expect(genConfig.topP).toBeUndefined();
        expect(genConfig.topK).toBeUndefined();
      }
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("geminiAiAdapter routes generateQuiz to strongModel with Output.object and validates semantic constraints", async () => {
    const validQuizPayload = {
      questions: [
        {
          prompt: "Q1?",
          selectionMode: "single",
          options: ["A", "B", "C", "D"],
          correctIndices: [0],
          explanation: "A is right.",
        },
        {
          prompt: "Q2?",
          selectionMode: "multi",
          options: ["A", "B", "C", "D"],
          correctIndices: [0, 2],
          explanation: "A and C are right.",
        },
        {
          prompt: "Q3?",
          selectionMode: "single",
          options: ["A", "B", "C", "D"],
          correctIndices: [1],
          explanation: "B is right.",
        },
        {
          prompt: "Q4?",
          selectionMode: "multi",
          options: ["A", "B", "C", "D"],
          correctIndices: [1, 3],
          explanation: "B and D are right.",
        },
      ],
    };

    const invalidSemanticQuizPayload = {
      questions: [
        {
          ...validQuizPayload.questions[0],
          selectionMode: "single",
          correctIndices: [0, 1], // Invalid: single-select with 2 indices
        },
        validQuizPayload.questions[1],
        validQuizPayload.questions[2],
        validQuizPayload.questions[3],
      ],
    };

    const capturedUrls: string[] = [];
    const capturedBodies: Array<Record<string, unknown>> = [];
    let responsePayload: unknown = validQuizPayload;
    const origFetch = globalThis.fetch;

    try {
      globalThis.fetch = (async (input, init) => {
        capturedUrls.push(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
        capturedBodies.push(typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {});
        return new Response(JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: JSON.stringify(responsePayload) }],
              },
              finishReason: "STOP",
            },
          ],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 50, totalTokenCount: 60 },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      const questions = await adapter.generateQuiz({
        pathTitle: "Distributed Systems",
        chapterTitle: "Consensus",
        stepTitle: "Raft leader election",
        studyBriefMarkdown: "Randomized election timeouts prevent split votes.",
        version: 1,
      });

      expect(questions).toHaveLength(4);
      expect(capturedUrls[0]).toContain("gemini-4-hydrogen");
      const genConfig = capturedBodies[0]!.generationConfig as Record<string, unknown>;
      expect(genConfig.responseMimeType).toBe("application/json");
      expect(genConfig.responseJsonSchema).toBeDefined();
      expect(genConfig.temperature).toBeUndefined();
      expect(genConfig.topP).toBeUndefined();
      expect(genConfig.topK).toBeUndefined();

      responsePayload = invalidSemanticQuizPayload;
      await expect(adapter.generateQuiz({
        pathTitle: "Distributed Systems",
        chapterTitle: "Consensus",
        stepTitle: "Raft leader election",
        studyBriefMarkdown: "Randomized election timeouts prevent split votes.",
        version: 2,
      })).rejects.toMatchObject({
        status: 503,
        code: "AI_INVALID_OUTPUT",
      });
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });
});
