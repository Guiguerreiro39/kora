import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import { progressFixture } from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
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

async function renderRoadmap() {
  return renderAppRoutes({
    initialEntries: ["/roadmap"],
    user: learner,
  });
}

function withDoneSteps(stepIds: string[]): ProgressView {
  const doneIds = new Set(stepIds);
  return {
    ...progressFixture,
    phases: progressFixture.phases.map((phase) => {
      const steps = phase.steps.map((step) => ({
        ...step,
        completedAt: doneIds.has(step.id)
          ? (step.completedAt ?? "2026-11-19T12:00:00.000Z")
          : step.completedAt,
      }));
      const done = steps.filter((step) => step.completedAt !== null).length;
      return { ...phase, steps, done };
    }),
    totals: {
      ...progressFixture.totals,
      done: progressFixture.phases
        .flatMap((phase) => phase.steps)
        .filter((step) => doneIds.has(step.id) || step.completedAt !== null).length,
    },
  };
}

describe("Roadmap page", () => {
  it("renders the mockup Roadmap from the progress fixture", async () => {
    await renderRoadmap();

    expect(await screen.findByRole("heading", { level: 1, name: "Roadmap" })).toBeInTheDocument();
    expect(screen.getByText("4 Phases, 48 Steps, 12 to 15 months.")).toBeInTheDocument();

    const overall = screen.getByRole("progressbar", { name: "Roadmap progress" });
    expect(overall).toHaveTextContent("8/48 Steps");

    const phase1 = screen.getByRole("heading", { name: /Learn the attacks/ }).closest("section");
    expect(phase1).not.toBeNull();
    expect(within(phase1 as HTMLElement).getByText("8/28")).toBeInTheDocument();
    expect(within(phase1 as HTMLElement).getByText(/Months 0 to 3/)).toBeInTheDocument();
    expect(
      within(phase1 as HTMLElement).getByRole("progressbar", { name: "Phase 1 progress" }),
    ).toHaveAttribute("aria-valuenow", "8");

    const doneSql = screen.getByRole("checkbox", {
      name: "Untick “Apprentice labs: SQL injection”",
    });
    expect(doneSql).toBeChecked();
    expect(doneSql).toBeEnabled();
    expect(screen.getAllByText("Done 19 Nov").length).toBe(8);

    const current = screen.getByRole("checkbox", { name: "Tick off “Apprentice labs: SSRF”" });
    expect(current).not.toBeChecked();
    expect(current).toBeEnabled();
    expect(screen.getByText("09")).toBeInTheDocument();
    expect(screen.getByText(/Next Step/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: /Server-side request forgery \(SSRF\).*\(opens in a new tab\)/i,
      }),
    ).toBeInTheDocument();

    expect(screen.getByText("Apprentice labs: XXE injection")).toBeInTheDocument();

    const phase2 = screen.getByRole("heading", { name: /Prove it/ }).closest("section");
    const phase3 = screen.getByRole("heading", { name: /Get the title/ }).closest("section");
    const phase4 = screen.getByRole("heading", { name: /If still blocked/ }).closest("section");
    expect(phase2).not.toBeNull();
    expect(phase3).not.toBeNull();
    expect(phase4).not.toBeNull();
    expect(within(phase2 as HTMLElement).getByText("0/9")).toBeInTheDocument();
    expect(within(phase2 as HTMLElement).getByText(/900 XP/)).toBeInTheDocument();
    expect(within(phase3 as HTMLElement).getByText("0/8")).toBeInTheDocument();
    expect(within(phase3 as HTMLElement).getByText(/600 XP/)).toBeInTheDocument();
    expect(within(phase4 as HTMLElement).getByText("0/3")).toBeInTheDocument();
    expect(within(phase4 as HTMLElement).getByText(/350 XP/)).toBeInTheDocument();

    const show9 = screen.getByRole("button", { name: "Show 9 Steps" });
    expect(show9).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Show 8 Steps" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByRole("button", { name: "Show 3 Steps" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByText("Finish the remaining Practitioner labs")).not.toBeInTheDocument();
  });

  it("expands a collapsed Phase and toggles aria-expanded", async () => {
    const view = await renderRoadmap();
    const show9 = await screen.findByRole("button", { name: "Show 9 Steps" });
    expect(show9).toHaveAttribute("aria-expanded", "false");

    await view.user.click(show9);

    expect(show9).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Finish the remaining Practitioner labs")).toBeInTheDocument();
  });

  it("shows No Resources for this Step on the current row when it has none", async () => {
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
    await renderRoadmap();

    expect(await screen.findByText("Apprentice labs: SSRF")).toBeInTheDocument();
    expect(screen.getByText("No Resources for this Step.")).toBeInTheDocument();
  });

  it("marks an out-of-order later Step as done while the current Phase stays open", async () => {
    const firstEight = progressFixture.phases[0].steps.slice(0, 8).map((step) => step.id);
    stubProgress(() => HttpResponse.json(withDoneSteps([...firstEight, "apprentice-csrf"])));
    await renderRoadmap();

    expect(
      await screen.findByRole("checkbox", { name: "Tick off “Apprentice labs: SSRF”" }),
    ).not.toBeChecked();
    const csrf = screen.getByRole("checkbox", {
      name: "Untick “Apprentice labs: CSRF”",
    });
    expect(csrf).toBeChecked();
    expect(csrf).toBeEnabled();
    const csrfRow = csrf.closest("li");
    expect(csrfRow).not.toBeNull();
    expect(within(csrfRow as HTMLElement).getByText("Done 19 Nov")).toBeInTheDocument();
  });
  it("keeps the last Phase open and the others collapsed when every Step is done", async () => {
    const everyId = progressFixture.phases.flatMap((phase) => phase.steps.map((step) => step.id));
    const finished = withDoneSteps(everyId);
    stubProgress(() =>
      HttpResponse.json({
        ...finished,
        current: null,
        phases: finished.phases.map((phase) => ({ ...phase, isCurrent: false })),
      }),
    );
    await renderRoadmap();

    const lastPhase = progressFixture.phases[progressFixture.phases.length - 1];
    const lastStep = lastPhase.steps[lastPhase.steps.length - 1];
    expect(
      await screen.findByRole("checkbox", { name: `Untick “${lastStep.title}”` }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Show \d+ Steps$/ })).toHaveLength(
      progressFixture.phases.length - 1,
    );
    expect(
      screen.queryByRole("button", { name: `Show ${lastPhase.steps.length} Steps` }),
    ).toBeNull();
  });
});
