import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { completeProgressFixture, progressFixture } from "@/test/fixtures/progress.fixture";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;

async function renderPathOutline() {
  return renderAppRoutes({
    initialEntries: [`/paths/${PATH_ID}/plan`],
    user: learner,
  });
}

describe("Path outline view", () => {
  it("renders ordered Chapters, segmented progress, lock/completion states, current Chapter expanded, and later Chapters collapsed", async () => {
    await renderPathOutline();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Application Security" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/2 Chapters, 7 Steps\./)).toBeInTheDocument();

    const overall = screen.getByRole("progressbar", { name: "Path progress" });
    expect(overall).toHaveTextContent("2/7 Steps");

    const ch1 = screen.getByRole("heading", { name: /Learn the attacks/ }).closest("section");
    expect(ch1).not.toBeNull();
    expect(within(ch1 as HTMLElement).getByText("2/5")).toBeInTheDocument();
    expect(
      within(ch1 as HTMLElement).getByRole("progressbar", { name: "Chapter 1 progress" }),
    ).toHaveAttribute("aria-valuenow", "2");

    // Step 1 completed via sticky Quiz has non-untickable status indicator
    expect(
      screen.getByRole("img", { name: "“Apprentice labs: SQL injection” completed via Quiz" }),
    ).toBeInTheDocument();

    // Step 2 completed via override stays untickable via checkbox
    const doneAuth = screen.getByRole("checkbox", {
      name: "Untick “Apprentice labs: Authentication”",
    });
    expect(doneAuth).toBeChecked();

    // Step 3 is current unlocked Quiz Step linking cleanly to Step workspace
    expect(screen.getByRole("link", { name: "Open Step “Apprentice labs: SSRF”" })).toHaveAttribute(
      "href",
      `/paths/${PATH_ID}/steps/apprentice-ssrf`,
    );
    expect(screen.getByText("03")).toBeInTheDocument();
    expect(screen.getByText(/Next Step, Quiz/)).toBeInTheDocument();

    // Future Step 4 is locked (no tick checkbox) but its title stays clickable to read ahead
    expect(
      screen.getByRole("img", { name: "“Apprentice labs: XXE injection” is locked" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apprentice labs: XXE injection" })).toHaveAttribute(
      "href",
      `/paths/${PATH_ID}/steps/apprentice-xxe`,
    );

    const ch2 = screen.getByRole("heading", { name: /Prove it/ }).closest("section");
    expect(ch2).not.toBeNull();
    expect(within(ch2 as HTMLElement).getByText("0/2")).toBeInTheDocument();
    expect(within(ch2 as HTMLElement).getByText(/350 XP/)).toBeInTheDocument();

    const show2 = screen.getByRole("button", { name: "Show 2 Steps" });
    expect(show2).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Pass the BSCP exam")).not.toBeInTheDocument();
  });

  it("expands a collapsed Chapter and toggles aria-expanded", async () => {
    const view = await renderPathOutline();
    const show2 = await screen.findByRole("button", { name: "Show 2 Steps" });
    expect(show2).toHaveAttribute("aria-expanded", "false");

    await view.user.click(show2);

    expect(show2).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Pass the BSCP exam")).toBeInTheDocument();
  });

  it("opens a locked future Step in the dedicated Step workspace for reading ahead", async () => {
    const view = await renderPathOutline();

    await view.user.click(
      await screen.findByRole("link", { name: "Apprentice labs: XXE injection" }),
    );

    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-xxe`),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: XXE injection" }),
    ).toBeInTheDocument();
  });

  it("keeps the last Chapter open and earlier Chapters collapsed when every Step is done", async () => {
    installFakeProgressServer([completeProgressFixture]);
    await renderPathOutline();

    const lastChapter =
      completeProgressFixture.chapters[completeProgressFixture.chapters.length - 1];
    const lastStep = lastChapter.steps[lastChapter.steps.length - 1];
    expect(
      await screen.findByRole("checkbox", { name: `Untick “${lastStep.title}”` }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Show \d+ Steps$/ })).toHaveLength(
      completeProgressFixture.chapters.length - 1,
    );
  });
});
