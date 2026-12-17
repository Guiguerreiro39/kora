import { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture } from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const BASES = [
  "http://localhost:9999",
  "http://localhost:3000",
  "http://localhost:3001",
  "",
] as const;

const ada = {
  id: "u-ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  timezone: "UTC",
};

describe("Zero-active-Path Home (/)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it("greets brand-new Learners by first name, offers inline topic composer + customize link + 3-step overview, and removes hardcoded starter topic buttons", async () => {
    installFakeProgressServer([]);

    const { router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome, Ada" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");

    const main = screen.getByRole("main");

    // Inline topic composer with broad cross-domain placeholder and Start Intake CTA
    const topicInput = within(main).getByLabelText("What do you want to learn?");
    expect(topicInput).toHaveAttribute("placeholder");
    const placeholder = topicInput.getAttribute("placeholder") ?? "";
    expect(placeholder).toMatch(/spanish|watercolor|macroeconomics|guitar|cooking|history/i);
    expect(placeholder).toMatch(/postgresql|python|rust|sql/i);
    expect(topicInput).not.toHaveFocus();

    expect(within(main).getByRole("button", { name: "Start Intake" })).toBeEnabled();

    // Secondary customize link opens /new Stage 1
    expect(
      within(main).getByRole("link", { name: "Customize pace & level first" }),
    ).toHaveAttribute("href", "/new");

    // No hardcoded software-engineering starter topic buttons
    expect(within(main).queryByText(/or start from a topic/i)).not.toBeInTheDocument();
    for (const legacyTopic of [
      "Web Application Security",
      "Rust Systems Programming",
      "Kubernetes & Cloud Infrastructure",
      "SQL & Database Internals",
      "PostgreSQL query tuning",
    ]) {
      expect(within(main).queryByRole("link", { name: legacyTopic })).not.toBeInTheDocument();
      expect(within(main).queryByRole("button", { name: legacyTopic })).not.toBeInTheDocument();
    }

    // Compact 3-step hairline overview for brand-new Learners
    expect(within(main).getByText("Clarify your goal")).toBeInTheDocument();
    expect(within(main).getByText("Review your Path")).toBeInTheDocument();
    expect(within(main).getByText("Study, verify & track")).toBeInTheDocument();

    // Brand-new Learners do not see archived-only Ledger or View archived Paths
    expect(screen.queryByRole("complementary", { name: "Ledger" })).not.toBeInTheDocument();
    expect(
      within(main).queryByRole("link", { name: /view archived paths/i }),
    ).not.toBeInTheDocument();
    expect(within(main).queryByRole("region", { name: "Drafts" })).not.toBeInTheDocument();
  });

  it("falls back to 'Start your first Path' heading when a brand-new Learner has no name", async () => {
    installFakeProgressServer([]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: { id: "u-anon", name: "   ", email: "anon@example.com", timezone: "UTC" },
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Start your first Path" }),
    ).toBeInTheDocument();
  });

  it("validates blank input inline without posting, creates an Intake directly on submit, and navigates to /new?intakeId=<id>", async () => {
    installFakeProgressServer([]);
    const postBodies: Array<{ topic?: string }> = [];

    const createdIntake = {
      id: "intake-home-1",
      topic: "Conversational Spanish for travel",
      status: "in_progress" as const,
      brief: null,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      startedPathId: null,
      messages: [
        {
          id: "msg-opener-1",
          role: "assistant" as const,
          content: "What situations do you want to feel comfortable handling in Spanish?",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    server.use(
      ...BASES.flatMap((base) => [
        http.post(`${base}/api/v1/intakes`, async ({ request }) => {
          const body = (await request.json()) as { topic?: string };
          postBodies.push(body);
          return HttpResponse.json(createdIntake, { status: 201 });
        }),
        http.get(`${base}/api/v1/intakes/intake-home-1`, () => HttpResponse.json(createdIntake)),
      ]),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    await screen.findByRole("heading", { level: 1, name: "Welcome, Ada" });
    const main = screen.getByRole("main");
    const topicInput = within(main).getByLabelText("What do you want to learn?");
    const startButton = within(main).getByRole("button", { name: "Start Intake" });

    // Blank submission shows accessible inline validation error and focuses input
    await user.type(topicInput, "   ");
    await user.click(startButton);

    expect(
      await within(main).findByText(/enter a topic or goal to start your intake/i),
    ).toBeInTheDocument();
    expect(topicInput).toHaveAttribute("aria-invalid", "true");
    expect(topicInput).toHaveFocus();
    expect(postBodies).toEqual([]);

    // Valid topic submits POST /api/v1/intakes and navigates to /new?intakeId=intake-home-1
    await user.clear(topicInput);
    await user.type(topicInput, "  Conversational Spanish for travel  ");
    await user.click(startButton);

    await waitFor(() => {
      expect(postBodies).toEqual([{ topic: "Conversational Spanish for travel" }]);
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
      expect(router.state.location.search).toEqual({ intakeId: "intake-home-1" });
    });
    expect(
      await screen.findByRole("heading", { name: "Intake: Conversational Spanish for travel" }),
    ).toBeInTheDocument();
  });

  it("shows an accessible inline error alert when POST /api/v1/intakes fails and allows retrying", async () => {
    installFakeProgressServer([]);
    let attempts = 0;

    const createdIntake = {
      id: "intake-retry-1",
      topic: "Watercolor landscapes",
      status: "in_progress" as const,
      brief: null,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      startedPathId: null,
      messages: [
        {
          id: "msg-retry-1",
          role: "assistant" as const,
          content: "Have you painted with watercolors before?",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    server.use(
      ...BASES.flatMap((base) => [
        http.post(`${base}/api/v1/intakes`, () => {
          attempts += 1;
          if (attempts === 1) {
            return honoErrorResponse(
              503,
              "AI_UNAVAILABLE",
              "Intake service is temporarily unavailable.",
            );
          }
          return HttpResponse.json(createdIntake, { status: 201 });
        }),
        http.get(`${base}/api/v1/intakes/intake-retry-1`, () => HttpResponse.json(createdIntake)),
      ]),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    await screen.findByRole("heading", { level: 1, name: "Welcome, Ada" });
    const main = screen.getByRole("main");
    const topicInput = within(main).getByLabelText("What do you want to learn?");
    const startButton = within(main).getByRole("button", { name: "Start Intake" });

    await user.type(topicInput, "Watercolor landscapes");
    await user.click(startButton);

    expect(await within(main).findByRole("alert")).toHaveTextContent(
      /intake service is temporarily unavailable/i,
    );
    expect(router.state.location.pathname).toBe("/");

    // Retry succeeds and navigates to /new?intakeId=intake-retry-1
    await user.click(startButton);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
      expect(router.state.location.search).toEqual({ intakeId: "intake-retry-1" });
    });
  });

  it("surfaces live Drafts prominently in priority order (Failed, Ready, Generating with spinner & stage/Chapters, Clarifying) with zero duplicate polling", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installFakeProgressServer([]);

    let intakesRequests = 0;
    const initialIntakes = [
      {
        id: "draft-clarify",
        topic: "Macroeconomics fundamentals",
        status: "in_progress" as const,
        messageCount: 2,
        hasDraftPath: false,
        draftPathTitle: null,
        generationStatus: "idle" as const,
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
        generationAttempts: 0,
        generationError: null,
        generationStartedAt: null,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-05T10:05:00.000Z",
      },
      {
        id: "draft-generating",
        topic: "Classical Guitar Technique",
        status: "in_progress" as const,
        messageCount: 3,
        hasDraftPath: false,
        draftPathTitle: null,
        generationStatus: "generating" as const,
        generationStage: "expanding_chapters" as const,
        generationChaptersCompleted: 2,
        generationChaptersTotal: 6,
        generationAttempts: 1,
        generationError: null,
        generationStartedAt: new Date().toISOString(),
        createdAt: "2026-12-05T10:10:00.000Z",
        updatedAt: "2026-12-05T10:15:00.000Z",
      },
      {
        id: "draft-ready",
        topic: "Watercolor Basics",
        status: "in_progress" as const,
        messageCount: 4,
        hasDraftPath: true,
        draftPathTitle: "Watercolor Landscapes & Washes",
        generationStatus: "idle" as const,
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
        generationAttempts: 1,
        generationError: null,
        generationStartedAt: null,
        createdAt: "2026-12-05T10:20:00.000Z",
        updatedAt: "2026-12-05T10:25:00.000Z",
      },
      {
        id: "draft-failed",
        topic: "Intro to Astronomy",
        status: "in_progress" as const,
        messageCount: 3,
        hasDraftPath: false,
        draftPathTitle: null,
        generationStatus: "failed" as const,
        generationStage: null,
        generationChaptersCompleted: null,
        generationChaptersTotal: null,
        generationAttempts: 3,
        generationError: "Timed out generating resources.",
        generationStartedAt: null,
        createdAt: "2026-12-05T10:30:00.000Z",
        updatedAt: "2026-12-05T10:35:00.000Z",
      },
    ];

    const handler = () => {
      intakesRequests += 1;
      if (intakesRequests === 1) {
        return HttpResponse.json({ intakes: initialIntakes });
      }
      return HttpResponse.json({
        intakes: initialIntakes.map((item) =>
          item.id === "draft-generating"
            ? {
                ...item,
                hasDraftPath: true,
                draftPathTitle: "Classical Guitar Foundations",
                generationStatus: "idle" as const,
                generationStage: null,
                generationChaptersCompleted: null,
                generationChaptersTotal: null,
                generationStartedAt: null,
              }
            : item,
        ),
      });
    };

    server.use(...BASES.map((base) => http.get(`${base}/api/v1/intakes`, handler)));

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: 60_000, gcTime: 60_000 },
        mutations: { retry: false },
      },
    });

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
      queryClient,
    });

    await screen.findByRole("heading", { level: 1, name: "Welcome, Ada" });
    const main = screen.getByRole("main");
    const draftsSection = await within(main).findByRole("region", { name: "Drafts" });

    // Shared query cache: only 1 request on mount (zero duplicate polling)
    expect(intakesRequests).toBe(1);

    // Ordered Failed -> Ready -> Generating -> Clarifying, each linking to /new?intakeId=<id>
    const draftLinks = within(draftsSection).getAllByRole("link");
    expect(draftLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/new?intakeId=draft-failed",
      "/new?intakeId=draft-ready",
      "/new?intakeId=draft-generating",
      "/new?intakeId=draft-clarify",
    ]);

    const [failedLink, readyLink, generatingLink, clarifyingLink] = draftLinks;
    expect(failedLink).toHaveTextContent("Intro to Astronomy");
    expect(failedLink).toHaveTextContent(/Failed/i);
    expect(failedLink).toHaveTextContent(/Retry/i);
    expect(failedLink?.querySelector('[data-status="failed"]')).not.toBeNull();

    expect(readyLink).toHaveTextContent("Watercolor Basics");
    expect(readyLink).toHaveTextContent(/Ready/i);
    expect(readyLink).toHaveTextContent(/Review & start/i);
    expect(readyLink?.querySelector('[data-status="ready"]')).not.toBeNull();

    expect(generatingLink).toHaveTextContent("Classical Guitar Technique");
    expect(generatingLink).toHaveTextContent(/Expanding Chapters/i);
    expect(generatingLink).toHaveTextContent("2/6 Chapters");
    expect(generatingLink?.querySelector('[data-status="generating"]')).not.toBeNull();
    expect(generatingLink?.querySelector(".kora-spinner")).not.toBeNull();

    expect(clarifyingLink).toHaveTextContent("Macroeconomics fundamentals");
    expect(clarifyingLink).toHaveTextContent(/Clarifying/i);
    expect(clarifyingLink).toHaveTextContent(/Continue Intake/i);
    expect(clarifyingLink?.querySelector('[data-status="clarifying"]')).not.toBeNull();

    // After 3s AuthenticatedLayout shared poll updates live to Ready without duplicating requests
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(intakesRequests).toBe(2);

    await waitFor(() => {
      const updatedGuitar = within(draftsSection).getByRole("link", {
        name: /Classical Guitar Technique/i,
      });
      expect(updatedGuitar).toHaveTextContent(/Review & start/i);
      expect(updatedGuitar.querySelector('[data-status="ready"]')).not.toBeNull();
    });
  });

  it("greets archived-only Learners with 'Welcome back, <First name>', preserves global Total XP + Streak + Longest Streak + 12-week WeekStrip Ledger, links to archived Paths, and hides the 3-step first-run overview", async () => {
    const archivedPath = {
      ...progressFixture,
      path: {
        ...progressFixture.path,
        status: "archived" as const,
      },
    };
    installFakeProgressServer([archivedPath]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome back, Ada" }),
    ).toBeInTheDocument();

    const main = screen.getByRole("main");

    // Inline topic composer and customize link stay available
    expect(within(main).getByLabelText("What do you want to learn?")).toBeInTheDocument();
    expect(within(main).getByRole("button", { name: "Start Intake" })).toBeEnabled();
    expect(
      within(main).getByRole("link", { name: "Customize pace & level first" }),
    ).toHaveAttribute("href", "/new");

    // Direct link to archived Paths in Settings
    expect(within(main).getByRole("link", { name: "View archived Paths" })).toHaveAttribute(
      "href",
      "/settings",
    );

    // First-run 3-step overview is hidden for returning archived-only Learners
    expect(within(main).queryByText("Clarify your goal")).not.toBeInTheDocument();
    expect(within(main).queryByText("Review your Path")).not.toBeInTheDocument();
    expect(within(main).queryByText("Study, verify & track")).not.toBeInTheDocument();

    // Preserved global Ledger (desktop sticky rail + compact inline summary)
    const ledger = screen.getByRole("complementary", { name: "Ledger" });
    expect(within(ledger).getByText("Total XP")).toBeInTheDocument();
    expect(within(ledger).getByText("100")).toBeInTheDocument();
    expect(within(ledger).getByText("Streak")).toBeInTheDocument();
    expect(within(ledger).getByText("Longest Streak")).toBeInTheDocument();
    expect(
      within(ledger).getByRole("img", {
        name: "Last 12 weeks; 4 in a row, this week not yet",
      }),
    ).toBeInTheDocument();

    const inlineSummary = within(main).getByRole("region", { name: "Progress summary" });
    expect(within(inlineSummary).getByText("Total XP")).toBeInTheDocument();
    expect(within(inlineSummary).getByText("100")).toBeInTheDocument();
    expect(
      within(inlineSummary).getByRole("img", {
        name: "Last 12 weeks; 4 in a row, this week not yet",
      }),
    ).toBeInTheDocument();
  });

  it("falls back to 'Home' heading for unnamed archived-only Learners", async () => {
    const archivedPath = {
      ...progressFixture,
      path: {
        ...progressFixture.path,
        status: "archived" as const,
      },
    };
    installFakeProgressServer([archivedPath]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: { id: "u-anon-archived", name: "  ", email: "anon@example.com", timezone: "UTC" },
    });

    expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View archived Paths" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("does not hijack navigation if the Learner navigates away before inline Start Intake resolves", async () => {
    installFakeProgressServer([]);

    let resolveCreate!: (value: Response) => void;
    const createPromise = new Promise<Response>((resolve) => {
      resolveCreate = resolve;
    });

    const createdIntake = {
      id: "intake-unmounted-1",
      topic: "Conversational Spanish",
      status: "in_progress" as const,
      brief: null,
      draftPath: null,
      generationStatus: "idle" as const,
      generationAttempts: 0,
      generationError: null,
      generationStartedAt: null,
      startedPathId: null,
      messages: [
        {
          id: "msg-1",
          role: "assistant" as const,
          content: "What is your goal?",
          orderIndex: 0,
          createdAt: "2026-12-05T12:00:00.000Z",
        },
      ],
      createdAt: "2026-12-05T12:00:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    server.use(
      ...BASES.flatMap((base) => [
        http.post(`${base}/api/v1/intakes`, () => createPromise),
        http.get(`${base}/api/v1/intakes/intake-unmounted-1`, () =>
          HttpResponse.json(createdIntake),
        ),
      ]),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    await screen.findByRole("heading", { level: 1, name: "Welcome, Ada" });
    const main = screen.getByRole("main");
    await user.type(
      within(main).getByLabelText("What do you want to learn?"),
      "Conversational Spanish",
    );
    await user.click(within(main).getByRole("button", { name: "Start Intake" }));

    // Navigate away while POST /api/v1/intakes is still in flight
    const [settingsLink] = screen.getAllByRole("link", { name: /^Settings$/i });
    expect(settingsLink).toBeDefined();
    if (!settingsLink) {
      throw new Error("Expected Settings link");
    }
    await user.click(settingsLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/settings");
    });

    // Resolve the in-flight mutation after LearnerHomeZeroPaths has unmounted
    await act(async () => {
      resolveCreate(HttpResponse.json(createdIntake, { status: 201 }));
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(router.state.location.pathname).toBe("/settings");
  });

  it("refetches stale Drafts when navigating from /settings back to zero-Path Home after staleTime expires", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installFakeProgressServer([]);
    let intakeCalls = 0;

    server.use(
      ...BASES.map((base) =>
        http.get(`${base}/api/v1/intakes`, () => {
          intakeCalls += 1;
          if (intakeCalls === 1) {
            return HttpResponse.json({ intakes: [] });
          }
          return HttpResponse.json({
            intakes: [
              {
                id: "draft-stale-1",
                topic: "Watercolor Landscapes",
                status: "in_progress",
                messageCount: 2,
                hasDraftPath: true,
                draftPathTitle: "Watercolor Landscapes",
                generationStatus: "idle",
                generationStage: null,
                generationChaptersCompleted: null,
                generationChaptersTotal: null,
                generationAttempts: 1,
                generationError: null,
                generationStartedAt: null,
                createdAt: "2026-12-05T10:00:00.000Z",
                updatedAt: "2026-12-05T10:05:00.000Z",
              },
            ],
          });
        }),
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: 60_000 },
        mutations: { retry: false },
      },
    });

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: ada,
      queryClient,
    });

    await screen.findByRole("heading", { level: 1, name: "Settings" });
    await waitFor(() => {
      expect(intakeCalls).toBe(1);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(65_000);
    });

    const [homeLink] = screen.getAllByRole("link", { name: /^Home$/i });
    expect(homeLink).toBeDefined();
    if (!homeLink) {
      throw new Error("Expected Home link");
    }
    await user.click(homeLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    await screen.findByRole("heading", { level: 1, name: "Welcome, Ada" });

    const main = screen.getByRole("main");
    expect(
      await within(main).findByRole("link", { name: /Watercolor Landscapes/i }),
    ).toBeInTheDocument();
  });

  it("frames the inline topic composer in a Tier 1 DraftingFrame with corner marks, 3-segment accent rule, and soft drafting grid while keeping Drafts, How Kora works, and archived Ledger open with tighter h1 tracking", async () => {
    installFakeProgressServer([]);
    server.use(
      ...BASES.map((base) =>
        http.get(`${base}/api/v1/intakes`, () =>
          HttpResponse.json({
            intakes: [
              {
                id: "draft-open-1",
                topic: "Conversational Japanese",
                status: "in_progress",
                messageCount: 2,
                hasDraftPath: false,
                draftPathTitle: null,
                generationStatus: "idle",
                generationStage: null,
                generationChaptersCompleted: null,
                generationChaptersTotal: null,
                generationAttempts: 0,
                generationError: null,
                generationStartedAt: null,
                createdAt: "2026-12-05T10:00:00.000Z",
                updatedAt: "2026-12-05T10:05:00.000Z",
              },
            ],
          }),
        ),
      ),
    );

    const { unmount } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const heading = await screen.findByRole("heading", { level: 1, name: "Welcome, Ada" });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const main = screen.getByRole("main");
    const topicInput = within(main).getByLabelText("What do you want to learn?");
    const composerFrame = topicInput.closest<HTMLElement>('[data-slot="drafting-frame"]');
    expect(composerFrame).not.toBeNull();
    expect(composerFrame).toHaveClass("bg-paper", "border-rule", "rounded-md", "border");
    expect(composerFrame).not.toHaveClass("overflow-hidden");

    const marks = composerFrame?.querySelectorAll('svg[data-slot="registration-mark"]') ?? [];
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }

    const accentRule = composerFrame?.querySelector('[data-slot="accent-rule-bar"]');
    expect(accentRule).not.toBeNull();
    expect(accentRule).toHaveAttribute("aria-hidden", "true");
    expect(accentRule).toHaveClass("pointer-events-none");
    expect(accentRule?.children).toHaveLength(3);

    const gridBackdrop = composerFrame?.querySelector('[data-slot="drafting-frame-grid"]');
    expect(gridBackdrop).not.toBeNull();
    expect(gridBackdrop).toHaveAttribute("aria-hidden", "true");
    expect(gridBackdrop).toHaveClass("pointer-events-none", "overflow-hidden");
    expect(gridBackdrop?.querySelector(".kora-drafting-grid-soft")).not.toBeNull();

    // Drafts and How Kora works stay Tier 3 open hairlines with zero corner marks
    const draftsRegion = await within(main).findByRole("region", { name: "Drafts" });
    const howKoraWorksRegion = within(main).getByRole("region", { name: "How Kora works" });
    for (const region of [draftsRegion, howKoraWorksRegion]) {
      expect(region.querySelector('[data-slot="drafting-frame"]')).toBeNull();
      expect(region.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);
    }

    unmount();

    // Archived-only returning Learner: composer stays Tier 1 framed, archived Ledger rails stay Tier 3 open
    const archivedPath = {
      ...progressFixture,
      path: {
        ...progressFixture.path,
        status: "archived" as const,
      },
    };
    installFakeProgressServer([archivedPath]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const returningHeading = await screen.findByRole("heading", {
      level: 1,
      name: "Welcome back, Ada",
    });
    expect(returningHeading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const returningMain = screen.getByRole("main");
    const returningInput = within(returningMain).getByLabelText("What do you want to learn?");
    expect(returningInput.closest('[data-slot="drafting-frame"]')).not.toBeNull();

    for (const region of [
      screen.getByRole("complementary", { name: "Ledger" }),
      within(returningMain).getByRole("region", { name: "Progress summary" }),
    ]) {
      expect(region.querySelector('[data-slot="drafting-frame"]')).toBeNull();
      expect(region.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);
    }
  });
});
