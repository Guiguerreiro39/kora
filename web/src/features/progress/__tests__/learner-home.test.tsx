import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { HomeView } from "@/shared/api/generated/models/homeView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  branchingProgressFixture,
  completeProgressFixture,
  defaultHomeFixture,
  progressFixture,
  rustPathFixture,
} from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const HOME_URLS = [
  "http://localhost:9999/api/v1/home",
  "http://localhost:3000/api/v1/home",
  "http://localhost:3001/api/v1/home",
  "/api/v1/home",
] as const;

function stubHome(resolver: () => Response | Promise<Response>) {
  server.use(...HOME_URLS.map((url) => http.get(url, resolver)));
}

const ada = {
  id: "u-ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  timezone: "UTC",
};

describe("Permanent authenticated Home (/)", () => {
  it("stays on / without redirecting for authenticated Learners with active Paths and renders greeting, Continue studying, Your Paths, and Ledger", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);

    const { router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome back, Ada" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");

    // Weekly cadence line when this week is not yet counted
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "P" &&
          /Complete 1 Step before .* to count this week\./i.test(element.textContent ?? ""),
      ),
    ).toBeInTheDocument();

    // Continue studying focal band (most recently active path: Application Security)
    const continueRegion = screen.getByRole("region", { name: "Continue studying" });
    expect(within(continueRegion).getByText("Application Security")).toBeInTheDocument();
    expect(within(continueRegion).getByText("Learn the attacks")).toBeInTheDocument();
    expect(
      within(continueRegion).getByRole("progressbar", { name: "Learn the attacks progress" }),
    ).toHaveTextContent("2/5");
    expect(
      within(continueRegion).getByRole("heading", { name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    expect(
      within(continueRegion).getByText(/coerces backends into calling internal services/i),
    ).toBeInTheDocument();
    expect(within(continueRegion).getByText("Quiz")).toBeInTheDocument();
    expect(within(continueRegion).getByText(/\+50/)).toBeInTheDocument();

    // Jump-to-study actions only (no inline completion checkboxes or skip buttons)
    expect(within(continueRegion).getByRole("link", { name: "Continue Step" })).toHaveAttribute(
      "href",
      "/paths/path-appsec/steps/apprentice-ssrf",
    );
    expect(within(continueRegion).getByRole("link", { name: "Open Path" })).toHaveAttribute(
      "href",
      "/paths/path-appsec",
    );
    expect(
      within(continueRegion).queryByRole("button", { name: /mark complete|skip quiz/i }),
    ).not.toBeInTheDocument();
    expect(within(continueRegion).queryByRole("checkbox")).not.toBeInTheDocument();

    // Your Paths list sorted by recent activity with + New Path action
    const pathsRegion = screen.getByRole("region", { name: "Your Paths" });
    expect(within(pathsRegion).getByRole("link", { name: "+ New Path" })).toHaveAttribute(
      "href",
      "/new",
    );
    const pathLinks = within(pathsRegion)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/paths/"));
    expect(pathLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/paths/path-appsec",
      "/paths/path-rust",
    ]);
    expect(pathLinks[0]).toHaveTextContent("Application Security");
    expect(pathLinks[0]).toHaveTextContent("2/7");
    expect(pathLinks[0]).toHaveTextContent("100 XP");
    expect(pathLinks[0]).toHaveTextContent("Apprentice labs: SSRF");
    expect(pathLinks[1]).toHaveTextContent("Rust Systems");
    expect(pathLinks[1]).toHaveTextContent("1/2");
    expect(pathLinks[1]).toHaveTextContent("50 XP");
    expect(pathLinks[1]).toHaveTextContent("Build an Async TCP Echo Server");

    // Sticky desktop right Ledger rail + WeekStrip + closest BadgeRing
    const ledger = screen.getByRole("complementary", { name: "Ledger" });
    expect(within(ledger).getByText("Total XP")).toBeInTheDocument();
    expect(within(ledger).getByText("150")).toBeInTheDocument();
    expect(within(ledger).getByText("Steps completed")).toBeInTheDocument();
    expect(within(ledger).getByText("3/9")).toBeInTheDocument();
    expect(within(ledger).getByText("Active Paths")).toBeInTheDocument();
    expect(within(ledger).getByText("Badges earned")).toBeInTheDocument();
    expect(within(ledger).getByText("2/7")).toBeInTheDocument();
    expect(within(ledger).getByText("Streak")).toBeInTheDocument();
    expect(within(ledger).getByText("Longest Streak")).toBeInTheDocument();
    expect(
      within(ledger).getByRole("img", {
        name: "Last 12 weeks; 4 in a row, this week not yet",
      }),
    ).toBeInTheDocument();

    // Closest unearned badge is Rust Ownership & Borrowing (1/2 = 50% > AppSec Ch1 2/5 = 40%)
    const closestBadgeLink = within(ledger).getByRole("link", {
      name: /Ownership & Borrowing/i,
    });
    expect(closestBadgeLink).toHaveAttribute("href", "/paths/path-rust/badges");
    expect(within(closestBadgeLink).getByRole("img", { name: "Locked" })).toBeInTheDocument();
    expect(within(closestBadgeLink).getByText("1/2")).toBeInTheDocument();

    // Compact inline summary exists for < 1120px viewports
    const inlineSummary = screen.getByRole("region", { name: "Progress summary" });
    expect(within(inlineSummary).getByText("Total XP")).toBeInTheDocument();
    expect(
      within(inlineSummary).getByRole("link", { name: /Ownership & Borrowing/i }),
    ).toBeInTheDocument();
  });

  it("falls back to 'Home' heading when Learner has no name and displays weekly completion count when this week is counted", async () => {
    const countedHome: HomeView = {
      ...defaultHomeFixture,
      totals: {
        ...defaultHomeFixture.totals,
        stepsCompletedThisWeek: 3,
      },
      streak: {
        ...defaultHomeFixture.streak,
        thisWeekCounted: true,
      },
    };
    stubHome(() => HttpResponse.json(countedHome));

    await renderAppRoutes({
      initialEntries: ["/"],
      user: { id: "u-anon", name: "   ", email: "anon@example.com", timezone: "UTC" },
    });

    expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "P" &&
          /3 Steps completed this week/i.test(element.textContent ?? ""),
      ),
    ).toBeInTheDocument();
  });

  it("shows parallel Branches Skill Tree link on branching Paths in Continue studying and Your Paths", async () => {
    installFakeProgressServer([branchingProgressFixture]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const continueRegion = await screen.findByRole("region", { name: "Continue studying" });
    const branchLink = within(continueRegion).getByRole("link", {
      name: "2 parallel Branches open",
    });
    expect(branchLink).toHaveAttribute("href", "/paths/path-branching/plan");

    const pathsRegion = screen.getByRole("region", { name: "Your Paths" });
    expect(within(pathsRegion).getByText("2 parallel Branches open")).toBeInTheDocument();
  });

  it("renders 'All active Paths complete' recap with Start a new Path and Review Chapter Summaries when every active Path is 100% done", async () => {
    installFakeProgressServer([completeProgressFixture]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    expect(
      await screen.findByRole("heading", { level: 2, name: "All active Paths complete" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Continue studying" })).not.toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Start a new Path" })).toHaveAttribute("href", "/new");
    expect(screen.getByRole("link", { name: "Review Chapter Summaries" })).toHaveAttribute(
      "href",
      "/paths/path-appsec/plan",
    );

    const pathsRegion = screen.getByRole("region", { name: "Your Paths" });
    expect(within(pathsRegion).getByText("Complete")).toBeInTheDocument();

    const ledger = screen.getByRole("complementary", { name: "Ledger" });
    expect(within(ledger).queryByText("Closest Badge")).not.toBeInTheDocument();
  });

  it("keeps public Landing page on / when signed out", async () => {
    await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Turn any topic into a Path you actually finish/i,
      }),
    ).toBeInTheDocument();
  });

  it("shows a 300ms delayed hairline skeleton and recovers from LoadError on Reload", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    stubHome(async () => {
      await gate;
      return honoErrorResponse(500, "INTERNAL", "boom");
    });

    const { user } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    // Suppressed under 300ms
    expect(screen.queryByText("Loading Home")).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByText("Loading Home")).not.toBeInTheDocument();

    // Visible after 300ms
    await waitFor(
      () => {
        expect(screen.getByText("Loading Home")).toBeInTheDocument();
      },
      { timeout: 500 },
    );

    // Fails -> LoadError with retry
    release();
    expect(await screen.findByText("Couldn’t load Home")).toBeInTheDocument();

    // Retry succeeds
    stubHome(() => HttpResponse.json(defaultHomeFixture));
    await user.click(screen.getByRole("button", { name: "Reload" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome back, Ada" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn’t load Home")).not.toBeInTheDocument();
  });

  it("invalidates Home cache after completing a Step so returning to / shows updated progress", async () => {
    installFakeProgressServer([rustPathFixture]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    // Initially Rust Systems is 1/2 with manual step "Build an Async TCP Echo Server"
    const continueRegion = await screen.findByRole("region", { name: "Continue studying" });
    expect(
      within(continueRegion).getByRole("heading", { name: "Build an Async TCP Echo Server" }),
    ).toBeInTheDocument();

    // Open Path Today and mark the manual Step complete
    await user.click(within(continueRegion).getByRole("link", { name: "Open Path" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });
    const markCompleteBtn = await screen.findByRole("button", { name: "Mark complete" });
    await user.click(markCompleteBtn);
    await screen.findByRole("heading", { level: 1, name: "Path complete" });

    // Navigate back to Home -> must reflect updated state ("All active Paths complete", 150 XP)
    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    expect(
      await screen.findByRole("heading", { level: 2, name: "All active Paths complete" }),
    ).toBeInTheDocument();
    const ledger = screen.getByRole("complementary", { name: "Ledger" });
    expect(within(ledger).getByText("150")).toBeInTheDocument();
    expect(within(ledger).getByText("2/2")).toBeInTheDocument();
  });

  it("invalidates Home cache after resetting a Step Tutor thread so returning to / reflects updated Path ranking", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);
    let tutorReset = false;

    const BASES = [
      "http://localhost:9999",
      "http://localhost:3000",
      "http://localhost:3001",
      "",
    ] as const;

    server.use(
      ...BASES.flatMap((base) => [
        http.get(`${base}/api/v1/home`, () => {
          const topPath = tutorReset
            ? {
                pathId: "path-appsec",
                pathTitle: "Application Security",
                chapterId: "ch-learn-attacks",
                chapterTitle: "Learn the attacks",
                chapterDone: 2,
                chapterTotal: 5,
                stepId: "apprentice-ssrf",
                stepNumber: 3,
                stepTitle: "Apprentice labs: SSRF",
                studyBriefMarkdown: "Study SSRF.",
                xp: 50,
                completionMode: "quiz" as const,
                openBranchCount: 1,
              }
            : {
                pathId: "path-rust",
                pathTitle: "Rust Systems",
                chapterId: "ch-rust-ownership",
                chapterTitle: "Ownership & Borrowing",
                chapterDone: 1,
                chapterTotal: 2,
                stepId: "rust-echo-server",
                stepNumber: 2,
                stepTitle: "Build an Async TCP Echo Server",
                studyBriefMarkdown: "Build an echo server.",
                xp: 100,
                completionMode: "manual" as const,
                openBranchCount: 1,
              };
          return HttpResponse.json({
            ...defaultHomeFixture,
            continueStudying: topPath,
          });
        }),
        http.get(`${base}/api/v1/paths/path-rust/steps/rust-echo-server/tutor/messages`, () =>
          HttpResponse.json({
            stepId: "rust-echo-server",
            messages: tutorReset
              ? []
              : [
                  {
                    id: "t-1",
                    role: "user",
                    content: "Explain borrow checker",
                    orderIndex: 0,
                    createdAt: "2026-12-05T12:00:00.000Z",
                  },
                ],
          }),
        ),
        http.delete(`${base}/api/v1/paths/path-rust/steps/rust-echo-server/tutor/messages`, () => {
          tutorReset = true;
          return HttpResponse.json({ cleared: true });
        }),
      ]),
    );

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: 60_000, gcTime: 60_000 },
        mutations: { retry: false },
      },
    });

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
      queryClient,
    });

    const continueRegion = await screen.findByRole("region", { name: "Continue studying" });
    expect(within(continueRegion).getByText("Rust Systems")).toBeInTheDocument();

    await user.click(within(continueRegion).getByRole("link", { name: "Continue Step" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/steps/rust-echo-server");
    });

    await user.click(await screen.findByRole("button", { name: /^Reset/i }));
    await waitFor(() => {
      expect(tutorReset).toBe(true);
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

    const updatedContinue = await screen.findByRole("region", { name: "Continue studying" });
    await waitFor(() => {
      expect(within(updatedContinue).getByText("Application Security")).toBeInTheDocument();
    });
  });

  it("recovers from 401 session expiry on / to the signed-out Landing page instead of trapping the user behind LoadError", async () => {
    installFakeProgressServer([progressFixture]);
    let homeRequests = 0;

    const BASES = [
      "http://localhost:9999",
      "http://localhost:3000",
      "http://localhost:3001",
      "",
    ] as const;

    server.use(
      ...BASES.flatMap((base) => [
        http.get(`${base}/api/v1/home`, () => {
          homeRequests += 1;
          return honoErrorResponse(401, "UNAUTHORIZED", "Authentication required");
        }),
        http.get(`${base}/api/auth/get-session`, () => HttpResponse.json(null, { status: 200 })),
      ]),
    );

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: 60_000 },
        mutations: { retry: false },
      },
    });
    queryClient.setQueryData(["auth", "session"], {
      user: ada,
      session: { id: "s-expired", userId: ada.id },
    });

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
      queryClient,
    });

    await waitFor(() => {
      expect(queryClient.getQueryData(["auth", "session"])).toBeNull();
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Turn any topic into a Path you actually finish/i,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /couldn’t load home/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Paths" })).not.toBeInTheDocument();
    expect(homeRequests).toBeLessThanOrEqual(2);
  });

  it("preserves snake_case and dunder identifiers while stripping Markdown emphasis in the Continue studying Study Brief excerpt", async () => {
    const briefWithIdentifiers =
      "**Inspect** pg_stat_statements, *compare* user_id with path_id, _verify_ __key metrics__, and implement __init__ or `__main__` before tuning.";
    const baseContinueStudying = defaultHomeFixture.continueStudying;
    if (!baseContinueStudying) {
      throw new Error("Expected defaultHomeFixture.continueStudying to be defined");
    }
    const homeWithIdentifiers: HomeView = {
      ...defaultHomeFixture,
      continueStudying: {
        ...baseContinueStudying,
        studyBriefMarkdown: briefWithIdentifiers,
      },
    };

    installFakeProgressServer([progressFixture, rustPathFixture]);
    stubHome(() => HttpResponse.json(homeWithIdentifiers));

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const continueRegion = await screen.findByRole("region", { name: "Continue studying" });
    expect(
      within(continueRegion).getByText(
        "Inspect pg_stat_statements, compare user_id with path_id, verify key metrics, and implement __init__ or __main__ before tuning.",
      ),
    ).toBeInTheDocument();
  });

  it("frames Continue studying in a Tier 2 accent-wash DraftingFrame while keeping Needs attention, Your Paths, Recent activity, and Ledger open on hairlines with tighter editorial h1 tracking", async () => {
    const homeWithAttention: HomeView = {
      ...defaultHomeFixture,
      attention: {
        failedQuizzes: [
          {
            pathId: progressFixture.path.id,
            pathTitle: progressFixture.path.title,
            stepId: "apprentice-ssrf",
            stepTitle: "Apprentice labs: SSRF",
            lastScorePercent: 40,
            attemptedAt: "2026-11-20T12:00:00.000Z",
          },
        ],
        pendingChapterSummaries: [],
      },
    };
    installFakeProgressServer([progressFixture]);
    stubHome(() => HttpResponse.json(homeWithAttention));

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const heading = await screen.findByRole("heading", { level: 1, name: "Welcome back, Ada" });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const continueRegion = screen.getByRole("region", { name: "Continue studying" });
    const continueFrame = continueRegion.querySelector<HTMLElement>('[data-slot="drafting-frame"]');
    expect(continueFrame).not.toBeNull();
    expect(continueFrame).toHaveClass(
      "bg-accent-wash",
      "border-accent-border",
      "rounded-md",
      "border",
    );

    const marks = continueFrame?.querySelectorAll('svg[data-slot="registration-mark"]') ?? [];
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }
    // Tier 2 omits the decorative 3-segment top bar because compact SegmentedProgress sits inside
    expect(continueFrame?.querySelector('[data-slot="accent-rule-bar"]')).toBeNull();
    expect(continueFrame?.querySelector('[data-slot="drafting-frame-grid"]')).toBeNull();

    // Tier 3 open hairline sections stay unframed with zero corner marks
    const tier3Regions = [
      screen.getByRole("region", { name: "Needs attention" }),
      screen.getByRole("region", { name: "Your Paths" }),
      screen.getByRole("region", { name: "Recent activity" }),
      screen.getByRole("complementary", { name: "Ledger" }),
      screen.getByRole("region", { name: "Progress summary" }),
    ];
    for (const region of tier3Regions) {
      expect(region.querySelector('[data-slot="drafting-frame"]')).toBeNull();
      expect(region.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);
    }
  });

  it("frames All active Paths complete recap in a Tier 1 DraftingFrame with corner marks and 3-segment accent rule while keeping Your Paths and Ledger open", async () => {
    installFakeProgressServer([completeProgressFixture]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const recapRegion = await screen.findByRole("region", { name: "All active Paths complete" });
    expect(recapRegion).toHaveAttribute("data-slot", "drafting-frame");
    expect(recapRegion).toHaveClass("bg-paper", "border-rule", "rounded-md", "border");

    const marks = recapRegion.querySelectorAll('svg[data-slot="registration-mark"]');
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }

    const accentRule = recapRegion.querySelector('[data-slot="accent-rule-bar"]');
    expect(accentRule).not.toBeNull();
    expect(accentRule).toHaveAttribute("aria-hidden", "true");
    expect(accentRule).toHaveClass("pointer-events-none");
    expect(accentRule?.children).toHaveLength(3);

    expect(within(recapRegion).getByRole("link", { name: "Start a new Path" })).toHaveAttribute(
      "href",
      "/new",
    );
    expect(
      within(recapRegion).getByRole("link", { name: "Review Chapter Summaries" }),
    ).toHaveAttribute("href", "/paths/path-appsec/plan");

    for (const region of [
      screen.getByRole("region", { name: "Your Paths" }),
      screen.getByRole("complementary", { name: "Ledger" }),
      screen.getByRole("region", { name: "Progress summary" }),
    ]) {
      expect(region.querySelector('[data-slot="drafting-frame"]')).toBeNull();
      expect(region.querySelectorAll('svg[data-slot="registration-mark"]')).toHaveLength(0);
    }
  });
});
