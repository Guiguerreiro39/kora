import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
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
  it("renders ordered Chapters, segmented progress, current Chapter expanded, and later Chapters collapsed", async () => {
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

    const doneSql = screen.getByRole("checkbox", {
      name: "Untick “Apprentice labs: SQL injection”",
    });
    expect(doneSql).toBeChecked();

    const current = screen.getByRole("checkbox", { name: "Tick off “Apprentice labs: SSRF”" });
    expect(current).not.toBeChecked();
    expect(screen.getByText("03")).toBeInTheDocument();
    expect(screen.getByText(/Next Step/)).toBeInTheDocument();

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

  it("shows No Resources for this Step on the current row when it has none", async () => {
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
    await renderPathOutline();

    expect(await screen.findByText("Apprentice labs: SSRF")).toBeInTheDocument();
    expect(screen.getByText("No Resources for this Step.")).toBeInTheDocument();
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
