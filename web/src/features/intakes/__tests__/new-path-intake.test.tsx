import { render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { streamIntakeMessage } from "@/features/intakes/api/intakes";
import { DraftPathPreview } from "@/features/intakes/ui/draft-path-preview";
import { honoErrorResponse, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = {
  id: "u-intake-1",
  name: "Alice Learner",
  email: "alice@example.com",
  timezone: "UTC",
};

const sampleDraftPath = {
  title: "Rust Async Internals",
  description: "Understand futures, executors, pinning, and Tokio runtime architecture.",
  chapters: [
    {
      title: "Futures & Polling",
      description: "Build a mental model for state-machine futures and wakers.",
      steps: [
        {
          title: "The Future trait and Poll",
          studyBriefMarkdown:
            "Trace how async blocks compile into state machines and how Waker notifies the executor when I/O is ready.",
          xp: 50,
          completionMode: "quiz" as const,
          resources: [
            {
              title: "Asynchronous Programming in Rust",
              url: "https://rust-lang.github.io/async-book/",
              kind: "docs",
            },
          ],
        },
        {
          title: "Build a minimal single-threaded executor",
          studyBriefMarkdown:
            "Implement a tiny task queue and waker from scratch to observe polling directly.",
          xp: 125,
          completionMode: "manual" as const,
          resources: [
            {
              title: "Tokio Mini-Redis tutorial",
              url: "https://tokio.rs/tokio/tutorial",
              kind: "lab",
            },
          ],
        },
      ],
    },
  ],
};

function registerAllOrigins(
  method: "get" | "post",
  path: string,
  handler: Parameters<typeof http.get>[1],
) {
  const fn = method === "get" ? http.get : http.post;
  server.use(
    fn(`http://localhost:9999${path}`, handler),
    fn(`http://localhost:3000${path}`, handler),
    fn(`http://localhost:3001${path}`, handler),
    fn(path, handler),
  );
}

describe("New Path Intake flow", () => {
  it("starts an Intake, streams chat replies, generates a Draft Path preview, and starts the Path", async () => {
    const intakeId = "intake-rust-1";
    const createdPathId = "path-rust-1";
    let pathsFetchCount = 0;
    let pathCreated = false;

    const initialIntake = {
      id: intakeId,
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: null,
      messages: [
        {
          id: "msg-0",
          role: "assistant" as const,
          content:
            "Let's design your Rust async internals Path. What is your current background with Rust?",
          orderIndex: 0,
          createdAt: "2026-12-03T19:00:00.000Z",
        },
      ],
      createdAt: "2026-12-03T19:00:00.000Z",
      updatedAt: "2026-12-03T19:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => {
      return HttpResponse.json({ intakes: [] });
    });

    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      return HttpResponse.json(initialIntake);
    });

    registerAllOrigins("post", "/api/v1/intakes", async () => {
      return HttpResponse.json(initialIntake, { status: 201 });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      const encoder = new TextEncoder();
      const updatedIntake = {
        ...initialIntake,
        messages: [
          ...initialIntake.messages,
          {
            id: "msg-1",
            role: "user" as const,
            content: "I know sync Rust well and have 5 hours per week.",
            orderIndex: 1,
            createdAt: "2026-12-03T19:01:00.000Z",
          },
          {
            id: "msg-2",
            role: "assistant" as const,
            content: "Great—what concrete async system do you want to build?",
            orderIndex: 2,
            createdAt: "2026-12-03T19:01:02.000Z",
          },
        ],
      };

      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode('event: chunk\ndata: {"delta":"Great—what concrete "}\n\n'),
          );
          controller.enqueue(
            encoder.encode(
              'event: chunk\ndata: {"delta":"async system do you want to build?"}\n\n',
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: updatedIntake.messages[2], intake: updatedIntake })}\n\n`,
            ),
          );
          controller.close();
        },
      });

      return new HttpResponse(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () => {
      return HttpResponse.json({
        intake: {
          ...initialIntake,
          draftPath: sampleDraftPath,
        },
        draftPath: sampleDraftPath,
        verificationSummary: { checked: 2, kept: 2, dropped: 0 },
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/start`, async () => {
      pathCreated = true;
      return HttpResponse.json(
        {
          pathId: createdPathId,
          intakeId,
          title: sampleDraftPath.title,
          description: sampleDraftPath.description,
        },
        { status: 201 },
      );
    });

    registerAllOrigins("get", "/api/v1/paths", async () => {
      pathsFetchCount += 1;
      const basePaths = pathCreated
        ? [
            {
              id: createdPathId,
              intakeId,
              title: sampleDraftPath.title,
              description: sampleDraftPath.description,
              status: "active",
              createdAt: "2026-12-03T19:05:00.000Z",
              updatedAt: "2026-12-03T19:05:00.000Z",
              done: 0,
              total: 2,
              xp: 0,
              xpTotal: 175,
              chapterCount: 1,
              currentStepTitle: "The Future trait and Poll",
            },
          ]
        : [];
      return HttpResponse.json({
        paths: basePaths,
        totals: { xp: 0, activePathCount: basePaths.length, archivedPathCount: 0 },
        streak: {
          current: 0,
          longest: 0,
          thisWeekCounted: false,
          weekClosesAt: "2026-12-06T23:59:59.000Z",
          weeks: [],
        },
      });
    });

    registerAllOrigins("get", `/api/v1/paths/${createdPathId}`, async () => {
      return HttpResponse.json({
        path: {
          id: createdPathId,
          intakeId,
          title: sampleDraftPath.title,
          description: sampleDraftPath.description,
          status: "active",
          createdAt: "2026-12-03T19:05:00.000Z",
          updatedAt: "2026-12-03T19:05:00.000Z",
        },
        chapters: [
          {
            id: "ch-1",
            number: 1,
            orderIndex: 0,
            title: "Futures & Polling",
            description: "Build a mental model for state-machine futures and wakers.",
            xpTotal: 175,
            done: 0,
            total: 2,
            isCurrent: true,
            steps: [
              {
                id: "st-1",
                number: 1,
                orderIndex: 0,
                title: "The Future trait and Poll",
                studyBriefMarkdown: sampleDraftPath.chapters[0].steps[0].studyBriefMarkdown,
                xp: 50,
                completionMode: "quiz",
                resources: [
                  {
                    id: "res-1",
                    orderIndex: 0,
                    title: "Asynchronous Programming in Rust",
                    url: "https://rust-lang.github.io/async-book/",
                    kind: "docs",
                    domain: "rust-lang.github.io",
                  },
                ],
                completedAt: null,
                completionMethod: null,
              },
            ],
          },
        ],
        totals: { xp: 0, xpTotal: 175, done: 0, total: 2 },
        learnerTotals: { xp: 0, activePathCount: 1, archivedPathCount: 0 },
        current: { chapterId: "ch-1", stepId: "st-1" },
        streak: {
          current: 0,
          longest: 0,
          thisWeekCounted: false,
          weekClosesAt: "2026-12-06T23:59:59.000Z",
          weeks: [],
        },
        badges: [],
      });
    });

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/new"],
      user: learner,
    });

    // Step 1: Enter topic and start Intake
    const topicInput = await screen.findByLabelText(/what do you want to learn/i);
    await user.type(topicInput, "Rust async internals");
    await user.click(screen.getByRole("button", { name: /start intake/i }));

    // Initial assistant turn appears
    expect(
      await screen.findByText(/what is your current background with rust/i),
    ).toBeInTheDocument();

    // Step 2: Send a chat reply and see streamed SSE response
    const messageInput = screen.getByLabelText(/your reply/i);
    await user.type(messageInput, "I know sync Rust well and have 5 hours per week.");
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    expect(
      await screen.findByText(/great—what concrete async system do you want to build\?/i),
    ).toBeInTheDocument();

    // Step 3: Click "Generate now" and inspect live Draft Path ledger preview
    const generateBtn = screen.getByRole("button", { name: /generate now/i });
    await user.click(generateBtn);

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByText("Futures & Polling")).toBeInTheDocument();
    expect(screen.getByText("The Future trait and Poll")).toBeInTheDocument();
    expect(screen.getByText("Build a minimal single-threaded executor")).toBeInTheDocument();
    expect(screen.getByText("rust-lang.github.io")).toBeInTheDocument();
    expect(screen.getByText("tokio.rs")).toBeInTheDocument();
    expect(screen.getByText("175 XP")).toBeInTheDocument();

    // Step 4: Click Start Path -> persists, invalidates sidebar paths, navigates to /paths/$pathId
    const fetchesBeforeStart = pathsFetchCount;
    const startBtn = screen.getByRole("button", { name: /start path/i });
    await user.click(startBtn);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/paths/${createdPathId}`);
    });
    await waitFor(() => {
      expect(pathsFetchCount).toBeGreaterThan(fetchesBeforeStart);
    });
  });

  it("displays a clear quota alert when Draft Path generation hits 429 AI quota exceeded", async () => {
    const intakeId = "intake-quota-1";
    const quotaIntake = {
      id: intakeId,
      topic: "Distributed consensus",
      status: "in_progress" as const,
      draftPath: null,
      messages: [
        {
          id: "msg-0",
          role: "assistant" as const,
          content: "What is your background with distributed systems?",
          orderIndex: 0,
          createdAt: "2026-12-03T19:00:00.000Z",
        },
      ],
      createdAt: "2026-12-03T19:00:00.000Z",
      updatedAt: "2026-12-03T19:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => {
      return HttpResponse.json({ intakes: [] });
    });

    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      return HttpResponse.json(quotaIntake);
    });

    registerAllOrigins("post", "/api/v1/intakes", async () => {
      return HttpResponse.json(quotaIntake, { status: 201 });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () => {
      return honoErrorResponse(
        429,
        "AI_QUOTA_EXCEEDED",
        "AI quota reached for Draft Path generations (10/10 in the last 1440 minutes). Try again after 2026-12-04T19:00:00.000Z.",
        {
          operation: "draft_path",
          used: 10,
          limit: 10,
          remaining: 0,
          resetAt: "2026-12-04T19:00:00.000Z",
          retryAfterSeconds: 86400,
        },
      );
    });

    const { user } = await renderAppRoutes({
      initialEntries: ["/new"],
      user: learner,
    });

    await user.type(
      await screen.findByLabelText(/what do you want to learn/i),
      "Distributed consensus",
    );
    await user.click(screen.getByRole("button", { name: /start intake/i }));
    await screen.findByText(/background with distributed systems/i);

    await user.click(screen.getByRole("button", { name: /generate now/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/quota reached/i);
    expect(alert).toHaveTextContent(/draft path/i);
  });

  it("lists unfinished Intakes on /new, supports discarding a draft, and resumes an Intake with its Draft Path across reload", async () => {
    const discardedIds = new Set<string>();

    const intakeA = {
      id: "intake-resume-a",
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: sampleDraftPath,
      messages: [
        {
          id: "msg-a-0",
          role: "assistant" as const,
          content: "Let's design your Rust async internals Path.",
          orderIndex: 0,
          createdAt: "2026-12-03T18:00:00.000Z",
        },
        {
          id: "msg-a-1",
          role: "user" as const,
          content: "Focus on Tokio and futures polling.",
          orderIndex: 1,
          createdAt: "2026-12-03T18:01:00.000Z",
        },
      ],
      createdAt: "2026-12-03T18:00:00.000Z",
      updatedAt: "2026-12-03T18:05:00.000Z",
    };

    const intakeB = {
      id: "intake-discard-b",
      topic: "GraphQL federation",
      status: "in_progress" as const,
      draftPath: null,
      messages: [
        {
          id: "msg-b-0",
          role: "assistant" as const,
          content: "What is your GraphQL background?",
          orderIndex: 0,
          createdAt: "2026-12-03T17:00:00.000Z",
        },
      ],
      createdAt: "2026-12-03T17:00:00.000Z",
      updatedAt: "2026-12-03T17:00:00.000Z",
    };

    const allIntakes = [intakeA, intakeB];

    registerAllOrigins("get", "/api/v1/paths", async () => {
      return HttpResponse.json({
        paths: [],
        totals: { xp: 0, activePathCount: 0, archivedPathCount: 0 },
        streak: {
          current: 0,
          longest: 0,
          thisWeekCounted: false,
          weekClosesAt: "2026-12-06T23:59:59.000Z",
          weeks: [],
        },
      });
    });

    registerAllOrigins("get", "/api/v1/intakes", async () => {
      const active = allIntakes
        .filter((item) => !discardedIds.has(item.id))
        .map((item) => ({
          id: item.id,
          topic: item.topic,
          status: item.status,
          messageCount: item.messages.length,
          hasDraftPath: item.draftPath !== null,
          draftPathTitle: item.draftPath?.title ?? null,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        }));
      return HttpResponse.json({ intakes: active });
    });

    registerAllOrigins("get", "/api/v1/intakes/:intakeId", async ({ params }) => {
      const found = allIntakes.find((item) => item.id === params.intakeId);
      if (!found) {
        return honoErrorResponse(404, "NOT_FOUND", "Intake not found");
      }
      return HttpResponse.json({
        ...found,
        status: discardedIds.has(found.id) ? "discarded" : found.status,
      });
    });

    registerAllOrigins("post", "/api/v1/intakes/:intakeId/discard", async ({ params }) => {
      const id = String(params.intakeId);
      const found = allIntakes.find((item) => item.id === id);
      if (!found) {
        return honoErrorResponse(404, "NOT_FOUND", "Intake not found");
      }
      discardedIds.add(id);
      return HttpResponse.json({
        ...found,
        status: "discarded",
      });
    });

    const firstRender = await renderAppRoutes({
      initialEntries: ["/new"],
      user: learner,
    });

    // Both unfinished Intakes appear in the drafts list
    expect(await screen.findByText("Rust async internals")).toBeInTheDocument();
    expect(screen.getByText("GraphQL federation")).toBeInTheDocument();

    // Discard "GraphQL federation" from the list
    const discardButtons = screen.getAllByRole("button", { name: /discard/i });
    await firstRender.user.click(discardButtons[1]);

    await waitFor(() => {
      expect(screen.queryByText("GraphQL federation")).not.toBeInTheDocument();
    });
    expect(discardedIds.has(intakeB.id)).toBe(true);

    // Resume "Rust async internals" -> updates URL search param and loads conversation + Draft Path
    await firstRender.user.click(screen.getByRole("button", { name: /resume/i }));

    await waitFor(() => {
      expect(firstRender.router.state.location.pathname).toBe("/new");
      expect(firstRender.router.state.location.search).toMatchObject({
        intakeId: intakeA.id,
      });
    });

    expect(await screen.findByText("Focus on Tokio and futures polling.")).toBeInTheDocument();
    expect(screen.getByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByText("Futures & Polling")).toBeInTheDocument();

    // Unmount and mount fresh at /new?intakeId=intake-resume-a to prove persistence across browser reload
    firstRender.unmount();

    const reloaded = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeA.id}`],
      user: learner,
    });

    expect(await screen.findByText("Focus on Tokio and futures polling.")).toBeInTheDocument();
    expect(screen.getByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByText("Build a minimal single-threaded executor")).toBeInTheDocument();

    // Discard from inside the active Intake returns to /new
    await reloaded.user.click(screen.getByRole("button", { name: /discard draft/i }));
    await waitFor(() => {
      expect(discardedIds.has(intakeA.id)).toBe(true);
      expect(reloaded.router.state.location.pathname).toBe("/new");
    });
  });

  it("revises an existing Draft Path through follow-up chat across multiple turns and persists across reload", async () => {
    const intakeId = "intake-refine-1";
    const messageBodies: Array<{ content?: string }> = [];

    const baseMessages: Array<{
      id: string;
      role: "user" | "assistant";
      content: string;
      orderIndex: number;
      createdAt: string;
    }> = [
      {
        id: "msg-r-0",
        role: "assistant",
        content: "Let's design your Rust async internals Path.",
        orderIndex: 0,
        createdAt: "2026-12-03T20:00:00.000Z",
      },
    ];

    const [firstChapter] = sampleDraftPath.chapters;
    const withoutExecutor = {
      ...sampleDraftPath,
      chapters: [{ ...firstChapter, steps: [firstChapter.steps[0]] }],
    };
    const withProject = {
      ...withoutExecutor,
      chapters: [
        {
          ...withoutExecutor.chapters[0],
          steps: [
            ...withoutExecutor.chapters[0].steps,
            {
              title: "Hands-on: build a mini Tokio",
              studyBriefMarkdown: "Combine wakers, a reactor, and a task queue into a runtime.",
              xp: 150,
              completionMode: "manual" as const,
              resources: [
                { title: "Tokio internals", url: "https://tokio.rs/blog", kind: "article" },
              ],
            },
          ],
        },
      ],
    };

    let persisted = {
      id: intakeId,
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: sampleDraftPath as typeof sampleDraftPath | null,
      messages: baseMessages,
      createdAt: "2026-12-03T20:00:00.000Z",
      updatedAt: "2026-12-03T20:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(persisted),
    );

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async ({ request }) => {
      const body = (await request.json()) as { content: string };
      messageBodies.push(body);
      const turn = messageBodies.length;
      const revised = turn === 1 ? withoutExecutor : withProject;
      const assistantText = turn === 1 ? "Dropped the executor step." : "Added a hands-on project.";
      persisted = {
        ...persisted,
        draftPath: revised,
        messages: [
          ...persisted.messages,
          {
            id: `msg-r-user-${turn}`,
            role: "user" as const,
            content: body.content,
            orderIndex: persisted.messages.length,
            createdAt: "2026-12-03T20:05:00.000Z",
          },
          {
            id: `msg-r-asst-${turn}`,
            role: "assistant" as const,
            content: assistantText,
            orderIndex: persisted.messages.length + 1,
            createdAt: "2026-12-03T20:05:02.000Z",
          },
        ],
      };
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(`event: chunk\ndata: ${JSON.stringify({ delta: assistantText })}\n\n`),
          );
          controller.enqueue(
            encoder.encode(
              `event: draft\ndata: ${JSON.stringify({
                draftPath: revised,
                verificationSummary: { checked: 1, kept: 1, dropped: 0 },
              })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({
                message: persisted.messages.at(-1),
                intake: persisted,
              })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      return new HttpResponse(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
      });
    });

    const first = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    expect(await screen.findByText("Build a minimal single-threaded executor")).toBeInTheDocument();

    // Turn 1: drop a Step
    await first.user.type(screen.getByLabelText(/your reply/i), "Drop the executor step");
    await first.user.click(screen.getByRole("button", { name: /^send$/i }));

    expect(await screen.findByText("Dropped the executor step.")).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByText("Build a minimal single-threaded executor"),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText("The Future trait and Poll")).toBeInTheDocument();

    // Turn 2: add a hands-on project
    await first.user.type(screen.getByLabelText(/your reply/i), "Add a hands-on project");
    await first.user.click(screen.getByRole("button", { name: /^send$/i }));

    expect(await screen.findByText("Hands-on: build a mini Tokio")).toBeInTheDocument();
    expect(messageBodies.map((body) => body.content)).toEqual([
      "Drop the executor step",
      "Add a hands-on project",
    ]);

    // Reload keeps the revised draft
    first.unmount();
    await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });
    expect(await screen.findByText("Hands-on: build a mini Tokio")).toBeInTheDocument();
    expect(screen.getByText("Added a hands-on project.")).toBeInTheDocument();
    expect(screen.queryByText("Build a minimal single-threaded executor")).not.toBeInTheDocument();
  });

  it("handles split CRLF (\\r\\n\\r + \\n) across SSE chunks in streamIntakeMessage", async () => {
    const encoder = new TextEncoder();
    server.use(
      http.post("*/api/v1/intakes/intake-split/messages", () => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('event: chunk\r\ndata: {"delta":"Hello"}\r\n\r'));
            controller.enqueue(
              encoder.encode(
                '\nevent: done\r\ndata: {"message":null,"intake":{"id":"intake-split","topic":"Rust","status":"in_progress","messages":[],"draftPath":null,"createdPathId":null,"createdAt":"2026-01-01T00:00:00.000Z","updatedAt":"2026-01-01T00:00:00.000Z"}}\r\n\r\n',
              ),
            );
            controller.close();
          },
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }),
    );

    const chunks: string[] = [];
    let doneCalled = false;
    await streamIntakeMessage("intake-split", "hi", {
      onChunk: (d) => chunks.push(d),
      onDone: () => {
        doneCalled = true;
      },
    });

    expect(chunks).toEqual(["Hello"]);
    expect(doneCalled).toBe(true);
  });

  it("rolls back optimistic user message and restores reply input when SSE emits event: error", async () => {
    const intake = {
      id: "intake-err-1",
      topic: "Rust Async",
      status: "in_progress" as const,
      messages: [
        {
          id: "m-1",
          role: "assistant" as const,
          content: "What is your goal?",
          orderIndex: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      draftPath: null,
      createdPathId: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const encoder = new TextEncoder();
    server.use(
      http.get("*/api/v1/intakes/intake-err-1", () => HttpResponse.json(intake)),
      http.post("*/api/v1/intakes/intake-err-1/messages", () => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                'event: error\ndata: {"code":"AI_UNAVAILABLE","message":"Model failed mid-stream"}\n\n',
              ),
            );
            controller.close();
          },
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }),
    );

    const { user } = await renderAppRoutes({
      initialEntries: ["/new?intakeId=intake-err-1"],
      user: learner,
    });

    const replyBox = await screen.findByLabelText("Your reply");
    await user.type(replyBox, "Build a Tokio runtime from scratch");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Model failed mid-stream");
    expect(replyBox).toHaveValue("Build a Tokio runtime from scratch");
    const messagesList = screen.getByRole("list");
    expect(
      within(messagesList).queryByText("Build a Tokio runtime from scratch"),
    ).not.toBeInTheDocument();
  });

  it("never renders unsafe data: or javascript: Resource URLs as clickable links in DraftPathPreview", () => {
    const unsafeUrls = ["data:text/html,<script>alert(1)</script>", "javascript:alert(1)"];
    for (const unsafeUrl of unsafeUrls) {
      const { container } = render(
        <DraftPathPreview
          draftPath={{
            title: "Test Path",
            description: "Desc",
            chapters: [
              {
                title: "Ch 1",
                description: "Ch desc",
                steps: [
                  {
                    title: "Step 1",
                    studyBriefMarkdown: "Brief",
                    xp: 50,
                    completionMode: "quiz",
                    resources: [{ title: "Untrusted Draft Link", url: unsafeUrl, kind: "article" }],
                  },
                ],
              },
            ],
          }}
          isGenerating={false}
        />,
      );
      expect(container.querySelector("a")).toBeNull();
      expect(container).toHaveTextContent("Untrusted Draft Link");
    }
  });
});
