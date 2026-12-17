import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  branchingProgressFixture,
  completeProgressFixture,
  emptyProgressFixture,
  progressFixture,
} from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;

const PATH_DETAIL_URLS = [
  `http://localhost:9999/api/v1/paths/${PATH_ID}`,
  `http://localhost:3000/api/v1/paths/${PATH_ID}`,
  `http://localhost:3001/api/v1/paths/${PATH_ID}`,
  `/api/v1/paths/${PATH_ID}`,
] as const;

function stubPathDetail(resolver: () => Response | Promise<Response>) {
  server.use(...PATH_DETAIL_URLS.map((url) => http.get(url, resolver)));
}

function deferredPathDetail(view: PathProgressView) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  stubPathDetail(async () => {
    await gate;
    return HttpResponse.json(view);
  });
  return { release };
}

async function renderToday() {
  return renderAppRoutes({
    initialEntries: [`/paths/${PATH_ID}`],
    user: learner,
  });
}

describe("Path Today view", () => {
  it("renders the current Chapter, Next Step, Study Brief, Resources, Then list, Streak, and Ledger", async () => {
    await renderToday();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Months 0 to 3 — Master core OWASP web vulnerabilities through hands-on labs.",
      ),
    ).toBeInTheDocument();

    const bar = screen.getByRole("progressbar", { name: "Learn the attacks progress" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "5");
    expect(bar).toHaveAttribute("aria-valuenow", "2");
    expect(bar).toHaveTextContent("2/5");

    expect(screen.getByRole("heading", { name: "Apprentice labs: SSRF" })).toBeInTheDocument();
    expect(screen.getByText("Step 3 of 5")).toBeInTheDocument();
    expect(
      screen.getByText(/coerces backends into calling internal services/i),
    ).toBeInTheDocument();

    const resource = screen.getByRole("link", {
      name: /Server-side request forgery \(SSRF\).*\(opens in a new tab\)/i,
    });
    expect(resource).toHaveAttribute("href", "https://portswigger.net/web-security/ssrf");
    expect(resource).toHaveAttribute("target", "_blank");
    expect(resource).toHaveAttribute("rel", "noopener noreferrer");
    expect(resource).toHaveTextContent("Lab");
    expect(resource).toHaveTextContent("portswigger.net");
    expect(resource.querySelector("img")).toBeNull();

    expect(screen.getByRole("link", { name: "Study Step" })).toHaveAttribute(
      "href",
      `/paths/${PATH_ID}/steps/apprentice-ssrf`,
    );
    expect(screen.getByRole("button", { name: "Skip quiz & mark complete" })).toBeEnabled();

    expect(screen.getByRole("heading", { name: "Up next" })).toBeInTheDocument();
    expect(screen.getByText("2 left in Learn the attacks")).toBeInTheDocument();
    expect(screen.getByText("Apprentice labs: XXE injection")).toBeInTheDocument();
    expect(screen.getByText("Run OWASP Juice Shop")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View full Path" })).toHaveAttribute(
      "href",
      `/paths/${PATH_ID}/plan`,
    );

    const totals = screen.getByRole("complementary", { name: "Totals" });
    expect(within(totals).getByText("Path XP")).toBeInTheDocument();
    expect(within(totals).getByText("Total XP")).toBeInTheDocument();
    expect(within(totals).getByText("Path")).toBeInTheDocument();
    expect(totals).toHaveTextContent("2/7");
    expect(within(totals).getByText("Badges")).toBeInTheDocument();
    expect(within(totals).getByText("1/4")).toBeInTheDocument();

    const streakHeading = screen.getByRole("heading", { name: "Streak 4 weeks" });
    const mobileStreak = streakHeading.closest("section");
    expect(mobileStreak).not.toBeNull();
    expect(
      within(mobileStreak as HTMLElement).getByRole("img", {
        name: "Last 12 weeks; 4 in a row, this week not yet",
      }),
    ).toBeInTheDocument();
  });

  it("frames NextStep in a Tier 2 accent-wash DraftingFrame while keeping Resources, Up next, Also unlocked, and Ledger open on hairlines", async () => {
    installFakeProgressServer([branchingProgressFixture]);
    await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}`],
      user: learner,
    });

    const heading = await screen.findByRole("heading", { level: 1, name: "Frontend XSS Defense" });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const nextStepHeading = screen.getByRole("heading", {
      level: 2,
      name: "Enforce Content Security Policy",
    });
    const nextStepFrame = nextStepHeading.closest('[data-slot="drafting-frame"]');
    expect(nextStepFrame).not.toBeNull();
    expect(nextStepFrame).toHaveClass(
      "bg-accent-wash",
      "border-accent-border",
      "rounded-md",
      "border",
    );

    const marks = nextStepFrame?.querySelectorAll('svg[data-slot="registration-mark"]') ?? [];
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }
    // No duplicate 3-segment top bar right beneath Chapter SegmentedProgress
    expect(nextStepFrame?.querySelector('[data-slot="accent-rule-bar"]')).toBeNull();

    // Supporting Tier 3 lists and rails remain open with zero corner marks
    const main = screen.getByRole("main");
    expect(main.querySelectorAll('[data-slot="drafting-frame"]')).toHaveLength(1);

    const resourcesList = screen
      .getByRole("heading", { level: 3, name: "Resources" })
      .closest("div")?.parentElement;
    expect(resourcesList?.closest('[data-slot="drafting-frame"]')).toBeNull();
    expect(resourcesList?.querySelector('[data-slot="registration-mark"]')).toBeNull();

    const upNextSection = screen.getByRole("heading", { name: "Up next" }).closest("section");
    expect(upNextSection?.closest('[data-slot="drafting-frame"]')).toBeNull();
    expect(upNextSection?.querySelector('[data-slot="registration-mark"]')).toBeNull();

    const siblingsSection = screen.getByRole("region", { name: "Also unlocked" });
    expect(siblingsSection.closest('[data-slot="drafting-frame"]')).toBeNull();
    expect(siblingsSection.querySelector('[data-slot="registration-mark"]')).toBeNull();

    const totals = screen.getByRole("complementary", { name: "Totals" });
    expect(totals.closest('[data-slot="drafting-frame"]')).toBeNull();
    expect(totals.querySelector('[data-slot="registration-mark"]')).toBeNull();
  });

  it("shows No Resources for this Step when the current Step has none", async () => {
    const withoutResources: PathProgressView = {
      ...progressFixture,
      chapters: progressFixture.chapters.map((chapter) =>
        chapter.id !== "ch-learn-attacks"
          ? chapter
          : {
              ...chapter,
              steps: chapter.steps.map((step) =>
                step.id === "apprentice-ssrf" ? { ...step, resources: [] } : step,
              ),
            },
      ),
    };
    installFakeProgressServer([withoutResources]);
    await renderToday();

    expect(
      await screen.findByRole("heading", { name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No Resources for this Step.")).toBeInTheDocument();
  });

  it("renders the unified Today layout for a fresh Path with zero Completions and clean non-wrapping actions", async () => {
    installFakeProgressServer([emptyProgressFixture]);
    await renderToday();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Apprentice labs: SQL injection" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "P" &&
          element.textContent ===
            "Your first Completion earns 50 XP and the First Step Badge, and starts your Streak.",
      ),
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Start Step 1" })).toHaveAttribute(
      "href",
      `/paths/${PATH_ID}/steps/apprentice-sql-injection`,
    );
    expect(screen.getByRole("button", { name: "Skip quiz & mark complete" })).toHaveTextContent(
      "Skip quiz",
    );

    const resource = screen.getByRole("link", {
      name: /SQL injection.*\(opens in a new tab\)/i,
    });
    expect(resource).toHaveAttribute("href", "https://portswigger.net/web-security/sql-injection");
    expect(screen.getByRole("heading", { name: "Up next" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Totals" })).toBeInTheDocument();
  });

  it("shows Path complete recap with XP, Badges earned, Start a new Path, and Review Chapter Summaries actions", async () => {
    installFakeProgressServer([completeProgressFixture]);
    const view = await renderToday();

    const heading = await screen.findByRole("heading", { level: 1, name: "Path complete" });
    expect(heading).toBeInTheDocument();
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();

    const recap = screen.getByRole("region", { name: "Path completion recap" });
    expect(recap).toHaveAttribute("data-slot", "drafting-frame");
    expect(recap).toHaveClass("bg-paper", "border-rule", "rounded-md", "border");
    const recapMarks = recap.querySelectorAll('svg[data-slot="registration-mark"]');
    expect(recapMarks).toHaveLength(4);
    for (const mark of recapMarks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }
    const accentRule = recap.querySelector('[data-slot="accent-rule-bar"]');
    expect(accentRule).not.toBeNull();
    expect(accentRule).toHaveAttribute("aria-hidden", "true");
    expect(accentRule?.children).toHaveLength(3);

    const totals = screen.getByRole("complementary", { name: "Totals" });
    expect(totals.closest('[data-slot="drafting-frame"]')).toBeNull();
    expect(totals.querySelector('[data-slot="registration-mark"]')).toBeNull();

    expect(within(recap).getByText("Path XP earned")).toBeInTheDocument();
    expect(within(recap).getByText(String(completeProgressFixture.totals.xp))).toBeInTheDocument();
    expect(within(recap).getByText("Badges earned")).toBeInTheDocument();
    expect(
      within(recap).getByText(
        `${completeProgressFixture.badges.length}/${completeProgressFixture.badges.length}`,
      ),
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Start a new Path" })).toHaveAttribute("href", "/new");

    const reviewLink = screen.getByRole("link", { name: "Review Chapter Summaries" });
    expect(reviewLink).toHaveAttribute("href", `/paths/${PATH_ID}/plan`);
    await view.user.click(reviewLink);
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/plan`);
    });
  });

  it("renders zero-active-Path Home without starter topic chips and links Customize pace & level first to /new", async () => {
    installFakeProgressServer([]);
    const view = await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome, Learner" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Web Application Security" }),
    ).not.toBeInTheDocument();

    const customizeLink = screen.getByRole("link", { name: "Customize pace & level first" });
    expect(customizeLink).toHaveAttribute("href", "/new");

    await view.user.click(customizeLink);
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe("/new");
    });
    expect(await screen.findByRole("heading", { level: 1, name: "New Path" })).toBeInTheDocument();
  });

  it("shows a load error and Reload refetches", async () => {
    stubPathDetail(() => honoErrorResponse(500, "INTERNAL", "boom"));
    const view = await renderToday();

    expect(await screen.findByText("Couldn’t load your Path")).toBeInTheDocument();
    expect(screen.getByText(/Your Completions are saved/)).toBeInTheDocument();

    stubPathDetail(() => HttpResponse.json(progressFixture));
    await view.user.click(screen.getByRole("button", { name: "Reload" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn’t load your Path")).not.toBeInTheDocument();
  });

  it("shows the loading skeleton only after 300ms", async () => {
    const { release } = deferredPathDetail(progressFixture);
    await renderToday();

    expect(screen.queryByText("Loading your Path")).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByText("Loading your Path")).not.toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByText("Loading your Path")).toBeInTheDocument();
      },
      { timeout: 200 },
    );
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(
      document.querySelector('[data-slot="home-skeleton"] .kora-skeleton-pulse'),
    ).not.toBeNull();

    release();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading your Path")).not.toBeInTheDocument();
  });

  it("reaches the load error after the app default of 1 retry", async () => {
    let attempts = 0;
    stubPathDetail(() => {
      attempts += 1;
      return honoErrorResponse(500, "INTERNAL", "boom");
    });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: 1,
          gcTime: Number.POSITIVE_INFINITY,
          staleTime: 0,
          retryDelay: 1,
        },
      },
    });
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}`],
      user: learner,
      queryClient,
    });

    expect(
      await screen.findByText("Couldn’t load your Path", {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it("keeps Today Resources as compact hairline rows with no inline video players for YouTube or Vimeo links", async () => {
    const withVideoResource: PathProgressView = {
      ...progressFixture,
      chapters: progressFixture.chapters.map((chapter) =>
        chapter.id !== "ch-learn-attacks"
          ? chapter
          : {
              ...chapter,
              steps: chapter.steps.map((step) =>
                step.id !== "apprentice-ssrf"
                  ? step
                  : {
                      ...step,
                      resources: [
                        {
                          id: "res-yt-today",
                          orderIndex: 0,
                          title: "SSRF Video Walkthrough",
                          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                          kind: "video",
                          domain: "www.youtube.com",
                          ogImageUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
                        },
                      ],
                    },
              ),
            },
      ),
    };
    installFakeProgressServer([withVideoResource]);
    await renderToday();

    const link = await screen.findByRole("link", {
      name: /SSRF Video Walkthrough.*\(opens in a new tab\)/i,
    });
    expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(link).toHaveTextContent("Video");
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.queryByRole("button", { name: /Play video:/i })).toBeNull();
  });

  it("hides Also unlocked on single-branch Paths and pivots cleanly via ?chapter= on branching Paths", async () => {
    await renderToday();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeVisible();
    expect(screen.queryByRole("region", { name: "Also unlocked" })).not.toBeInTheDocument();
  });

  it("shows Also unlocked sibling Branches, focuses via ?chapter=, and clears stale/completed ?chapter= params", async () => {
    installFakeProgressServer([branchingProgressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Frontend XSS Defense" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Enforce Content Security Policy" }),
    ).toBeInTheDocument();

    const siblingsSection = screen.getByRole("region", { name: "Also unlocked" });
    const sqliPivot = within(siblingsSection).getByRole("button", {
      name: /Backend API Hardening/i,
    });
    expect(sqliPivot).toHaveTextContent("0/2");
    expect(within(siblingsSection).getByRole("link", { name: "Skill tree" })).toHaveAttribute(
      "href",
      `/paths/${branchingProgressFixture.path.id}/plan`,
    );

    await view.user.click(sqliPivot);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Backend API Hardening" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Parameterize SQL queries" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Security Review Capstone also requires Frontend XSS Defense."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(view.router.state.location.searchStr).toBe("?chapter=ch-sqli-defense");
    });

    // Loading a completed or unknown ?chapter= auto-clears back to the primary frontier
    const completedView = await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}?chapter=ch-http-basics`],
      user: learner,
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Frontend XSS Defense" }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(completedView.router.state.location.searchStr).toBe("");
    });
  });
});
