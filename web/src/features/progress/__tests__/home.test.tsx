import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import {
  completeProgressFixture,
  emptyProgressFixture,
  progressFixture,
} from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };

const PROGRESS_URLS = [
  "http://localhost:9999/api/v1/progress",
  "http://localhost:3000/api/v1/progress",
  "http://localhost:3001/api/v1/progress",
  "/api/v1/progress",
] as const;

function stubProgress(resolver: () => Response | Promise<Response>) {
  server.use(...PROGRESS_URLS.map((url) => http.get(url, resolver)));
}

function deferredProgress(view: ProgressView) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  stubProgress(async () => {
    await gate;
    return HttpResponse.json(view);
  });
  return { release };
}

const OUT_OF_ORDER_DONE_IDS = [
  "apprentice-sql-injection",
  "apprentice-authentication",
  "apprentice-path-traversal",
  "apprentice-os-command-injection",
  "apprentice-business-logic",
  "apprentice-information-disclosure",
  "apprentice-access-control",
  "apprentice-file-upload",
  "apprentice-xxe",
  "apprentice-xss",
] as const;

/** Steps 1–8, 10 and 11 are ticked; current is still Step 9. */
function outOfOrderProgress(): ProgressView {
  const doneIds = new Set<string>(OUT_OF_ORDER_DONE_IDS);
  return {
    ...progressFixture,
    totals: {
      ...progressFixture.totals,
      done: doneIds.size,
      xp: doneIds.size * 50,
    },
    current: { phaseId: "p1-learn-the-attacks", stepId: "apprentice-ssrf" },
    phases: progressFixture.phases.map((phase) =>
      phase.id !== "p1-learn-the-attacks"
        ? phase
        : {
            ...phase,
            done: doneIds.size,
            isCurrent: true,
            steps: phase.steps.map((step) => ({
              ...step,
              completedAt: doneIds.has(step.id) ? "2026-11-19T12:00:00.000Z" : null,
            })),
          },
    ),
  };
}

async function renderHome() {
  return renderAppRoutes({
    initialEntries: ["/"],
    user: learner,
  });
}

describe("Home progress", () => {
  it("renders the mockup Home from the progress fixture", async () => {
    await renderHome();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Phase 1 of 4, months 0 to 3")).toBeInTheDocument();

    const bar = screen.getByRole("progressbar", { name: "Phase 1 progress" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "28");
    expect(bar).toHaveAttribute("aria-valuenow", "8");
    expect(bar).toHaveTextContent("8/28");

    expect(screen.getByRole("heading", { name: "Apprentice labs: SSRF" })).toBeInTheDocument();
    expect(screen.getByText("Step 9 of 28")).toBeInTheDocument();
    expect(screen.getByText("50 XP")).toBeInTheDocument();

    const resource = screen.getByRole("link", {
      name: /Server-side request forgery \(SSRF\).*\(opens in a new tab\)/i,
    });
    expect(resource).toHaveAttribute("href", "https://portswigger.net/web-security/ssrf");
    expect(resource).toHaveAttribute("target", "_blank");
    expect(resource).toHaveAttribute("rel", "noopener");
    expect(resource).toHaveTextContent("portswigger.net");

    expect(screen.getByRole("button", { name: "Mark complete" })).toBeEnabled();
    for (const box of screen.getAllByRole("checkbox")) {
      expect(box).toBeEnabled();
    }

    expect(screen.getByRole("heading", { name: /Then/i })).toBeInTheDocument();
    expect(screen.getByText("19 left in phase 1")).toBeInTheDocument();
    expect(screen.getByText("Apprentice labs: XXE injection")).toBeInTheDocument();
    expect(screen.getByText("Apprentice labs: XSS")).toBeInTheDocument();
    expect(screen.getByText("Apprentice labs: CSRF")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("11")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();

    const totals = screen.getByRole("complementary", { name: "Totals" });
    expect(totals).toHaveTextContent("400");
    expect(totals).toHaveTextContent("XP");
    expect(within(totals).getByText("Roadmap")).toBeInTheDocument();
    expect(totals).toHaveTextContent("8/48");
    expect(totals).not.toHaveTextContent(/XP so far/);
    expect(within(totals).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Roadmap" })).toBeInTheDocument();
    const xpLine = screen.getByText((_, element) => {
      return element?.tagName === "P" && element.textContent === "400 XP so far.";
    });
    expect(xpLine).toHaveTextContent("400 XP so far.");
    const xpValue = xpLine.querySelector("span");
    expect(xpValue).toHaveTextContent("400");
    expect(xpValue).toHaveClass("font-mono");

    const streakHeading = screen.getByRole("heading", { name: "Streak 4 weeks" });
    const mobileStreak = streakHeading.closest("section");
    expect(mobileStreak).not.toBeNull();
    expect(
      within(mobileStreak as HTMLElement).getByRole("img", {
        name: "Last 12 weeks; 4 in a row, this week not yet",
      }),
    ).toBeInTheDocument();
    expect(mobileStreak).toHaveTextContent(
      "Nothing ticked this week yet. It closes Sunday at 23:59, Lisbon time. Longest Streak: 4 weeks.",
    );

    expect(within(totals).getByText("Streak")).toBeInTheDocument();
    expect(within(totals).getByText("Longest Streak")).toBeInTheDocument();
    const streakValue = within(totals).getAllByText((_, element) => {
      return element?.tagName === "DD" && element.textContent === "4 weeks";
    });
    expect(streakValue).toHaveLength(2);
    expect(within(totals).getByText("Badges")).toBeInTheDocument();
    expect(within(totals).getByText("1/8")).toBeInTheDocument();
    expect(streakValue[0]?.querySelector(".font-mono")).toHaveTextContent("4");
    expect(within(totals).getByRole("heading", { name: "Last 12 weeks" })).toBeInTheDocument();
    expect(
      within(totals).getByRole("img", { name: "Last 12 weeks; 4 in a row, this week not yet" }),
    ).toBeInTheDocument();
    expect(totals).toHaveTextContent("Nothing ticked this week yet. Closes Sunday 23:59.");
  });

  it("shows No Resources for this Step when the current Step has none", async () => {
    const withoutResources: ProgressView = {
      ...progressFixture,
      phases: progressFixture.phases.map((phase) =>
        phase.id !== "p1-learn-the-attacks"
          ? phase
          : {
              ...phase,
              steps: phase.steps.map((step) =>
                step.id === "apprentice-ssrf" ? { ...step, resources: [] } : step,
              ),
            },
      ),
    };
    stubProgress(() => HttpResponse.json(withoutResources));
    await renderHome();

    expect(
      await screen.findByRole("heading", { name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No Resources for this Step.")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Server-side request forgery/i }),
    ).not.toBeInTheDocument();
  });

  it("renders the empty Home for a Learner with no Completions", async () => {
    stubProgress(() => HttpResponse.json(emptyProgressFixture));
    await renderHome();

    expect(
      await screen.findByText("Start with Step 1: Apprentice labs: SQL injection"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Your first Completion earns 50 XP and the First Step Badge, and starts your Streak.",
      ),
    ).toBeInTheDocument();

    const go = screen.getByRole("link", {
      name: /Open SQL injection labs.*\(opens in a new tab\)/i,
    });
    expect(go).toHaveAttribute("href", "https://portswigger.net/web-security/sql-injection");
    expect(go).toHaveAttribute("target", "_blank");
    expect(go).toHaveAttribute("rel", "noopener");

    expect(screen.queryByRole("heading", { name: "Roadmap" })).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Totals" })).toBeInTheDocument();
  });

  it("shows a minimal Roadmap complete line when current is null", async () => {
    stubProgress(() => HttpResponse.json(completeProgressFixture));
    await renderHome();

    expect(await screen.findByText("Roadmap complete")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Apprentice labs: SSRF" }),
    ).not.toBeInTheDocument();
  });

  it("shows a load error and Reload refetches", async () => {
    stubProgress(() => honoErrorResponse(500, "INTERNAL", "boom"));
    const view = await renderHome();

    expect(await screen.findByText("Couldn’t load your Roadmap")).toBeInTheDocument();
    expect(screen.getByText(/Your Completions are saved/)).toBeInTheDocument();

    stubProgress(() => HttpResponse.json(progressFixture));
    await view.user.click(screen.getByRole("button", { name: "Reload" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn’t load your Roadmap")).not.toBeInTheDocument();
  });

  it("shows the loading skeleton only after 300ms", async () => {
    const { release } = deferredProgress(progressFixture);
    await renderHome();

    expect(screen.queryByText("Loading your Roadmap")).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByText("Loading your Roadmap")).not.toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByText("Loading your Roadmap")).toBeInTheDocument();
      },
      { timeout: 200 },
    );
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

    release();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading your Roadmap")).not.toBeInTheDocument();
  });

  it("does not flash the skeleton when the query resolves before 300ms", async () => {
    const { release } = deferredProgress(progressFixture);
    await renderHome();

    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(screen.queryByText("Loading your Roadmap")).not.toBeInTheDocument();
    release();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Learn the attacks" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading your Roadmap")).not.toBeInTheDocument();
  });

  it("omits already ticked Steps from Then and shows 17 left in phase 1", async () => {
    stubProgress(() => HttpResponse.json(outOfOrderProgress()));
    await renderHome();

    expect(
      await screen.findByRole("heading", { name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    expect(screen.getByText("17 left in phase 1")).toBeInTheDocument();
    expect(screen.getByText("Apprentice labs: CSRF")).toBeInTheDocument();
    expect(screen.getByText("Apprentice labs: Clickjacking")).toBeInTheDocument();
    expect(screen.getByText("Apprentice labs: CORS")).toBeInTheDocument();
    expect(screen.queryByText("Apprentice labs: XXE injection")).not.toBeInTheDocument();
    expect(screen.queryByText("Apprentice labs: XSS")).not.toBeInTheDocument();
  });

  it("reaches the load error after the app default of 1 retry", async () => {
    let attempts = 0;
    stubProgress(() => {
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
      initialEntries: ["/"],
      user: learner,
      queryClient,
    });

    expect(
      await screen.findByText("Couldn’t load your Roadmap", {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(attempts).toBe(2);
  });
});
