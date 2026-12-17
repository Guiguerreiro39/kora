import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server } from "@/test/msw-server";
import { createTestQueryClient, renderAppRoutes } from "@/test/render";

const learner = {
  id: "u-original-intake-1",
  name: "Alice Learner",
  email: "alice@example.com",
  timezone: "UTC",
};

const completedIntake = {
  id: "intake-original-1",
  topic: "Rust systems",
  status: "completed" as const,
  brief: null,
  draftPath: null,
  generationStatus: "idle" as const,
  generationAttempts: 0,
  generationError: null,
  generationStartedAt: null,
  messages: [
    {
      id: "msg-o-0",
      role: "assistant" as const,
      content: "What is your background with Rust?",
      orderIndex: 0,
      createdAt: "2026-12-01T10:00:00.000Z",
    },
    {
      id: "msg-o-1",
      role: "user" as const,
      content: "I ship Go services and want Rust for systems work, 4 hours weekly.",
      orderIndex: 1,
      createdAt: "2026-12-01T10:01:00.000Z",
    },
  ],
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:05:00.000Z",
};

function registerIntake(handler: Parameters<typeof http.get>[1]) {
  for (const base of [
    "http://localhost:9999",
    "http://localhost:3000",
    "http://localhost:3001",
    "",
  ]) {
    server.use(http.get(`${base}/api/v1/intakes/:intakeId`, handler));
  }
}

describe("Original Intake on a started Path", () => {
  it("links a Path with an intakeId to its read-only Original Intake", async () => {
    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: completedIntake.id } },
    ]);
    registerIntake(async ({ params }) =>
      params.intakeId === completedIntake.id
        ? HttpResponse.json(completedIntake)
        : honoErrorResponse(404, "NOT_FOUND", "Intake not found"),
    );

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-rust"],
      user: learner,
    });

    await user.click(await screen.findByRole("link", { name: /original intake/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/intake");
    });
    expect(
      await screen.findByText("I ship Go services and want Rust for systems work, 4 hours weekly."),
    ).toBeInTheDocument();
    expect(screen.getByText("What is your background with Rust?")).toBeInTheDocument();
    expect(screen.getByText(/read-only/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/your reply/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^send$/i })).not.toBeInTheDocument();
  });

  it("does not offer Original Intake on Paths without an intakeId", async () => {
    installFakeProgressServer([progressFixture]);

    await renderAppRoutes({ initialEntries: ["/paths/path-appsec"], user: learner });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();
    const pathViews = screen.getByRole("navigation", { name: "Path views" });
    expect(within(pathViews).getByRole("link", { name: /badges/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /original intake/i })).not.toBeInTheDocument();
  });

  it("renders a 300ms-delayed layout-matched static skeleton while Original Intake is loading", async () => {
    let resolveFetch: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      resolveFetch = resolve;
    });

    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: completedIntake.id } },
    ]);
    registerIntake(async () => {
      await gate;
      return HttpResponse.json(completedIntake);
    });

    const { container } = await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    // Under 300ms: no plain loading text and no skeleton flicker
    expect(screen.queryByText(/loading original intake…/i)).not.toBeInTheDocument();
    expect(container.querySelector('[data-slot="skeleton-region"]')).toBeNull();

    // After 300ms: static skeleton region renders
    const skeletonStatus = await screen.findByText(
      "Loading Original Intake",
      {},
      { timeout: 1000 },
    );
    const region = skeletonStatus.closest('[data-slot="skeleton-region"]');
    expect(region).not.toBeNull();
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(container.querySelectorAll('[data-slot="skeleton-bar"]').length).toBeGreaterThan(0);

    // Resolving swaps skeleton for read-only transcript
    resolveFetch();
    expect(
      await screen.findByText("I ship Go services and want Rust for systems work, 4 hours weekly."),
    ).toBeInTheDocument();
    expect(container.querySelector('[data-slot="skeleton-region"]')).toBeNull();
  });

  it("renders a clean error state with a Back to Path link when Original Intake fails to load", async () => {
    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: completedIntake.id } },
    ]);
    registerIntake(async () => honoErrorResponse(404, "NOT_FOUND", "Intake not found"));

    await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: /could not load original intake/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/intake not found/i);
    expect(screen.getByRole("link", { name: /back to path/i })).toHaveAttribute(
      "href",
      "/paths/path-rust",
    );
  });

  it("locks the viewport with a contained scrollable transcript, wide right rail, and compact Intake details sheet", async () => {
    const intakeWithBrief = {
      id: "intake-original-opts",
      topic: "I want to improve my japanese",
      status: "completed" as const,
      brief: {
        experience: "Intermediate",
        pace: "5–8h",
        focus: "Hands-on",
        goal: "Hold everyday conversations and pass JLPT N3",
        currentBaseline: "Know hiragana, katakana, and basic N4 grammar",
        inScope: ["Listening comprehension", "Conversation drills"],
        outOfScope: ["Classical kanji calligraphy"],
        constraints: ["No paid textbooks"],
        preferredFormats: ["Audio dialogs", "Short drills"],
        readyToGenerate: true,
      },
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      messages: [
        {
          id: "msg-opt-0",
          role: "assistant" as const,
          content: "Let's build a Path to help you improve your Japanese.",
          orderIndex: 0,
          createdAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "msg-opt-1",
          role: "user" as const,
          content: "I want to focus on listening comprehension and everyday conversation.",
          orderIndex: 1,
          createdAt: "2026-12-01T10:01:00.000Z",
        },
        {
          id: "msg-opt-2",
          role: "assistant" as const,
          content: "What concrete outcome do you want to reach by the end of this Path?",
          orderIndex: 2,
          createdAt: "2026-12-01T10:02:00.000Z",
        },
      ],
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:05:00.000Z",
    };

    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: intakeWithBrief.id } },
    ]);
    registerIntake(async () => HttpResponse.json(intakeWithBrief));

    const { container, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    const summary = await screen.findByRole("complementary", { name: /intake context summary/i });
    expect(summary).toHaveClass(
      "hidden",
      "wide:block",
      "wide:min-h-0",
      "wide:w-[var(--ledger)]",
      "wide:flex-none",
      "wide:overflow-y-auto",
      "wide:overscroll-contain",
    );
    expect(summary).not.toHaveClass(
      "wide:flex",
      "wide:flex-col",
      "justify-end",
      "wide:justify-end",
    );
    expect(summary.firstElementChild).not.toHaveClass("mt-auto", "justify-end");
    expect(within(summary).getByText("Original prompt")).toBeInTheDocument();
    expect(within(summary).getByText("I want to improve my japanese")).toBeInTheDocument();
    expect(within(summary).getByText("Status")).toBeInTheDocument();
    expect(within(summary).getByText("Started")).toBeInTheDocument();
    expect(within(summary).getByText("Created")).toBeInTheDocument();
    expect(within(summary).getByText("Dec 1, 2026")).toBeInTheDocument();
    expect(within(summary).getByText("Messages")).toBeInTheDocument();
    expect(within(summary).getByText("3")).toBeInTheDocument();

    const briefSection = within(summary).getByRole("region", { name: "Intake Brief" });
    expect(within(briefSection).getByText("Experience")).toBeInTheDocument();
    expect(within(briefSection).getByText("Intermediate")).toBeInTheDocument();
    expect(within(briefSection).getByText("Weekly pace")).toBeInTheDocument();
    expect(within(briefSection).getByText("5–8h")).toBeInTheDocument();
    expect(within(briefSection).getByText("Learning focus")).toBeInTheDocument();
    expect(within(briefSection).getByText("Hands-on")).toBeInTheDocument();
    expect(
      within(briefSection).getByText("Hold everyday conversations and pass JLPT N3"),
    ).toBeInTheDocument();
    expect(within(briefSection).getByText("Listening comprehension")).toBeInTheDocument();
    expect(within(briefSection).getByText("Ready")).toBeInTheDocument();

    const lockedMain = container.querySelector('main[data-viewport-lock="always"]');
    expect(lockedMain).not.toBeNull();
    expect(lockedMain).toHaveClass("flex", "min-h-0", "flex-1", "flex-col");

    const layoutRow = container.querySelector('[data-slot="original-intake-layout"]');
    expect(layoutRow).not.toBeNull();
    expect(layoutRow).toHaveClass(
      "flex",
      "min-h-0",
      "flex-1",
      "flex-col",
      "wide:flex-row",
      "wide:gap-12",
    );

    const transcript = container.querySelector('[data-slot="original-intake-transcript"]');
    expect(transcript).not.toBeNull();
    expect(transcript).toHaveClass("flex", "min-h-0", "flex-1", "flex-col");
    expect(
      within(transcript as HTMLElement).getByText("Conversation transcript"),
    ).toBeInTheDocument();
    expect(within(transcript as HTMLElement).getByText("3 messages")).toBeInTheDocument();
    expect(
      within(transcript as HTMLElement).queryByText("Step 1 preferences"),
    ).not.toBeInTheDocument();

    // Contained transcript scroll starting at message 1 (scrollTop === 0, autoScroll disabled)
    expect(transcript?.querySelector('[data-slot="intake-message-flow"]')).toBeNull();
    const messageScroll = transcript?.querySelector(
      '[data-slot="intake-message-scroll"]',
    ) as HTMLElement | null;
    expect(messageScroll).not.toBeNull();
    expect(messageScroll).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain");
    expect(messageScroll?.scrollTop).toBe(0);

    // Glossary-compliant subtitle and numeric-only font-mono on Weekly pace
    expect(
      screen.getByText(
        "Your topic, Intake Brief, and conversation as captured before this Path started.",
      ),
    ).toBeInTheDocument();
    expect(within(briefSection).getByText("5–8h")).toHaveClass("font-mono");

    // Compact <1120px Intake details sheet stays closed by default and opens on click
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const detailsTrigger = screen.getByRole("button", { name: "Intake details" });
    expect(detailsTrigger).toHaveClass("wide:hidden");

    await user.click(detailsTrigger);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Intake details" })).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Original prompt, metadata, and Intake Brief captured before this Path started.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Original prompt")).toBeInTheDocument();
    expect(within(dialog).getByText("I want to improve my japanese")).toBeInTheDocument();
    expect(within(dialog).getByText("Status")).toBeInTheDocument();
    expect(within(dialog).getByText("Started")).toBeInTheDocument();
    expect(within(dialog).getByText("Created")).toBeInTheDocument();
    expect(within(dialog).getByText("Dec 1, 2026")).toBeInTheDocument();
    expect(within(dialog).getByText("Messages")).toBeInTheDocument();
    expect(within(dialog).getByText("3")).toBeInTheDocument();
    expect(within(dialog).getByRole("region", { name: "Intake Brief" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Close intake details" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("does not apply font-mono to free-form prose in IntakeBriefPanel pace", async () => {
    const prosePaceIntake = {
      ...completedIntake,
      id: "intake-prose-pace",
      brief: {
        experience: "Beginner",
        pace: "Evenings when I have energy",
        focus: "Balanced",
        goal: "Learn Rust",
        currentBaseline: null,
        inScope: [],
        outOfScope: [],
        constraints: [],
        preferredFormats: [],
        readyToGenerate: false,
      },
    };

    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: prosePaceIntake.id } },
    ]);
    registerIntake(async () => HttpResponse.json(prosePaceIntake));

    await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    const paceValue = await screen.findByText("Evenings when I have energy");
    expect(paceValue).not.toHaveClass("font-mono");
  });

  it("closes the Intake details sheet when navigating to a different intakeId", async () => {
    const secondIntake = {
      ...completedIntake,
      id: "intake-original-2",
      topic: "Application security",
      messages: [
        {
          id: "msg-o2-0",
          role: "assistant" as const,
          content: "Which application security topics do you want to prioritize?",
          orderIndex: 0,
          createdAt: "2026-12-02T10:00:00.000Z",
        },
      ],
    };

    installFakeProgressServer([
      { ...progressFixture, path: { ...progressFixture.path, intakeId: secondIntake.id } },
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: completedIntake.id } },
    ]);
    registerIntake(async ({ params }) => {
      if (params.intakeId === completedIntake.id) {
        return HttpResponse.json(completedIntake);
      }
      if (params.intakeId === secondIntake.id) {
        return HttpResponse.json(secondIntake);
      }
      return honoErrorResponse(404, "NOT_FOUND", "Intake not found");
    });

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    await user.click(await screen.findByRole("button", { name: "Intake details" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await router.navigate({
      to: "/paths/$pathId/intake",
      params: { pathId: "path-appsec" },
    });

    expect(
      await screen.findByText("Which application security topics do you want to prioritize?"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders Kora Markdown as formatted HTML while keeping Learner messages plain text", async () => {
    const markdownIntake = {
      ...completedIntake,
      id: "intake-original-markdown",
      messages: [
        {
          id: "msg-md-0",
          role: "assistant" as const,
          content: [
            "### Scope Focus",
            "",
            "We will prioritize **Tokio** and `Pin<Box<T>>`:",
            "",
            "- Poll loops",
            "- Waker dispatch",
            "",
            "See [Async Book](https://rust-lang.github.io/async-book/) and ignore [bad](javascript:alert(1)).",
          ].join("\n"),
          orderIndex: 0,
          createdAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "msg-md-1",
          role: "user" as const,
          content:
            "Keep **bold** raw, `code` literal, and [not a link](https://example.com) verbatim.",
          orderIndex: 1,
          createdAt: "2026-12-01T10:01:00.000Z",
        },
      ],
    };

    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: markdownIntake.id } },
    ]);
    registerIntake(async () => HttpResponse.json(markdownIntake));

    await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    const transcript = await screen.findByRole("region", { name: "Intake conversation" });
    expect(
      within(transcript).getByRole("heading", { level: 4, name: "Scope Focus" }),
    ).toBeInTheDocument();
    expect(within(transcript).getByText("Tokio").tagName).toBe("STRONG");
    expect(within(transcript).getByText("Pin<Box<T>>").tagName).toBe("CODE");
    expect(within(transcript).getByText("Poll loops").closest("ul")).not.toBeNull();
    const safeLink = within(transcript).getByRole("link", { name: "Async Book" });
    expect(safeLink).toHaveAttribute("href", "https://rust-lang.github.io/async-book/");
    expect(safeLink).toHaveAttribute("target", "_blank");
    expect(safeLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(transcript).queryByRole("link", { name: "bad" })).not.toBeInTheDocument();

    const learnerPara = within(transcript).getByText(
      "Keep **bold** raw, `code` literal, and [not a link](https://example.com) verbatim.",
    );
    expect(learnerPara.tagName).toBe("P");
    expect(learnerPara).toHaveClass("break-words");
    expect(within(transcript).queryByRole("link", { name: "not a link" })).not.toBeInTheDocument();
  });

  it("resets transcript scrollTop to 0 when switching to another cached Path Original Intake", async () => {
    const intakeA = {
      ...completedIntake,
      id: "intake-cached-a",
      topic: "Web Security",
      messages: Array.from({ length: 12 }, (_, idx) => ({
        id: `a-msg-${idx}`,
        role: (idx % 2 === 0 ? "assistant" : "user") as "assistant" | "user",
        content: `Path A message ${idx + 1}`,
        orderIndex: idx,
        createdAt: "2026-12-01T10:00:00.000Z",
      })),
    };

    const intakeB = {
      ...completedIntake,
      id: "intake-cached-b",
      topic: "Rust Systems",
      messages: Array.from({ length: 12 }, (_, idx) => ({
        id: `b-msg-${idx}`,
        role: (idx % 2 === 0 ? "assistant" : "user") as "assistant" | "user",
        content: `Path B message ${idx + 1}`,
        orderIndex: idx,
        createdAt: "2026-12-02T10:00:00.000Z",
      })),
    };

    installFakeProgressServer([
      { ...progressFixture, path: { ...progressFixture.path, intakeId: intakeA.id } },
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: intakeB.id } },
    ]);
    registerIntake(async ({ params }) => {
      if (params.intakeId === intakeA.id) return HttpResponse.json(intakeA);
      if (params.intakeId === intakeB.id) return HttpResponse.json(intakeB);
      return honoErrorResponse(404, "NOT_FOUND", "Intake not found");
    });

    const queryClient = createTestQueryClient();
    const { router } = await renderAppRoutes({
      initialEntries: [`/paths/${rustPathFixture.path.id}/intake`],
      user: learner,
      queryClient,
    });
    expect(await screen.findByText("Path B message 1")).toBeInTheDocument();

    await act(async () => {
      await router.navigate({
        to: "/paths/$pathId/intake",
        params: { pathId: progressFixture.path.id },
      });
    });
    expect(await screen.findByText("Path A message 1")).toBeInTheDocument();

    const scrollElA = document.querySelector('[data-slot="intake-message-scroll"]') as HTMLElement;
    expect(scrollElA).not.toBeNull();
    scrollElA.scrollTop = 420;
    fireEvent.scroll(scrollElA);
    expect(scrollElA.scrollTop).toBe(420);

    await act(async () => {
      await router.navigate({
        to: "/paths/$pathId/intake",
        params: { pathId: rustPathFixture.path.id },
      });
    });
    expect(await screen.findByText("Path B message 1")).toBeInTheDocument();

    const scrollElB = document.querySelector('[data-slot="intake-message-scroll"]') as HTMLElement;
    expect(scrollElB).not.toBeNull();
    expect(scrollElB.scrollTop).toBe(0);
  });

  it("applies unified editorial heading tracking and architectural message framing on Original Intake without boxing the scroll container", async () => {
    installFakeProgressServer([
      progressFixture,
      { ...rustPathFixture, path: { ...rustPathFixture.path, intakeId: completedIntake.id } },
    ]);
    registerIntake(async () => HttpResponse.json(completedIntake));

    const { container } = await renderAppRoutes({
      initialEntries: ["/paths/path-rust/intake"],
      user: learner,
    });

    const heading = await screen.findByRole("heading", { level: 1, name: "Original Intake" });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const scrollPane = container.querySelector(
      '[data-slot="intake-message-scroll"]',
    ) as HTMLElement | null;
    expect(scrollPane).not.toBeNull();
    expect(scrollPane).not.toHaveClass("border");

    const koraTurn = screen.getByText("What is your background with Rust?").closest("li")
      ?.firstElementChild as HTMLElement | null;
    expect(koraTurn).not.toBeNull();
    expect(koraTurn).toHaveClass("border-rule", "bg-paper-2", "rounded-md", "border");
    expect(within(koraTurn as HTMLElement).getByText("Kora")).toHaveClass("text-accent");

    const learnerTurn = screen
      .getByText("I ship Go services and want Rust for systems work, 4 hours weekly.")
      .closest("li")?.firstElementChild as HTMLElement | null;
    expect(learnerTurn).not.toBeNull();
    expect(learnerTurn).toHaveClass("border-rule", "bg-paper", "rounded-md", "border");
    expect(within(learnerTurn as HTMLElement).getByText("You")).toHaveClass("text-pencil");
  });
});
