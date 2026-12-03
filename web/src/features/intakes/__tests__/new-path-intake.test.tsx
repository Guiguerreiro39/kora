import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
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

    registerAllOrigins("post", "/api/v1/intakes", async () => {
      return HttpResponse.json(
        {
          id: intakeId,
          topic: "Distributed consensus",
          status: "in_progress",
          draftPath: null,
          messages: [
            {
              id: "msg-0",
              role: "assistant",
              content: "What is your background with distributed systems?",
              orderIndex: 0,
              createdAt: "2026-12-03T19:00:00.000Z",
            },
          ],
          createdAt: "2026-12-03T19:00:00.000Z",
          updatedAt: "2026-12-03T19:00:00.000Z",
        },
        { status: 201 },
      );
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
});
