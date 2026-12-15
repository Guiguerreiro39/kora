import type { IntakeBrief } from "@/core/ports/ai.port";
import { describe, expect, it } from "vitest";

import { ConflictError } from "@/core/errors";
import {
  hasBranchingTopology,
  validateDraftPathReadability,
  validateDraftPathTopology,
} from "@/core/path-graph";
import {
  createSeededIntakeBrief,
  DRAFT_CHAPTER_BLUEPRINT_ACTIONS,
  DraftChapterBlueprintSchema,
  DraftPathBlueprintSchema,
  DraftPathSchema,
  GeneratedQuizQuestionsSchema,
  IntakeBriefPatchSchema,
  IntakeBriefSchema,
  mergeIntakeBrief,
  parseStoredDraftPath,
  RawDraftChapterSchema,
  RawDraftPathSchema,
} from "@/core/ports/ai.port";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
import { createGeminiAiAdapter } from "@/infra/ai/gemini-ai.adapter";

describe("aI adapters", () => {
  it("fakeAiAdapter streams multi-chunk adaptive replies and generates a strict DraftPath", async () => {
    const ai = createFakeAiAdapter();

    const chunks: string[] = [];
    for await (const event of ai.streamIntakeReply({
      phase: "scoping",
      topic: "Rust systems programming",
      messages: [
        { role: "assistant", content: "What is your current experience with Rust?" },
        { role: "user", content: "I know TypeScript well and want to build CLI tools." },
      ],
    })) {
      if (event.type === "chunk") {
        chunks.push(event.delta);
      }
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

  it("fakeAiAdapter streams structured Chapter Summary Markdown grounded in Study Guides, Study Brief fallback, IntakeBrief, and non-empty Notes", async () => {
    const ai = createFakeAiAdapter();

    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      focus: "Hands-on",
    });
    brief.goal = "Operate resilient consensus clusters";
    brief.depth = "Production-ready";

    const chunks: string[] = [];
    for await (const delta of ai.streamChapterSummary({
      pathTitle: "Distributed Systems",
      chapterTitle: "Consensus Basics",
      chapterDescription: "Understand Raft leader election and log replication.",
      intakeBrief: brief,
      steps: [
        {
          title: "Raft leader election",
          studyBriefMarkdown: "Randomized election timeouts prevent split votes.",
          studyGuideMarkdown: "## Core Concepts & Mental Models\nCandidate requests votes with increasing term invariants.",
          noteMarkdown: "Remember term numbers are monotonically increasing.",
        },
        {
          title: "Log replication",
          studyBriefMarkdown: "Leaders append entries and commit once replicated to a majority.",
          studyGuideMarkdown: null,
          noteMarkdown: "   ",
        },
      ],
    })) {
      chunks.push(delta);
    }

    const markdown = chunks.join("");
    expect(chunks.length).toBeGreaterThan(2);
    expect(markdown).toContain("Consensus Basics");
    expect(markdown).toContain("### Key Takeaways");
    expect(markdown).toContain("### Mental Models & Decision Rules");
    expect(markdown).toContain("### Quick-Reference Patterns");
    expect(markdown).toContain("### Common Pitfalls");
    expect(markdown).toContain("### From Your Notes");
    expect(markdown).toContain("Raft leader election");
    expect(markdown).toContain("Candidate requests votes with increasing term invariants.");
    expect(markdown).toContain("Log replication");
    expect(markdown).toContain("Leaders append entries and commit once replicated to a majority.");
    expect(markdown).toContain("Remember term numbers are monotonically increasing.");
  });

  it("geminiAiAdapter rejects calls cleanly with 503 when GOOGLE_GENERATIVE_AI_API_KEY is missing", async () => {
    const ai = createGeminiAiAdapter({
      fastModel: "gemini-3.5-flash-lite",
      strongModel: "gemini-4-hydrogen",
      apiKey: undefined,
    });

    await expect(ai.retrieveDraftResources({
      topic: "Distributed Systems",
      messages: [{ role: "user", content: "Beginner level" }],
    })).rejects.toMatchObject({
      status: 503,
      code: "AI_NOT_CONFIGURED",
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

  it("fakeAiAdapter generates deterministic 6-question mixed single/multi Quizzes that vary by version", async () => {
    const ai = createFakeAiAdapter();

    const v1 = await ai.generateQuiz({
      pathTitle: "Application Security",
      chapterTitle: "Learn the attacks",
      stepTitle: "Apprentice labs: SSRF",
      studyBriefMarkdown: "Server-side request forgery coerces a backend into calling internal endpoints.",
      version: 1,
    });

    const parsedV1 = GeneratedQuizQuestionsSchema.parse(v1);
    expect(parsedV1).toHaveLength(6);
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
    expect(parsedV2).toHaveLength(6);
    expect(parsedV2[0].prompt).not.toBe(parsedV1[0].prompt);
  });

  it("geminiAiAdapter two-step pipeline routes retrieveDraftResources to fastModel+googleSearch and generateDraftPath to strongModel+Output.object", async () => {
    const validDraft = {
      title: "SQL Fundamentals",
      description: "Learn SQL with practical queries.",
      chapters: [
        {
          key: "queries",
          title: "Queries",
          description: "Basic SELECT queries",
          prerequisiteKeys: [],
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
    };

    const capturedCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const origFetch = globalThis.fetch;

    try {
      globalThis.fetch = (async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {};
        capturedCalls.push({ url, body });

        if (url.includes("gemini-3.5-flash-lite")) {
          return new Response(JSON.stringify({
            candidates: [
              {
                content: {
                  role: "model",
                  parts: [{ text: "Candidate Resource dossier:\n- SQLite SELECT Docs: https://sqlite.org/lang_select.html" }],
                },
                finishReason: "STOP",
                groundingMetadata: {
                  webSearchQueries: ["sqlite select docs"],
                  groundingChunks: [
                    { web: { uri: "https://sqlite.org/lang_select.html", title: "SQLite SELECT Docs" } },
                    { web: { uri: "https://sqlite.org/lang_select.html", title: "Duplicate SQLite Docs" } },
                    { web: { uri: "http://insecure.example.com/sql", title: "Insecure HTTP" } },
                    { web: { uri: "https://www.postgresql.org/docs/current/tutorial-select.html", title: "PostgreSQL SELECT" } },
                  ],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 30, totalTokenCount: 40 },
          }), { status: 200, headers: { "content-type": "application/json" } });
        }

        return new Response(JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ text: JSON.stringify(validDraft) }],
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

      const brief = createSeededIntakeBrief({
        experience: "Beginner",
        pace: "3h/week",
        focus: "Hands-on",
      });
      brief.goal = "Write analytical SQL queries";

      // Explicit Step 1 call uses fastModel + googleSearch and no Output.object
      const dossier = await adapter.retrieveDraftResources({
        topic: "SQL",
        brief,
        messages: [{ role: "user", content: "Teach me SQL" }],
      });

      expect(dossier.summaryText).toContain("SQLite SELECT Docs");
      expect(dossier.sources).toEqual([
        { title: "SQLite SELECT Docs", url: "https://sqlite.org/lang_select.html" },
        { title: "PostgreSQL SELECT", url: "https://www.postgresql.org/docs/current/tutorial-select.html" },
      ]);
      expect(capturedCalls).toHaveLength(1);
      expect(capturedCalls[0]!.url).toContain("gemini-3.5-flash-lite");
      expect(JSON.stringify(capturedCalls[0]!.body.tools)).toContain("googleSearch");
      expect((capturedCalls[0]!.body.generationConfig as Record<string, unknown> | undefined)?.responseMimeType).toBeUndefined();

      // Explicit Step 2 call with pre-retrieved dossier skips Step 1 and uses strongModel + Output.object (no search tool)
      const parsed = await adapter.generateDraftPath({
        topic: "SQL",
        brief,
        messages: [{ role: "user", content: "Teach me SQL" }],
        resourceDossier: dossier,
      });

      expect(parsed.title).toBe("SQL Fundamentals");
      expect(parsed.chapters[0]?.steps).toHaveLength(2);
      expect(parsed.chapters[0]?.steps[0]?.studyBriefMarkdown).toContain("```sql");
      expect(capturedCalls).toHaveLength(2);
      expect(capturedCalls[1]!.url).toContain("gemini-4-hydrogen");
      expect(capturedCalls[1]!.body.tools).toBeUndefined();
      const step2GenConfig = capturedCalls[1]!.body.generationConfig as Record<string, unknown>;
      expect(step2GenConfig.responseMimeType).toBe("application/json");
      expect(step2GenConfig.responseJsonSchema).toBeDefined();

      // Calling generateDraftPath without resourceDossier automatically runs Step 1 then Step 2
      const autoParsed = await adapter.generateDraftPath({
        topic: "SQL",
        brief,
        messages: [{ role: "user", content: "Teach me SQL" }],
      });
      expect(autoParsed.title).toBe("SQL Fundamentals");
      expect(capturedCalls).toHaveLength(4);
      expect(capturedCalls[2]!.url).toContain("gemini-3.5-flash-lite");
      expect(capturedCalls[3]!.url).toContain("gemini-4-hydrogen");
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("geminiAiAdapter throws 503 AI_INVALID_OUTPUT when Step 2 Output.object fails schema validation", async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () => new Response(JSON.stringify({
        candidates: [
          {
            content: {
              role: "model",
              parts: [{ text: "{\"title\":\"Broken\",\"chapters\":[]}" }],
            },
            finishReason: "STOP",
          },
        ],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 },
      }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      await expect(adapter.generateDraftPath({
        topic: "SQL",
        messages: [{ role: "user", content: "Teach me SQL" }],
        resourceDossier: {
          summaryText: "SQLite SELECT docs",
          sources: [{ title: "SQLite Docs", url: "https://sqlite.org/lang_select.html" }],
        },
      })).rejects.toMatchObject({
        status: 503,
        code: "AI_INVALID_OUTPUT",
      });
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("fakeAiAdapter supports phase: opener with IntakeBrief seeding and avoids re-asking settled fields", async () => {
    const ai = createFakeAiAdapter();
    let currentBrief = createSeededIntakeBrief({
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
    });

    const openerChunks: string[] = [];
    const briefUpdates: IntakeBrief[] = [];
    for await (const event of ai.streamIntakeReply({
      phase: "opener",
      topic: "Conversational Japanese",
      brief: currentBrief,
      messages: [],
      onUpdateBrief: async (patch) => {
        currentBrief = mergeIntakeBrief(currentBrief, patch);
        return currentBrief;
      },
    })) {
      if (event.type === "brief") {
        briefUpdates.push(event.brief);
      }
      else {
        openerChunks.push(event.delta);
      }
    }

    const openerText = openerChunks.join("");
    expect(briefUpdates.length).toBeGreaterThanOrEqual(1);
    expect(currentBrief.goal).toBe("Conversational Japanese");
    expect(openerText).toContain("Conversational Japanese");
    expect(openerText).toContain("Intermediate experience");
    expect(openerText).toContain("5–8h per week");
    expect(openerText).toContain("Hands-on focus");

    // Scoping turn reads settled experience, pace, and focus from input.brief without re-asking hours/week
    const scopingChunks: string[] = [];
    for await (const event of ai.streamIntakeReply({
      phase: "scoping",
      topic: "Conversational Japanese",
      brief: currentBrief,
      messages: [
        { role: "assistant", content: openerText },
        { role: "user", content: "I want to pass JLPT N3 and hold everyday conversations." },
      ],
    })) {
      if (event.type === "chunk") {
        scopingChunks.push(event.delta);
      }
    }

    const reply = scopingChunks.join("");
    expect(reply).not.toMatch(/how many hours per week/i);
    expect(reply).not.toMatch(/hands-on practice, conceptual depth/i);
  });

  it("geminiAiAdapter mandates narrow Steps, Resource-linked Study Briefs, dossier URL restriction, and forwards brief and retryFeedback", async () => {
    const validDraftJson = JSON.stringify({
      title: "HTTP Caching",
      description: "Master browser and CDN cache headers.",
      chapters: [
        {
          key: "cache-control-directives",
          title: "Cache-Control Directives",
          description: "Understand max-age, stale-while-revalidate, and ETag validation.",
          prerequisiteKeys: [],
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
      const brief = createSeededIntakeBrief({
        experience: "Intermediate",
        pace: "4h/week",
        focus: "Hands-on",
      });
      brief.goal = "Eliminate origin cache misses";

      await adapter.generateDraftPath({
        topic: "HTTP Caching",
        brief,
        messages: [{ role: "user", content: "I know basic HTTP." }],
        resourceDossier: {
          summaryText: "MDN Cache-Control reference",
          sources: [
            {
              title: "MDN Cache-Control",
              url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control",
            },
          ],
        },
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
      expect(requestPayload).toMatch(/strictly restrict every Resource URL/i);
      expect(requestPayload).toMatch(/Eliminate origin cache misses/);
      expect(requestPayload).toContain("Step \\\"Configure Cache-Control\\\" had 0 valid Resources because https://developer.mozilla.org/ was rejected as a root-domain homepage.");
    }
    finally {
      globalThis.fetch = origFetch;
    }

    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      pace: "4h/week",
      focus: "Hands-on",
    });
    brief.goal = "Master CDN caching headers";
    brief.inScope = ["Cache-Control", "ETag"];
    brief.outOfScope = ["Service Workers"];

    const receivedFeedbacks: Array<string | undefined> = [];
    const fakeAi = createFakeAiAdapter({
      generateDraftPath: async (input) => {
        receivedFeedbacks.push(input.retryFeedback);
        return createFakeAiAdapter().generateDraftPath(input);
      },
    });
    const dossier = await fakeAi.retrieveDraftResources({
      topic: "HTTP Caching",
      brief,
      messages: [{ role: "user", content: "Intermediate" }],
    });
    expect(dossier.sources.length).toBeGreaterThanOrEqual(4);
    expect(dossier.summaryText).toContain("Master CDN caching headers");
    expect(dossier.summaryText).toContain("Cache-Control");

    const draft = await fakeAi.generateDraftPath({
      topic: "HTTP Caching",
      brief,
      messages: [{ role: "user", content: "Intermediate" }],
      resourceDossier: dossier,
      retryFeedback: "Replace dead URL in Step 1",
    });
    expect(receivedFeedbacks).toEqual(["Replace dead URL in Step 1"]);
    const parsedDraft = DraftPathSchema.parse(draft);
    expect(parsedDraft.chapters.length).toBeGreaterThanOrEqual(2);
    expect(parsedDraft.description).toContain("Master CDN caching headers");
    expect(parsedDraft.description).toContain("Cache-Control");
    expect(parsedDraft.description).toContain("Service Workers");
  });

  it("geminiAiAdapter routes streamIntakeReply and streamChapterSummary to strongModel via result.stream and instructions", async () => {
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
      for await (const event of adapter.streamIntakeReply({
        phase: "scoping",
        topic: "PostgreSQL",
        messages: [{ role: "user", content: "I know basic SQL." }],
      })) {
        if (event.type === "chunk") {
          intakeChunks.push(event.delta);
        }
      }

      const brief = createSeededIntakeBrief({ experience: "Intermediate" });
      brief.goal = "Optimize indexing latency";

      const summaryChunks: string[] = [];
      for await (const delta of adapter.streamChapterSummary({
        pathTitle: "PostgreSQL",
        chapterTitle: "Indexing",
        chapterDescription: "B-Tree basics",
        intakeBrief: brief,
        steps: [
          {
            title: "Create Index",
            studyBriefMarkdown: "Create a B-Tree index.",
            studyGuideMarkdown: "## Core Concepts & Mental Models\nBalanced pages keep lookup O(log N).",
          },
        ],
      })) {
        summaryChunks.push(delta);
      }

      expect(intakeChunks.join("")).toBe("Hello Learner.");
      expect(summaryChunks.join("")).toBe("Hello Learner.");
      expect(capturedUrls).toHaveLength(2);
      expect(capturedUrls[0]).toContain("gemini-4-hydrogen");
      expect(capturedUrls[1]).toContain("gemini-4-hydrogen");
      expect(JSON.stringify(capturedBodies[1])).toContain("Optimize indexing latency");
      expect(JSON.stringify(capturedBodies[1])).toContain("Balanced pages keep lookup O(log N).");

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
        {
          prompt: "Q5?",
          selectionMode: "single",
          options: ["A", "B", "C", "D"],
          correctIndices: [2],
          explanation: "C is right.",
        },
        {
          prompt: "Q6?",
          selectionMode: "multi",
          options: ["A", "B", "C", "D"],
          correctIndices: [1, 2],
          explanation: "B and C are right.",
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
        ...validQuizPayload.questions.slice(1),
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
        intakeBrief: {
          ...createSeededIntakeBrief({ experience: "Intermediate" }),
          goal: "Operate production Raft clusters",
          depth: "production-ready mastery",
        },
        stepXp: 150,
        version: 1,
      });

      expect(questions).toHaveLength(6);
      expect(capturedUrls[0]).toContain("gemini-4-hydrogen");
      expect(JSON.stringify(capturedBodies[0]!.contents)).toContain("Operate production Raft clusters");
      expect(JSON.stringify(capturedBodies[0]!.contents)).toContain("Step XP: 150");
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

  it("geminiAiAdapter exposes update_intake_brief tool on streamIntakeReply and emits brief events alongside text chunks", async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    const origFetch = globalThis.fetch;
    let callIndex = 0;

    const sseBody = (parts: Array<Record<string, unknown>>, finishReason: string) => {
      const encoder = new TextEncoder();
      return new ReadableStream({
        start(controller) {
          const payload = JSON.stringify({
            candidates: [{ content: { role: "model", parts }, finishReason }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          controller.close();
        },
      });
    };

    try {
      globalThis.fetch = (async (_input, init) => {
        capturedBodies.push(typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {});
        callIndex += 1;
        if (callIndex === 1) {
          return new Response(
            sseBody([
              {
                functionCall: {
                  name: "update_intake_brief",
                  args: {
                    goal: "Optimize slow PostgreSQL queries with EXPLAIN ANALYZE",
                    inScope: ["B-Tree indexes"],
                  },
                },
              },
            ], "STOP"),
            { status: 200, headers: { "content-type": "text/event-stream" } },
          );
        }
        return new Response(
          sseBody([{ text: "What workload patterns cause the slowest queries?" }], "STOP"),
          { status: 200, headers: { "content-type": "text/event-stream" } },
        );
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      let persistedBrief = createSeededIntakeBrief({ experience: "Intermediate" });
      const events: Array<{ type: string }> = [];
      const chunks: string[] = [];

      for await (const event of adapter.streamIntakeReply({
        phase: "opener",
        topic: "PostgreSQL tuning",
        brief: persistedBrief,
        messages: [],
        onUpdateBrief: async (patch) => {
          persistedBrief = mergeIntakeBrief(persistedBrief, patch);
          return persistedBrief;
        },
      })) {
        events.push(event);
        if (event.type === "chunk") {
          chunks.push(event.delta);
        }
      }

      expect(capturedBodies.length).toBeGreaterThanOrEqual(2);
      const firstBodyTools = JSON.stringify(capturedBodies[0]!.tools);
      expect(firstBodyTools).toContain("update_intake_brief");
      expect(firstBodyTools).not.toContain("trigger_draft_generation");
      expect(events.some(e => e.type === "brief")).toBe(true);
      expect(persistedBrief.experience).toBe("Intermediate");
      expect(persistedBrief.goal).toBe("Optimize slow PostgreSQL queries with EXPLAIN ANALYZE");
      expect(persistedBrief.inScope).toEqual(["B-Tree indexes"]);
      expect(chunks.join("")).toBe("What workload patterns cause the slowest queries?");
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("geminiAiAdapter exposes phase-scoped tools on scoping, invokes onTriggerDraftGeneration, and never replays raw tool parts", async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    const origFetch = globalThis.fetch;
    let callIndex = 0;

    const sseBody = (parts: Array<Record<string, unknown>>, finishReason: string) => {
      const encoder = new TextEncoder();
      return new ReadableStream({
        start(controller) {
          const payload = JSON.stringify({
            candidates: [{ content: { role: "model", parts }, finishReason }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          controller.close();
        },
      });
    };

    try {
      globalThis.fetch = (async (_input, init) => {
        capturedBodies.push(typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {});
        callIndex += 1;
        if (callIndex === 1) {
          return new Response(
            sseBody([
              {
                functionCall: {
                  name: "trigger_draft_generation",
                  args: { reason: "Learner confirmed readiness" },
                },
              },
            ], "STOP"),
            { status: 200, headers: { "content-type": "text/event-stream" } },
          );
        }
        return new Response(
          sseBody([{ text: "I could not start generation because you already have 2 active generations." }], "STOP"),
          { status: 200, headers: { "content-type": "text/event-stream" } },
        );
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      const triggerCalls: Array<{ reason?: string }> = [];
      const chunks: string[] = [];

      for await (const event of adapter.streamIntakeReply({
        phase: "scoping",
        topic: "PostgreSQL tuning",
        brief: {
          ...createSeededIntakeBrief({ experience: "Intermediate" }),
          goal: "Optimize slow queries",
          currentBaseline: "Writes SQL daily",
          inScope: ["EXPLAIN ANALYZE"],
          readyToGenerate: true,
        },
        messages: [
          { role: "assistant", content: "Ready whenever you are." },
          { role: "user", content: "Looks good, go ahead." },
        ],
        onTriggerDraftGeneration: async (args) => {
          triggerCalls.push(args ?? {});
          return {
            ok: false,
            code: "MAX_CONCURRENT_GENERATIONS",
            message: "You already have 2 Draft Paths generating.",
          };
        },
      })) {
        if (event.type === "chunk") {
          chunks.push(event.delta);
        }
      }

      expect(triggerCalls).toEqual([{ reason: "Learner confirmed readiness" }]);
      expect(chunks.join("")).toContain("2 active generations");

      const firstTools = JSON.stringify(capturedBodies[0]!.tools);
      expect(firstTools).toContain("update_intake_brief");
      expect(firstTools).toContain("trigger_draft_generation");
      expect(firstTools).not.toContain("request_draft_revision");

      // Only text messages + serialized IntakeBrief in systemInstruction on the initial request
      const firstRequestContents = JSON.stringify(capturedBodies[0]!.contents);
      expect(firstRequestContents).not.toContain("functionCall");
      expect(JSON.stringify(capturedBodies[0]!.systemInstruction)).toContain("Optimize slow queries");
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("fakeAiAdapter handles Stage 2 scoping convergence, scope pivots, non-auto turn 4, and chat-triggered generation + errors", async () => {
    const ai = createFakeAiAdapter();
    let brief = createSeededIntakeBrief();
    let triggerCount = 0;

    const runTurn = async (messages: Array<{ role: "user" | "assistant"; content: string }>, triggerError?: { code: string; message: string }) => {
      const chunks: string[] = [];
      const briefEvents: IntakeBrief[] = [];
      for await (const event of ai.streamIntakeReply({
        phase: "scoping",
        topic: "PostgreSQL internals",
        brief,
        messages,
        onUpdateBrief: async (patch) => {
          brief = mergeIntakeBrief(brief, patch);
          return brief;
        },
        onTriggerDraftGeneration: async () => {
          triggerCount += 1;
          if (triggerError) {
            return { ok: false, ...triggerError };
          }
          return { ok: true, generationStatus: "generating" };
        },
      })) {
        if (event.type === "brief") {
          briefEvents.push(event.brief);
        }
        else {
          chunks.push(event.delta);
        }
      }
      return { reply: chunks.join(""), briefEvents };
    };

    const messages: Array<{ role: "user" | "assistant"; content: string }> = [
      { role: "assistant", content: "What is your background with PostgreSQL internals?" },
    ];

    // Turn 1: baseline only -> readyToGenerate stays false
    messages.push({ role: "user", content: "I use Postgres daily at work, writing SQL." });
    const t1 = await runTurn(messages);
    messages.push({ role: "assistant", content: t1.reply });
    expect(brief.currentBaseline).toContain("Postgres daily");
    expect(brief.readyToGenerate).toBe(false);
    expect(triggerCount).toBe(0);

    // Turn 2: goal + inScope + outOfScope -> converges to readyToGenerate: true
    messages.push({ role: "user", content: "I want to diagnose slow queries and understand MVCC and vacuum, skip replication." });
    const t2 = await runTurn(messages);
    messages.push({ role: "assistant", content: t2.reply });
    expect(brief.goal).toContain("diagnose slow queries");
    expect(brief.inScope.length).toBeGreaterThan(0);
    expect(brief.outOfScope).toContain("replication");
    expect(brief.readyToGenerate).toBe(true);
    expect(t2.reply).toMatch(/recap/i);
    expect(triggerCount).toBe(0);

    // Turn 3 & Turn 4: pace + formats/constraints -> Turn 4 NEVER auto-triggers generation
    messages.push({ role: "user", content: "About 4 hours a week, evenings only." });
    const t3 = await runTurn(messages);
    messages.push({ role: "assistant", content: t3.reply });
    expect(brief.pace).toContain("4 hours");
    expect(brief.constraints.some(c => /evenings/i.test(c))).toBe(true);
    expect(triggerCount).toBe(0);

    messages.push({ role: "user", content: "Official docs and hands-on labs please." });
    const t4 = await runTurn(messages);
    messages.push({ role: "assistant", content: t4.reply });
    expect(brief.preferredFormats).toEqual(expect.arrayContaining(["docs", "labs"]));
    expect(triggerCount).toBe(0);

    // Turn 5: major scope pivot flips readyToGenerate back to false
    messages.push({ role: "user", content: "Actually, switch to Redis caching and eviction policies instead." });
    const t5 = await runTurn(messages);
    messages.push({ role: "assistant", content: t5.reply });
    expect(brief.readyToGenerate).toBe(false);
    expect(triggerCount).toBe(0);

    // Turn 6: explicit confirmation with limit error explains limit cleanly without throwing
    messages.push({ role: "user", content: "Looks good, go ahead." });
    const t6 = await runTurn(messages, {
      code: "AI_QUOTA_EXCEEDED",
      message: "Daily Draft Path quota reached (1/1).",
    });
    expect(triggerCount).toBe(1);
    expect(t6.reply).toContain("Daily Draft Path quota reached (1/1).");
  });

  it("geminiAiAdapter routes phase: review to buildIntakeReviewPrompt and exposes only request_draft_revision + update_intake_brief", async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    const origFetch = globalThis.fetch;
    let callIndex = 0;

    const sseBody = (parts: Array<Record<string, unknown>>, finishReason: string) => {
      const encoder = new TextEncoder();
      return new ReadableStream({
        start(controller) {
          const payload = JSON.stringify({
            candidates: [{ content: { role: "model", parts }, finishReason }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          controller.close();
        },
      });
    };

    try {
      globalThis.fetch = (async (_input, init) => {
        capturedBodies.push(typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {});
        callIndex += 1;
        if (callIndex === 1) {
          return new Response(
            sseBody([
              {
                functionCall: {
                  name: "update_intake_brief",
                  args: { constraints: ["No videos"] },
                },
              },
              {
                functionCall: {
                  name: "request_draft_revision",
                  args: { instruction: "Drop Chapter 1 and remove video Resources" },
                },
              },
            ], "STOP"),
            { status: 200, headers: { "content-type": "text/event-stream" } },
          );
        }
        return new Response(
          sseBody([{ text: "I could not start that revision because Daily Draft Path quota reached (1/1)." }], "STOP"),
          { status: 200, headers: { "content-type": "text/event-stream" } },
        );
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      let persistedBrief = createSeededIntakeBrief({ experience: "Intermediate" });
      const revisionCalls: Array<{ instruction: string }> = [];
      const chunks: string[] = [];
      const briefEvents: IntakeBrief[] = [];

      for await (const event of adapter.streamIntakeReply({
        phase: "review",
        topic: "PostgreSQL tuning",
        brief: persistedBrief,
        existingDraft: {
          title: "PostgreSQL Query Tuning",
          description: "Diagnose and tune queries.",
          chapters: [
            {
              key: "execution-plans",
              title: "Execution Plans",
              description: "Reading EXPLAIN ANALYZE.",
              prerequisiteKeys: [],
              steps: [
                {
                  title: "Inspect seq vs index scans",
                  studyBriefMarkdown: "Run EXPLAIN ANALYZE on a sample query.",
                  xp: 50,
                  completionMode: "quiz",
                  resources: [
                    {
                      title: "PG EXPLAIN docs",
                      url: "https://www.postgresql.org/docs/current/using-explain.html",
                      kind: "docs",
                      ogImageUrl: null,
                    },
                  ],
                },
              ],
            },
          ],
        },
        messages: [
          { role: "assistant", content: "Here is your Draft Path." },
          { role: "user", content: "Drop Chapter 1 and use no videos." },
        ],
        onUpdateBrief: async (patch) => {
          persistedBrief = mergeIntakeBrief(persistedBrief, patch);
          return persistedBrief;
        },
        onRequestDraftRevision: async (args) => {
          revisionCalls.push(args);
          return {
            ok: false,
            code: "AI_QUOTA_EXCEEDED",
            message: "Daily Draft Path quota reached (1/1).",
          };
        },
      })) {
        if (event.type === "brief") {
          briefEvents.push(event.brief);
        }
        else {
          chunks.push(event.delta);
        }
      }

      expect(capturedBodies.length).toBeGreaterThanOrEqual(2);
      const firstTools = JSON.stringify(capturedBodies[0]!.tools);
      expect(firstTools).toContain("update_intake_brief");
      expect(firstTools).toContain("request_draft_revision");
      expect(firstTools).not.toContain("trigger_draft_generation");

      const systemText = JSON.stringify(capturedBodies[0]!.systemInstruction);
      expect(systemText).toContain("existing_draft");
      expect(systemText).toContain("PostgreSQL Query Tuning");
      expect(systemText).toContain("Inspect seq vs index scans");

      expect(briefEvents).toHaveLength(1);
      expect(persistedBrief.constraints).toEqual(["No videos"]);
      expect(revisionCalls).toEqual([{ instruction: "Drop Chapter 1 and remove video Resources" }]);
      expect(chunks.join("")).toContain("Daily Draft Path quota reached (1/1).");
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("fakeAiAdapter distinguishes Stage 3 Q&A (zero tools, grounded in existingDraft) from explicit revisions", async () => {
    const ai = createFakeAiAdapter();
    let brief: IntakeBrief = {
      ...createSeededIntakeBrief({ experience: "Intermediate", focus: "Balanced" }),
      goal: "Master TLS 1.3",
      currentBaseline: "Knows HTTP basics",
      inScope: ["TLS handshakes", "Certificates"],
      readyToGenerate: true,
    };

    const existingDraft = {
      title: "TLS 1.3 Deep Dive",
      description: "Handshake mechanics and certificate verification.",
      chapters: [
        {
          key: "handshake-mechanics",
          title: "Handshake Mechanics",
          description: "Trace ClientHello, ServerHello, and key schedule.",
          prerequisiteKeys: [],
          steps: [
            {
              title: "Map the TLS 1.3 handshake",
              studyBriefMarkdown: "Read RFC 8446 section 2 and trace 1-RTT handshake messages.",
              xp: 50,
              completionMode: "quiz" as const,
              resources: [
                {
                  title: "RFC 8446 TLS 1.3",
                  url: "https://datatracker.ietf.org/doc/html/rfc8446",
                  kind: "docs",
                  ogImageUrl: null,
                },
              ],
            },
          ],
        },
        {
          key: "certificate-validation-lab",
          title: "Certificate Validation Lab",
          description: "Verify X.509 chains hands-on.",
          prerequisiteKeys: ["handshake-mechanics"],
          steps: [
            {
              title: "Verify an X.509 chain with OpenSSL",
              studyBriefMarkdown: "Inspect leaf, intermediate, and root certificates in a lab.",
              xp: 125,
              completionMode: "manual" as const,
              resources: [
                {
                  title: "OpenSSL Verify Guide",
                  url: "https://docs.openssl.org/master/man1/openssl-verify/",
                  kind: "lab",
                  ogImageUrl: null,
                },
              ],
            },
          ],
        },
      ],
    };

    let briefUpdates = 0;
    const revisionCalls: string[] = [];

    const runReviewTurn = async (
      userText: string,
      revisionError?: { code: string; message: string },
    ) => {
      const chunks: string[] = [];
      const emittedBriefs: IntakeBrief[] = [];
      for await (const event of ai.streamIntakeReply({
        phase: "review",
        topic: "TLS 1.3",
        brief,
        existingDraft,
        messages: [
          { role: "assistant", content: "Here is your TLS 1.3 Draft Path." },
          { role: "user", content: userText },
        ],
        onUpdateBrief: async (patch) => {
          briefUpdates += 1;
          brief = mergeIntakeBrief(brief, patch);
          return brief;
        },
        onRequestDraftRevision: async ({ instruction }) => {
          revisionCalls.push(instruction);
          if (revisionError) {
            return { ok: false, ...revisionError };
          }
          return { ok: true, generationStatus: "generating" };
        },
      })) {
        if (event.type === "brief") {
          emittedBriefs.push(event.brief);
        }
        else {
          chunks.push(event.delta);
        }
      }
      return { reply: chunks.join(""), emittedBriefs };
    };

    // Q&A 1: Why does Chapter 2 follow Chapter 1?
    const qa1 = await runReviewTurn("Why does Chapter 2 come after Chapter 1?");
    expect(qa1.reply).toContain("Handshake Mechanics");
    expect(qa1.reply).toContain("Certificate Validation Lab");

    // Q&A 2: Is Step 2 hands-on or a Quiz?
    const qa2 = await runReviewTurn("Is Step 2 hands-on or a Quiz?");
    expect(qa2.reply).toContain("Verify an X.509 chain with OpenSSL");
    expect(qa2.reply).toMatch(/manual|hands-on/i);

    // Q&A 3: What Resources are included?
    const qa3 = await runReviewTurn("What Resources are included in Chapter 1?");
    expect(qa3.reply).toContain("RFC 8446 TLS 1.3");

    // Q&A 4: Contains "skip" inside a "why" question -> still pure Q&A
    const qa4 = await runReviewTurn("Why did we skip TLS 1.2 renegotiation?");
    expect(qa4.reply.length).toBeGreaterThan(15);

    expect(briefUpdates).toBe(0);
    expect(revisionCalls).toEqual([]);

    // Explicit revision request -> updates brief (where relevant) + calls onRequestDraftRevision
    const rev1 = await runReviewTurn("Drop Chapter 1 and make it more hands-on, no videos");
    expect(revisionCalls).toEqual(["Drop Chapter 1 and make it more hands-on, no videos"]);
    expect(briefUpdates).toBe(1);
    expect(rev1.emittedBriefs).toHaveLength(1);
    expect(brief.focus).toBe("Hands-on");
    expect(brief.constraints.some(c => /no videos/i.test(c))).toBe(true);
    expect(rev1.reply).toContain("TLS 1.3 Deep Dive");

    // Explicit revision hitting limit error -> explains cleanly without throwing
    const revErr = await runReviewTurn("Add a capstone Step", {
      code: "MAX_CONCURRENT_GENERATIONS",
      message: "You already have 2 Draft Paths generating.",
    });
    expect(revisionCalls).toHaveLength(2);
    expect(revErr.reply).toContain("You already have 2 Draft Paths generating.");
  });

  it("geminiAiAdapter propagates tool-error stream parts as thrown errors from streamIntakeReply", async () => {
    const origFetch = globalThis.fetch;
    let callIndex = 0;

    const sseBody = (parts: Array<Record<string, unknown>>, finishReason: string) => {
      const encoder = new TextEncoder();
      return new ReadableStream({
        start(controller) {
          const payload = JSON.stringify({
            candidates: [{ content: { role: "model", parts }, finishReason }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          controller.close();
        },
      });
    };

    try {
      globalThis.fetch = (async () => {
        callIndex += 1;
        if (callIndex === 1) {
          return new Response(
            sseBody([
              {
                functionCall: {
                  name: "update_intake_brief",
                  args: { goal: "Learn Rust" },
                },
              },
            ], "STOP"),
            { status: 200, headers: { "content-type": "text/event-stream" } },
          );
        }
        return new Response(
          sseBody([{ text: "Fallback text that must never be reached." }], "STOP"),
          { status: 200, headers: { "content-type": "text/event-stream" } },
        );
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      const consume = async () => {
        for await (const _ of adapter.streamIntakeReply({
          phase: "scoping",
          topic: "Rust",
          messages: [{ role: "user", content: "I want to build CLI tools." }],
          onUpdateBrief: async () => {
            throw new ConflictError("Intake is already discarded and cannot be modified", {
              code: "INTAKE_NOT_ACTIVE",
            });
          },
        })) {
          // noop
        }
      };

      await expect(consume()).rejects.toMatchObject({
        constructor: ConflictError,
        code: "INTAKE_NOT_ACTIVE",
      });
      expect(callIndex).toBe(1);
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("fakeAiAdapter streams Study Guides, grounds Tutor replies with MCQ refusal, and threads Study Guide context into Quiz without altering answer indices", async () => {
    const ai = createFakeAiAdapter();

    let quizGuide = "";
    for await (const chunk of ai.streamStudyGuide({
      pathTitle: "Distributed Systems",
      pathDescription: "Consensus and replication",
      intakeBrief: null,
      chapterTitle: "Raft",
      chapterDescription: "Leader election",
      stepTitle: "Randomized Election Timeouts",
      completionMode: "quiz",
      studyBriefMarkdown: "Prevent split votes using bounded random timers.",
      resources: [],
    })) {
      quizGuide += chunk;
    }
    expect(quizGuide).toContain("## How to approach this Step");
    expect(quizGuide).toContain("## Quick Self-Check");
    expect(quizGuide).toContain("Ready to test yourself? Take the Quiz.");

    let manualGuide = "";
    for await (const chunk of ai.streamStudyGuide({
      pathTitle: "Distributed Systems",
      pathDescription: "",
      intakeBrief: null,
      chapterTitle: "Raft",
      chapterDescription: "",
      stepTitle: "Run local Raft simulator",
      completionMode: "manual",
      studyBriefMarkdown: "Simulate two competing candidates.",
      resources: [],
    })) {
      manualGuide += chunk;
    }
    expect(manualGuide).toContain("## Deliverable & Approach");
    expect(manualGuide).toContain("## Verification Checklist");
    expect(manualGuide).toContain("Finished the deliverable? Mark this Step complete.");

    let tutorNormal = "";
    for await (const chunk of ai.streamStepTutorReply({
      pathTitle: "Distributed Systems",
      pathDescription: "",
      intakeBrief: null,
      chapterTitle: "Raft",
      chapterDescription: "",
      completedChapterStepTitles: [],
      stepTitle: "Randomized Election Timeouts",
      completionMode: "quiz",
      studyBriefMarkdown: "Prevent split votes using bounded random timers.",
      studyGuideMarkdown: quizGuide,
      resources: [],
      noteMarkdown: "Timeouts range 150ms-300ms.",
      quizStatus: { attemptCount: 0, passed: false, bestScorePercent: null },
      messages: [{ role: "user", content: "Why randomize instead of sequential IDs?" }],
    })) {
      tutorNormal += chunk;
    }
    expect(tutorNormal).toContain("Study Guide");
    expect(tutorNormal).toContain("Timeouts range 150ms-300ms.");

    let tutorMcqRefusal = "";
    for await (const chunk of ai.streamStepTutorReply({
      pathTitle: "Distributed Systems",
      pathDescription: "",
      intakeBrief: null,
      chapterTitle: "Raft",
      chapterDescription: "",
      completedChapterStepTitles: [],
      stepTitle: "Randomized Election Timeouts",
      completionMode: "quiz",
      studyBriefMarkdown: "Prevent split votes.",
      studyGuideMarkdown: quizGuide,
      resources: [],
      noteMarkdown: null,
      quizStatus: { attemptCount: 1, passed: false, bestScorePercent: 60 },
      messages: [{ role: "user", content: "A) Fixed timers B) Random timers - which option should I pick?" }],
    })) {
      tutorMcqRefusal += chunk;
    }
    expect(tutorMcqRefusal).toMatch(/can't pick or confirm an A\/B\/C\/D/i);

    const quizWithGuide = await ai.generateQuiz({
      pathTitle: "Distributed Systems",
      chapterTitle: "Raft",
      stepTitle: "Randomized Election Timeouts",
      studyBriefMarkdown: "Prevent split votes.",
      studyGuideMarkdown: quizGuide,
      version: 1,
    });
    expect(quizWithGuide).toHaveLength(6);
    expect(quizWithGuide[0]?.prompt).toContain("[Study Guide:");
    expect(quizWithGuide.map(q => q.correctIndices)).toEqual([[0], [0, 2], [1], [1, 3], [0], [1, 2]]);
  });

  it("geminiAiAdapter routes streamStudyGuide (strongModel) and streamStepTutorReply (strongModel) with zero tools, forwards stepXp/24k context, and simplifies Quiz Output.object schema", async () => {
    const origFetch = globalThis.fetch;
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];

    const sseText = (text: string) => {
      const encoder = new TextEncoder();
      return new ReadableStream({
        start(controller) {
          const payload = JSON.stringify({
            candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          controller.close();
        },
      });
    };

    try {
      let index = 0;
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        index += 1;
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
        calls.push({ url, body });

        if (index === 1) {
          return new Response(sseText("## How to approach this Step\n\nStudy Guide body."), {
            status: 200,
            headers: { "content-type": "text/event-stream" },
          });
        }
        if (index === 2) {
          return new Response(sseText("Tutor explanation chunk."), {
            status: 200,
            headers: { "content-type": "text/event-stream" },
          });
        }

        const quizPayload = {
          questions: Array.from({ length: 6 }, (_, qIdx) => ({
            prompt: `Question ${qIdx + 1}?`,
            selectionMode: qIdx % 2 === 0 ? "single" : "multi",
            options: ["Opt A", "Opt B", "Opt C", "Opt D"],
            correctIndices: qIdx % 2 === 0 ? [0] : [0, 2],
            explanation: "Explains why the invariant holds.",
          })),
        };
        return new Response(JSON.stringify({
          candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(quizPayload) }] }, finishReason: "STOP" }],
          usageMetadata: { promptTokenCount: 15, candidatesTokenCount: 30, totalTokenCount: 45 },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      const brief = {
        ...createSeededIntakeBrief({ experience: "Intermediate", focus: "Hands-on" }),
        horizon: "6 weeks",
        depth: "Production-ready mastery",
      };

      let guideOut = "";
      for await (const chunk of adapter.streamStudyGuide({
        pathTitle: "SQL",
        pathDescription: "",
        intakeBrief: brief,
        chapterTitle: "Joins",
        chapterDescription: "",
        stepTitle: "Hash Join",
        stepXp: 150,
        completionMode: "quiz",
        studyBriefMarkdown: "Build phase and probe phase.",
        resources: [],
      })) {
        guideOut += chunk;
      }
      expect(guideOut).toContain("Study Guide body");
      expect(calls[0]!.url).toContain("gemini-4-hydrogen");
      expect(calls[0]!.body.tools).toBeUndefined();
      expect(JSON.stringify(calls[0]!.body.contents)).toContain("150 XP");
      expect(JSON.stringify(calls[0]!.body.contents)).toContain("Production-ready mastery");

      const largeStudyGuide = `${guideOut}\n\n${"Hash join invariant detail. ".repeat(650)}GUIDE_TAIL_MARKER`;
      expect(largeStudyGuide.length).toBeGreaterThan(10_000);
      expect(largeStudyGuide.length).toBeLessThan(24_000);

      let tutorOut = "";
      for await (const chunk of adapter.streamStepTutorReply({
        pathTitle: "SQL",
        pathDescription: "",
        intakeBrief: brief,
        chapterTitle: "Joins",
        chapterDescription: "",
        completedChapterStepTitles: [],
        stepTitle: "Hash Join",
        completionMode: "quiz",
        studyBriefMarkdown: "Build phase and probe phase.",
        studyGuideMarkdown: largeStudyGuide,
        resources: [],
        noteMarkdown: null,
        quizStatus: { attemptCount: 0, passed: false, bestScorePercent: null },
        messages: [{ role: "user", content: "Which side builds the hash table?" }],
      })) {
        tutorOut += chunk;
      }
      expect(tutorOut).toBe("Tutor explanation chunk.");
      expect(calls[1]!.url).toContain("gemini-4-hydrogen");
      expect(calls[1]!.body.tools).toBeUndefined();
      expect(JSON.stringify(calls[1]!.body.systemInstruction)).toContain("GUIDE_TAIL_MARKER");
      expect(JSON.stringify(calls[1]!.body.systemInstruction)).toContain("Production-ready mastery");

      const quiz = await adapter.generateQuiz({
        pathTitle: "SQL",
        chapterTitle: "Joins",
        stepTitle: "Hash Join",
        studyBriefMarkdown: "Build phase and probe phase.",
        studyGuideMarkdown: guideOut,
        version: 1,
      });
      expect(quiz).toHaveLength(6);
      expect(calls[2]!.url).toContain("gemini-4-hydrogen");
      expect(calls[2]!.body.tools).toBeUndefined();
      const quizSchemaStr = JSON.stringify((calls[2]!.body.generationConfig as Record<string, unknown>).responseJsonSchema);
      expect(quizSchemaStr).not.toContain("minItems");
      expect(quizSchemaStr).not.toContain("maxItems");
      expect(JSON.stringify(calls[2]!.body.contents)).toContain("Study Guide body");
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("fakeAiAdapter emits branching DAGs for branching topics/preferences, keeps Distributed Consensus linear, and preserves keys across revisions", async () => {
    const ai = createFakeAiAdapter();

    // Naturally sequential topic stays linear when structurePreference is unset
    const consensusDraft = await ai.generateDraftPath({
      topic: "Distributed Consensus",
      brief: createSeededIntakeBrief(),
      messages: [],
    });
    expect(hasBranchingTopology(consensusDraft.chapters)).toBe(false);
    expect(validateDraftPathTopology(consensusDraft.chapters).ok).toBe(true);

    // Branching topic emits valid diamond DAG automatically
    const appsecDraft = await ai.generateDraftPath({
      topic: "Application Security",
      brief: createSeededIntakeBrief(),
      messages: [],
    });
    expect(hasBranchingTopology(appsecDraft.chapters)).toBe(true);
    expect(validateDraftPathTopology(appsecDraft.chapters).ok).toBe(true);

    // Explicit structurePreference overrides default
    const forcedLinear = await ai.generateDraftPath({
      topic: "Application Security",
      brief: { ...createSeededIntakeBrief(), structurePreference: "linear" },
      messages: [],
    });
    expect(hasBranchingTopology(forcedLinear.chapters)).toBe(false);

    const forcedBranching = await ai.generateDraftPath({
      topic: "Distributed Consensus",
      brief: { ...createSeededIntakeBrief(), structurePreference: "branching" },
      messages: [],
    });
    expect(hasBranchingTopology(forcedBranching.chapters)).toBe(true);

    // Incremental revision preserves existing keys and adds parallel branch cleanly
    const parsedInitial = DraftPathSchema.parse(appsecDraft);
    const expanded = await ai.generateDraftPath({
      topic: "Application Security",
      brief: { ...createSeededIntakeBrief(), structurePreference: "branching" },
      messages: [{ role: "user", content: "Add a parallel Branch covering Container Security" }],
      existingDraft: parsedInitial,
      instruction: "Add a parallel Branch covering Container Security",
    });
    expect(validateDraftPathTopology(expanded.chapters).ok).toBe(true);
    const initialKeys = parsedInitial.chapters.map(c => c.key);
    expect(expanded.chapters.slice(0, initialKeys.length).map(c => c.key)).toEqual(initialKeys);
    expect(expanded.chapters[expanded.chapters.length - 1]!.title).toBe("Container Security");
  });

  it("parseStoredDraftPath deserializes pre-Spec-3 drafts cleanly as linear while keeping explicit empty prerequisites as roots", () => {
    const legacyDraft = {
      title: "Legacy Path",
      description: "Pre-Spec-3 draft without key or prerequisiteKeys",
      chapters: [
        {
          title: "First Stage",
          description: "",
          steps: [
            {
              title: "Step 1",
              studyBriefMarkdown: "Read core basics thoroughly.",
              xp: 50,
              completionMode: "quiz",
              resources: [],
            },
          ],
        },
        {
          title: "Second Stage",
          description: "",
          steps: [
            {
              title: "Step 2",
              studyBriefMarkdown: "Practice applying core concepts.",
              xp: 50,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    };

    const parsedLegacy = parseStoredDraftPath(legacyDraft);
    expect(parsedLegacy).not.toBeNull();
    expect(parsedLegacy?.chapters.map(c => ({ key: c.key, prereqs: c.prerequisiteKeys }))).toEqual([
      { key: "first-stage", prereqs: [] },
      { key: "second-stage", prereqs: ["first-stage"] },
    ]);

    // Explicit prerequisiteKeys: [] stays root even in a multi-chapter DraftPath
    const multiRootDraft = {
      title: "Multi Root",
      description: "Explicit parallel roots",
      chapters: [
        {
          key: "track-a",
          title: "Track A",
          description: "",
          prerequisiteKeys: [],
          steps: legacyDraft.chapters[0]!.steps,
        },
        {
          key: "track-b",
          title: "Track B",
          description: "",
          prerequisiteKeys: [],
          steps: legacyDraft.chapters[1]!.steps,
        },
      ],
    };

    const parsedMultiRoot = parseStoredDraftPath(multiRootDraft);
    expect(parsedMultiRoot).not.toBeNull();
    expect(parsedMultiRoot?.chapters.map(c => c.prerequisiteKeys)).toEqual([[], []]);
  });

  it("intakeBriefSchema and mergeIntakeBrief support horizon, depth, 25-item scope lists, and legacy briefJson backfill", () => {
    // Legacy brief JSON omitting horizon and depth parses cleanly with null defaults
    const legacy = IntakeBriefSchema.parse({
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
      goal: "Master AppSec",
      currentBaseline: "Writes Express APIs",
      inScope: ["XSS", "SQLi"],
      outOfScope: ["Binary exploitation"],
      constraints: [],
      preferredFormats: [],
      structurePreference: null,
      readyToGenerate: false,
    });
    expect(legacy.horizon).toBeNull();
    expect(legacy.depth).toBeNull();

    // 25 items allowed in inScope / outOfScope; 26 rejected by schema, capped at 25 in mergeIntakeBrief
    const twentyFiveScope = Array.from({ length: 25 }, (_, i) => `Subdomain ${i + 1}`);
    const twentySixScope = Array.from({ length: 26 }, (_, i) => `Subdomain ${i + 1}`);
    const thirteenConstraints = Array.from({ length: 13 }, (_, i) => `Constraint ${i + 1}`);

    expect(IntakeBriefPatchSchema.safeParse({
      horizon: " 8 weeks ",
      depth: " Production-ready ",
      inScope: twentyFiveScope,
      outOfScope: twentyFiveScope,
    }).success).toBe(true);
    expect(IntakeBriefPatchSchema.safeParse({ inScope: twentySixScope }).success).toBe(false);
    expect(IntakeBriefPatchSchema.safeParse({ outOfScope: twentySixScope }).success).toBe(false);
    expect(IntakeBriefPatchSchema.safeParse({ constraints: thirteenConstraints }).success).toBe(false);

    const merged = mergeIntakeBrief(legacy, {
      horizon: " 8 weeks ",
      depth: " Production-ready ",
      inScope: [...twentySixScope, "Subdomain 1"],
      outOfScope: twentySixScope,
      constraints: thirteenConstraints,
      preferredFormats: thirteenConstraints,
    });
    expect(merged.horizon).toBe("8 weeks");
    expect(merged.depth).toBe("Production-ready");
    expect(merged.inScope).toHaveLength(25);
    expect(merged.outOfScope).toHaveLength(25);
    expect(merged.constraints).toHaveLength(12);
    expect(merged.preferredFormats).toHaveLength(12);

    const cleared = mergeIntakeBrief(merged, { horizon: null, depth: "  " });
    expect(cleared.horizon).toBeNull();
    expect(cleared.depth).toBeNull();
  });

  it("fakeAiAdapter emits horizon and depth updates in brief patches during scoping without misclassifying past experience", async () => {
    const ai = createFakeAiAdapter();
    let brief = createSeededIntakeBrief();
    const briefPatches: Array<{ horizon?: string | null; depth?: string | null }> = [];

    const runTurn = async (messages: Array<{ role: "user" | "assistant"; content: string }>) => {
      const chunks: string[] = [];
      for await (const event of ai.streamIntakeReply({
        phase: "scoping",
        topic: "Application Security",
        brief,
        messages,
        onUpdateBrief: async (patch) => {
          briefPatches.push(patch);
          brief = mergeIntakeBrief(brief, patch);
          return brief;
        },
      })) {
        if (event.type === "chunk") {
          chunks.push(event.delta);
        }
      }
      return chunks.join("");
    };

    // Past experience duration ("3 years of TypeScript experience") must NOT set horizon
    await runTurn([
      { role: "assistant", content: "What is your current background with Application Security?" },
      { role: "user", content: "I have 3 years of TypeScript experience and build Express APIs." },
    ]);
    expect(brief.currentBaseline).toContain("3 years of TypeScript");
    expect(brief.horizon).toBeNull();
    expect(brief.depth).toBeNull();

    // Target horizon and depth update brief cleanly
    const reply2 = await runTurn([
      { role: "assistant", content: "What subtopics and timeline are you targeting?" },
      {
        role: "user",
        content: "I want to master threat modeling, OWASP Top 10, and SSRF defense over 8 weeks to production-ready mastery.",
      },
    ]);
    expect(brief.horizon).toBe("8 weeks");
    expect(brief.depth).toBe("production-ready mastery");
    expect(briefPatches.some(p => p.horizon === "8 weeks" && p.depth === "production-ready mastery")).toBe(true);
    expect(reply2).toContain("8 weeks");
    expect(reply2).toContain("production-ready mastery");
  });

  it("draftPathSchema, RawDraftPathSchema, and DraftPathBlueprintSchema enforce expanded 20-chapter, 30-step, and 20-prerequisite bounds", () => {
    expect(DRAFT_CHAPTER_BLUEPRINT_ACTIONS).toEqual(["unchanged", "revised", "added"]);

    const makeStep = (i: number) => ({
      title: `Step ${i + 1}`,
      studyBriefMarkdown: "Study the core mechanics and verify edge cases.",
      xp: 50,
      completionMode: "manual" as const,
      resources: [],
    });

    const twentyChapters = Array.from({ length: 20 }, (_, i) => ({
      key: `chapter-${i + 1}`,
      title: `Chapter ${i + 1}`,
      description: `Covers domain ${i + 1}`,
      prerequisiteKeys: i === 0 ? [] : Array.from({ length: Math.min(i, 20) }, (__, p) => `chapter-${p + 1}`),
      steps: i === 0 ? Array.from({ length: 30 }, (__, s) => makeStep(s)) : [makeStep(0)],
    }));

    expect(DraftPathSchema.safeParse({
      title: "Comprehensive Mastery",
      description: "20 chapters with up to 30 steps and 19 prerequisite keys.",
      chapters: twentyChapters,
    }).success).toBe(true);

    expect(RawDraftPathSchema.safeParse({
      title: "Comprehensive Mastery",
      description: "20 chapters with up to 30 steps.",
      chapters: twentyChapters,
    }).success).toBe(true);

    expect(RawDraftChapterSchema.safeParse(twentyChapters[0]).success).toBe(true);

    // Exceeding bounds (21 chapters, 31 steps, 21 prerequisiteKeys) must fail
    expect(DraftPathSchema.safeParse({
      title: "Too many chapters",
      description: "21 chapters",
      chapters: [
        ...twentyChapters,
        { key: "chapter-21", title: "Chapter 21", description: "", prerequisiteKeys: [], steps: [makeStep(0)] },
      ],
    }).success).toBe(false);

    expect(RawDraftChapterSchema.safeParse({
      ...twentyChapters[0]!,
      steps: Array.from({ length: 31 }, (__, s) => makeStep(s)),
    }).success).toBe(false);

    expect(DraftChapterBlueprintSchema.safeParse({
      key: "http-foundations",
      title: "HTTP Foundations",
      description: "Headers and caching",
      prerequisiteKeys: Array.from({ length: 20 }, (_, i) => `prereq-${i + 1}`),
      targetStepCount: 6,
      subtopics: ["Cache-Control", "ETag"],
      action: "revised",
    }).success).toBe(true);

    expect(DraftPathBlueprintSchema.safeParse({
      title: "AppSec Mastery",
      description: "Comprehensive blueprint",
      chapters: [
        {
          key: "http-foundations",
          title: "HTTP Foundations",
          description: "Headers and caching",
          prerequisiteKeys: [],
          targetStepCount: 30,
          subtopics: ["HTTP/2", "TLS"],
          action: "unchanged",
        },
      ],
    }).success).toBe(true);

    expect(DraftChapterBlueprintSchema.safeParse({
      key: "too-many-steps",
      title: "Too Many Steps",
      description: "",
      prerequisiteKeys: [],
      targetStepCount: 31,
      subtopics: [],
    }).success).toBe(false);
  });

  it("geminiAiAdapter multi-pass operations route blueprint and chapter synthesis to strongModel+Output.object and chapter search to fastModel+googleSearch", async () => {
    const validBlueprint = {
      title: "AppSec Mastery",
      description: "Comprehensive security engineering Path.",
      chapters: [
        {
          key: "http-foundations",
          title: "HTTP Foundations",
          description: "Requests, headers, cookies, and TLS.",
          prerequisiteKeys: [],
          targetStepCount: 4,
          subtopics: ["Cookies & SameSite", "TLS 1.3"],
          action: null,
        },
      ],
    };

    const validChapter = {
      key: "http-foundations",
      title: "HTTP Foundations",
      description: "Requests, headers, cookies, and TLS.",
      prerequisiteKeys: [],
      steps: [
        {
          title: "Inspect SameSite cookie attributes",
          studyBriefMarkdown: "Trace SameSite=Lax vs Strict behavior across cross-site requests.",
          xp: 50,
          completionMode: "quiz",
          resources: [
            {
              title: "MDN Set-Cookie",
              url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie",
              kind: "docs",
            },
          ],
        },
      ],
    };

    const capturedCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const origFetch = globalThis.fetch;

    try {
      let callCount = 0;
      globalThis.fetch = (async (input, init) => {
        callCount += 1;
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {};
        capturedCalls.push({ url, body });

        if (callCount === 1) {
          return new Response(JSON.stringify({
            candidates: [{
              content: { role: "model", parts: [{ text: JSON.stringify(validBlueprint) }] },
              finishReason: "STOP",
            }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 30, totalTokenCount: 40 },
          }), { status: 200, headers: { "content-type": "application/json" } });
        }

        if (url.includes("gemini-3.5-flash-lite")) {
          return new Response(JSON.stringify({
            candidates: [{
              content: {
                role: "model",
                parts: [{ text: "Chapter dossier:\n- MDN Set-Cookie: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie" }],
              },
              finishReason: "STOP",
              groundingMetadata: {
                groundingChunks: [
                  { web: { uri: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie", title: "MDN Set-Cookie" } },
                ],
              },
            }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 },
          }), { status: 200, headers: { "content-type": "application/json" } });
        }

        if (callCount === 4) {
          // Malformed chapter output triggers 503 AI_INVALID_OUTPUT
          return new Response(JSON.stringify({
            candidates: [{
              content: { role: "model", parts: [{ text: "{\"key\":\"Invalid Key!\",\"steps\":[]}" }] },
              finishReason: "STOP",
            }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
          }), { status: 200, headers: { "content-type": "application/json" } });
        }

        return new Response(JSON.stringify({
          candidates: [{
            content: { role: "model", parts: [{ text: JSON.stringify(validChapter) }] },
            finishReason: "STOP",
          }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 30, totalTokenCount: 40 },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }) as typeof fetch;

      const adapter = createGeminiAiAdapter({
        apiKey: "fake-key",
        fastModel: "gemini-3.5-flash-lite",
        strongModel: "gemini-4-hydrogen",
      });

      const blueprint = await adapter.planDraftPathBlueprint({
        topic: "Application Security",
        brief: createSeededIntakeBrief({ experience: "Intermediate" }),
        messages: [{ role: "user", content: "Teach me AppSec" }],
      });
      expect(blueprint.title).toBe("AppSec Mastery");
      expect(blueprint.chapters[0]?.action).toBeUndefined();
      expect(capturedCalls[0]!.url).toContain("gemini-4-hydrogen");
      const bpSchemaStr = JSON.stringify((capturedCalls[0]!.body.generationConfig as Record<string, unknown>).responseJsonSchema);
      expect(bpSchemaStr).not.toContain("minItems");
      expect(bpSchemaStr).not.toContain("maxItems");

      const dossier = await adapter.retrieveChapterResources({
        topic: "Application Security",
        brief: createSeededIntakeBrief(),
        blueprint,
        chapter: blueprint.chapters[0]!,
      });
      expect(dossier.sources).toEqual([
        { title: "MDN Set-Cookie", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie" },
      ]);
      expect(capturedCalls[1]!.url).toContain("gemini-3.5-flash-lite");
      expect(JSON.stringify(capturedCalls[1]!.body.tools)).toContain("googleSearch");

      const chapter = await adapter.generateDraftChapter({
        topic: "Application Security",
        brief: createSeededIntakeBrief(),
        messages: [],
        blueprint,
        chapter: blueprint.chapters[0]!,
        resourceDossier: dossier,
      });
      expect(chapter.key).toBe("http-foundations");
      expect(chapter.steps).toHaveLength(1);
      expect(capturedCalls[2]!.url).toContain("gemini-4-hydrogen");
      expect(capturedCalls[2]!.body.tools).toBeUndefined();

      await expect(adapter.generateDraftChapter({
        topic: "Application Security",
        brief: createSeededIntakeBrief(),
        messages: [],
        blueprint,
        chapter: blueprint.chapters[0]!,
        resourceDossier: dossier,
      })).rejects.toMatchObject({
        status: 503,
        code: "AI_INVALID_OUTPUT",
      });
    }
    finally {
      globalThis.fetch = origFetch;
    }
  });

  it("fakeAiAdapter multi-pass methods scale across Focused/Sprint, Milestone/Stage, and Comprehensive/Mastery tiers and preserve keys on revision", async () => {
    const ai = createFakeAiAdapter();

    // 1. Focused/Sprint tier (3-5 chapters x 3-5 steps)
    const sprintBp = await ai.planDraftPathBlueprint({
      topic: "HTTP Caching",
      brief: {
        ...createSeededIntakeBrief({ experience: "Intermediate" }),
        horizon: "2 weeks",
        depth: "Foundational overview",
      },
      messages: [],
    });
    expect(sprintBp.chapters.length).toBeGreaterThanOrEqual(3);
    expect(sprintBp.chapters.length).toBeLessThanOrEqual(5);
    const sprintTopo = validateDraftPathTopology(sprintBp.chapters);
    expect(sprintTopo.ok).toBe(true);
    if (sprintTopo.ok) {
      expect(validateDraftPathReadability(sprintTopo).ok).toBe(true);
    }

    // 2. Milestone/Stage tier (6-10 chapters x 4-8 steps)
    const milestoneBp = await ai.planDraftPathBlueprint({
      topic: "Japanese N4 to N3",
      brief: {
        ...createSeededIntakeBrief({ experience: "Intermediate" }),
        horizon: "3 months",
        depth: "Working fluency",
      },
      messages: [],
    });
    expect(milestoneBp.chapters.length).toBeGreaterThanOrEqual(6);
    expect(milestoneBp.chapters.length).toBeLessThanOrEqual(10);
    const milestoneTopo = validateDraftPathTopology(milestoneBp.chapters);
    expect(milestoneTopo.ok).toBe(true);
    if (milestoneTopo.ok) {
      expect(validateDraftPathReadability(milestoneTopo).ok).toBe(true);
    }

    // 3. Comprehensive/Mastery tier (10-18 chapters x 5-10 steps)
    const masteryBp = await ai.planDraftPathBlueprint({
      topic: "Application Security",
      brief: {
        ...createSeededIntakeBrief({ experience: "Intermediate", structurePreference: "branching" }),
        horizon: "12 months",
        depth: "Production-ready mastery",
        inScope: ["Threat Modeling", "Auth", "SSRF", "Container Security", "CI/CD Security"],
      },
      messages: [],
    });
    expect(masteryBp.chapters.length).toBeGreaterThanOrEqual(10);
    expect(masteryBp.chapters.length).toBeLessThanOrEqual(18);
    expect(hasBranchingTopology(masteryBp.chapters)).toBe(true);
    const masteryTopo = validateDraftPathTopology(masteryBp.chapters);
    expect(masteryTopo.ok).toBe(true);
    if (masteryTopo.ok) {
      expect(validateDraftPathReadability(masteryTopo).ok).toBe(true);
    }

    // Expand one chapter from the blueprint
    const targetCh = masteryBp.chapters[0]!;
    const dossier = await ai.retrieveChapterResources({
      topic: "Application Security",
      brief: null,
      blueprint: masteryBp,
      chapter: targetCh,
    });
    expect(dossier.sources.length).toBeGreaterThanOrEqual(1);
    const expandedCh = await ai.generateDraftChapter({
      topic: "Application Security",
      brief: null,
      messages: [],
      blueprint: masteryBp,
      chapter: targetCh,
      resourceDossier: dossier,
    });
    expect(expandedCh.key).toBe(targetCh.key);
    expect(expandedCh.steps.length).toBe(targetCh.targetStepCount);

    // Stage 3 revision marks unaffected chapters "unchanged" and preserves keys
    const existingDraft = DraftPathSchema.parse({
      title: sprintBp.title,
      description: sprintBp.description,
      chapters: await Promise.all(sprintBp.chapters.map(ch =>
        ai.generateDraftChapter({
          topic: "HTTP Caching",
          brief: null,
          messages: [],
          blueprint: sprintBp,
          chapter: ch,
        }),
      )),
    });
    const revisedBp = await ai.planDraftPathBlueprint({
      topic: "HTTP Caching",
      brief: null,
      messages: [{ role: "user", content: "Add a hands-on project to Chapter 2" }],
      existingDraft,
      instruction: "Add a hands-on project to Chapter 2",
    });
    expect(revisedBp.chapters.map(c => c.key)).toEqual(existingDraft.chapters.map(c => c.key));
    expect(revisedBp.chapters[0]?.action).toBe("unchanged");
    expect(revisedBp.chapters[1]?.action).toBe("revised");
  });
});
