import { screen, waitFor } from "@testing-library/react";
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

    expect(screen.getByRole("button", { name: "Mark complete" })).toBeDisabled();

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
    expect(totals).toHaveTextContent("8/48");
    expect(screen.getByRole("heading", { name: "Roadmap" })).toBeInTheDocument();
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
});
