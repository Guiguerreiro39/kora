import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type DraftPathData, streamIntakeMessage } from "@/features/intakes/api/intakes";
import { DraftPathPreview } from "@/features/intakes/ui/draft-path-preview";
import {
  DRAFT_GENERATING_STEPS,
  DraftPathGeneratingView,
  DraftPathRefiningBanner,
} from "@/features/intakes/ui/intake-loaders";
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
      key: "futures-and-polling",
      title: "Futures & Polling",
      description: "Build a mental model for state-machine futures and wakers.",
      prerequisiteKeys: [],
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
              ogImageUrl: null,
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
              ogImageUrl: null,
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
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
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
      return HttpResponse.json(
        {
          ...initialIntake,
          draftPath: sampleDraftPath,
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
        },
        { status: 202 },
      );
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
              openBranchCount: 1,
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
            lockState: "unlocked",
            prerequisiteChapterIds: [],
            steps: [
              {
                id: "st-1",
                number: 1,
                orderIndex: 0,
                title: "The Future trait and Poll",
                studyBriefMarkdown: sampleDraftPath.chapters[0].steps[0].studyBriefMarkdown,
                xp: 50,
                completionMode: "quiz",
                lockState: "unlocked",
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
        activeFrontiers: [{ chapterId: "ch-1", stepId: "st-1" }],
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

    // Step 3: Click "Generate Draft Path" and inspect Draft Path ledger preview
    const generateBtn = screen.getByRole("button", { name: /generate draft path/i });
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
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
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

    await user.click(screen.getByRole("button", { name: /generate draft path/i }));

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
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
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
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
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
          generationStatus: item.generationStatus,
          generationAttempts: item.generationAttempts,
          generationError: item.generationError,
          generationStartedAt: item.generationStartedAt,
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
    const draftsSection = await screen.findByRole("region", { name: "Unfinished drafts" });
    expect(within(draftsSection).getByText("Rust async internals")).toBeInTheDocument();
    expect(within(draftsSection).getByText("GraphQL federation")).toBeInTheDocument();

    // Discard "GraphQL federation" from the list
    const discardButtons = within(draftsSection).getAllByRole("button", { name: /discard/i });
    await firstRender.user.click(discardButtons[1]);

    await waitFor(() => {
      expect(within(draftsSection).queryByText("GraphQL federation")).not.toBeInTheDocument();
    });
    expect(discardedIds.has(intakeB.id)).toBe(true);

    // Resume "Rust async internals" -> updates URL search param and loads conversation + Draft Path
    await firstRender.user.click(within(draftsSection).getByRole("button", { name: /resume/i }));

    await waitFor(() => {
      expect(firstRender.router.state.location.pathname).toBe("/new");
      expect(firstRender.router.state.location.search).toMatchObject({
        intakeId: intakeA.id,
      });
    });

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByText("Futures & Polling")).toBeInTheDocument();

    // Open Refine with chat sheet to verify persisted conversation history
    const [firstRefineButton] = screen.getAllByRole("button", { name: /refine with chat/i });
    expect(firstRefineButton).toBeDefined();
    await firstRender.user.click(firstRefineButton as HTMLElement);
    expect(await screen.findByText("Focus on Tokio and futures polling.")).toBeInTheDocument();

    // Unmount and mount fresh at /new?intakeId=intake-resume-a to prove persistence across browser reload
    firstRender.unmount();

    const reloaded = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeA.id}`],
      user: learner,
    });

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByText("Build a minimal single-threaded executor")).toBeInTheDocument();
    const [reloadedRefineButton] = screen.getAllByRole("button", { name: /refine with chat/i });
    expect(reloadedRefineButton).toBeDefined();
    await reloaded.user.click(reloadedRefineButton as HTMLElement);
    expect(await screen.findByText("Focus on Tokio and futures polling.")).toBeInTheDocument();
    await reloaded.user.click(screen.getByRole("button", { name: /close refinement chat/i }));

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
                {
                  title: "Tokio internals",
                  url: "https://tokio.rs/blog",
                  kind: "article",
                  ogImageUrl: null,
                },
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
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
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

    // Open Refine with chat sheet from Review stage
    const [openRefineButton] = screen.getAllByRole("button", { name: /refine with chat/i });
    expect(openRefineButton).toBeDefined();
    await first.user.click(openRefineButton as HTMLElement);

    // Turn 1: drop a Step
    await first.user.type(await screen.findByLabelText(/your reply/i), "Drop the executor step");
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

    // Reload keeps the revised draft and conversation history
    first.unmount();
    const reloaded = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });
    expect(await screen.findByText("Hands-on: build a mini Tokio")).toBeInTheDocument();
    expect(screen.queryByText("Build a minimal single-threaded executor")).not.toBeInTheDocument();
    const [reloadedRefineBtn] = screen.getAllByRole("button", { name: /refine with chat/i });
    expect(reloadedRefineBtn).toBeDefined();
    await reloaded.user.click(reloadedRefineBtn as HTMLElement);
    expect(await screen.findByText("Added a hands-on project.")).toBeInTheDocument();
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
                '\nevent: done\r\ndata: {"message":null,"intake":{"id":"intake-split","topic":"Rust","status":"in_progress","messages":[],"draftPath":null,"generationStatus":"idle","generationAttempts":0,"generationError":null,"generationStartedAt":null,"createdPathId":null,"createdAt":"2026-01-01T00:00:00.000Z","updatedAt":"2026-01-01T00:00:00.000Z"}}\r\n\r\n',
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
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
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
    const conversation = screen.getByRole("region", { name: /intake conversation/i });
    const messagesList = within(conversation).getByRole("list");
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
                key: "ch-1",
                title: "Ch 1",
                description: "Ch desc",
                prerequisiteKeys: [],
                steps: [
                  {
                    title: "Step 1",
                    studyBriefMarkdown: "Brief",
                    xp: 50,
                    completionMode: "quiz",
                    resources: [
                      {
                        title: "Untrusted Draft Link",
                        url: unsafeUrl,
                        kind: "article",
                        ogImageUrl: null,
                      },
                    ],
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

  it("advances the 3-stage Intake progress indicator across Topic & goals, Clarify, and Review Draft Path", async () => {
    const intakeId = "intake-stages-1";
    const initialIntake = {
      id: intakeId,
      topic: "PostgreSQL query tuning",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-s-0",
          role: "assistant" as const,
          content: "What PostgreSQL workloads do you run today?",
          orderIndex: 0,
          createdAt: "2026-12-03T19:00:00.000Z",
        },
      ],
      createdAt: "2026-12-03T19:00:00.000Z",
      updatedAt: "2026-12-03T19:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(initialIntake),
    );
    registerAllOrigins("post", "/api/v1/intakes", async () =>
      HttpResponse.json(initialIntake, { status: 201 }),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () =>
      HttpResponse.json(
        {
          ...initialIntake,
          draftPath: sampleDraftPath,
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
        },
        { status: 202 },
      ),
    );

    const { user } = await renderAppRoutes({
      initialEntries: ["/new"],
      user: learner,
    });

    // Stage 1: Topic & goals
    const stepper = await screen.findByRole("navigation", { name: /intake progress/i });
    const stage1 = within(stepper).getByText("Topic & goals").closest("li");
    const stage2 = within(stepper).getByText("Clarify").closest("li");
    const stage3 = within(stepper).getByText("Review Draft Path").closest("li");
    expect(stage1).toHaveAttribute("aria-current", "step");
    expect(stage2).not.toHaveAttribute("aria-current");
    expect(stage3).not.toHaveAttribute("aria-current");

    // Advance to Stage 2: Clarify
    await user.type(screen.getByLabelText(/what do you want to learn/i), "PostgreSQL query tuning");
    await user.click(screen.getByRole("button", { name: /start intake/i }));
    await screen.findByText(/what postgresql workloads/i);

    const stepper2 = screen.getByRole("navigation", { name: /intake progress/i });
    expect(within(stepper2).getByText("Topic & goals").closest("li")).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(stepper2).getByText("Clarify").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(within(stepper2).getByText("Review Draft Path").closest("li")).not.toHaveAttribute(
      "aria-current",
    );

    // Advance to Stage 3: Review Draft Path
    await user.click(screen.getByRole("button", { name: /generate draft path/i }));
    await screen.findByText("Rust Async Internals");

    const stepper3 = screen.getByRole("navigation", { name: /intake progress/i });
    expect(within(stepper3).getByText("Topic & goals").closest("li")).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(stepper3).getByText("Clarify").closest("li")).not.toHaveAttribute("aria-current");
    expect(within(stepper3).getByText("Review Draft Path").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
  });

  it("prefills Stage 1 from ?topic=, avoids forced autofocus, removes hardcoded starter topic buttons, and preserves optional context chips", async () => {
    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));

    // 1. Navigating with ?topic= prefills the input without forcing autofocus
    const prefilled = await renderAppRoutes({
      initialEntries: ["/new?topic=Kubernetes%20security"],
      user: learner,
    });

    const prefilledInput = await screen.findByLabelText(/what do you want to learn/i);
    expect(prefilledInput).toHaveValue("Kubernetes security");
    expect(prefilledInput).not.toHaveFocus();
    prefilled.unmount();

    // 2. On clean /new, topic input is not autofocused, has broad cross-domain placeholder,
    // has no hardcoded starter topic buttons, and preserves optional Experience/Pace/Focus chips
    const fresh = await renderAppRoutes({
      initialEntries: ["/new"],
      user: learner,
    });

    const topicInput = await screen.findByLabelText(/what do you want to learn/i);
    expect(topicInput).toHaveValue("");
    expect(topicInput).not.toHaveFocus();
    const placeholder = topicInput.getAttribute("placeholder") ?? "";
    expect(placeholder).toMatch(/spanish|watercolor|macroeconomics|guitar|cooking|history/i);
    expect(placeholder).toMatch(/postgresql|python|rust|sql/i);

    expect(screen.queryByText(/or start from a topic/i)).not.toBeInTheDocument();
    for (const legacyStarter of [
      "PostgreSQL query tuning",
      "Kubernetes security",
      "Distributed consensus",
      "TypeScript type systems",
      "Web application security",
    ]) {
      expect(screen.queryByRole("button", { name: legacyStarter })).not.toBeInTheDocument();
    }

    const intermediateChip = screen.getByRole("button", { name: "Intermediate" });
    const paceChip = screen.getByRole("button", { name: "5–8h" });
    const focusChip = screen.getByRole("button", { name: "Hands-on" });
    await fresh.user.click(intermediateChip);
    await fresh.user.click(paceChip);
    await fresh.user.click(focusChip);
    expect(intermediateChip).toHaveAttribute("aria-pressed", "true");
    expect(paceChip).toHaveAttribute("aria-pressed", "true");
    expect(focusChip).toHaveAttribute("aria-pressed", "true");
  });

  it("seeds Intake Brief on creation, automatically triggers idempotent Turn 1 opener SSE, and renders live brief updates", async () => {
    const intakeId = "intake-context-1";
    const createBodies: Array<{
      topic?: string;
      experience?: string;
      pace?: string;
      focus?: string;
    }> = [];
    let openerPostCount = 0;
    let messagePostCount = 0;

    const seededBrief = {
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
      goal: null as string | null,
      currentBaseline: null as string | null,
      inScope: [] as string[],
      outOfScope: [] as string[],
      constraints: [] as string[],
      preferredFormats: [] as string[],
      readyToGenerate: false,
    };

    const createdIntake = {
      id: intakeId,
      topic: "Kubernetes security",
      status: "in_progress" as const,
      brief: seededBrief,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [] as Array<{
        id: string;
        role: "assistant" | "user";
        content: string;
        orderIndex: number;
        createdAt: string;
      }>,
      createdAt: "2026-12-03T19:00:00.000Z",
      updatedAt: "2026-12-03T19:00:00.000Z",
    };

    const openedBrief = {
      ...seededBrief,
      goal: "Harden Kubernetes clusters and RBAC",
      inScope: ["Pod security", "RBAC"],
    };

    const openedIntake = {
      ...createdIntake,
      brief: openedBrief,
      messages: [
        {
          id: "msg-c-0",
          role: "assistant" as const,
          content:
            "Let's design your Kubernetes security Path, tailored for Intermediate experience, 5–8h per week, and a Hands-on focus. What clusters do you operate?",
          orderIndex: 0,
          createdAt: "2026-12-03T19:00:01.000Z",
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(openerPostCount > 0 ? openedIntake : createdIntake),
    );
    registerAllOrigins("post", "/api/v1/intakes", async ({ request }) => {
      createBodies.push(
        (await request.json()) as {
          topic?: string;
          experience?: string;
          pace?: string;
          focus?: string;
        },
      );
      return HttpResponse.json(createdIntake, { status: 201 });
    });
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/opener`, async () => {
      openerPostCount += 1;
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(`event: brief\ndata: ${JSON.stringify({ brief: openedBrief })}\n\n`),
          );
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: openedIntake.messages[0].content })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({
                message: openedIntake.messages[0],
                intake: openedIntake,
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
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      messagePostCount += 1;
      return HttpResponse.json({}, { status: 500 });
    });

    const { user } = await renderAppRoutes({
      initialEntries: ["/new"],
      user: learner,
    });

    // Submitting empty Stage 1 topic shows inline alert without calling POST /api/v1/intakes
    await user.click(await screen.findByRole("button", { name: /start intake/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /enter a topic or goal to start your intake/i,
    );
    expect(createBodies).toEqual([]);

    await user.type(
      await screen.findByLabelText(/what do you want to learn/i),
      "Kubernetes security",
    );

    const experienceGroup = screen.getByRole("group", { name: /experience/i });
    const paceGroup = screen.getByRole("group", { name: /weekly pace/i });
    const focusGroup = screen.getByRole("group", { name: /learning focus/i });

    // Select & deselect toggle works cleanly
    const beginnerBtn = within(experienceGroup).getByRole("button", { name: "Beginner" });
    await user.click(beginnerBtn);
    expect(beginnerBtn).toHaveAttribute("aria-pressed", "true");
    await user.click(beginnerBtn);
    expect(beginnerBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(within(experienceGroup).getByRole("button", { name: "Intermediate" }));
    await user.click(within(paceGroup).getByRole("button", { name: "5–8h" }));
    await user.click(within(focusGroup).getByRole("button", { name: "Hands-on" }));

    await user.click(screen.getByRole("button", { name: /start intake/i }));

    expect(
      await screen.findByText(/tailored for intermediate experience, 5–8h per week/i),
    ).toBeInTheDocument();

    // Right rail renders live Intake Brief updated via SSE brief event
    const briefRegion = screen.getByRole("region", { name: "Intake Brief" });
    expect(within(briefRegion).getByText("Intermediate")).toBeInTheDocument();
    expect(within(briefRegion).getByText("5–8h")).toBeInTheDocument();
    expect(within(briefRegion).getByText("Hands-on")).toBeInTheDocument();
    expect(
      within(briefRegion).getByText("Harden Kubernetes clusters and RBAC"),
    ).toBeInTheDocument();
    expect(within(briefRegion).getByText("Pod security")).toBeInTheDocument();

    expect(createBodies).toEqual([
      {
        topic: "Kubernetes security",
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
      },
    ]);
    expect(openerPostCount).toBe(1);
    expect(messagePostCount).toBe(0);
  });

  it("does not auto-send an SSE reply when Stage 1 starts without context chips", async () => {
    const intakeId = "intake-nocontext-1";
    let messagePostCount = 0;

    const createdIntake = {
      id: intakeId,
      topic: "Distributed consensus",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-nc-0",
          role: "assistant" as const,
          content: "What brings you to distributed consensus?",
          orderIndex: 0,
          createdAt: "2026-12-03T19:00:00.000Z",
        },
      ],
      createdAt: "2026-12-03T19:00:00.000Z",
      updatedAt: "2026-12-03T19:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(createdIntake),
    );
    registerAllOrigins("post", "/api/v1/intakes", async () =>
      HttpResponse.json(createdIntake, { status: 201 }),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      messagePostCount += 1;
      return HttpResponse.json({}, { status: 500 });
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

    expect(
      await screen.findByText(/what brings you to distributed consensus\?/i),
    ).toBeInTheDocument();
    expect(messagePostCount).toBe(0);
  });

  it("renders Draft Path Preview Chapters as collapsible accordions (Chapter 1 open) with expandable Step rows", async () => {
    const multiChapterDraft = {
      title: "Rust Async Internals",
      description: "Master futures, pinning, and runtime scheduling.",
      chapters: [
        ...sampleDraftPath.chapters,
        {
          key: "pinning-and-wakers",
          title: "Pinning & Wakers",
          description: "Understand self-referential futures and safe pinning.",
          prerequisiteKeys: ["futures-and-polling"],
          steps: [
            {
              title: "Why Unpin and Pin exist",
              studyBriefMarkdown:
                "Trace self-referential stack frames across yield points in generated Future state machines.",
              xp: 75,
              completionMode: "quiz" as const,
              resources: [
                {
                  title: "std::pin documentation",
                  url: "https://doc.rust-lang.org/std/pin/index.html",
                  kind: "docs",
                  ogImageUrl: null,
                },
                {
                  title: "Pin and Future walkthrough",
                  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                  kind: "video",
                  ogImageUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
                },
              ],
            },
          ],
        },
      ],
    };

    const userEventLib = (await import("@testing-library/user-event")).default.setup({
      delay: null,
    });
    render(<DraftPathPreview draftPath={multiChapterDraft} isGenerating={false} />);

    // Chapter 1 open by default, Chapter 2 collapsed
    const ch1Toggle = screen.getByRole("button", { name: /futures & polling/i });
    const ch2Toggle = screen.getByRole("button", { name: /pinning & wakers/i });
    expect(ch1Toggle).toHaveAttribute("aria-expanded", "true");
    expect(ch2Toggle).toHaveAttribute("aria-expanded", "false");

    // Step 1 inside Chapter 1 is compact (collapsed) by default so its Resource link is inert/hidden
    const step1Toggle = screen.getByRole("button", { name: /the future trait and poll/i });
    expect(step1Toggle).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("link", { name: /asynchronous programming in rust/i }),
    ).not.toBeInTheDocument();

    // Expand Step 1 -> reveals Study Brief & accessible compact Resource link with kind label (no thumbnail)
    await userEventLib.click(step1Toggle);
    expect(step1Toggle).toHaveAttribute("aria-expanded", "true");
    const step1ResourceLink = screen.getByRole("link", {
      name: /asynchronous programming in rust/i,
    });
    expect(step1ResourceLink).toHaveAttribute("href", "https://rust-lang.github.io/async-book/");
    expect(step1ResourceLink).toHaveTextContent("Docs");
    expect(step1ResourceLink).toHaveTextContent("rust-lang.github.io");
    expect(step1ResourceLink.querySelector("img")).toBeNull();

    // Collapse Chapter 1 and expand Chapter 2
    await userEventLib.click(ch1Toggle);
    expect(ch1Toggle).toHaveAttribute("aria-expanded", "false");

    await userEventLib.click(ch2Toggle);
    expect(ch2Toggle).toHaveAttribute("aria-expanded", "true");

    // Expand Step inside Chapter 2
    const ch2StepToggle = screen.getByRole("button", { name: /why unpin and pin exist/i });
    expect(ch2StepToggle).toHaveAttribute("aria-expanded", "false");
    await userEventLib.click(ch2StepToggle);
    expect(ch2StepToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /std::pin documentation/i })).toHaveAttribute(
      "href",
      "https://doc.rust-lang.org/std/pin/index.html",
    );
    const ytDraftLink = screen.getByRole("link", { name: /pin and future walkthrough/i });
    expect(ytDraftLink).toHaveAttribute("href", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(ytDraftLink).toHaveTextContent("Video");
    expect(ytDraftLink.querySelector("img")).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.queryByRole("button", { name: /Play video:/i })).toBeNull();
  });

  it("shows quick-revision prompt chips once a Draft Path exists and keeps Generate/Start Path in a sticky action bar", async () => {
    const intakeId = "intake-revchips-1";
    const sentPrompts: string[] = [];

    const stage2Intake = {
      id: intakeId,
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-rc-0",
          role: "assistant" as const,
          content: "What async runtime concepts do you want to master?",
          orderIndex: 0,
          createdAt: "2026-12-03T19:00:00.000Z",
        },
      ],
      createdAt: "2026-12-03T19:00:00.000Z",
      updatedAt: "2026-12-03T19:00:00.000Z",
    };

    const revisedDraft = {
      ...sampleDraftPath,
      title: "Hands-On Rust Async Internals",
    };

    let messageCalls = 0;
    const generatePayloads: Array<{ instruction?: string }> = [];
    let currentIntake: Omit<typeof stage2Intake, "draftPath"> & {
      draftPath: typeof sampleDraftPath | null;
    } = {
      ...stage2Intake,
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(currentIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async ({ request }) => {
      const raw = await request.text();
      const body = raw.trim() ? (JSON.parse(raw) as { instruction?: string }) : {};
      generatePayloads.push(body);
      const nextDraft = body.instruction ? revisedDraft : sampleDraftPath;
      currentIntake = {
        ...stage2Intake,
        draftPath: nextDraft,
        generationStatus: "idle",
        generationAttempts: 1,
        generationError: null,
        generationStartedAt: null,
      };
      return HttpResponse.json(currentIntake, { status: 202 });
    });
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async ({ request }) => {
      messageCalls += 1;
      const body = (await request.json()) as { content: string };
      sentPrompts.push(body.content);
      return honoErrorResponse(
        500,
        "UNEXPECTED",
        "Should not call /messages on quick-revision chip",
      );
    });

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    await screen.findByText(/what async runtime concepts/i);

    // During Clarify: no empty Draft Path column and no quick-revision chips
    expect(screen.queryByRole("region", { name: /draft path preview/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /make it more hands-on/i }),
    ).not.toBeInTheDocument();

    // Clarify action bar holds Generate Draft Path (no disabled Start Path clutter)
    const actionBar = screen.getByRole("region", { name: /intake actions/i });
    const generateBtn = within(actionBar).getByRole("button", { name: /generate draft path/i });
    expect(
      within(actionBar).queryByRole("button", { name: /start path/i }),
    ).not.toBeInTheDocument();

    // Generate Draft Path -> transitions to Stage 3 Review with Refine with chat, Regenerate, and Start Path
    await user.click(generateBtn);
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    const reviewActionBar = screen.getByRole("region", { name: /intake actions/i });
    expect(within(reviewActionBar).getByRole("button", { name: /regenerate/i })).toBeEnabled();
    expect(within(reviewActionBar).getByRole("button", { name: /start path/i })).toBeEnabled();

    // Open Refine with chat sheet -> reveals quick-revision chips and composer
    await user.click(within(reviewActionBar).getByRole("button", { name: /refine with chat/i }));

    const quickRevisionChip = await screen.findByRole("button", { name: "Make it more hands-on" });
    expect(
      screen.getByRole("button", { name: "Go deeper (more Chapters & Steps)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make it more compact" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Shorten to 3 Chapters" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a capstone Step" })).toBeInTheDocument();

    // Clicking quick-revision chips calls POST /generate directly with instruction without calling /messages
    await user.click(quickRevisionChip);

    expect(await screen.findByText("Hands-On Rust Async Internals")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go deeper (more Chapters & Steps)" }));
    expect(generatePayloads).toEqual([
      {},
      { instruction: "Make it more hands-on" },
      { instruction: "Go deeper (more Chapters & Steps)" },
    ]);
    expect(messageCalls).toBe(0);
    expect(sentPrompts).toEqual([]);
  });

  it("renders a 300ms-delayed layout-matched static skeleton instead of plain loading text when resuming an Intake", async () => {
    const intakeId = "intake-slow-1";
    let resolveFetch: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      resolveFetch = resolve;
    });

    const slowIntake = {
      id: intakeId,
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-slow-0",
          role: "assistant" as const,
          content: "Welcome back to your Rust async Intake.",
          orderIndex: 0,
          createdAt: "2026-12-03T19:00:00.000Z",
        },
      ],
      createdAt: "2026-12-03T19:00:00.000Z",
      updatedAt: "2026-12-03T19:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      await gate;
      return HttpResponse.json(slowIntake);
    });

    const { container } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    // Under 300ms: no plain loading text and no premature skeleton flicker
    expect(screen.queryByText(/loading intake…/i)).not.toBeInTheDocument();
    expect(container.querySelector('[data-slot="skeleton-region"]')).toBeNull();

    // After 300ms while still pending: layout-matched static skeleton renders
    const skeletonStatus = await screen.findByText("Loading Intake", {}, { timeout: 1000 });
    const region = skeletonStatus.closest('[data-slot="skeleton-region"]');
    expect(region).not.toBeNull();
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(container.querySelectorAll('[data-slot="skeleton-bar"]').length).toBeGreaterThan(0);

    // Resolving swaps skeleton for actual resumed Intake
    resolveFetch();
    expect(await screen.findByText("Welcome back to your Rust async Intake.")).toBeInTheDocument();
    expect(container.querySelector('[data-slot="skeleton-region"]')).toBeNull();
  });

  it("clears stale Intake A on direct ?intakeId=A -> ?intakeId=B navigation, shows 404 errors, and targets Intake B on valid switch", async () => {
    const intakeA = {
      id: "intake-a",
      topic: "Rust Async",
      status: "in_progress" as const,
      messages: [
        {
          id: "m-a1",
          role: "assistant" as const,
          content: "Tell me about your Rust Async goals.",
          orderIndex: 0,
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      startedPathId: null,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
    };

    const intakeC = {
      id: "intake-c",
      topic: "PostgreSQL Internals",
      status: "in_progress" as const,
      messages: [
        {
          id: "m-c1",
          role: "assistant" as const,
          content: "What PostgreSQL workloads do you run?",
          orderIndex: 0,
          createdAt: "2026-12-02T10:00:00.000Z",
        },
      ],
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      startedPathId: null,
      createdAt: "2026-12-02T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
    };

    let releaseIntakeC: () => void = () => {};
    const gateC = new Promise<void>((resolve) => {
      releaseIntakeC = resolve;
    });
    const postedIntakeIds: string[] = [];

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", "/api/v1/intakes/intake-a", async () => HttpResponse.json(intakeA));
    registerAllOrigins("get", "/api/v1/intakes/intake-missing", async () =>
      honoErrorResponse(404, "NOT_FOUND", "Intake not found"),
    );
    registerAllOrigins("get", "/api/v1/intakes/intake-c", async () => {
      await gateC;
      return HttpResponse.json(intakeC);
    });
    registerAllOrigins("post", "/api/v1/intakes/:intakeId/messages", async ({ params }) => {
      const targetId = String(params.intakeId);
      postedIntakeIds.push(targetId);
      const encoder = new TextEncoder();
      const updated = {
        ...intakeC,
        messages: [
          ...intakeC.messages,
          {
            id: "m-c2",
            role: "user" as const,
            content: "OLTP analytics",
            orderIndex: 1,
            createdAt: "2026-12-02T10:01:00.000Z",
          },
          {
            id: "m-c3",
            role: "assistant" as const,
            content: "Got it—focusing on OLTP query plans.",
            orderIndex: 2,
            createdAt: "2026-12-02T10:01:02.000Z",
          },
        ],
      };
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: updated.messages[2], intake: updated })}\n\n`,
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

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/new?intakeId=intake-a"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Intake: Rust Async" })).toBeInTheDocument();

    // Direct switch A -> 404 B immediately clears Intake A and shows the error state
    await act(async () => {
      await router.navigate({ to: "/new", search: { intakeId: "intake-missing" } });
    });

    expect(
      await screen.findByRole("heading", { name: /could not load intake/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Intake: Rust Async" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/your reply/i)).not.toBeInTheDocument();

    // Switch back to A, then directly to slow-loading C -> clears A, shows delayed skeleton, then loads C
    await act(async () => {
      await router.navigate({ to: "/new", search: { intakeId: "intake-a" } });
    });
    expect(await screen.findByRole("heading", { name: "Intake: Rust Async" })).toBeInTheDocument();

    await act(async () => {
      await router.navigate({ to: "/new", search: { intakeId: "intake-c" } });
    });
    expect(screen.queryByRole("heading", { name: "Intake: Rust Async" })).not.toBeInTheDocument();
    expect(await screen.findByText("Loading Intake", {}, { timeout: 1000 })).toBeInTheDocument();

    releaseIntakeC();
    expect(
      await screen.findByRole("heading", { name: "Intake: PostgreSQL Internals" }),
    ).toBeInTheDocument();

    const replyBox = screen.getByLabelText(/your reply/i);
    await user.type(replyBox, "OLTP analytics");
    await user.click(screen.getByRole("button", { name: /^Send$/i }));

    expect(await screen.findByText("Got it—focusing on OLTP query plans.")).toBeInTheDocument();
    expect(postedIntakeIds).toEqual(["intake-c"]);
  });

  it("shows an animated 3-dot thinking indicator while streaming and a dedicated animated loading view while generating the Draft Path", async () => {
    const intakeId = "intake-loaders-1";
    let releaseStream: () => void = () => {};
    const streamGate = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });
    let releaseGenerate: () => void = () => {};
    const generateGate = new Promise<void>((resolve) => {
      releaseGenerate = resolve;
    });

    const baseIntake = {
      id: intakeId,
      topic: "I want to improve my japanese",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-l-0",
          role: "assistant" as const,
          content:
            "Got it—let's build a Path to help you improve your Japanese. Where are you starting from right now?",
          orderIndex: 0,
          createdAt: "2026-12-03T19:00:00.000Z",
        },
      ],
      createdAt: "2026-12-03T19:00:00.000Z",
      updatedAt: "2026-12-03T19:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(baseIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      const encoder = new TextEncoder();
      const updatedIntake = {
        ...baseIntake,
        messages: [
          ...baseIntake.messages,
          {
            id: "msg-l-1",
            role: "user" as const,
            content: "Around JLPT N4 level.",
            orderIndex: 1,
            createdAt: "2026-12-03T19:01:00.000Z",
          },
          {
            id: "msg-l-2",
            role: "assistant" as const,
            content: "Great—what concrete outcome do you want to reach?",
            orderIndex: 2,
            createdAt: "2026-12-03T19:01:02.000Z",
          },
        ],
      };
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          await streamGate;
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: updatedIntake.messages[2].content })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({
                message: updatedIntake.messages[2],
                intake: updatedIntake,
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

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () => {
      await generateGate;
      return HttpResponse.json(
        {
          ...baseIntake,
          draftPath: sampleDraftPath,
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
        },
        { status: 202 },
      );
    });

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    // Bounded clarify chat container with no empty Draft Path column
    expect(await screen.findByText(/help you improve your japanese/i)).toBeInTheDocument();
    expect(container.querySelector('[data-slot="clarify-chat-container"]')).not.toBeNull();
    expect(screen.queryByRole("region", { name: /draft path preview/i })).not.toBeInTheDocument();

    // Send via Enter in composer -> shows animated 3-dot thinking indicator (no static "Thinking…")
    const replyBox = screen.getByLabelText(/your reply/i);
    await user.type(replyBox, "Around JLPT N4 level.{Enter}");

    await waitFor(() => {
      expect(container.querySelector('[data-slot="intake-thinking-indicator"]')).not.toBeNull();
    });
    expect(screen.queryByText("Thinking…")).not.toBeInTheDocument();

    releaseStream();
    expect(
      await screen.findByText("Great—what concrete outcome do you want to reach?"),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-slot="intake-thinking-indicator"]')).toBeNull();

    // Click Generate Draft Path -> dedicated centered animated loading card appears (no skeleton) until resolved
    await user.click(screen.getByRole("button", { name: /generate draft path/i }));
    await waitFor(() => {
      expect(container.querySelector('[data-slot="draft-path-generating"]')).not.toBeNull();
    });
    const generatingSection = container.querySelector(
      '[data-slot="draft-path-generating"]',
    ) as HTMLElement;
    expect(generatingSection).toHaveClass("flex", "flex-1", "items-center", "justify-center");
    expect(generatingSection.querySelectorAll('[data-slot="skeleton-bar"]')).toHaveLength(0);
    expect(screen.getByText(/building your draft path/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Turning your Intake conversation into ordered Chapters, Study Briefs, and verified Resources.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/this usually takes a few minutes.*leave this page.*sidebar/i),
    ).toBeInTheDocument();
    expect(
      within(generatingSection).getByText(DRAFT_GENERATING_STEPS[0].label, { selector: "li span" }),
    ).toBeInTheDocument();

    releaseGenerate();
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(container.querySelector('[data-slot="draft-path-generating"]')).toBeNull();
  });

  it("renders Stage 2 Clarify in Today's two-column layout with conversation/composer in main and Intake Brief, message count, and actions in the right rail", async () => {
    const intakeId = "intake-clarify-2col";
    const clarifyIntake = {
      id: intakeId,
      topic: "Kubernetes security",
      status: "in_progress" as const,
      brief: {
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        goal: "Secure multi-tenant Kubernetes clusters",
        currentBaseline: "Runs EKS workloads in staging",
        inScope: ["Network policies", "RBAC"],
        outOfScope: [],
        constraints: [],
        preferredFormats: ["Labs"],
        readyToGenerate: false,
      },
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-2c-0",
          role: "assistant" as const,
          content:
            "Let's design your Kubernetes security Path, tailored for Intermediate experience, 5–8h per week, and a Hands-on focus. What clusters do you operate?",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(clarifyIntake),
    );

    const { container, router, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    expect(await screen.findByText(/what clusters do you operate/i)).toBeInTheDocument();

    const layout = container.querySelector('[data-slot="clarify-layout"]');
    expect(layout).not.toBeNull();
    expect(layout).toHaveAttribute("data-viewport-lock", "always");
    expect(layout).toHaveClass(
      "flex",
      "min-h-0",
      "flex-1",
      "flex-col",
      "wide:flex-row",
      "wide:gap-12",
    );

    // Main column: stepper, heading, contained-scroll conversation, and pinned composer
    const main = within(layout as HTMLElement).getByRole("main");
    expect(main).toHaveClass(
      "flex",
      "min-h-0",
      "w-full",
      "max-w-[var(--column)]",
      "flex-1",
      "flex-col",
    );
    expect(within(main).getByRole("navigation", { name: /intake progress/i })).toBeInTheDocument();
    expect(
      within(main).getByRole("heading", { level: 1, name: "Intake: Kubernetes security" }),
    ).toBeInTheDocument();
    expect(main.querySelector('[data-slot="clarify-chat-container"]')).not.toBeNull();
    expect(main.querySelector('[data-slot="intake-message-scroll"]')).not.toBeNull();
    expect(main.querySelector('[data-slot="intake-message-flow"]')).toBeNull();
    expect(within(main).getByLabelText(/your reply/i)).toBeInTheDocument();

    // Right rail: wide-only bottom-anchored scrollable ledger with message count, Intake Brief, Generate Draft Path, All drafts, Discard draft
    const rail = screen.getByRole("complementary", { name: /intake summary/i });
    expect(rail).toHaveClass(
      "hidden",
      "wide:flex",
      "wide:flex-col",
      "wide:min-h-0",
      "wide:w-[var(--ledger)]",
      "wide:flex-none",
      "wide:overflow-y-auto",
      "wide:overscroll-contain",
    );
    expect(rail).not.toHaveClass("wide:block", "wide:justify-end", "justify-end");

    const railAnchor = rail.firstElementChild as HTMLElement | null;
    expect(railAnchor).not.toBeNull();
    expect(railAnchor).toHaveClass("mt-auto");
    expect(railAnchor).not.toHaveClass("justify-end");
    expect(within(railAnchor as HTMLElement).getByText("Messages")).toBeInTheDocument();
    expect(
      within(railAnchor as HTMLElement).getByRole("region", { name: "Intake Brief" }),
    ).toBeInTheDocument();
    expect(
      within(railAnchor as HTMLElement).getByRole("region", { name: /intake actions/i }),
    ).toBeInTheDocument();
    expect(within(rail).getByText("Messages")).toBeInTheDocument();
    expect(within(rail).getByText("1")).toBeInTheDocument();

    const briefSection = within(rail).getByRole("region", { name: "Intake Brief" });
    expect(within(briefSection).getByText("Experience")).toBeInTheDocument();
    expect(within(briefSection).getByText("Intermediate")).toBeInTheDocument();
    expect(within(briefSection).getByText("Weekly pace")).toBeInTheDocument();
    expect(within(briefSection).getByText("5–8h")).toBeInTheDocument();
    expect(within(briefSection).getByText("Learning focus")).toBeInTheDocument();
    expect(within(briefSection).getByText("Hands-on")).toBeInTheDocument();
    expect(
      within(briefSection).getByText("Secure multi-tenant Kubernetes clusters"),
    ).toBeInTheDocument();

    const actions = within(rail).getByRole("region", { name: /intake actions/i });
    expect(within(actions).getByRole("button", { name: /generate draft path/i })).toBeEnabled();
    const allDraftsBtn = within(actions).getByRole("button", { name: /all drafts/i });
    expect(allDraftsBtn).toBeEnabled();
    expect(within(actions).getByRole("button", { name: /discard draft/i })).toBeEnabled();

    await user.click(allDraftsBtn);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
      expect(router.state.location.search).toEqual({});
    });
  });

  it("recovers from Turn 1 opener failure with a Retry opening message button while keeping the composer enabled", async () => {
    const intakeId = "intake-opener-fail-1";
    let openerCalls = 0;

    const emptyIntake = {
      id: intakeId,
      topic: "Distributed consensus",
      status: "in_progress" as const,
      brief: {
        experience: "Beginner",
        pace: null,
        focus: null,
        goal: null,
        currentBaseline: null,
        inScope: [],
        outOfScope: [],
        constraints: [],
        preferredFormats: [],
        readyToGenerate: false,
      },
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    const openedIntake = {
      ...emptyIntake,
      messages: [
        {
          id: "msg-retry-0",
          role: "assistant" as const,
          content: "Let's design your Distributed consensus Path. What systems have you built?",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:05.000Z",
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(openerCalls >= 2 ? openedIntake : emptyIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/opener`, async () => {
      openerCalls += 1;
      if (openerCalls === 1) {
        return honoErrorResponse(503, "AI_UNAVAILABLE", "Temporary AI outage");
      }
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: openedIntake.messages[0].content })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({
                message: openedIntake.messages[0],
                intake: openedIntake,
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

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/temporary ai outage/i);
    const retryBtn = within(alert).getByRole("button", { name: /retry opening message/i });
    expect(retryBtn).toBeEnabled();

    // Composer remains enabled even when Turn 1 opener fails
    expect(screen.getByLabelText(/your reply/i)).toBeEnabled();

    await user.click(retryBtn);
    expect(await screen.findByText(/what systems have you built\?/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /retry opening message/i }),
    ).not.toBeInTheDocument();
  });

  it("preserves busy and disabled states on Stage 2 Clarify rail actions while discarding and handles read-only Intakes cleanly", async () => {
    const activeId = "intake-clarify-busy";
    const completedId = "intake-clarify-readonly";
    let releaseDiscard: () => void = () => {};
    const discardGate = new Promise<void>((resolve) => {
      releaseDiscard = resolve;
    });

    const activeIntake = {
      id: activeId,
      topic: "TypeScript type systems",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-b-0",
          role: "assistant" as const,
          content: "What type-level problems do you want to solve?",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    const completedIntake = {
      ...activeIntake,
      id: completedId,
      status: "completed" as const,
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${activeId}`, async () =>
      HttpResponse.json(activeIntake),
    );
    registerAllOrigins("get", `/api/v1/intakes/${completedId}`, async () =>
      HttpResponse.json(completedIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${activeId}/discard`, async () => {
      await discardGate;
      return HttpResponse.json({ ...activeIntake, status: "discarded" });
    });

    const first = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${activeId}`],
      user: learner,
    });

    const rail = await screen.findByRole("complementary", { name: /intake summary/i });
    const generateBtn = within(rail).getByRole("button", { name: /generate draft path/i });
    const allDraftsBtn = within(rail).getByRole("button", { name: /all drafts/i });
    const discardBtn = within(rail).getByRole("button", { name: /discard draft/i });

    await first.user.click(discardBtn);

    expect(discardBtn).toBeDisabled();
    expect(discardBtn).toHaveAttribute("aria-busy", "true");
    expect(generateBtn).toBeDisabled();
    expect(allDraftsBtn).toBeDisabled();

    releaseDiscard();
    await waitFor(() => {
      expect(first.router.state.location.pathname).toBe("/new");
      expect(first.router.state.location.search).toEqual({});
    });
    first.unmount();

    // Read-only Stage 2 renders Start a new Intake + All drafts without Generate or Discard
    await renderAppRoutes({
      initialEntries: [`/new?intakeId=${completedId}`],
      user: learner,
    });

    const readonlyRail = await screen.findByRole("complementary", { name: /intake summary/i });
    expect(within(readonlyRail).getByRole("button", { name: /start a new intake/i })).toBeEnabled();
    expect(within(readonlyRail).getByRole("button", { name: /all drafts/i })).toBeEnabled();
    expect(
      within(readonlyRail).queryByRole("button", { name: /generate draft path/i }),
    ).not.toBeInTheDocument();
    expect(
      within(readonlyRail).queryByRole("button", { name: /discard draft/i }),
    ).not.toBeInTheDocument();
  });
});

describe("DraftPathGeneratingView and DraftPathRefiningBanner server-reported progress", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders server-reported stages and live k of N Chapter progress without fake stage timers, and cleans up elapsed timer on unmount", () => {
    vi.useFakeTimers();

    const { container, rerender, unmount } = render(
      <DraftPathGeneratingView
        chaptersCompleted={null}
        chaptersTotal={null}
        generationStage="planning_blueprint"
      />,
    );
    const section = container.querySelector('[data-slot="draft-path-generating"]') as HTMLElement;
    const card = container.querySelector('[data-slot="draft-path-generating-card"]') as HTMLElement;
    const elapsed = container.querySelector('[data-slot="draft-path-elapsed"]') as HTMLElement;

    expect(section).toHaveClass("flex", "flex-1", "items-center", "justify-center");
    expect(card).toHaveClass("border-rule", "bg-paper-2", "rounded-md", "border");
    expect(section.querySelectorAll('[data-slot="skeleton-bar"]')).toHaveLength(0);
    expect(elapsed).toHaveTextContent("0s");

    const getStates = () =>
      Array.from(section.querySelectorAll("ol > li")).map((li) =>
        li.getAttribute("data-step-state"),
      );

    // planning_blueprint: step 1 active, no chapter counter yet
    expect(getStates()).toEqual(["current", "pending", "pending"]);
    expect(
      container.querySelector('[data-slot="draft-path-chapter-progress"]'),
    ).not.toBeInTheDocument();

    // Advancing elapsed time by 20s does NOT fake-advance stages when server is still in planning_blueprint
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(getStates()).toEqual(["current", "pending", "pending"]);
    expect(elapsed).toHaveTextContent("20s");

    // Server reports expanding_chapters (2 of 6)
    rerender(
      <DraftPathGeneratingView
        chaptersCompleted={2}
        chaptersTotal={6}
        generationStage="expanding_chapters"
      />,
    );
    expect(getStates()).toEqual(["complete", "current", "pending"]);
    expect(container.querySelector('[data-slot="draft-path-chapter-progress"]')).toHaveTextContent(
      "2 of 6 Chapters",
    );

    // Server reports verifying_resources (6 of 6)
    rerender(
      <DraftPathGeneratingView
        chaptersCompleted={6}
        chaptersTotal={6}
        generationStage="verifying_resources"
      />,
    );
    expect(getStates()).toEqual(["complete", "complete", "current"]);
    expect(container.querySelector('[data-slot="draft-path-chapter-progress"]')).toHaveTextContent(
      "6 of 6 Chapters",
    );

    // Server reports repairing_chapters (4 of 6) -> reveals step 4 as current
    rerender(
      <DraftPathGeneratingView
        chaptersCompleted={4}
        chaptersTotal={6}
        generationStage="repairing_chapters"
      />,
    );
    expect(getStates()).toEqual(["complete", "complete", "complete", "current"]);
    expect(
      screen.getByText("Repairing Chapter links", { selector: "li span" }),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-slot="draft-path-chapter-progress"]')).toHaveTextContent(
      "4 of 6 Chapters",
    );

    // Unmount cleans up elapsed interval timer
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("falls back gracefully when progress fields are null/absent, computes elapsed time from startedAt, and shows Attempt X of 3", () => {
    vi.useFakeTimers();
    const now = new Date("2026-12-05T12:00:30.000Z");
    vi.setSystemTime(now);

    const started20sAgo = new Date(now.getTime() - 20_000).toISOString();
    const { container, rerender, unmount } = render(
      <DraftPathGeneratingView attempts={2} startedAt={started20sAgo} />,
    );

    expect(container.querySelector('[data-slot="draft-path-elapsed"]')).toHaveTextContent("20s");
    expect(screen.getByText(/attempt 2 of 3/i)).toBeInTheDocument();
    expect(
      screen.getByText(/this usually takes a few minutes.*leave this page.*sidebar/i),
    ).toBeInTheDocument();

    // Absent generationStage falls back cleanly to step 1 without k of N progress
    const states = Array.from(container.querySelectorAll("ol > li")).map((li) =>
      li.getAttribute("data-step-state"),
    );
    expect(states).toEqual(["current", "pending", "pending"]);
    expect(
      container.querySelector('[data-slot="draft-path-chapter-progress"]'),
    ).not.toBeInTheDocument();

    // Future startedAt clamps elapsed time to 0s and hides Attempt X of 3 on attempt 1
    const futureStartedAt = new Date(now.getTime() + 10_000).toISOString();
    rerender(
      <DraftPathGeneratingView
        attempts={1}
        chaptersCompleted={null}
        chaptersTotal={null}
        generationStage={null}
        startedAt={futureStartedAt}
      />,
    );
    expect(container.querySelector('[data-slot="draft-path-elapsed"]')).toHaveTextContent("0s");
    expect(screen.queryByText(/attempt \d+ of 3/i)).not.toBeInTheDocument();

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("renders DraftPathRefiningBanner with server stage label and inline k of N progress, falling back gracefully when absent", () => {
    const { container, rerender } = render(
      <DraftPathRefiningBanner
        chaptersCompleted={2}
        chaptersTotal={5}
        generationStage="expanding_chapters"
      />,
    );

    const banner = container.querySelector(
      '[data-slot="draft-path-refining-banner"]',
    ) as HTMLElement;
    expect(banner).toHaveTextContent(/expanding chapters & study briefs/i);
    expect(banner.querySelector('[data-slot="draft-path-chapter-progress"]')).toHaveTextContent(
      "2 of 5 Chapters",
    );

    // Graceful fallback when progress fields are null/absent
    rerender(<DraftPathRefiningBanner generationProgress={null} />);
    expect(banner).toHaveTextContent("Updating Draft Path…");
    expect(
      banner.querySelector('[data-slot="draft-path-chapter-progress"]'),
    ).not.toBeInTheDocument();
  });

  it("renders rich generationProgress metrics, retry/repair explanations, null fallback, and Intake Brief recap with Horizon & Depth", () => {
    const brief = {
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on labs",
      goal: "Master Kubernetes RBAC and network policies",
      currentBaseline: "Runs single-cluster workloads",
      horizon: "6 weeks",
      depth: "Operational mastery",
      inScope: ["RBAC", "NetworkPolicy"],
      outOfScope: ["Multi-cluster federation"],
      constraints: ["Free docs only"],
      preferredFormats: ["docs", "labs"],
      structurePreference: "linear" as const,
      readyToGenerate: true,
    };

    const { container, rerender } = render(
      <DraftPathGeneratingView
        attempts={2}
        brief={brief}
        chaptersCompleted={3}
        chaptersTotal={6}
        generationProgress={{
          draftTitle: null,
          sourcesFound: 14,
          totalUrls: 12,
          verifiedUrls: 7,
          keptUrls: 6,
          droppedUrls: 1,
          blueprintRetryReason: "topology_invalid",
          repairingChapterCount: null,
          repairReason: null,
          chapters: [],
          updatedAt: "2026-12-15T12:00:10.000Z",
        }}
        generationStage="verifying_resources"
        startedAt={new Date().toISOString()}
      />,
    );

    expect(container.querySelector('[data-slot="draft-path-sources-found"]')).toHaveTextContent(
      "14 sources found",
    );
    expect(container.querySelector('[data-slot="draft-path-url-progress"]')).toHaveTextContent(
      "Verified 7 / 12 links",
    );
    expect(container.querySelector('[data-slot="draft-path-retry-reason"]')).toHaveTextContent(
      /prerequisite links between Chapters/i,
    );

    const recap = container.querySelector('[data-slot="draft-path-brief-recap"]') as HTMLElement;
    expect(recap).toBeInTheDocument();
    expect(recap).toHaveClass("wide:w-[var(--ledger)]", "w-full");
    expect(within(recap).getByText("Intake Brief")).toBeInTheDocument();
    expect(within(recap).getByText("Horizon")).toBeInTheDocument();
    expect(within(recap).getByText("6 weeks")).toBeInTheDocument();
    expect(within(recap).getByText("Depth")).toBeInTheDocument();
    expect(within(recap).getByText("Operational mastery")).toBeInTheDocument();
    expect(
      within(recap).getByText("Master Kubernetes RBAC and network policies"),
    ).toBeInTheDocument();

    // Pass 3b repairing_chapters + repairReason + repairingChapterCount
    rerender(
      <DraftPathGeneratingView
        attempts={1}
        brief={brief}
        chaptersCompleted={4}
        chaptersTotal={6}
        generationProgress={{
          draftTitle: null,
          sourcesFound: 18,
          totalUrls: 12,
          verifiedUrls: 12,
          keptUrls: 9,
          droppedUrls: 3,
          blueprintRetryReason: null,
          repairingChapterCount: 2,
          repairReason: "verification_quality",
          chapters: [],
          updatedAt: "2026-12-15T12:00:25.000Z",
        }}
        generationStage="repairing_chapters"
        startedAt={new Date().toISOString()}
      />,
    );

    expect(container.querySelector('[data-slot="draft-path-repair-summary"]')).toHaveTextContent(
      "Repairing 2 Chapters",
    );
    expect(container.querySelector('[data-slot="draft-path-repair-reason"]')).toHaveTextContent(
      /unreachable or homepage-only links/i,
    );

    // Graceful null fallback keeps checklist + recap clean with zero metric noise
    rerender(
      <DraftPathGeneratingView
        attempts={1}
        brief={brief}
        chaptersCompleted={null}
        chaptersTotal={null}
        generationProgress={null}
        generationStage="planning_blueprint"
        startedAt={new Date().toISOString()}
      />,
    );
    expect(container.querySelector('[data-slot="draft-path-sources-found"]')).toBeNull();
    expect(container.querySelector('[data-slot="draft-path-url-progress"]')).toBeNull();
    expect(container.querySelector('[data-slot="draft-path-repair-summary"]')).toBeNull();
    expect(container.querySelector('[data-slot="draft-path-blueprint-outline"]')).toBeNull();
  });

  it("renders live emerging Path blueprint outline with all Chapter statuses, tabular-mono Step counts, Stage 3 reused Chapters, Pass 1 retry reset, and reduced-motion classes", () => {
    const { container, rerender } = render(
      <DraftPathGeneratingView
        attempts={1}
        chaptersCompleted={1}
        chaptersTotal={4}
        generationProgress={{
          draftTitle: "Application Security Mastery",
          sourcesFound: 6,
          totalUrls: null,
          verifiedUrls: null,
          keptUrls: null,
          droppedUrls: null,
          blueprintRetryReason: null,
          repairingChapterCount: null,
          repairReason: null,
          chapters: [
            {
              key: "ch-1",
              title: "HTTP & Browser Foundations",
              targetStepCount: 3,
              stepCount: 3,
              status: "reused",
            },
            {
              key: "ch-2",
              title: "Authentication Hardening",
              targetStepCount: 4,
              stepCount: 5,
              status: "expanded",
            },
            {
              key: "ch-3",
              title: "Authorization & Access Control",
              targetStepCount: 3,
              stepCount: null,
              status: "expanding",
            },
            {
              key: "ch-4",
              title: "Supply Chain Integrity",
              targetStepCount: 2,
              stepCount: null,
              status: "pending",
            },
          ],
          updatedAt: "2026-12-15T12:00:12.000Z",
        }}
        generationStage="expanding_chapters"
        startedAt={new Date().toISOString()}
      />,
    );

    const outline = container.querySelector(
      '[data-slot="draft-path-blueprint-outline"]',
    ) as HTMLElement;
    expect(outline).toBeInTheDocument();
    expect(container.querySelector('[data-slot="draft-path-blueprint-title"]')).toHaveTextContent(
      "Application Security Mastery",
    );

    const rows = Array.from(
      outline.querySelectorAll('[data-slot="draft-path-blueprint-chapter"]'),
    ) as HTMLElement[];
    expect(rows).toHaveLength(4);

    // Reused Stage 3 chapter shows Reused and preserved Step count in tabular mono
    expect(rows[0]).toHaveAttribute("data-chapter-key", "ch-1");
    expect(rows[0]).toHaveAttribute("data-chapter-status", "reused");
    expect(rows[0]).toHaveTextContent("HTTP & Browser Foundations");
    expect(rows[0]?.querySelector('[data-slot="draft-path-chapter-status"]')).toHaveTextContent(
      "Reused",
    );
    const reusedSteps = rows[0]?.querySelector('[data-slot="draft-path-chapter-steps"]');
    expect(reusedSteps).toHaveTextContent("3 Steps");
    expect(reusedSteps?.querySelector(".font-mono.tabular-nums")).toHaveTextContent("3");

    // Expanded chapter shows actual synthesized stepCount (5 Steps vs target 4)
    expect(rows[1]).toHaveAttribute("data-chapter-status", "expanded");
    expect(rows[1]?.querySelector('[data-slot="draft-path-chapter-status"]')).toHaveTextContent(
      "Expanded",
    );
    expect(rows[1]?.querySelector('[data-slot="draft-path-chapter-steps"]')).toHaveTextContent(
      "5 Steps",
    );

    // Expanding chapter shows active spinner (with kora-spinner reduced-motion class) and target Step count
    expect(rows[2]).toHaveAttribute("data-chapter-status", "expanding");
    expect(rows[2]?.querySelector('[data-slot="draft-path-chapter-status"]')).toHaveTextContent(
      "Expanding",
    );
    expect(rows[2]?.querySelector('[data-slot="draft-path-chapter-steps"]')).toHaveTextContent(
      "~3 Steps",
    );
    expect(rows[2]?.querySelector(".kora-spinner")).not.toBeNull();

    // Pending chapter shows Queued and reduced-motion-safe transition class
    expect(rows[3]).toHaveAttribute("data-chapter-status", "pending");
    expect(rows[3]?.querySelector('[data-slot="draft-path-chapter-status"]')).toHaveTextContent(
      "Queued",
    );
    expect(rows[3]).toHaveClass("motion-reduce:transition-none");

    // Pass 3b repairing + ready states
    rerender(
      <DraftPathGeneratingView
        attempts={1}
        chaptersCompleted={3}
        chaptersTotal={4}
        generationProgress={{
          draftTitle: "Application Security Mastery",
          sourcesFound: 11,
          totalUrls: 8,
          verifiedUrls: 8,
          keptUrls: 6,
          droppedUrls: 2,
          blueprintRetryReason: null,
          repairingChapterCount: 1,
          repairReason: "verification_quality",
          chapters: [
            {
              key: "ch-1",
              title: "HTTP & Browser Foundations",
              targetStepCount: 3,
              stepCount: 3,
              status: "reused",
            },
            {
              key: "ch-2",
              title: "Authentication Hardening",
              targetStepCount: 4,
              stepCount: 5,
              status: "ready",
            },
            {
              key: "ch-3",
              title: "Authorization & Access Control",
              targetStepCount: 3,
              stepCount: 3,
              status: "repairing",
            },
            {
              key: "ch-4",
              title: "Supply Chain Integrity",
              targetStepCount: 2,
              stepCount: 2,
              status: "ready",
            },
          ],
          updatedAt: "2026-12-15T12:00:25.000Z",
        }}
        generationStage="repairing_chapters"
        startedAt={new Date().toISOString()}
      />,
    );

    const updatedRows = Array.from(
      container.querySelectorAll('[data-slot="draft-path-blueprint-chapter"]'),
    ) as HTMLElement[];
    expect(
      updatedRows[1]?.querySelector('[data-slot="draft-path-chapter-status"]'),
    ).toHaveTextContent("Ready");
    expect(
      updatedRows[2]?.querySelector('[data-slot="draft-path-chapter-status"]'),
    ).toHaveTextContent("Repairing");
    expect(updatedRows[2]?.querySelector(".kora-spinner")).not.toBeNull();
    expect(
      updatedRows[3]?.querySelector('[data-slot="draft-path-chapter-status"]'),
    ).toHaveTextContent("Ready");

    // Pass 1 retry resets draftTitle: null and chapters: [] cleanly
    rerender(
      <DraftPathGeneratingView
        attempts={2}
        chaptersCompleted={null}
        chaptersTotal={null}
        generationProgress={{
          draftTitle: null,
          sourcesFound: 0,
          totalUrls: null,
          verifiedUrls: null,
          keptUrls: null,
          droppedUrls: null,
          blueprintRetryReason: "topology_invalid",
          repairingChapterCount: null,
          repairReason: null,
          chapters: [],
          updatedAt: "2026-12-15T12:00:30.000Z",
        }}
        generationStage="planning_blueprint"
        startedAt={new Date().toISOString()}
      />,
    );
    expect(container.querySelector('[data-slot="draft-path-blueprint-outline"]')).toBeNull();
    expect(container.querySelector('[data-slot="draft-path-blueprint-title"]')).toBeNull();
    expect(container.querySelector('[data-slot="draft-path-retry-reason"]')).toHaveTextContent(
      /prerequisite links/i,
    );
  });

  it("renders DraftPathRefiningBanner with live A / B links and Repairing K Chapters", () => {
    const { container, rerender } = render(
      <DraftPathRefiningBanner
        chaptersCompleted={4}
        chaptersTotal={4}
        generationProgress={{
          draftTitle: null,
          sourcesFound: 10,
          totalUrls: 9,
          verifiedUrls: 5,
          keptUrls: 4,
          droppedUrls: 1,
          blueprintRetryReason: null,
          repairingChapterCount: null,
          repairReason: null,
          chapters: [],
          updatedAt: "2026-12-15T12:00:15.000Z",
        }}
        generationStage="verifying_resources"
      />,
    );

    const banner = container.querySelector(
      '[data-slot="draft-path-refining-banner"]',
    ) as HTMLElement;
    expect(banner.querySelector('[data-slot="draft-path-url-progress"]')).toHaveTextContent(
      "5 / 9 links",
    );

    rerender(
      <DraftPathRefiningBanner
        chaptersCompleted={3}
        chaptersTotal={4}
        generationProgress={{
          draftTitle: null,
          sourcesFound: 12,
          totalUrls: 9,
          verifiedUrls: 9,
          keptUrls: 7,
          droppedUrls: 2,
          blueprintRetryReason: null,
          repairingChapterCount: 1,
          repairReason: "expansion_failed",
          chapters: [],
          updatedAt: "2026-12-15T12:00:20.000Z",
        }}
        generationStage="repairing_chapters"
      />,
    );
    expect(banner.querySelector('[data-slot="draft-path-repair-summary"]')).toHaveTextContent(
      "Repairing 1 Chapter",
    );
  });
});

describe("Async Draft Path polling and failure recovery on /new", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("polls GET /api/v1/intakes/:id every 1.5s while generating, shows Attempt X of 3, and stops polling immediately once settled", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const intakeId = "intake-poll-1";
    let getCount = 0;

    const baseIntake = {
      id: intakeId,
      topic: "Rust Async",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-poll-0",
          role: "assistant" as const,
          content: "What are your Rust goals?",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    const startedAt = new Date().toISOString();

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      getCount += 1;
      if (getCount === 1) {
        return HttpResponse.json(baseIntake);
      }
      if (getCount === 2) {
        return HttpResponse.json({
          ...baseIntake,
          generationStatus: "generating",
          generationStage: "expanding_chapters",
          generationChaptersCompleted: 3,
          generationChaptersTotal: 8,
          generationAttempts: 2,
          generationStartedAt: startedAt,
        });
      }
      return HttpResponse.json({
        ...baseIntake,
        draftPath: sampleDraftPath,
        generationStatus: "idle",
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
        generationAttempts: 2,
        generationError: null,
        generationStartedAt: null,
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () =>
      HttpResponse.json(
        {
          ...baseIntake,
          generationStatus: "generating",
          generationStage: "planning_blueprint",
          generationChaptersCompleted: null,
          generationChaptersTotal: null,
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: startedAt,
        },
        { status: 202 },
      ),
    );

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    await screen.findByText("What are your Rust goals?");
    expect(getCount).toBe(1);

    await user.click(screen.getByRole("button", { name: /generate draft path/i }));

    expect(await screen.findByText(/building your draft path/i)).toBeInTheDocument();
    expect(screen.queryByText(/attempt \d+ of 3/i)).not.toBeInTheDocument();

    // Advance 1500ms -> poll #1 returns generating with attempt 2 + expanding_chapters (3 of 8)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText(/attempt 2 of 3/i)).toBeInTheDocument();
    expect(container.querySelector('[data-slot="draft-path-chapter-progress"]')).toHaveTextContent(
      "3 of 8 Chapters",
    );
    expect(getCount).toBe(2);

    // Advance another 1500ms -> poll #2 returns idle with draftPath
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(getCount).toBe(3);

    // Advance 9000ms more -> polling has stopped completely
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9000);
    });
    expect(getCount).toBe(3);
  });

  it("displays generationError cleanly with a one-click Retry button when failed and stops polling", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const intakeId = "intake-failed-1";
    let getCount = 0;
    let generateCalls = 0;

    const failedIntake = {
      id: intakeId,
      topic: "System Design",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "failed" as const,
      generationAttempts: 3,
      generationError: "Draft Path generation timed out. Please retry.",
      generationStartedAt: null,
      messages: [
        {
          id: "m-fail-0",
          role: "assistant" as const,
          content: "What scale do you want to design for?",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      getCount += 1;
      if (generateCalls === 0) {
        return HttpResponse.json(failedIntake);
      }
      return HttpResponse.json({
        ...failedIntake,
        draftPath: sampleDraftPath,
        generationStatus: "idle",
        generationAttempts: 1,
        generationError: null,
        generationStartedAt: null,
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () => {
      generateCalls += 1;
      return HttpResponse.json(
        {
          ...failedIntake,
          generationStatus: "generating",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: new Date().toISOString(),
        },
        { status: 202 },
      );
    });

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    expect(
      await screen.findByText("Draft Path generation timed out. Please retry."),
    ).toBeInTheDocument();
    const retryBtn = screen.getByRole("button", { name: /^retry$/i });
    expect(retryBtn).toBeEnabled();

    // No polling while failed
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(getCount).toBe(1);

    // Click Retry -> triggers POST /generate (202) -> shows generating view -> poll settles
    await user.click(retryBtn);
    expect(generateCalls).toBe(1);
    expect(await screen.findByText(/building your draft path/i)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
  });

  it("stops polling Intake A and clears generating view when switching directly to ?intakeId=B", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let pollACount = 0;

    const generatingA = {
      id: "intake-gen-a",
      topic: "Rust Async",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "generating" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: new Date().toISOString(),
      messages: [
        {
          id: "m-ga-0",
          role: "assistant" as const,
          content: "What async runtime?",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    const idleB = {
      id: "intake-idle-b",
      topic: "PostgreSQL Tuning",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-ib-0",
          role: "assistant" as const,
          content: "What queries are slow?",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", "/api/v1/intakes/intake-gen-a", async () => {
      pollACount += 1;
      return HttpResponse.json(generatingA);
    });
    registerAllOrigins("get", "/api/v1/intakes/intake-idle-b", async () =>
      HttpResponse.json(idleB),
    );

    const { router } = await renderAppRoutes({
      initialEntries: ["/new?intakeId=intake-gen-a"],
      user: learner,
    });

    expect(await screen.findByText(/building your draft path/i)).toBeInTheDocument();
    const countBeforeSwitch = pollACount;

    await act(async () => {
      await router.navigate({ to: "/new", search: { intakeId: "intake-idle-b" } });
    });

    expect(await screen.findByText("What queries are slow?")).toBeInTheDocument();
    expect(screen.queryByText(/building your draft path/i)).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(pollACount).toBe(countBeforeSwitch);
  });

  it("transitions from chat-triggered SSE done (generationStatus: 'generating') into 1.5s polling and Stage 3 Review Draft Path", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const intakeId = "intake-turn4-async";
    let getCount = 0;
    const startedAt = new Date().toISOString();

    const baseIntake = {
      id: intakeId,
      topic: "PostgreSQL Tuning",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-t4-0",
          role: "assistant" as const,
          content: "What queries are slow?",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    const generatingIntake = {
      ...baseIntake,
      generationStatus: "generating" as const,
      generationAttempts: 1,
      generationStartedAt: startedAt,
      messages: [
        ...baseIntake.messages,
        {
          id: "m-t4-1",
          role: "user" as const,
          content: "Hands-on labs and official docs.",
          orderIndex: 1,
          createdAt: "2026-12-05T12:01:00.000Z",
        },
        {
          id: "m-t4-2",
          role: "assistant" as const,
          content: "Got it—building your Draft Path now.",
          orderIndex: 2,
          createdAt: "2026-12-05T12:01:01.000Z",
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      getCount += 1;
      if (getCount === 1) {
        return HttpResponse.json(baseIntake);
      }
      if (getCount === 2) {
        return HttpResponse.json({
          ...generatingIntake,
          generationAttempts: 2,
        });
      }
      return HttpResponse.json({
        ...generatingIntake,
        draftPath: sampleDraftPath,
        generationStatus: "idle",
        generationAttempts: 2,
        generationError: null,
        generationStartedAt: null,
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'event: chunk\ndata: {"delta":"Got it—building your Draft Path now."}\n\n',
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({
                message: generatingIntake.messages[2],
                intake: generatingIntake,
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

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    await screen.findByText("What queries are slow?");
    expect(getCount).toBe(1);

    await user.type(screen.getByLabelText(/your reply/i), "Hands-on labs and official docs.");
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    expect(await screen.findByText(/building your draft path/i)).toBeInTheDocument();
    expect(getCount).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText(/attempt 2 of 3/i)).toBeInTheDocument();
    expect(getCount).toBe(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(getCount).toBe(3);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(getCount).toBe(3);
  });

  it("keeps Stage 3 DraftPathPreview visible with non-blocking banner (elapsed + attempt) and disables actions during Regenerate", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const now = new Date("2026-12-05T12:00:10.000Z");
    vi.setSystemTime(now);
    const started5sAgo = new Date(now.getTime() - 5000).toISOString();

    const intakeId = "intake-stage3-regen";
    let getCount = 0;

    const revisedDraft = {
      ...sampleDraftPath,
      title: "Rust Async Internals (Regenerated)",
    };

    const baseStage3 = {
      id: intakeId,
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: sampleDraftPath,
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-s3-0",
          role: "assistant" as const,
          content: "Here is your Draft Path.",
          orderIndex: 0,
          createdAt: "2026-12-05T11:55:00.000Z",
        },
      ],
      createdAt: "2026-12-05T11:55:00.000Z",
      updatedAt: "2026-12-05T11:55:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      getCount += 1;
      if (getCount === 1) {
        return HttpResponse.json(baseStage3);
      }
      if (getCount === 2) {
        return HttpResponse.json({
          ...baseStage3,
          generationStatus: "generating",
          generationStage: "expanding_chapters",
          generationChaptersCompleted: 2,
          generationChaptersTotal: 4,
          generationAttempts: 2,
          generationStartedAt: started5sAgo,
        });
      }
      return HttpResponse.json({
        ...baseStage3,
        draftPath: revisedDraft,
        generationStatus: "idle",
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
        generationAttempts: 2,
        generationError: null,
        generationStartedAt: null,
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () =>
      HttpResponse.json(
        {
          ...baseStage3,
          generationStatus: "generating",
          generationStage: "planning_blueprint",
          generationChaptersCompleted: null,
          generationChaptersTotal: null,
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: started5sAgo,
        },
        { status: 202 },
      ),
    );

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByText("The Future trait and Poll")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^regenerate$/i }));

    // Existing DraftPathPreview stays visible and inspectable (does NOT blank out to DraftPathGeneratingView)
    expect(screen.queryByText(/building your draft path/i)).not.toBeInTheDocument();
    expect(screen.getByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByText("The Future trait and Poll")).toBeInTheDocument();

    // Non-blocking generating status banner shows server-anchored elapsed time (5s)
    const banner = container.querySelector(
      '[data-slot="draft-path-refining-banner"]',
    ) as HTMLElement;
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveClass("border-rule", "rounded-md", "border");
    expect(banner.querySelector('[data-slot="draft-path-elapsed"]')).toHaveTextContent("5s");
    expect(screen.queryByText(/attempt \d+ of 3/i)).not.toBeInTheDocument();

    // Start Path, Regenerate, and Refine with chat are all disabled while generating
    expect(screen.getByRole("button", { name: /start path/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /regenerate/i })).toBeDisabled();
    for (const refineBtn of screen.getAllByRole("button", { name: /refine with chat/i })) {
      expect(refineBtn).toBeDisabled();
    }

    // Advance 1.5s -> poll #1 returns attempt 2 + expanding_chapters (2 of 4) (elapsed = 6s or 7s)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText(/attempt 2 of 3/i)).toBeInTheDocument();
    expect(banner).toHaveTextContent(/expanding chapters & study briefs/i);
    expect(banner.querySelector('[data-slot="draft-path-chapter-progress"]')).toHaveTextContent(
      "2 of 4 Chapters",
    );
    expect(banner.querySelector('[data-slot="draft-path-elapsed"]')).toHaveTextContent("6s");

    // Advance 1.5s -> poll #2 settles to regenerated Draft Path and re-enables actions
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText("Rust Async Internals (Regenerated)")).toBeInTheDocument();
    expect(
      container.querySelector('[data-slot="draft-path-refining-banner"]'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start path/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /^regenerate$/i })).toBeEnabled();
    for (const refineBtn of screen.getAllByRole("button", { name: /refine with chat/i })) {
      expect(refineBtn).toBeEnabled();
    }
  });

  it("handles async Stage 3 Refine with chat SSE handoff, preserves preview, disables actions, and polls to updated draft", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const now = new Date("2026-12-05T12:10:00.000Z");
    vi.setSystemTime(now);
    const startedAt = now.toISOString();

    const intakeId = "intake-stage3-refine-async";
    let getCount = 0;

    const refinedDraft = {
      ...sampleDraftPath,
      title: "Rust Async Internals (Refined)",
    };

    const baseStage3 = {
      id: intakeId,
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: sampleDraftPath,
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-sr-0",
          role: "assistant" as const,
          content: "Here is your Draft Path.",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    const generatingAfterChat = {
      ...baseStage3,
      generationStatus: "generating" as const,
      generationAttempts: 1,
      generationStartedAt: startedAt,
      messages: [
        ...baseStage3.messages,
        {
          id: "m-sr-1",
          role: "user" as const,
          content: "Add a hands-on benchmark step",
          orderIndex: 1,
          createdAt: "2026-12-05T12:10:00.000Z",
        },
        {
          id: "m-sr-2",
          role: "assistant" as const,
          content: "I'll add a hands-on benchmark step and update your Draft Path.",
          orderIndex: 2,
          createdAt: "2026-12-05T12:10:01.000Z",
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      getCount += 1;
      if (getCount === 1) {
        return HttpResponse.json(baseStage3);
      }
      if (getCount === 2) {
        return HttpResponse.json({
          ...generatingAfterChat,
          generationAttempts: 2,
        });
      }
      return HttpResponse.json({
        ...generatingAfterChat,
        draftPath: refinedDraft,
        generationStatus: "idle",
        generationAttempts: 2,
        generationError: null,
        generationStartedAt: null,
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'event: chunk\ndata: {"delta":"I\'ll add a hands-on benchmark step and update your Draft Path."}\n\n',
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({
                message: generatingAfterChat.messages[2],
                intake: generatingAfterChat,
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

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();

    const [openRefineBtn] = screen.getAllByRole("button", { name: /refine with chat/i });
    await user.click(openRefineBtn as HTMLElement);

    await user.type(await screen.findByLabelText(/your reply/i), "Add a hands-on benchmark step");
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    expect(
      await screen.findByText("I'll add a hands-on benchmark step and update your Draft Path."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/your reply/i)).toBeDisabled();

    // Close the sheet -> Stage 3 keeps preview visible with non-blocking generating banner & disabled actions
    await user.click(screen.getByRole("button", { name: /close refinement chat/i }));

    expect(screen.getByText("Rust Async Internals")).toBeInTheDocument();
    expect(container.querySelector('[data-slot="draft-path-refining-banner"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start path/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /regenerate/i })).toBeDisabled();
    for (const refineBtn of screen.getAllByRole("button", { name: /refine with chat/i })) {
      expect(refineBtn).toBeDisabled();
    }

    // Poll #1 -> Attempt 2 of 3
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText(/attempt 2 of 3/i)).toBeInTheDocument();

    // Poll #2 -> Settled with refined Draft Path
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText("Rust Async Internals (Refined)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start path/i })).toBeEnabled();
  });

  it("preserves previous Stage 3 DraftPathPreview on failure, renders inline alarm banner with Retry, and recovers via POST /generate", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const intakeId = "intake-stage3-failed";
    let generateCalls = 0;

    const recoveredDraft = {
      ...sampleDraftPath,
      title: "Rust Async Internals (Recovered)",
    };

    const failedStage3 = {
      id: intakeId,
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: sampleDraftPath,
      generationStatus: "failed" as const,
      generationAttempts: 3,
      generationError: "Draft Path generation timed out. Please retry.",
      generationStartedAt: null,
      messages: [
        {
          id: "m-sf-0",
          role: "assistant" as const,
          content: "Here is your Draft Path.",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      if (generateCalls === 0) {
        return HttpResponse.json(failedStage3);
      }
      return HttpResponse.json({
        ...failedStage3,
        draftPath: recoveredDraft,
        generationStatus: "idle",
        generationAttempts: 1,
        generationError: null,
        generationStartedAt: null,
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () => {
      generateCalls += 1;
      return HttpResponse.json(
        {
          ...failedStage3,
          generationStatus: "generating",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: new Date().toISOString(),
        },
        { status: 202 },
      );
    });

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    // Previous DraftPathPreview remains intact & inspectable alongside inline alarm banner
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByText("The Future trait and Poll")).toBeInTheDocument();
    const failedBanner = container.querySelector(
      '[data-slot="draft-generation-failed"]',
    ) as HTMLElement;
    expect(failedBanner).toBeInTheDocument();
    expect(failedBanner).toHaveClass("border-alarm", "bg-alarm-wash", "text-alarm");
    expect(failedBanner).toHaveTextContent("Draft Path generation timed out. Please retry.");

    const retryBtn = screen.getByRole("button", { name: /^retry$/i });
    expect(retryBtn).toBeEnabled();
    expect(screen.getByRole("button", { name: /start path/i })).toBeEnabled();

    await user.click(retryBtn);
    expect(generateCalls).toBe(1);

    // Non-blocking generating banner appears while previous draft remains visible
    expect(container.querySelector('[data-slot="draft-path-refining-banner"]')).toBeInTheDocument();
    expect(screen.getByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start path/i })).toBeDisabled();

    // Poll settles to recovered Draft Path
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(await screen.findByText("Rust Async Internals (Recovered)")).toBeInTheDocument();
    expect(
      container.querySelector('[data-slot="draft-generation-failed"]'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start path/i })).toBeEnabled();
  });

  it("clears Stage 1 errorMessage and transient UI state when navigating directly from /new to /new?intakeId=B", async () => {
    const intakeB = {
      id: "intake-b-stage1-leak",
      topic: "Rust Async Internals",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-b-0",
          role: "assistant" as const,
          content: "What async runtime do you use in Rust?",
          orderIndex: 0,
          createdAt: "2026-12-05T10:05:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:05:00.000Z",
      updatedAt: "2026-12-05T10:05:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () =>
      HttpResponse.json({
        intakes: [
          {
            id: intakeB.id,
            topic: intakeB.topic,
            status: "in_progress",
            messageCount: 1,
            hasDraftPath: false,
            draftPathTitle: null,
            generationStatus: "failed",
            generationAttempts: 1,
            generationError: "Draft B failed earlier",
            generationStartedAt: null,
            createdAt: intakeB.createdAt,
            updatedAt: intakeB.updatedAt,
          },
        ],
      }),
    );
    registerAllOrigins("get", `/api/v1/intakes/${intakeB.id}`, async () =>
      HttpResponse.json(intakeB),
    );
    registerAllOrigins("post", "/api/v1/intakes", async () =>
      honoErrorResponse(429, "AI_QUOTA_EXCEEDED", "Stage 1 AI quota reached"),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/new"],
      user: learner,
    });

    await user.type(await screen.findByLabelText(/what do you want to learn/i), "Distributed SQL");
    await user.click(screen.getByRole("button", { name: "Start Intake" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Stage 1 AI quota reached");

    const sidebarDraftB = await screen.findByRole("link", { name: /Rust Async Internals/i });
    await user.click(sidebarDraftB);

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ intakeId: intakeB.id });
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Intake: Rust Async Internals" }),
    ).toBeInTheDocument();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("scopes in-flight POST /generate and POST /start mutations to their target intakeId across ?intakeId=A -> ?intakeId=B navigation", async () => {
    let generateAResolved = false;
    let resolveGenerateA!: () => void;
    const generateGateA = new Promise<void>((resolve) => {
      resolveGenerateA = resolve;
    });

    let resolveStartA!: () => void;
    const startGateA = new Promise<void>((resolve) => {
      resolveStartA = resolve;
    });

    const intakeA = {
      id: "intake-race-a",
      topic: "Kubernetes Security",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-ra-0",
          role: "assistant" as const,
          content: "Tell me about your Kubernetes clusters.",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    const intakeB = {
      id: "intake-race-b",
      topic: "Rust Async Internals",
      status: "in_progress" as const,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-rb-0",
          role: "assistant" as const,
          content: "What async runtime do you use in Rust?",
          orderIndex: 0,
          createdAt: "2026-12-05T10:05:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:05:00.000Z",
      updatedAt: "2026-12-05T10:05:00.000Z",
    };

    const intakeC = {
      id: "intake-race-c",
      topic: "Distributed Tracing",
      status: "in_progress" as const,
      draftPath: sampleDraftPath,
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-rc-0",
          role: "assistant" as const,
          content: "Here is your Distributed Tracing Draft Path.",
          orderIndex: 0,
          createdAt: "2026-12-05T10:06:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:06:00.000Z",
      updatedAt: "2026-12-05T10:06:00.000Z",
    };

    const intakesList = {
      intakes: [
        {
          id: intakeA.id,
          topic: intakeA.topic,
          status: "in_progress" as const,
          messageCount: 1,
          hasDraftPath: false,
          draftPathTitle: null,
          generationStatus: "idle" as const,
          generationAttempts: 0,
          generationError: null,
          generationStartedAt: null,
          createdAt: intakeA.createdAt,
          updatedAt: intakeA.updatedAt,
        },
        {
          id: intakeB.id,
          topic: intakeB.topic,
          status: "in_progress" as const,
          messageCount: 1,
          hasDraftPath: false,
          draftPathTitle: null,
          generationStatus: "failed" as const,
          generationAttempts: 1,
          generationError: "Previous failure on B",
          generationStartedAt: null,
          createdAt: intakeB.createdAt,
          updatedAt: intakeB.updatedAt,
        },
        {
          id: intakeC.id,
          topic: intakeC.topic,
          status: "in_progress" as const,
          messageCount: 1,
          hasDraftPath: true,
          draftPathTitle: sampleDraftPath.title,
          generationStatus: "idle" as const,
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
          createdAt: intakeC.createdAt,
          updatedAt: intakeC.updatedAt,
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () =>
      HttpResponse.json({
        intakes: intakesList.intakes.map((item) =>
          item.id === intakeA.id && generateAResolved
            ? {
                ...item,
                generationStatus: "generating" as const,
                generationAttempts: 1,
                generationStartedAt: "2026-12-05T10:10:00.000Z",
              }
            : item,
        ),
      }),
    );
    registerAllOrigins("get", `/api/v1/intakes/${intakeA.id}`, async () =>
      HttpResponse.json(
        generateAResolved
          ? {
              ...intakeA,
              generationStatus: "generating",
              generationAttempts: 1,
              generationStartedAt: "2026-12-05T10:10:00.000Z",
            }
          : intakeA,
      ),
    );
    registerAllOrigins("get", `/api/v1/intakes/${intakeB.id}`, async () =>
      HttpResponse.json(intakeB),
    );
    registerAllOrigins("get", `/api/v1/intakes/${intakeC.id}`, async () =>
      HttpResponse.json(intakeC),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeA.id}/generate`, async () => {
      await generateGateA;
      generateAResolved = true;
      return HttpResponse.json(
        {
          ...intakeA,
          generationStatus: "generating",
          generationAttempts: 1,
          generationStartedAt: "2026-12-05T10:10:00.000Z",
        },
        { status: 202 },
      );
    });
    registerAllOrigins("post", `/api/v1/intakes/${intakeC.id}/start`, async () => {
      await startGateA;
      return HttpResponse.json(
        {
          pathId: "path-race-c",
          intakeId: intakeC.id,
          title: sampleDraftPath.title,
          description: sampleDraftPath.description,
        },
        { status: 201 },
      );
    });

    const { user, router } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeA.id}`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Intake: Kubernetes Security" }),
    ).toBeInTheDocument();

    // 1. Start POST /intake-race-a/generate while on Intake A
    await user.click(screen.getByRole("button", { name: "Generate Draft Path" }));

    // Switch directly to Intake B via sidebar Draft Paths link while A's generate is in flight
    const sidebarDraftB = await screen.findByRole("link", { name: /Rust Async Internals/i });
    await user.click(sidebarDraftB);

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ intakeId: intakeB.id });
    });

    // While A's generate is STILL pending, Intake B renders its Clarify chat (not A's generating view) and enabled actions
    expect(
      await screen.findByRole("heading", { level: 1, name: "Intake: Rust Async Internals" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Building your Draft Path/i)).not.toBeInTheDocument();
    expect(screen.getByText("What async runtime do you use in Rust?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate Draft Path" })).toBeEnabled();

    // Resolve Intake A's in-flight POST /generate -> Intake B must stay intact
    await act(async () => {
      resolveGenerateA();
    });

    await waitFor(() => {
      expect(screen.queryByText(/Building your Draft Path/i)).not.toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 1, name: "Intake: Rust Async Internals" }),
      ).toBeInTheDocument();
      expect(screen.getByText("What async runtime do you use in Rust?")).toBeInTheDocument();
    });

    // 2. Now test in-flight POST /start on Intake C -> switch to Intake B -> resolve Start C -> B must stay mounted
    const sidebarDraftC = await screen.findByRole("link", { name: /Distributed Tracing/i });
    await user.click(sidebarDraftC);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Intake: Distributed Tracing" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start Path" }));

    await user.click(await screen.findByRole("link", { name: /Rust Async Internals/i }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ intakeId: intakeB.id });
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Intake: Rust Async Internals" }),
    ).toBeInTheDocument();

    await act(async () => {
      resolveStartA();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(router.state.location.pathname).toBe("/new");
    expect(router.state.location.search).toEqual({ intakeId: intakeB.id });
    expect(
      screen.getByRole("heading", { level: 1, name: "Intake: Rust Async Internals" }),
    ).toBeInTheDocument();

    // 3. Returning to Intake A still hydrates A's generating state cleanly from cache
    await user.click(await screen.findByRole("link", { name: /Kubernetes Security/i }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Intake: Kubernetes Security" }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Building your Draft Path/i)).toBeInTheDocument();
  });

  it("promotes inline and right-rail Generate Draft Path CTAs when readyToGenerate is true and keeps right-rail escape hatch when false", async () => {
    const intakeId = "intake-ready-cta-1";
    let step = 0;

    const baseBrief = {
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
      goal: "Master Kubernetes network policies",
      currentBaseline: null as string | null,
      inScope: [] as string[],
      outOfScope: [] as string[],
      constraints: [] as string[],
      preferredFormats: [] as string[],
      readyToGenerate: false,
    };

    const initialIntake = {
      id: intakeId,
      topic: "Kubernetes network policies",
      status: "in_progress" as const,
      brief: baseBrief,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [] as Array<{
        id: string;
        role: "user" | "assistant";
        content: string;
        orderIndex: number;
        createdAt: string;
      }>,
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    const openedIntake = {
      ...initialIntake,
      messages: [
        {
          id: "msg-r-0",
          role: "assistant" as const,
          content: "What clusters and CNI plugins do you run today?",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:01.000Z",
        },
      ],
    };

    const readyBrief = {
      ...baseBrief,
      currentBaseline: "Runs EKS with AWS VPC CNI",
      inScope: ["Cilium", "NetworkPolicy egress rules"],
      readyToGenerate: true,
    };

    const readyIntake = {
      ...openedIntake,
      brief: readyBrief,
      messages: [
        ...openedIntake.messages,
        {
          id: "msg-r-1",
          role: "user" as const,
          content: "I run EKS and want Cilium and egress rules.",
          orderIndex: 1,
          createdAt: "2026-12-05T10:01:00.000Z",
        },
        {
          id: "msg-r-2",
          role: "assistant" as const,
          content:
            "Scope recap: Cilium and egress rules on EKS. Ready to generate whenever you are.",
          orderIndex: 2,
          createdAt: "2026-12-05T10:01:02.000Z",
        },
      ],
    };

    const pivotedBrief = {
      ...readyBrief,
      goal: "Switch to Envoy gateway routing",
      inScope: ["Envoy Gateway"],
      readyToGenerate: false,
    };

    const pivotedIntake = {
      ...readyIntake,
      brief: pivotedBrief,
      messages: [
        ...readyIntake.messages,
        {
          id: "msg-r-3",
          role: "user" as const,
          content: "Actually, switch to Envoy gateway instead.",
          orderIndex: 3,
          createdAt: "2026-12-05T10:02:00.000Z",
        },
        {
          id: "msg-r-4",
          role: "assistant" as const,
          content: "Understood—what Envoy gateway features do you want to cover?",
          orderIndex: 4,
          createdAt: "2026-12-05T10:02:02.000Z",
        },
      ],
    };

    let generateCalls = 0;

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      if (step === 0) return HttpResponse.json(initialIntake);
      if (step === 1) return HttpResponse.json(readyIntake);
      return HttpResponse.json(pivotedIntake);
    });
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/opener`, async () => {
      // Fail Turn 1 opener once to inspect messages.length === 0 disabled state cleanly
      return honoErrorResponse(503, "AI_UNAVAILABLE", "Temporary error");
    });
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      step += 1;
      const target = step === 1 ? readyIntake : pivotedIntake;
      const latestAssistant = target.messages.at(-1);
      if (!latestAssistant) {
        throw new Error("Expected assistant message");
      }
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(`event: brief\ndata: ${JSON.stringify({ brief: target.brief })}\n\n`),
          );
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: latestAssistant.content })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: latestAssistant, intake: target })}\n\n`,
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
      generateCalls += 1;
      return HttpResponse.json(
        {
          ...readyIntake,
          draftPath: sampleDraftPath,
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
        },
        { status: 202 },
      );
    });

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    // Before Turn 1 has any messages, right-rail Generate Draft Path is line variant and disabled
    const rail = await screen.findByRole("complementary", { name: /intake summary/i });
    const railGenerateBtnBefore = within(rail).getByRole("button", {
      name: /generate draft path/i,
    });
    expect(railGenerateBtnBefore).toBeDisabled();
    expect(railGenerateBtnBefore).toHaveClass("border-rule-strong");
    expect(container.querySelector('[data-slot="intake-ready-cta"]')).toBeNull();

    // Turn 1 reply sets readyToGenerate: true -> inline primary CTA appears + rail promotes to variant="go"
    await user.type(
      screen.getByLabelText(/your reply/i),
      "I run EKS and want Cilium and egress rules.",
    );
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    expect(await screen.findByText(/scope recap/i)).toBeInTheDocument();
    const inlineCta = container.querySelector('[data-slot="intake-ready-cta"]') as HTMLElement;
    expect(inlineCta).not.toBeNull();
    const inlineBtn = within(inlineCta).getByRole("button", { name: /generate draft path/i });
    expect(inlineBtn).toBeEnabled();
    expect(inlineBtn).toHaveClass("bg-accent");

    const railGenerateBtnReady = within(rail).getByRole("button", {
      name: /generate draft path/i,
    });
    expect(railGenerateBtnReady).toBeEnabled();
    expect(railGenerateBtnReady).toHaveClass("bg-accent");
    expect(within(rail).getByText("Ready")).toBeInTheDocument();

    // Scope pivot flips readyToGenerate back to false -> inline CTA disappears, rail reverts to line variant (enabled since messages.length > 0)
    await user.type(
      screen.getByLabelText(/your reply/i),
      "Actually, switch to Envoy gateway instead.",
    );
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    expect(
      await screen.findByText(/what envoy gateway features do you want to cover\?/i),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-slot="intake-ready-cta"]')).toBeNull();
    const railGenerateBtnPivoted = within(rail).getByRole("button", {
      name: /generate draft path/i,
    });
    expect(railGenerateBtnPivoted).toBeEnabled();
    expect(railGenerateBtnPivoted).toHaveClass("border-rule-strong");
    expect(railGenerateBtnPivoted).not.toHaveClass("bg-accent");
    expect(within(rail).queryByText("Ready")).not.toBeInTheDocument();

    // Escape hatch works when clicked
    await user.click(railGenerateBtnPivoted);
    await waitFor(() => {
      expect(generateCalls).toBe(1);
    });
  });

  it("does not show DraftPathRefiningBanner during Stage 3 Q&A streaming and surfaces quick-revision /generate errors cleanly", async () => {
    const intakeId = "intake-stage3-qa-vs-chip";
    let releaseQaStream!: () => void;
    const qaGate = new Promise<void>((resolve) => {
      releaseQaStream = resolve;
    });
    let generateCalls = 0;

    const stage3Intake = {
      id: intakeId,
      topic: "Rust async internals",
      status: "in_progress" as const,
      draftPath: sampleDraftPath,
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "m-qa-0",
          role: "assistant" as const,
          content: "Here is your Draft Path.",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    const afterQaIntake = {
      ...stage3Intake,
      messages: [
        ...stage3Intake.messages,
        {
          id: "m-qa-1",
          role: "user" as const,
          content: "Is Step 2 hands-on or a Quiz?",
          orderIndex: 1,
          createdAt: "2026-12-05T12:01:00.000Z",
        },
        {
          id: "m-qa-2",
          role: "assistant" as const,
          content: "Step 2 uses manual completion so you build an executor hands-on.",
          orderIndex: 2,
          createdAt: "2026-12-05T12:01:02.000Z",
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(stage3Intake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode('event: chunk\ndata: {"delta":"Step 2 uses manual completion "}\n\n'),
          );
          await qaGate;
          controller.enqueue(
            encoder.encode(
              'event: chunk\ndata: {"delta":"so you build an executor hands-on."}\n\n',
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({
                message: afterQaIntake.messages[2],
                intake: afterQaIntake,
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
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () => {
      generateCalls += 1;
      return honoErrorResponse(
        429,
        "AI_QUOTA_EXCEEDED",
        "AI quota reached for Draft Path generations (1/1).",
      );
    });

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();

    const [openRefineBtn] = screen.getAllByRole("button", { name: /refine with chat/i });
    await user.click(openRefineBtn as HTMLElement);

    // Sheet invites both questions and revisions
    expect(
      screen.getByPlaceholderText(/ask a question or request a revision/i),
    ).toBeInTheDocument();

    // Ask a Stage 3 Q&A question
    await user.type(screen.getByLabelText(/your reply/i), "Is Step 2 hands-on or a Quiz?");
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    // While Q&A reply is actively streaming, DraftPathRefiningBanner ("Updating Draft Path…") MUST NOT appear
    expect(await screen.findByText(/step 2 uses manual completion/i)).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="draft-path-refining-banner"]'),
    ).not.toBeInTheDocument();

    releaseQaStream();
    expect(
      await screen.findByText("Step 2 uses manual completion so you build an executor hands-on."),
    ).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="draft-path-refining-banner"]'),
    ).not.toBeInTheDocument();
    expect(generateCalls).toBe(0);

    // Quick-revision chip calls POST /generate directly and surfaces errors cleanly inside the sheet
    await user.click(screen.getByRole("button", { name: "Add a capstone Step" }));
    expect(generateCalls).toBe(1);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/quota reached/i);
  });

  it("rolls back optimistic user message, restores composer input, and shows an error on abrupt SSE EOF without done/error", async () => {
    const intakeId = "intake-abrupt-eof-1";
    const initialIntake = {
      id: intakeId,
      topic: "Rust lifetimes",
      status: "in_progress" as const,
      brief: null,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-eof-0",
          role: "assistant" as const,
          content: "What is your Rust background?",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(initialIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('event: chunk\ndata: {"delta":"Partial token "}\n\n'));
          controller.close();
        },
      });
      return new HttpResponse(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
      });
    });

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    const composer = await screen.findByLabelText(/your reply/i);
    await user.type(composer, "I use TypeScript daily and want to learn lifetimes.");
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/streaming reply ended unexpectedly/i);
    expect(
      screen.queryByText("I use TypeScript daily and want to learn lifetimes.", {
        selector: "div, p, span",
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/your reply/i)).toHaveValue(
      "I use TypeScript daily and want to learn lifetimes.",
    );
  });

  it("re-attempts Turn 1 opener cleanly after failing and navigating via All drafts -> Resume", async () => {
    const intakeId = "intake-opener-resume-retry";
    let openerCalls = 0;

    const emptyIntake = {
      id: intakeId,
      topic: "Distributed consensus",
      status: "in_progress" as const,
      brief: null,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    const openedIntake = {
      ...emptyIntake,
      messages: [
        {
          id: "msg-resumed-0",
          role: "assistant" as const,
          content: "Welcome back! What distributed systems concepts have you explored?",
          orderIndex: 0,
          createdAt: "2026-12-05T10:01:00.000Z",
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () =>
      HttpResponse.json({
        intakes: [
          {
            id: intakeId,
            topic: emptyIntake.topic,
            status: "in_progress",
            messageCount: openerCalls >= 2 ? 1 : 0,
            hasDraftPath: false,
            draftPathTitle: null,
            generationStatus: "idle",
            generationAttempts: 0,
            generationError: null,
            generationStartedAt: null,
            createdAt: emptyIntake.createdAt,
            updatedAt: emptyIntake.updatedAt,
          },
        ],
      }),
    );
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(openerCalls >= 2 ? openedIntake : emptyIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/opener`, async () => {
      openerCalls += 1;
      if (openerCalls === 1) {
        return honoErrorResponse(503, "AI_UNAVAILABLE", "Temporary AI outage");
      }
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: openedIntake.messages[0].content })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({
                message: openedIntake.messages[0],
                intake: openedIntake,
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

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(/temporary ai outage/i);
    expect(openerCalls).toBe(1);

    await user.click(screen.getByRole("button", { name: /all drafts/i }));
    const resumeBtn = await screen.findByRole("button", { name: /^resume$/i });
    await user.click(resumeBtn);

    expect(
      await screen.findByText("Welcome back! What distributed systems concepts have you explored?"),
    ).toBeInTheDocument();
    expect(openerCalls).toBe(2);
  });

  it("switches Stage 3 layout from 720px linear to full-width DraftSkillTreePreview via structurePreference chip and handles 0-overlap replacement diff & prefill chips", async () => {
    const intakeId = "intake-branch-adapt-1";
    const generatePayloads: Array<{ instruction?: string; structurePreference?: string }> = [];
    let messageCalls = 0;

    const linearIntake = {
      id: intakeId,
      topic: "AppSec Engineering",
      status: "in_progress" as const,
      brief: {
        goal: "Build AppSec depth",
        currentBaseline: "Web dev experience",
        inScope: ["XSS", "SQLi"],
        outOfScope: [],
        constraints: [],
        preferredFormats: ["docs"],
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        structurePreference: null,
        readyToGenerate: true,
      },
      draftPath: sampleDraftPath,
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-ba-0",
          role: "assistant" as const,
          content: "Here is your Draft Path.",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    const branchingDraft = {
      title: "AppSec Architecture",
      description: "Parallel browser and server hardening.",
      chapters: [
        {
          key: "core-foundations",
          title: "Core Foundations",
          description: "HTTP trust boundaries.",
          prerequisiteKeys: [],
          steps: [
            {
              title: "Map trust boundaries",
              studyBriefMarkdown: "Inspect requests and headers.",
              xp: 50,
              completionMode: "quiz" as const,
              resources: [],
            },
          ],
        },
        {
          key: "frontend-xss-defense",
          title: "Frontend XSS Defense",
          description: "Context encoding and CSP.",
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: "Enforce strict CSP",
              studyBriefMarkdown: "Configure nonce CSP.",
              xp: 50,
              completionMode: "manual" as const,
              resources: [],
            },
          ],
        },
        {
          key: "backend-api-hardening",
          title: "Backend API Hardening",
          description: "Query parameterization and authz.",
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: "Parameterize SQL queries",
              studyBriefMarkdown: "Use bound parameters.",
              xp: 50,
              completionMode: "quiz" as const,
              resources: [],
            },
          ],
        },
        {
          key: "security-review-capstone",
          title: "Security Review Capstone",
          description: "End-to-end threat model.",
          prerequisiteKeys: ["frontend-xss-defense", "backend-api-hardening"],
          steps: [
            {
              title: "Audit full-stack release",
              studyBriefMarkdown: "Ship hardened capstone.",
              xp: 100,
              completionMode: "manual" as const,
              resources: [],
            },
          ],
        },
      ],
    };

    let currentIntake: Omit<typeof linearIntake, "draftPath"> & {
      draftPath: DraftPathData;
    } = linearIntake;

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(currentIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async ({ request }) => {
      const body = (await request.json()) as {
        instruction?: string;
        structurePreference?: string;
      };
      generatePayloads.push(body);
      currentIntake = {
        ...currentIntake,
        draftPath: branchingDraft,
      };
      return HttpResponse.json(currentIntake, { status: 202 });
    });
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      messageCalls += 1;
      return honoErrorResponse(500, "UNEXPECTED", "Unexpected /messages call");
    });

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    // Linear Draft uses max-w-[720px] and accordion preview
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveClass("max-w-[720px]");
    expect(screen.queryByRole("region", { name: "Draft Path skill tree" })).not.toBeInTheDocument();

    // Open Refine with chat -> Split into parallel Branches passes structurePreference: "branching"
    await user.click(
      within(screen.getByRole("region", { name: "Intake actions" })).getByRole("button", {
        name: "Refine with chat",
      }),
    );
    await user.click(await screen.findByRole("button", { name: "Split into parallel Branches" }));

    expect(await screen.findByText("AppSec Architecture")).toBeInTheDocument();
    expect(generatePayloads).toEqual([
      expect.objectContaining({
        structurePreference: "branching",
      }),
    ]);

    // Draft Path updated status shows inside the open sheet
    expect(screen.getByRole("status")).toHaveTextContent("Draft Path updated");

    // Branching preset exposes depth & compact chips (not "Shorten to 3 Chapters") and prefill chip
    expect(
      screen.getByRole("button", { name: "Go deeper (more Chapters & Steps)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make it more compact" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Shorten to 3 Chapters" })).not.toBeInTheDocument();

    // Branching chip "Add a parallel Branch" prefills composer without sending an HTTP request
    await user.click(screen.getByRole("button", { name: "Add a parallel Branch" }));
    expect(screen.getByLabelText(/your reply/i)).toHaveValue("Add a parallel Branch covering ");
    expect(messageCalls).toBe(0);

    // Click View changes to close sheet -> main expands beyond 720px, renders DraftSkillTreePreview + summary + replacement banner
    await user.click(screen.getByRole("button", { name: "View changes" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("main")).not.toHaveClass("max-w-[720px]");
    expect(
      screen.getByText("Starts with 1 root Chapter · Up to 2 parallel Branches"),
    ).toBeInTheDocument();
    const replacedStatus = screen.getByText("Draft Path replaced with 4 Chapters");
    expect(replacedStatus).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("Draft Path replaced with 4 Chapters")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Draft Path skill tree" })).toBeInTheDocument();

    // Reopen Refine with chat and trigger "Make it more compact" quick-revision chip
    await user.click(
      within(screen.getByRole("region", { name: "Intake actions" })).getByRole("button", {
        name: "Refine with chat",
      }),
    );
    await user.click(await screen.findByRole("button", { name: "Make it more compact" }));
    await waitFor(() => {
      expect(generatePayloads).toHaveLength(2);
    });
    expect(generatePayloads[1]).toEqual({ instruction: "Make it more compact" });
  });

  it("supports Refine this Chapter prefill, preserves selectedChapterKey across incremental revision, and renders New/Rewired diff markers", async () => {
    const intakeId = "intake-branch-rev-1";

    const initialBranchingDraft = {
      title: "AppSec Architecture",
      description: "Parallel tracks for client and server defense.",
      chapters: [
        {
          key: "core-foundations",
          title: "Core Foundations",
          description: "HTTP basics.",
          prerequisiteKeys: [],
          steps: [
            {
              title: "Inspect HTTP headers",
              studyBriefMarkdown: "Review headers.",
              xp: 50,
              completionMode: "quiz" as const,
              resources: [],
            },
          ],
        },
        {
          key: "frontend-xss-defense",
          title: "Frontend XSS Defense",
          description: "Escape outputs & CSP.",
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: "Configure CSP nonces",
              studyBriefMarkdown: "Deploy nonce CSP.",
              xp: 50,
              completionMode: "manual" as const,
              resources: [],
            },
          ],
        },
        {
          key: "backend-api-hardening",
          title: "Backend API Hardening",
          description: "Bound SQL and authz checks.",
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: "Enforce API authz",
              studyBriefMarkdown: "Validate ownership checks.",
              xp: 50,
              completionMode: "manual" as const,
              resources: [],
            },
          ],
        },
        {
          key: "security-review-capstone",
          title: "Security Review Capstone",
          description: "Final merge review.",
          prerequisiteKeys: ["frontend-xss-defense", "backend-api-hardening"],
          steps: [
            {
              title: "Ship threat review",
              studyBriefMarkdown: "Complete audit.",
              xp: 100,
              completionMode: "manual" as const,
              resources: [],
            },
          ],
        },
      ],
    };

    const revisedBranchingDraft = {
      ...initialBranchingDraft,
      chapters: [
        initialBranchingDraft.chapters[0],
        initialBranchingDraft.chapters[1],
        initialBranchingDraft.chapters[2],
        {
          key: "supply-chain-hardening",
          title: "Supply Chain Hardening",
          description: "SBOMs and dependency verification.",
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: "Verify package provenance",
              studyBriefMarkdown: "Audit lockfiles and signatures.",
              xp: 75,
              completionMode: "manual" as const,
              resources: [],
            },
          ],
        },
        {
          ...initialBranchingDraft.chapters[3],
          prerequisiteKeys: [
            "frontend-xss-defense",
            "backend-api-hardening",
            "supply-chain-hardening",
          ],
        },
      ],
    };

    const baseIntake = {
      id: intakeId,
      topic: "AppSec Architecture",
      status: "in_progress" as const,
      brief: {
        goal: "Master AppSec",
        currentBaseline: "Full-stack dev",
        inScope: ["XSS", "Supply Chain"],
        outOfScope: [],
        constraints: [],
        preferredFormats: ["docs"],
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        structurePreference: "branching" as const,
        readyToGenerate: true,
      },
      draftPath: initialBranchingDraft,
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-br-0",
          role: "assistant" as const,
          content: "Here is your branching Draft Path.",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    };

    let currentIntake: Omit<typeof baseIntake, "draftPath" | "messages"> & {
      draftPath: DraftPathData;
      messages: Array<{
        id: string;
        role: "assistant" | "user";
        content: string;
        orderIndex: number;
        createdAt: string;
      }>;
    } = baseIntake;

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(currentIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async ({ request }) => {
      const { content } = (await request.json()) as { content: string };
      const encoder = new TextEncoder();
      const updated = {
        ...baseIntake,
        draftPath: revisedBranchingDraft,
        messages: [
          ...baseIntake.messages,
          {
            id: "msg-br-1",
            role: "user" as const,
            content,
            orderIndex: 1,
            createdAt: "2026-12-05T10:01:00.000Z",
          },
          {
            id: "msg-br-2",
            role: "assistant" as const,
            content: "Added Supply Chain Hardening as a parallel Branch before the capstone.",
            orderIndex: 2,
            createdAt: "2026-12-05T10:01:05.000Z",
          },
        ],
      };
      currentIntake = updated;

      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: updated.messages[2].content })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: draft\ndata: ${JSON.stringify({ draftPath: revisedBranchingDraft })}\n\n`,
            ),
          );
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: updated.messages[2], intake: updated })}\n\n`,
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

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    const tree = await screen.findByRole("region", { name: "Draft Path skill tree" });
    const inspector = screen.getByRole("complementary", { name: "Draft Chapter inspector" });

    // Stage 3 Draft Path stays document-scroll while matching wide inspector overflow containment
    expect(container.querySelector("[data-viewport-lock]")).toBeNull();
    expect(inspector).toHaveClass(
      "w-full",
      "wide:sticky",
      "wide:top-8",
      "wide:max-h-[calc(100dvh-5rem)]",
      "wide:overflow-x-hidden",
      "wide:overflow-y-auto",
      "wide:overscroll-contain",
    );
    expect(inspector).not.toHaveClass("max-w-[var(--column)]");
    const stepList = inspector.querySelector("ol");
    expect(stepList).toHaveClass("min-w-0");
    expect(stepList?.querySelector("li")).toHaveClass("min-w-0");

    // Select Frontend XSS Defense -> click "Refine this Chapter" -> sheet opens with prefilled & focused composer
    const xssNode = within(tree).getByRole("button", { name: /Frontend XSS Defense/i });
    await user.click(xssNode);
    expect(xssNode).toHaveAttribute("aria-pressed", "true");
    expect(
      within(inspector).getByRole("heading", { level: 3, name: "Frontend XSS Defense" }),
    ).toBeInTheDocument();

    await user.click(within(inspector).getByRole("button", { name: "Refine this Chapter" }));
    const sheet = await screen.findByRole("dialog", { name: "Refine Draft Path" });
    const composer = within(sheet).getByLabelText(/your reply/i);
    expect(composer).toHaveValue('Regarding "Frontend XSS Defense": ');

    await user.type(composer, "Add Supply Chain Hardening in parallel.");
    await user.click(within(sheet).getByRole("button", { name: /^send$/i }));

    expect(
      await within(sheet).findByText(
        "Added Supply Chain Hardening as a parallel Branch before the capstone.",
      ),
    ).toBeInTheDocument();
    expect(within(sheet).getByRole("status")).toHaveTextContent("Draft Path updated");

    await user.click(within(sheet).getByRole("button", { name: "View changes" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Incremental diff region & New/Rewired markers are shown while Frontend XSS Defense stays selected
    const diffRegion = screen.getByRole("region", { name: "Updated Draft Path" });
    expect(diffRegion).toHaveTextContent("Added: 1");
    expect(diffRegion).toHaveTextContent("Prerequisites updated: 1");

    const updatedTree = screen.getByRole("region", { name: "Draft Path skill tree" });
    expect(
      within(updatedTree).getByRole("button", { name: /Frontend XSS Defense/i }),
    ).toHaveAttribute("aria-pressed", "true");

    const supplyNode = within(updatedTree).getByRole("button", {
      name: /Supply Chain Hardening/i,
    });
    expect(supplyNode).toHaveTextContent("New");
    const capstoneNode = within(updatedTree).getByRole("button", {
      name: /Security Review Capstone/i,
    });
    expect(capstoneNode).toHaveTextContent("Rewired");

    // Selecting Rewired Capstone displays its prerequisite change note in Inspector
    await user.click(capstoneNode);
    expect(
      within(screen.getByRole("complementary", { name: "Draft Chapter inspector" })).getByText(
        "Prerequisites updated · Requires Frontend XSS Defense, Backend API Hardening, Supply Chain Hardening",
      ),
    ).toBeInTheDocument();
  });

  it("renders persisted and live-streaming Kora Markdown in Stage 2 Clarify and Stage 3 Refine sheet while keeping Learner messages plain text", async () => {
    const clarifyId = "intake-md-clarify";
    const stage3Id = "intake-md-stage3";
    let releaseClarifyStream!: () => void;
    const clarifyStreamGate = new Promise<void>((resolve) => {
      releaseClarifyStream = resolve;
    });
    let releaseStage3Stream!: () => void;
    const stage3StreamGate = new Promise<void>((resolve) => {
      releaseStage3Stream = resolve;
    });

    const clarifyIntake = {
      id: clarifyId,
      topic: "Rust Async Markdown",
      status: "in_progress" as const,
      brief: {
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        goal: null,
        currentBaseline: null,
        inScope: [],
        outOfScope: [],
        constraints: [],
        preferredFormats: [],
        readyToGenerate: false,
      },
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-md-0",
          role: "assistant" as const,
          content: [
            "## Scope Focus",
            "",
            "We can cover **Tokio** internals and `Pin<Box<T>>`:",
            "",
            "- Poll loops",
            "- Waker wakeups",
            "",
            "Read [Async Book](https://rust-lang.github.io/async-book/) or ignore [bad](javascript:alert(1)).",
          ].join("\n"),
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
        {
          id: "msg-md-1",
          role: "user" as const,
          content: "Keep **bold** raw and [not a link](https://example.com) verbatim.",
          orderIndex: 1,
          createdAt: "2026-12-05T10:01:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:01:00.000Z",
    };

    const stage3Intake = {
      ...clarifyIntake,
      id: stage3Id,
      draftPath: sampleDraftPath,
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${clarifyId}`, async () =>
      HttpResponse.json(clarifyIntake),
    );
    registerAllOrigins("get", `/api/v1/intakes/${stage3Id}`, async () =>
      HttpResponse.json(stage3Intake),
    );

    registerAllOrigins("post", `/api/v1/intakes/${clarifyId}/messages`, async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: "### Live Streaming\n\nFocus on **futures** and `tokio::spawn`." })}\n\n`,
            ),
          );
          await clarifyStreamGate;
          const updated = {
            ...clarifyIntake,
            messages: [
              ...clarifyIntake.messages,
              {
                id: "msg-md-2",
                role: "user" as const,
                content: "Let's dive into executors.",
                orderIndex: 2,
                createdAt: "2026-12-05T10:02:00.000Z",
              },
              {
                id: "msg-md-3",
                role: "assistant" as const,
                content: "### Live Streaming\n\nFocus on **futures** and `tokio::spawn`.",
                orderIndex: 3,
                createdAt: "2026-12-05T10:02:01.000Z",
              },
            ],
          };
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: updated.messages[3], intake: updated })}\n\n`,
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

    registerAllOrigins("post", `/api/v1/intakes/${stage3Id}/messages`, async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: "### Stage 3 Stream\n\nTry **Poll** drills." })}\n\n`,
            ),
          );
          await stage3StreamGate;
          const updated = {
            ...stage3Intake,
            messages: [
              ...stage3Intake.messages,
              {
                id: "msg-s3-2",
                role: "user" as const,
                content: "Explain chapter 1.",
                orderIndex: 2,
                createdAt: "2026-12-05T10:03:00.000Z",
              },
              {
                id: "msg-s3-3",
                role: "assistant" as const,
                content: "### Stage 3 Stream\n\nTry **Poll** drills.",
                orderIndex: 3,
                createdAt: "2026-12-05T10:03:01.000Z",
              },
            ],
          };
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: updated.messages[3], intake: updated })}\n\n`,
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
      initialEntries: [`/new?intakeId=${clarifyId}`],
      user: learner,
    });

    const chatSection = await screen.findByRole("region", { name: "Intake conversation" });
    expect(
      within(chatSection).getByRole("heading", { level: 3, name: "Scope Focus" }),
    ).toBeInTheDocument();
    const tokioStrong = within(chatSection).getByText("Tokio");
    expect(tokioStrong.tagName).toBe("STRONG");
    const codeEl = within(chatSection).getByText("Pin<Box<T>>");
    expect(codeEl.tagName).toBe("CODE");
    expect(within(chatSection).getByText("Poll loops").closest("ul")).not.toBeNull();
    const safeLink = within(chatSection).getByRole("link", { name: "Async Book" });
    expect(safeLink).toHaveAttribute("href", "https://rust-lang.github.io/async-book/");
    expect(safeLink).toHaveAttribute("target", "_blank");
    expect(safeLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(chatSection).queryByRole("link", { name: "bad" })).not.toBeInTheDocument();

    // Learner message stays verbatim plain text with break-words
    const learnerPara = within(chatSection).getByText(
      "Keep **bold** raw and [not a link](https://example.com) verbatim.",
    );
    expect(learnerPara.tagName).toBe("P");
    expect(learnerPara).toHaveClass("break-words");
    expect(within(chatSection).queryByRole("link", { name: "not a link" })).not.toBeInTheDocument();

    // Live-streaming Kora reply renders Markdown mid-stream
    await first.user.type(screen.getByLabelText(/your reply/i), "Let's dive into executors.");
    await first.user.click(screen.getByRole("button", { name: /^send$/i }));

    expect(
      await within(chatSection).findByRole("heading", { level: 4, name: "Live Streaming" }),
    ).toBeInTheDocument();
    expect(within(chatSection).getByText("futures").tagName).toBe("STRONG");
    expect(within(chatSection).getByText("tokio::spawn").tagName).toBe("CODE");

    releaseClarifyStream();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^send$/i })).toBeDisabled();
    });
    first.unmount();

    // Stage 3 Refine sheet renders persisted and live-streaming Kora Markdown
    const second = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${stage3Id}`],
      user: learner,
    });

    await second.user.click(await screen.findByRole("button", { name: "Refine with chat" }));
    const sheet = await screen.findByRole("dialog", { name: "Refine Draft Path" });
    expect(
      within(sheet).getByRole("heading", { level: 3, name: "Scope Focus" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("Tokio").tagName).toBe("STRONG");

    await second.user.type(within(sheet).getByLabelText(/your reply/i), "Explain chapter 1.");
    await second.user.click(within(sheet).getByRole("button", { name: /^send$/i }));

    expect(
      await within(sheet).findByRole("heading", { level: 4, name: "Stage 3 Stream" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("Poll").tagName).toBe("STRONG");

    releaseStage3Stream();
    await waitFor(() => {
      expect(within(sheet).getByRole("button", { name: /^send$/i })).toBeDisabled();
    });
  });

  it("supports smart stick-to-bottom, pauses when scrolled up, shows Jump to latest, and snaps on user send", async () => {
    const intakeId = "intake-smart-scroll-1";
    let turnCount = 0;
    let releaseFirstChunk!: () => void;
    const firstChunkGate = new Promise<void>((resolve) => {
      releaseFirstChunk = resolve;
    });
    let releaseFirstDone!: () => void;
    const firstDoneGate = new Promise<void>((resolve) => {
      releaseFirstDone = resolve;
    });
    let releaseSecondDone!: () => void;
    const secondDoneGate = new Promise<void>((resolve) => {
      releaseSecondDone = resolve;
    });

    const stage3Intake = {
      id: intakeId,
      topic: "Distributed systems",
      status: "in_progress" as const,
      brief: null,
      draftPath: sampleDraftPath,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-scroll-0",
          role: "assistant" as const,
          content: "First message in transcript.",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
        {
          id: "msg-scroll-1",
          role: "user" as const,
          content: "Second message in transcript.",
          orderIndex: 1,
          createdAt: "2026-12-05T10:01:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:01:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(stage3Intake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      turnCount += 1;
      const currentTurn = turnCount;
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          if (currentTurn === 1) {
            controller.enqueue(
              encoder.encode(
                `event: chunk\ndata: ${JSON.stringify({ delta: "First delta " })}\n\n`,
              ),
            );
            await firstChunkGate;
            controller.enqueue(
              encoder.encode(
                `event: chunk\ndata: ${JSON.stringify({ delta: "second delta." })}\n\n`,
              ),
            );
            await firstDoneGate;
            const updated = {
              ...stage3Intake,
              messages: [
                ...stage3Intake.messages,
                {
                  id: "msg-scroll-2",
                  role: "user" as const,
                  content: "User message 1",
                  orderIndex: 2,
                  createdAt: "2026-12-05T10:02:00.000Z",
                },
                {
                  id: "msg-scroll-3",
                  role: "assistant" as const,
                  content: "First delta second delta.",
                  orderIndex: 3,
                  createdAt: "2026-12-05T10:02:01.000Z",
                },
              ],
            };
            controller.enqueue(
              encoder.encode(
                `event: done\ndata: ${JSON.stringify({ message: updated.messages[3], intake: updated })}\n\n`,
              ),
            );
            controller.close();
            return;
          }

          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: "Follow-up reply." })}\n\n`,
            ),
          );
          await secondDoneGate;
          const updated = {
            ...stage3Intake,
            messages: [
              ...stage3Intake.messages,
              {
                id: "msg-scroll-4",
                role: "user" as const,
                content: "User message 2",
                orderIndex: 4,
                createdAt: "2026-12-05T10:03:00.000Z",
              },
              {
                id: "msg-scroll-5",
                role: "assistant" as const,
                content: "Follow-up reply.",
                orderIndex: 5,
                createdAt: "2026-12-05T10:03:01.000Z",
              },
            ],
          };
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: updated.messages[3], intake: updated })}\n\n`,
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

    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    await user.click(await screen.findByRole("button", { name: "Refine with chat" }));
    const sheet = await screen.findByRole("dialog", { name: "Refine Draft Path" });
    const scrollEl = sheet.querySelector('[data-slot="intake-message-scroll"]') as HTMLElement;
    expect(scrollEl).not.toBeNull();

    let mockScrollHeight = 1000;
    Object.defineProperty(scrollEl, "scrollHeight", {
      configurable: true,
      get: () => mockScrollHeight,
    });
    Object.defineProperty(scrollEl, "clientHeight", {
      configurable: true,
      get: () => 400,
    });

    expect(
      within(sheet).queryByRole("button", { name: /jump to latest/i }),
    ).not.toBeInTheDocument();

    // User scrolls up (> 48px away from bottom)
    scrollEl.scrollTop = 100;
    fireEvent.scroll(scrollEl);

    const jumpBtn = await within(sheet).findByRole("button", { name: /jump to latest/i });
    expect(jumpBtn).toHaveClass("border-rule-strong", "bg-paper", "text-ink", "rounded-md");
    expect(jumpBtn.className).not.toMatch(/shadow-|rounded-xl/);

    // Clicking "Jump to latest" snaps to bottom and hides the button
    await user.click(jumpBtn);
    expect(scrollEl.scrollTop).toBe(600);
    expect(
      within(sheet).queryByRole("button", { name: /jump to latest/i }),
    ).not.toBeInTheDocument();

    // While near bottom, streaming chunks keep scrollTop pinned to growing scrollHeight - clientHeight
    mockScrollHeight = 1150;
    await user.type(within(sheet).getByLabelText(/your reply/i), "User message 1");
    await user.click(within(sheet).getByRole("button", { name: /^send$/i }));
    expect(await within(sheet).findByText(/First delta/)).toBeInTheDocument();
    expect(scrollEl.scrollTop).toBe(750);

    // Scroll up mid-stream -> subsequent chunks do NOT force scroll back to bottom
    scrollEl.scrollTop = 120;
    fireEvent.scroll(scrollEl);
    expect(within(sheet).getByRole("button", { name: /jump to latest/i })).toBeInTheDocument();

    mockScrollHeight = 1320;
    releaseFirstChunk();
    expect(await within(sheet).findByText(/second delta\./)).toBeInTheDocument();
    expect(scrollEl.scrollTop).toBe(120);
    expect(within(sheet).getByRole("button", { name: /jump to latest/i })).toBeInTheDocument();

    releaseFirstDone();
    await waitFor(() => {
      expect(within(sheet).getByText("First delta second delta.")).toBeInTheDocument();
    });
    expect(scrollEl.scrollTop).toBe(120);

    // Sending a new user message snaps back to bottom and clears Jump to latest
    mockScrollHeight = 1500;
    await user.type(within(sheet).getByLabelText(/your reply/i), "User message 2");
    await user.click(within(sheet).getByRole("button", { name: /^send$/i }));

    await waitFor(() => {
      expect(scrollEl.scrollTop).toBe(1100);
    });
    expect(
      within(sheet).queryByRole("button", { name: /jump to latest/i }),
    ).not.toBeInTheDocument();

    releaseSecondDone();
    await waitFor(() => {
      expect(within(sheet).getByText("Follow-up reply.")).toBeInTheDocument();
    });
  });

  it("opens Brief & actions Radix Sheet in Stage 2 Clarify, keeps Scope ready CTA pinned above composer, and skips auto-scroll when read-only", async () => {
    const activeId = "intake-clarify-sheet-active";
    const readonlyId = "intake-clarify-sheet-readonly";
    let generateCalls = 0;

    const readyClarifyIntake = {
      id: activeId,
      topic: "Zero Trust Architecture",
      status: "in_progress" as const,
      brief: {
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        goal: "Implement mTLS and policy-based service auth",
        currentBaseline: "Runs Kubernetes services",
        inScope: ["SPIFFE/SPIRE", "Envoy RBAC"],
        outOfScope: [],
        constraints: [],
        preferredFormats: ["Labs"],
        readyToGenerate: true,
      },
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-cs-0",
          role: "assistant" as const,
          content: "Let's finalize your Zero Trust Architecture scope.",
          orderIndex: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
        {
          id: "msg-cs-1",
          role: "user" as const,
          content: "Focus on SPIFFE/SPIRE and Envoy.",
          orderIndex: 1,
          createdAt: "2026-12-05T10:01:00.000Z",
        },
      ],
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:01:00.000Z",
    };

    const readonlyClarifyIntake = {
      ...readyClarifyIntake,
      id: readonlyId,
      status: "completed" as const,
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${activeId}`, async () =>
      HttpResponse.json(readyClarifyIntake),
    );
    registerAllOrigins("get", `/api/v1/intakes/${readonlyId}`, async () =>
      HttpResponse.json(readonlyClarifyIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${activeId}/generate`, async () => {
      generateCalls += 1;
      return HttpResponse.json(
        {
          ...readyClarifyIntake,
          draftPath: sampleDraftPath,
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
        },
        { status: 202 },
      );
    });

    const first = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${activeId}`],
      user: learner,
    });

    expect(
      await screen.findByText("Let's finalize your Zero Trust Architecture scope."),
    ).toBeInTheDocument();

    // Sheet is closed by default so jsdom doesn't duplicate Brief/actions elements
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByRole("region", { name: "Intake Brief" })).toHaveLength(1);

    // Inline "Scope ready" CTA stays visible and shrink-0 above the composer
    const readyCta = first.container.querySelector('[data-slot="intake-ready-cta"]') as HTMLElement;
    expect(readyCta).not.toBeNull();
    expect(readyCta).toHaveClass("shrink-0");

    // "Brief & actions" header button opens the Radix Sheet with Intake Brief, count, and actions
    const briefActionsBtn = screen.getByRole("button", { name: "Brief & actions" });
    expect(briefActionsBtn).toHaveClass("wide:hidden");
    await first.user.click(briefActionsBtn);

    const sheet = await screen.findByRole("dialog", { name: "Brief & actions" });
    const sheetBody = sheet.querySelector(".overflow-y-auto") as HTMLElement | null;
    expect(sheetBody).not.toBeNull();
    expect(sheetBody).not.toHaveClass("justify-end", "mt-auto");
    expect(sheetBody?.firstElementChild).not.toHaveClass("mt-auto", "justify-end");
    expect(
      within(sheet).getByRole("button", { name: "Close brief and actions" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("Messages")).toBeInTheDocument();
    expect(within(sheet).getByText("2")).toBeInTheDocument();
    const sheetBrief = within(sheet).getByRole("region", { name: "Intake Brief" });
    expect(
      within(sheetBrief).getByText("Implement mTLS and policy-based service auth"),
    ).toBeInTheDocument();
    expect(within(sheetBrief).getByText("Ready")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "All drafts" })).toBeEnabled();
    expect(within(sheet).getByRole("button", { name: "Discard draft" })).toBeEnabled();

    const sheetGenerateBtn = within(sheet).getByRole("button", { name: "Generate Draft Path" });
    await first.user.click(sheetGenerateBtn);

    await waitFor(() => {
      expect(generateCalls).toBe(1);
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    first.unmount();

    // Read-only Stage 2 stays at scrollTop 0 (autoScroll={false}) and supports Brief & actions sheet
    const second = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${readonlyId}`],
      user: learner,
    });

    expect(
      await screen.findByText("Let's finalize your Zero Trust Architecture scope."),
    ).toBeInTheDocument();
    const scrollEl = second.container.querySelector(
      '[data-slot="intake-message-scroll"]',
    ) as HTMLElement;
    expect(scrollEl).not.toBeNull();
    expect(scrollEl.scrollTop).toBe(0);
    expect(screen.queryByRole("button", { name: /jump to latest/i })).not.toBeInTheDocument();

    await second.user.click(screen.getByRole("button", { name: "Brief & actions" }));
    const readonlySheet = await screen.findByRole("dialog", { name: "Brief & actions" });
    expect(within(readonlySheet).getByRole("button", { name: "Start a new Intake" })).toBeEnabled();
    expect(within(readonlySheet).getByRole("button", { name: "All drafts" })).toBeEnabled();
    expect(
      within(readonlySheet).queryByRole("button", { name: "Generate Draft Path" }),
    ).not.toBeInTheDocument();
  });

  it("re-pins Stage 3 Refine scrollTop when sibling banner mounts or ResizeObserver shrinks container while near bottom", async () => {
    const intakeId = "intake-refine-resize-pin";
    const draftIntake = {
      id: intakeId,
      topic: "Distributed Systems",
      status: "in_progress" as const,
      brief: null,
      draftPath: sampleDraftPath,
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: Array.from({ length: 10 }, (_, idx) => ({
        id: `m-resize-${idx}`,
        role: (idx % 2 === 0 ? "assistant" : "user") as "assistant" | "user",
        content: `Message ${idx + 1}`,
        orderIndex: idx,
        createdAt: "2026-12-05T10:00:00.000Z",
      })),
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:01:00.000Z",
    };

    const resizeObservers: Array<{
      callback: ResizeObserverCallback;
      targets: Set<Element>;
      disconnected: boolean;
    }> = [];
    const OriginalResizeObserver = globalThis.ResizeObserver;
    class SpyResizeObserver {
      private record: {
        callback: ResizeObserverCallback;
        targets: Set<Element>;
        disconnected: boolean;
      };
      constructor(callback: ResizeObserverCallback) {
        this.record = { callback, targets: new Set(), disconnected: false };
        resizeObservers.push(this.record);
      }
      observe(target: Element) {
        this.record.targets.add(target);
      }
      unobserve(target: Element) {
        this.record.targets.delete(target);
      }
      disconnect() {
        this.record.disconnected = true;
        this.record.targets.clear();
      }
    }
    globalThis.ResizeObserver = SpyResizeObserver as unknown as typeof ResizeObserver;

    try {
      registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
      registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
        HttpResponse.json(draftIntake),
      );
      registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () =>
        HttpResponse.json(
          { ...draftIntake, generationStatus: "generating" as const },
          { status: 202 },
        ),
      );

      const { user } = await renderAppRoutes({
        initialEntries: [`/new?intakeId=${intakeId}`],
        user: learner,
      });

      await user.click(await screen.findByRole("button", { name: "Refine with chat" }));
      const sheet = await screen.findByRole("dialog", { name: "Refine Draft Path" });
      const scrollEl = sheet.querySelector('[data-slot="intake-message-scroll"]') as HTMLElement;
      expect(scrollEl).not.toBeNull();

      let currentClientHeight = 400;
      const totalScrollHeight = 1000;
      Object.defineProperty(scrollEl, "scrollHeight", {
        configurable: true,
        get: () => totalScrollHeight,
      });
      Object.defineProperty(scrollEl, "clientHeight", {
        configurable: true,
        get: () => currentClientHeight,
      });

      // Pinned at bottom (scrollTop = 600, max = 1000 - 400 = 600)
      scrollEl.scrollTop = 600;
      fireEvent.scroll(scrollEl);

      // Quick revision mounts DraftPathRefiningBanner, shrinking clientHeight to 320
      currentClientHeight = 320;
      await user.click(within(sheet).getByRole("button", { name: "Make it more hands-on" }));

      await waitFor(() => {
        expect(within(sheet).getByText(/Updating Draft Path/i)).toBeInTheDocument();
      });

      expect(scrollEl.scrollTop).toBe(680);
      expect(
        within(sheet).queryByRole("button", { name: /jump to latest/i }),
      ).not.toBeInTheDocument();

      // ResizeObserver callback also re-pins when container shrinks further while near bottom
      const activeObservers = resizeObservers.filter(
        (obs) => !obs.disconnected && obs.targets.has(scrollEl),
      );
      expect(activeObservers.length).toBeGreaterThan(0);
      currentClientHeight = 260;
      act(() => {
        for (const obs of activeObservers) {
          obs.callback([], {} as ResizeObserver);
        }
      });
      expect(scrollEl.scrollTop).toBe(740);

      // When scrolled up, ResizeObserver does NOT jump to bottom and keeps Jump to latest visible
      scrollEl.scrollTop = 100;
      fireEvent.scroll(scrollEl);
      expect(within(sheet).getByRole("button", { name: /jump to latest/i })).toBeInTheDocument();

      currentClientHeight = 220;
      act(() => {
        for (const obs of activeObservers) {
          obs.callback([], {} as ResizeObserver);
        }
      });
      expect(scrollEl.scrollTop).toBe(100);
      expect(within(sheet).getByRole("button", { name: /jump to latest/i })).toBeInTheDocument();
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });

  it("renders Horizon, Depth, and up to 25 inScope/outOfScope items live over SSE without adding Stage 1 selectors", async () => {
    const intakeId = "intake-horizon-depth-1";
    const inScope25 = Array.from({ length: 25 }, (_, i) => `Subdomain ${i + 1}`);
    const outOfScope25 = Array.from({ length: 25 }, (_, i) => `Excluded ${i + 1}`);

    const initialIntake = {
      id: intakeId,
      topic: "Application Security",
      status: "in_progress" as const,
      brief: {
        experience: null,
        pace: null,
        focus: null,
        goal: null,
        currentBaseline: null,
        horizon: null,
        depth: null,
        inScope: [],
        outOfScope: [],
        constraints: [],
        preferredFormats: [],
        structurePreference: null,
        readyToGenerate: false,
      },
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-hd-0",
          role: "assistant" as const,
          content: "What timeline and mastery depth are you targeting?",
          orderIndex: 0,
          createdAt: "2026-12-15T10:00:00.000Z",
        },
      ],
      createdAt: "2026-12-15T10:00:00.000Z",
      updatedAt: "2026-12-15T10:00:00.000Z",
    };

    const updatedBrief = {
      ...initialIntake.brief,
      horizon: "8 weeks",
      depth: "Production-ready mastery",
      inScope: inScope25,
      outOfScope: outOfScope25,
    };

    const updatedIntake = {
      ...initialIntake,
      brief: updatedBrief,
      messages: [
        ...initialIntake.messages,
        {
          id: "msg-hd-1",
          role: "user" as const,
          content: "8 weeks to production-ready mastery.",
          orderIndex: 1,
          createdAt: "2026-12-15T10:01:00.000Z",
        },
        {
          id: "msg-hd-2",
          role: "assistant" as const,
          content: "Got it—8 weeks to production-ready mastery. What is your baseline?",
          orderIndex: 2,
          createdAt: "2026-12-15T10:01:02.000Z",
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(initialIntake),
    );
    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/messages`, async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(`event: brief\ndata: ${JSON.stringify({ brief: updatedBrief })}\n\n`),
          );
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: "Got it—8 weeks to production-ready mastery." })}\n\n`,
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

    // Stage 1 (/new) does not add Horizon or Depth selectors
    const stage1 = await renderAppRoutes({
      initialEntries: ["/new"],
      user: learner,
    });
    expect(await stage1.findByLabelText(/what do you want to learn/i)).toBeInTheDocument();
    expect(stage1.queryByText(/horizon/i)).not.toBeInTheDocument();
    expect(stage1.queryByText(/depth/i)).not.toBeInTheDocument();
    stage1.unmount();

    // Stage 2 (/new?intakeId=...) streams Horizon, Depth, and 25 inScope/outOfScope badges into IntakeBriefPanel
    const { user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    const rail = await screen.findByRole("complementary", { name: /intake summary/i });
    expect(
      within(rail).getByText("Details fill in as you clarify your goals."),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/your reply/i), "8 weeks to production-ready mastery.");
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    const briefRegion = await within(rail).findByRole("region", { name: "Intake Brief" });
    expect(await within(briefRegion).findByText("Horizon")).toBeInTheDocument();
    expect(within(briefRegion).getByText("8 weeks")).toBeInTheDocument();
    expect(within(briefRegion).getByText("Depth")).toBeInTheDocument();
    expect(within(briefRegion).getByText("Production-ready mastery")).toBeInTheDocument();
    expect(within(briefRegion).getByText("Subdomain 1")).toBeInTheDocument();
    expect(within(briefRegion).getByText("Subdomain 25")).toBeInTheDocument();
    expect(within(briefRegion).getByText("Excluded 1")).toBeInTheDocument();
    expect(within(briefRegion).getByText("Excluded 25")).toBeInTheDocument();
  });

  it("renders and selects Chapters in a large 12-Chapter branching Draft Path with parallel width up to 4 in DraftSkillTreePreview", async () => {
    const intakeId = "intake-large-branching-12";
    const mkChapter = (
      key: string,
      title: string,
      prerequisiteKeys: string[],
      stepTitle: string,
    ) => ({
      key,
      title,
      description: `${title} description.`,
      prerequisiteKeys,
      steps: [
        {
          title: stepTitle,
          studyBriefMarkdown: `Master ${stepTitle} in ${title}.`,
          xp: 50,
          completionMode: "quiz" as const,
          resources: [
            {
              title: `${title} guide`,
              url: `https://owasp.org/www-community/${key}`,
              kind: "docs",
              ogImageUrl: null,
            },
          ],
        },
      ],
    });

    const largeBranchingDraft: DraftPathData = {
      title: "Comprehensive AppSec Mastery",
      description: "12-Chapter DAG with 4 parallel tracks converging into a capstone.",
      chapters: [
        mkChapter("ch-1", "Core Foundations", [], "Threat Modeling Basics"),
        mkChapter("ch-2", "Web Client Defense", ["ch-1"], "DOM XSS Mitigation"),
        mkChapter("ch-3", "API & Auth Hardening", ["ch-1"], "OAuth2 Token Validation"),
        mkChapter("ch-4", "Cloud & IAM Security", ["ch-1"], "Least Privilege Policies"),
        mkChapter("ch-5", "Supply Chain Integrity", ["ch-1"], "SBOM & Provenance"),
        mkChapter("ch-6", "Browser Isolation", ["ch-2"], "CSP & Trusted Types"),
        mkChapter("ch-7", "Service Authorization", ["ch-3"], "ABAC & Policy Engines"),
        mkChapter("ch-8", "Container Hardening", ["ch-4"], "Runtime Seccomp Profiles"),
        mkChapter("ch-9", "Artifact Signing", ["ch-5"], "Sigstore Verification"),
        mkChapter("ch-10", "App Layer Audit", ["ch-6", "ch-7"], "Full-Stack Review"),
        mkChapter("ch-11", "Infra Layer Audit", ["ch-8", "ch-9"], "Cluster Hardening Audit"),
        mkChapter("ch-12", "Capstone Defense", ["ch-10", "ch-11"], "End-to-End Red/Blue Lab"),
      ],
    };

    const largeIntake = {
      id: intakeId,
      topic: "Application Security Mastery",
      status: "in_progress" as const,
      brief: {
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Balanced",
        goal: "Master full-stack AppSec",
        currentBaseline: "Backend engineer",
        horizon: "6 months",
        depth: "Production-ready mastery",
        inScope: ["Web", "API", "Cloud", "Supply Chain"],
        outOfScope: [],
        constraints: [],
        preferredFormats: ["docs", "labs"],
        structurePreference: "branching" as const,
        readyToGenerate: true,
      },
      draftPath: largeBranchingDraft,
      generationStatus: "idle" as const,
      generationStage: null,
      generationChaptersCompleted: null,
      generationChaptersTotal: null,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-large-0",
          role: "assistant" as const,
          content: "Your 12-Chapter branching Draft Path is ready to review.",
          orderIndex: 0,
          createdAt: "2026-12-15T10:00:00.000Z",
        },
      ],
      createdAt: "2026-12-15T10:00:00.000Z",
      updatedAt: "2026-12-15T10:05:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json(largeIntake),
    );

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    expect(await screen.findByText("Comprehensive AppSec Mastery")).toBeInTheDocument();
    expect(
      screen.getByText("Starts with 1 root Chapter · Up to 4 parallel Branches"),
    ).toBeInTheDocument();

    const treeRegion = screen.getByRole("region", { name: "Draft Path skill tree" });
    const treeNodes = treeRegion.querySelectorAll('[data-slot="draft-skill-tree-node"]');
    expect(treeNodes).toHaveLength(12);

    const inspector = screen.getByRole("complementary", { name: "Draft Chapter inspector" });
    expect(
      within(inspector).getByRole("heading", { name: "Core Foundations" }),
    ).toBeInTheDocument();

    // Select a Chapter in the 4th parallel branch ("Supply Chain Integrity")
    const branch4Node = within(treeRegion).getByRole("button", {
      name: /Supply Chain Integrity/i,
    });
    await user.click(branch4Node);
    expect(branch4Node).toHaveAttribute("aria-pressed", "true");
    expect(
      within(inspector).getByRole("heading", { name: "Supply Chain Integrity" }),
    ).toBeInTheDocument();
    expect(within(inspector).getByText("SBOM & Provenance")).toBeInTheDocument();

    // Select the converging capstone ("Capstone Defense") and verify multi-prerequisite display
    const capstoneNode = within(treeRegion).getByRole("button", {
      name: /Capstone Defense/i,
    });
    await user.click(capstoneNode);
    expect(capstoneNode).toHaveAttribute("aria-pressed", "true");
    expect(
      within(inspector).getByRole("heading", { name: "Capstone Defense" }),
    ).toBeInTheDocument();
    expect(within(inspector).getByText("Requires all")).toBeInTheDocument();
    expect(within(inspector).getByRole("button", { name: "App Layer Audit" })).toBeInTheDocument();
    expect(
      within(inspector).getByRole("button", { name: "Infra Layer Audit" }),
    ).toBeInTheDocument();

    const actionBar = screen.getByRole("region", { name: /intake actions/i });
    expect(actionBar).toHaveTextContent("12 Chapters, 12 Steps");
    expect(container.querySelector('[data-slot="draft-path-generating"]')).toBeNull();
  });

  it("restores persisted generationProgress, continuous elapsed timer, and Intake Brief recap on mid-generation reload and surfaces live links/repair counts in Stage 3 DraftPathRefiningBanner", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const now = new Date("2026-12-15T14:00:22.000Z");
    vi.setSystemTime(now);
    const started22sAgo = new Date(now.getTime() - 22_000).toISOString();

    const intakeId = "intake-reload-telemetry";
    let pollCount = 0;

    const baseIntake = {
      id: intakeId,
      topic: "Cloud Security",
      status: "in_progress" as const,
      brief: {
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on labs",
        goal: "Harden AWS IAM and VPC boundaries",
        currentBaseline: "Deploys ECS services",
        horizon: "4 weeks",
        depth: "Production-ready mastery",
        inScope: ["IAM", "VPC"],
        outOfScope: [],
        constraints: [],
        preferredFormats: ["docs"],
        structurePreference: "linear" as const,
        readyToGenerate: true,
      },
      draftPath: null,
      generationStatus: "generating" as const,
      generationStage: "verifying_resources" as const,
      generationChaptersCompleted: 3,
      generationChaptersTotal: 3,
      generationProgress: {
        draftTitle: null,
        sourcesFound: 9,
        totalUrls: 8,
        verifiedUrls: 4,
        keptUrls: 3,
        droppedUrls: 1,
        blueprintRetryReason: "readability_invalid" as const,
        repairingChapterCount: null,
        repairReason: null,
        chapters: [],
        updatedAt: now.toISOString(),
      },
      generationAttempts: 2,
      generationError: null,
      generationStartedAt: started22sAgo,
      messages: [
        {
          id: "m-rel-0",
          role: "assistant" as const,
          content: "Building your Cloud Security path.",
          orderIndex: 0,
          createdAt: started22sAgo,
        },
      ],
      createdAt: started22sAgo,
      updatedAt: now.toISOString(),
    };

    let stage3Generating = false;

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      pollCount += 1;
      if (stage3Generating) {
        return HttpResponse.json({
          ...baseIntake,
          draftPath: sampleDraftPath,
          generationStage: "repairing_chapters",
          generationChaptersCompleted: 1,
          generationChaptersTotal: 2,
          generationProgress: {
            draftTitle: null,
            sourcesFound: 11,
            totalUrls: 6,
            verifiedUrls: 6,
            keptUrls: 4,
            droppedUrls: 2,
            blueprintRetryReason: null,
            repairingChapterCount: 1,
            repairReason: "verification_quality",
            chapters: [],
            updatedAt: new Date().toISOString(),
          },
          generationAttempts: 1,
        });
      }
      if (pollCount === 1) {
        return HttpResponse.json(baseIntake);
      }
      return HttpResponse.json({
        ...baseIntake,
        draftPath: sampleDraftPath,
        generationStatus: "idle",
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
        generationProgress: null,
        generationError: null,
        generationStartedAt: null,
      });
    });

    registerAllOrigins("post", `/api/v1/intakes/${intakeId}/generate`, async () => {
      stage3Generating = true;
      return HttpResponse.json(
        {
          ...baseIntake,
          draftPath: sampleDraftPath,
          generationStatus: "generating",
          generationStage: "verifying_resources",
          generationChaptersCompleted: 2,
          generationChaptersTotal: 2,
          generationProgress: {
            draftTitle: null,
            sourcesFound: 6,
            totalUrls: 6,
            verifiedUrls: 3,
            keptUrls: 3,
            droppedUrls: 0,
            blueprintRetryReason: null,
            repairingChapterCount: null,
            repairReason: null,
            chapters: [],
            updatedAt: new Date().toISOString(),
          },
          generationAttempts: 1,
          generationStartedAt: started22sAgo,
        },
        { status: 202 },
      );
    });

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    // Immediately restores persisted telemetry, continuous elapsed timer (22s), retry explanation, and Brief recap
    expect(await screen.findByText(/building your draft path/i)).toBeInTheDocument();
    expect(container.querySelector('[data-slot="draft-path-elapsed"]')).toHaveTextContent("22s");
    expect(container.querySelector('[data-slot="draft-path-sources-found"]')).toHaveTextContent(
      "9 sources found",
    );
    expect(container.querySelector('[data-slot="draft-path-url-progress"]')).toHaveTextContent(
      "Verified 4 / 8 links",
    );
    expect(container.querySelector('[data-slot="draft-path-retry-reason"]')).toHaveTextContent(
      /branching width/i,
    );
    const recap = container.querySelector('[data-slot="draft-path-brief-recap"]') as HTMLElement;
    expect(within(recap).getByText("4 weeks")).toBeInTheDocument();
    expect(within(recap).getByText("Production-ready mastery")).toBeInTheDocument();

    // 1.5s poll transitions to Stage 3
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();

    // Trigger Stage 3 Regenerate -> banner displays A / B links, then Repairing 1 Chapter on 1.5s poll
    await user.click(screen.getByRole("button", { name: /^regenerate$/i }));
    const banner = container.querySelector(
      '[data-slot="draft-path-refining-banner"]',
    ) as HTMLElement;
    expect(banner.querySelector('[data-slot="draft-path-url-progress"]')).toHaveTextContent(
      "3 / 6 links",
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(banner.querySelector('[data-slot="draft-path-repair-summary"]')).toHaveTextContent(
      "Repairing 1 Chapter",
    );
  });

  it("omits Refine with chat from the editable Draft Path header, keeps plain-text Refine with chat in the sticky footer, and retains View conversation with message count when read-only", async () => {
    const editableId = "intake-header-editable";
    const readonlyId = "intake-header-readonly";

    const twoMessages = [
      {
        id: "msg-h-0",
        role: "assistant" as const,
        content: "What async runtime concepts do you want to master?",
        orderIndex: 0,
        createdAt: "2026-12-05T10:00:00.000Z",
      },
      {
        id: "msg-h-1",
        role: "user" as const,
        content: "Focus on futures polling and Tokio tasks.",
        orderIndex: 1,
        createdAt: "2026-12-05T10:01:00.000Z",
      },
    ];

    const editableIntake = {
      id: editableId,
      topic: "Rust Async Internals",
      status: "in_progress" as const,
      brief: null,
      draftPath: sampleDraftPath,
      generationStatus: "idle" as const,
      generationStage: null,
      generationChaptersCompleted: null,
      generationChaptersTotal: null,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: twoMessages,
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:05:00.000Z",
    };

    const readonlyIntake = {
      ...editableIntake,
      id: readonlyId,
      status: "completed" as const,
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${editableId}`, async () =>
      HttpResponse.json(editableIntake),
    );
    registerAllOrigins("get", `/api/v1/intakes/${readonlyId}`, async () =>
      HttpResponse.json(readonlyIntake),
    );

    const editable = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${editableId}`],
      user: learner,
    });

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();

    const header = editable.container.querySelector("main > header") as HTMLElement | null;
    expect(header).not.toBeNull();
    expect(
      within(header as HTMLElement).getByRole("button", { name: "Discard draft" }),
    ).toBeEnabled();
    expect(
      within(header as HTMLElement).queryByRole("button", { name: /refine with chat/i }),
    ).not.toBeInTheDocument();
    expect(
      within(header as HTMLElement).queryByRole("button", { name: /view conversation/i }),
    ).not.toBeInTheDocument();

    // Sticky footer holds the sole plain-text "Refine with chat" button alongside Regenerate and Start Path
    const refineButtons = screen.getAllByRole("button", { name: /refine with chat/i });
    expect(refineButtons).toHaveLength(1);
    const footer = screen.getByRole("region", { name: "Intake actions" });
    const footerRefine = within(footer).getByRole("button", { name: "Refine with chat" });
    expect(footerRefine).toHaveTextContent(/^Refine with chat$/);
    expect(within(footer).getByRole("button", { name: "Regenerate" })).toBeEnabled();
    expect(within(footer).getByRole("button", { name: "Start Path" })).toBeEnabled();

    await editable.user.click(footerRefine);
    const refineSheet = await screen.findByRole("dialog", { name: "Refine Draft Path" });
    expect(
      within(refineSheet).getByText("Focus on futures polling and Tokio tasks."),
    ).toBeInTheDocument();
    await editable.user.click(
      within(refineSheet).getByRole("button", { name: "Close refinement chat" }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // Per-Chapter "Refine this Chapter" shortcut continues working
    await editable.user.click(screen.getByRole("button", { name: "Refine this Chapter" }));
    const chapterSheet = await screen.findByRole("dialog", { name: "Refine Draft Path" });
    expect(within(chapterSheet).getByLabelText(/your reply/i)).toHaveValue(
      'Regarding "Futures & Polling": ',
    );

    editable.unmount();

    // Read-only Stage 3 Intake: no sticky footer, header keeps "View conversation" + message count
    const readonly = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${readonlyId}`],
      user: learner,
    });

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Intake actions" })).not.toBeInTheDocument();

    const readonlyHeader = readonly.container.querySelector("main > header") as HTMLElement | null;
    expect(readonlyHeader).not.toBeNull();
    expect(
      within(readonlyHeader as HTMLElement).queryByRole("button", { name: /discard draft/i }),
    ).not.toBeInTheDocument();
    expect(
      within(readonlyHeader as HTMLElement).queryByRole("button", { name: /refine with chat/i }),
    ).not.toBeInTheDocument();
    expect(
      within(readonlyHeader as HTMLElement).getByRole("button", { name: "Start a new Intake" }),
    ).toBeEnabled();

    const viewConvBtn = within(readonlyHeader as HTMLElement).getByRole("button", {
      name: /view conversation\s*2/i,
    });
    await readonly.user.click(viewConvBtn);

    const readonlyDialog = await screen.findByRole("dialog", { name: "Intake conversation" });
    expect(
      within(readonlyDialog).getByText("Focus on futures polling and Tokio tasks."),
    ).toBeInTheDocument();
    expect(within(readonlyDialog).queryByLabelText(/your reply/i)).not.toBeInTheDocument();
  });

  it("restores full live Path blueprint outline and per-Chapter statuses immediately on mid-generation reload and updates across 1.5s polls", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const now = new Date("2026-12-15T15:00:15.000Z");
    vi.setSystemTime(now);
    const started15sAgo = new Date(now.getTime() - 15_000).toISOString();
    const intakeId = "intake-blueprint-reload";
    let pollCount = 0;

    const pass2Payload = {
      id: intakeId,
      topic: "Distributed Consensus",
      status: "in_progress" as const,
      brief: {
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Balanced",
        goal: "Master Raft and Paxos invariants",
        currentBaseline: "Built single-node services",
        horizon: "4 weeks",
        depth: "Working fluency",
        inScope: ["Raft", "Log replication"],
        outOfScope: [],
        constraints: [],
        preferredFormats: ["docs"],
        structurePreference: "linear" as const,
        readyToGenerate: true,
      },
      draftPath: null,
      generationStatus: "generating" as const,
      generationStage: "expanding_chapters" as const,
      generationChaptersCompleted: 1,
      generationChaptersTotal: 2,
      generationProgress: {
        draftTitle: "Distributed Consensus Mastery",
        sourcesFound: 4,
        totalUrls: null,
        verifiedUrls: null,
        keptUrls: null,
        droppedUrls: null,
        blueprintRetryReason: null,
        repairingChapterCount: null,
        repairReason: null,
        chapters: [
          {
            key: "raft-foundations",
            title: "Raft Leader Election",
            targetStepCount: 2,
            stepCount: 2,
            status: "expanded" as const,
          },
          {
            key: "log-replication",
            title: "Log Replication & Safety",
            targetStepCount: 3,
            stepCount: null,
            status: "expanding" as const,
          },
        ],
        updatedAt: now.toISOString(),
      },
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: started15sAgo,
      messages: [
        {
          id: "msg-bp-0",
          role: "assistant" as const,
          content: "Building your Distributed Consensus Path.",
          orderIndex: 0,
          createdAt: started15sAgo,
        },
      ],
      createdAt: started15sAgo,
      updatedAt: now.toISOString(),
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () => {
      pollCount += 1;
      if (pollCount === 1) {
        return HttpResponse.json(pass2Payload);
      }
      if (pollCount === 2) {
        return HttpResponse.json({
          ...pass2Payload,
          generationStage: "repairing_chapters",
          generationChaptersCompleted: 1,
          generationChaptersTotal: 2,
          generationProgress: {
            ...pass2Payload.generationProgress,
            sourcesFound: 6,
            totalUrls: 4,
            verifiedUrls: 4,
            keptUrls: 3,
            droppedUrls: 1,
            repairingChapterCount: 1,
            repairReason: "verification_quality",
            chapters: [
              {
                key: "raft-foundations",
                title: "Raft Leader Election",
                targetStepCount: 2,
                stepCount: 2,
                status: "ready",
              },
              {
                key: "log-replication",
                title: "Log Replication & Safety",
                targetStepCount: 3,
                stepCount: 3,
                status: "repairing",
              },
            ],
            updatedAt: new Date().toISOString(),
          },
        });
      }
      return HttpResponse.json({
        ...pass2Payload,
        draftPath: sampleDraftPath,
        generationStatus: "idle",
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
        generationProgress: null,
        generationStartedAt: null,
      });
    });

    const { container } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    // Immediately restores blueprint title and Chapter rows on reload
    expect(await screen.findByText("Distributed Consensus Mastery")).toBeInTheDocument();
    const outline = container.querySelector(
      '[data-slot="draft-path-blueprint-outline"]',
    ) as HTMLElement;
    expect(within(outline).getByText("Raft Leader Election")).toBeInTheDocument();
    expect(within(outline).getByText("Log Replication & Safety")).toBeInTheDocument();
    expect(outline.querySelector('[data-chapter-key="raft-foundations"]')).toHaveAttribute(
      "data-chapter-status",
      "expanded",
    );
    expect(outline.querySelector('[data-chapter-key="log-replication"]')).toHaveAttribute(
      "data-chapter-status",
      "expanding",
    );

    // 1.5s poll transitions Chapter statuses to ready / repairing
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(outline.querySelector('[data-chapter-key="raft-foundations"]')).toHaveAttribute(
      "data-chapter-status",
      "ready",
    );
    expect(outline.querySelector('[data-chapter-key="log-replication"]')).toHaveAttribute(
      "data-chapter-status",
      "repairing",
    );

    // Next 1.5s poll settles into Stage 3 Draft Path Review
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(container.querySelector('[data-slot="draft-path-blueprint-outline"]')).toBeNull();
  });

  it("frames Stage 1 Topic & goals setup panel in Tier 1 DraftingFrame while keeping Unfinished drafts open on hairlines", async () => {
    registerAllOrigins("get", "/api/v1/intakes", async () =>
      HttpResponse.json({
        intakes: [
          {
            id: "intake-open-draft-1",
            topic: "Distributed SQL",
            draftPathTitle: null,
            messageCount: 2,
            hasDraftPath: false,
            generationStatus: "idle",
            updatedAt: "2026-12-15T12:00:00.000Z",
          },
        ],
      }),
    );

    await renderAppRoutes({ initialEntries: ["/new"], user: learner });

    const heading = await screen.findByRole("heading", { level: 1, name: "New Path" });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const topicInput = screen.getByLabelText(/what do you want to learn/i);
    const frame = topicInput.closest('[data-slot="drafting-frame"]') as HTMLElement | null;
    expect(frame).not.toBeNull();
    expect(frame).toHaveClass("bg-paper", "border-rule", "rounded-md", "border");
    expect(
      within(frame as HTMLElement).getByRole("button", { name: "Start Intake" }),
    ).toBeVisible();

    const marks = frame?.querySelectorAll('svg[data-slot="registration-mark"]') ?? [];
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }

    const accentRule = frame?.querySelector('[data-slot="accent-rule-bar"]');
    expect(accentRule).not.toBeNull();
    expect(accentRule).toHaveAttribute("aria-hidden", "true");

    const gridBackdrop = frame?.querySelector('[data-slot="drafting-frame-grid"]');
    expect(gridBackdrop).not.toBeNull();
    expect(gridBackdrop).toHaveAttribute("aria-hidden", "true");
    expect(gridBackdrop?.querySelector(".kora-drafting-grid-soft")).not.toBeNull();

    // Unfinished drafts stays Tier 3 open on hairlines outside the frame
    const unfinished = await screen.findByRole("region", { name: "Unfinished drafts" });
    expect(unfinished.closest('[data-slot="drafting-frame"]')).toBeNull();
    expect(unfinished.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);
  });

  it("frames DraftPathGeneratingView ledger in Tier 1 DraftingFrame with paper-2 surface while keeping Intake Brief recap open", async () => {
    const intakeId = "intake-tier1-generating";
    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${intakeId}`, async () =>
      HttpResponse.json({
        id: intakeId,
        topic: "Compilers in Rust",
        status: "in_progress",
        brief: {
          experience: "Intermediate",
          pace: "4h",
          focus: "Hands-on",
          goal: "Build a bytecode VM",
          currentBaseline: "Knows Rust ownership",
          horizon: "6 weeks",
          depth: "Working fluency",
          inScope: ["Lexer", "Parser"],
          outOfScope: ["LLVM backend"],
          constraints: [],
          preferredFormats: ["docs"],
          structurePreference: "linear",
          readyToGenerate: true,
        },
        draftPath: null,
        generationStatus: "generating",
        generationStage: "planning_blueprint",
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
        generationProgress: null,
        generationAttempts: 1,
        generationError: null,
        generationStartedAt: "2026-12-15T15:00:00.000Z",
        messages: [],
        createdAt: "2026-12-15T15:00:00.000Z",
        updatedAt: "2026-12-15T15:00:00.000Z",
      }),
    );

    const { container } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${intakeId}`],
      user: learner,
    });

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Intake: Compilers in Rust",
    });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const card = container.querySelector('[data-slot="draft-path-generating-card"]') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card).toHaveClass("border-rule", "bg-paper-2", "rounded-md", "border");

    const marks = card.querySelectorAll('svg[data-slot="registration-mark"]');
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }

    const accentRule = card.querySelector('[data-slot="accent-rule-bar"]');
    expect(accentRule).not.toBeNull();
    expect(accentRule).toHaveAttribute("aria-hidden", "true");

    const gridBackdrop = card.querySelector('[data-slot="drafting-frame-grid"]');
    expect(gridBackdrop).not.toBeNull();
    expect(gridBackdrop).toHaveAttribute("aria-hidden", "true");
    expect(gridBackdrop?.querySelector(".kora-drafting-grid-soft")).not.toBeNull();

    // Compact Intake Brief recap rail stays Tier 3 open (no corner marks)
    const recapAside = screen.getByRole("complementary", { name: "Intake Brief recap" });
    expect(recapAside.closest('[data-slot="draft-path-generating-card"]')).toBeNull();
    expect(recapAside.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);
  });

  it("frames branching DraftSkillTreePreview DAG in Tier 2 DraftingFrame with soft drafting grid while keeping inspector and linear Draft Path accordions open", async () => {
    const branchingIntakeId = "intake-tier2-branching-dag";
    const linearIntakeId = "intake-tier3-linear-draft";
    const branchingDraftPath = {
      title: "Branching Distributed Systems",
      description: "Core foundations splitting into parallel tracks.",
      chapters: [
        {
          key: "ch-foundations",
          title: "Foundations",
          description: "Base invariants.",
          prerequisiteKeys: [],
          steps: [
            {
              title: "Clocks & ordering",
              xp: 50,
              completionMode: "quiz" as const,
              studyBriefMarkdown: "Logical clocks.",
              resources: [],
            },
          ],
        },
        {
          key: "ch-consensus",
          title: "Consensus Protocols",
          description: "Raft and Paxos.",
          prerequisiteKeys: ["ch-foundations"],
          steps: [
            {
              title: "Raft election",
              xp: 50,
              completionMode: "quiz" as const,
              studyBriefMarkdown: "Leader election.",
              resources: [],
            },
          ],
        },
        {
          key: "ch-storage",
          title: "Storage Engines",
          description: "LSM trees.",
          prerequisiteKeys: ["ch-foundations"],
          steps: [
            {
              title: "Write-ahead logs",
              xp: 50,
              completionMode: "manual" as const,
              studyBriefMarkdown: "WAL durability.",
              resources: [],
            },
          ],
        },
      ],
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${branchingIntakeId}`, async () =>
      HttpResponse.json({
        id: branchingIntakeId,
        topic: "Distributed Systems",
        status: "in_progress",
        brief: null,
        draftPath: branchingDraftPath,
        generationStatus: "idle",
        generationAttempts: 1,
        generationError: null,
        generationStartedAt: null,
        messages: [],
        createdAt: "2026-12-15T15:00:00.000Z",
        updatedAt: "2026-12-15T15:05:00.000Z",
      }),
    );
    registerAllOrigins("get", `/api/v1/intakes/${linearIntakeId}`, async () =>
      HttpResponse.json({
        id: linearIntakeId,
        topic: "Rust Async",
        status: "in_progress",
        brief: null,
        draftPath: sampleDraftPath,
        generationStatus: "idle",
        generationAttempts: 1,
        generationError: null,
        generationStartedAt: null,
        messages: [],
        createdAt: "2026-12-15T15:00:00.000Z",
        updatedAt: "2026-12-15T15:05:00.000Z",
      }),
    );

    const branchingRender = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${branchingIntakeId}`],
      user: learner,
    });

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Intake: Distributed Systems",
    });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const treeSection = screen.getByRole("region", { name: "Draft Path skill tree" });
    const treeFrame = treeSection.closest(
      '[data-slot="draft-skill-tree-frame"]',
    ) as HTMLElement | null;
    expect(treeFrame).not.toBeNull();
    expect(treeFrame).toHaveClass("bg-paper", "border-rule", "rounded-md", "border");
    expect(treeFrame).not.toHaveClass("overflow-hidden");

    const marks = treeFrame?.querySelectorAll('svg[data-slot="registration-mark"]') ?? [];
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }

    // Tier 2 omits the 3-segment top accent rule
    expect(treeFrame?.querySelector('[data-slot="accent-rule-bar"]')).toBeNull();

    const gridBackdrop = treeFrame?.querySelector('[data-slot="drafting-frame-grid"]');
    expect(gridBackdrop).not.toBeNull();
    expect(gridBackdrop).toHaveAttribute("aria-hidden", "true");
    expect(gridBackdrop?.querySelector(".kora-drafting-grid-soft")).not.toBeNull();

    // Draft Chapter inspector stays separated outside the blueprint frame
    const inspector = screen.getByRole("complementary", { name: "Draft Chapter inspector" });
    expect(inspector.closest('[data-slot="draft-skill-tree-frame"]')).toBeNull();
    expect(inspector.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);

    branchingRender.unmount();

    // Linear Draft Path accordions stay Tier 3 open on hairlines (no DraftingFrame / marks)
    const linearRender = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${linearIntakeId}`],
      user: learner,
    });

    expect(await screen.findByText("Rust Async Internals")).toBeInTheDocument();
    expect(
      linearRender.container.querySelectorAll('svg[data-slot="registration-mark"]'),
    ).toHaveLength(0);
    expect(linearRender.container.querySelector('[data-slot="drafting-frame"]')).toBeNull();
  });

  it("styles Clarify Learner and Kora turns with architectural framing and clean speaker labels without boxing the viewport-locked transcript", async () => {
    const clarifyId = "intake-clarify-turns-style";
    let releaseStream: () => void = () => {};
    const streamGate = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });

    const initialClarifyIntake = {
      id: clarifyId,
      topic: "PostgreSQL Internals",
      status: "in_progress" as const,
      brief: null,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-c-0",
          role: "assistant" as const,
          content: "What is your current experience with PostgreSQL?",
          orderIndex: 0,
          createdAt: "2026-12-15T10:00:00.000Z",
        },
        {
          id: "msg-c-1",
          role: "user" as const,
          content: "I write production SQL and want to learn MVCC and WAL internals.",
          orderIndex: 1,
          createdAt: "2026-12-15T10:01:00.000Z",
        },
      ],
      createdAt: "2026-12-15T10:00:00.000Z",
      updatedAt: "2026-12-15T10:01:00.000Z",
    };

    registerAllOrigins("get", "/api/v1/intakes", async () => HttpResponse.json({ intakes: [] }));
    registerAllOrigins("get", `/api/v1/intakes/${clarifyId}`, async () =>
      HttpResponse.json(initialClarifyIntake),
    );

    const encoder = new TextEncoder();
    registerAllOrigins("post", `/api/v1/intakes/${clarifyId}/messages`, async () => {
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              `event: chunk\ndata: ${JSON.stringify({ delta: "Great — let us focus on MVCC." })}\n\n`,
            ),
          );
          await streamGate;
          const updated = {
            ...initialClarifyIntake,
            messages: [
              ...initialClarifyIntake.messages,
              {
                id: "msg-c-2",
                role: "user" as const,
                content: "4 hours per week",
                orderIndex: 2,
                createdAt: "2026-12-15T10:02:00.000Z",
              },
              {
                id: "msg-c-3",
                role: "assistant" as const,
                content: "Great — let us focus on MVCC.",
                orderIndex: 3,
                createdAt: "2026-12-15T10:02:01.000Z",
              },
            ],
          };
          controller.enqueue(
            encoder.encode(
              `event: done\ndata: ${JSON.stringify({ message: updated.messages[3], intake: updated })}\n\n`,
            ),
          );
          controller.close();
        },
      });
      return new HttpResponse(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    });

    const { container, user } = await renderAppRoutes({
      initialEntries: [`/new?intakeId=${clarifyId}`],
      user: learner,
    });

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Intake: PostgreSQL Internals",
    });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    // Viewport-locked outer scroll pane stays unboxed
    expect(container.querySelector('[data-viewport-lock="always"]')).not.toBeNull();
    const scrollPane = container.querySelector(
      '[data-slot="intake-message-scroll"]',
    ) as HTMLElement;
    expect(scrollPane).not.toBeNull();
    expect(scrollPane).not.toHaveClass("border");
    expect(scrollPane.closest('[data-slot="drafting-frame"]')).toBeNull();

    // Persisted Kora turn uses bg-paper-2 + border-rule + Kora accent speaker label
    const koraMsg = screen.getByText("What is your current experience with PostgreSQL?");
    const koraCard = koraMsg.closest("li")?.firstElementChild as HTMLElement | null;
    expect(koraCard).not.toBeNull();
    expect(koraCard).toHaveClass("border-rule", "bg-paper-2", "rounded-md", "border");
    const koraLabel = within(koraCard as HTMLElement).getByText("Kora");
    expect(koraLabel).toHaveClass("text-accent");

    // Persisted Learner turn uses bg-paper + border-rule + You pencil speaker label
    const learnerMsg = screen.getByText(
      "I write production SQL and want to learn MVCC and WAL internals.",
    );
    const learnerCard = learnerMsg.closest("li")?.firstElementChild as HTMLElement | null;
    expect(learnerCard).not.toBeNull();
    expect(learnerCard).toHaveClass("border-rule", "bg-paper", "rounded-md", "border");
    const learnerLabel = within(learnerCard as HTMLElement).getByText("You");
    expect(learnerLabel).toHaveClass("text-pencil");

    // Streaming Kora turn uses the same bg-paper-2 architectural frame
    await user.type(screen.getByLabelText(/your reply/i), "4 hours per week");
    await user.click(screen.getByRole("button", { name: /^send$/i }));

    const streamingMsg = await screen.findByText("Great — let us focus on MVCC.");
    const streamingCard = streamingMsg.closest("li")?.firstElementChild as HTMLElement | null;
    expect(streamingCard).not.toBeNull();
    expect(streamingCard).toHaveClass("border-rule", "bg-paper-2", "rounded-md", "border");
    expect(within(streamingCard as HTMLElement).getByText("Kora")).toHaveClass("text-accent");

    releaseStream();
    await waitFor(() => {
      expect(screen.getByLabelText(/your reply/i)).toBeEnabled();
    });
  });
});
