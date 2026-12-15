import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WorkspacePreview } from "@/features/landing/ui/workspace-preview";
import { renderWithProviders } from "@/test/render";

describe("WorkspacePreview", () => {
  it("personalizes the Path title live with any topic and resets to Your Path on Clear", async () => {
    const { user } = await renderWithProviders(<WorkspacePreview />);

    expect(
      screen.getByRole("heading", { level: 2, name: "See how a Step feels" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Your Path" })).toBeInTheDocument();

    const personalizer = screen.getByRole("textbox", { name: "Personalize preview topic" });
    expect(personalizer).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();

    await user.type(personalizer, "Music theory");
    expect(personalizer).toHaveValue("Music theory");
    expect(screen.getByRole("heading", { level: 3, name: "Music theory" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: "Your Path" })).toBeNull();

    const clearButton = screen.getByRole("button", { name: "Clear" });
    await user.click(clearButton);

    expect(personalizer).toHaveValue("");
    expect(screen.getByRole("heading", { level: 3, name: "Your Path" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("supports 3-tab ARIA keyboard navigation, Try the Quiz shortcut, and interactive Tutor follow-up + Reset", async () => {
    const { user } = await renderWithProviders(<WorkspacePreview />);

    const toolTablist = screen.getByRole("tablist", { name: "Step workspace tools" });
    const toolTabs = within(toolTablist).getAllByRole("tab");
    expect(toolTabs).toHaveLength(3);
    expect(toolTabs.map((tab) => tab.textContent?.trim())).toEqual([
      "Study Guide",
      "Tutor",
      "Quiz",
    ]);

    // Default Study Guide tab
    expect(toolTabs[0]).toHaveAttribute("aria-selected", "true");
    const guidePanel = screen.getByRole("tabpanel", { name: "Study Guide" });
    expect(within(guidePanel).getByText("Core idea")).toBeInTheDocument();
    expect(within(guidePanel).getByText("Worked example")).toBeInTheDocument();
    expect(within(guidePanel).getByText("Verified external Resource")).toBeInTheDocument();
    expect(within(guidePanel).getByText("Verified")).toBeInTheDocument();

    // "Try the Quiz" shortcut switches directly to Quiz tab and moves focus
    await user.click(within(guidePanel).getByRole("button", { name: "Try the Quiz" }));
    expect(toolTabs[2]).toHaveAttribute("aria-selected", "true");
    expect(toolTabs[2]).toHaveFocus();
    expect(screen.getByRole("tabpanel", { name: "Quiz" })).toBeInTheDocument();

    // ARIA keyboard navigation: Home -> Study Guide, ArrowLeft -> wraps to Quiz, ArrowRight -> Study Guide, ArrowRight -> Tutor, End -> Quiz
    await user.keyboard("{Home}");
    expect(toolTabs[0]).toHaveFocus();
    expect(toolTabs[0]).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowLeft}");
    expect(toolTabs[2]).toHaveFocus();
    expect(toolTabs[2]).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowRight}");
    expect(toolTabs[0]).toHaveFocus();
    expect(toolTabs[0]).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowRight}");
    expect(toolTabs[1]).toHaveFocus();
    expect(toolTabs[1]).toHaveAttribute("aria-selected", "true");

    // Interactive Tutor tab: ask for a simpler analogy + Reset
    const tutorPanel = screen.getByRole("tabpanel", { name: "Tutor" });
    expect(
      within(tutorPanel).getByText(
        "Reads your Study Guide and Notes. Strictly isolated from Quiz answers.",
      ),
    ).toBeInTheDocument();
    expect(within(tutorPanel).queryByRole("button", { name: "Reset" })).toBeNull();

    await user.click(within(tutorPanel).getByRole("button", { name: "Ask for a simpler analogy" }));
    expect(
      await within(tutorPanel).findByText(/Think of it like learning a recipe/i),
    ).toBeInTheDocument();
    expect(
      within(tutorPanel).queryByRole("button", { name: "Ask for a simpler analogy" }),
    ).toBeNull();

    await user.click(within(tutorPanel).getByRole("button", { name: "Reset" }));
    await waitFor(() => {
      expect(within(tutorPanel).queryByText(/Think of it like learning a recipe/i)).toBeNull();
    });
    expect(
      within(tutorPanel).getByRole("button", { name: "Ask for a simpler analogy" }),
    ).toBeInTheDocument();

    toolTabs[1]?.focus();
    await user.keyboard("{End}");
    expect(toolTabs[2]).toHaveFocus();
    expect(toolTabs[2]).toHaveAttribute("aria-selected", "true");
  });

  it("handles Quiz wrong feedback, right-answer live Completion updates, and Replay demo", async () => {
    const { user } = await renderWithProviders(<WorkspacePreview />);

    const chaptersList = screen.getByRole("list", { name: "Path Chapters" });
    const ledger = screen.getByRole("complementary", { name: "Sample Path ledger" });

    // Initial pre-completion state
    const progressBar = screen.getByRole("progressbar", { name: "Chapter 2 progress" });
    expect(progressBar).toHaveAttribute("aria-valuenow", "3");
    expect(within(progressBar).getByText("3/4")).toBeInTheDocument();
    expect(within(chaptersList).getByText("Active")).toBeInTheDocument();
    expect(within(chaptersList).getByText("Locked")).toBeInTheDocument();
    expect(within(chaptersList).queryByText("Unlocked")).toBeNull();

    expect(within(ledger).getByRole("img", { name: /last 12 weeks/i })).toBeInTheDocument();
    expect(within(ledger).getByText("150")).toBeInTheDocument();
    expect(within(ledger).queryByText("+50")).toBeNull();
    expect(within(ledger).getByText("1/3")).toBeInTheDocument();
    expect(within(ledger).getByText("Pass the Quiz to count this week.")).toBeInTheDocument();
    expect(within(ledger).getByText("Chapter 2 Badge")).toBeInTheDocument();

    // Open Quiz tab
    const toolTablist = screen.getByRole("tablist", { name: "Step workspace tools" });
    await user.click(within(toolTablist).getByRole("tab", { name: "Quiz" }));
    const quizPanel = screen.getByRole("tabpanel", { name: "Quiz" });

    // Wrong answer shows inline alarm feedback and preserves pre-completion state
    await user.click(
      within(quizPanel).getByRole("radio", {
        name: "Skimming the page for thirty seconds",
      }),
    );
    expect(
      within(quizPanel).getByText(
        "Not quite. Kora only counts real Completions, not passive scrolling.",
      ),
    ).toBeInTheDocument();
    expect(progressBar).toHaveAttribute("aria-valuenow", "3");
    expect(within(progressBar).getByText("3/4")).toBeInTheDocument();
    expect(within(ledger).getByText("150")).toBeInTheDocument();
    expect(within(ledger).getByText("1/3")).toBeInTheDocument();
    expect(within(chaptersList).getByText("Locked")).toBeInTheDocument();

    // Correct answer triggers live Completion across SegmentedProgress, Chapters, XP, Streak, and Badge
    await user.click(
      within(quizPanel).getByRole("radio", {
        name: "Completing every Prerequisite Chapter before it",
      }),
    );

    expect(
      within(quizPanel).getByText(
        "Step complete. +50 XP earned, Chapter 2 finished, and Chapter 3 is now unlocked.",
      ),
    ).toBeInTheDocument();
    expect(progressBar).toHaveAttribute("aria-valuenow", "4");
    expect(within(progressBar).getByText("4/4")).toBeInTheDocument();
    expect(within(chaptersList).getByText("Unlocked")).toBeInTheDocument();
    expect(within(chaptersList).queryByText("Locked")).toBeNull();

    expect(within(ledger).getByText("200")).toBeInTheDocument();
    expect(within(ledger).getByText("+50")).toBeInTheDocument();
    expect(within(ledger).getByText("2/3")).toBeInTheDocument();
    expect(within(ledger).getByText("This week counted in your Streak.")).toBeInTheDocument();
    expect(within(ledger).getByText("Chapter 2 Badge earned")).toBeInTheDocument();

    // Replay demo resets back to initial pre-completion state
    await user.click(within(quizPanel).getByRole("button", { name: "Replay demo" }));

    expect(progressBar).toHaveAttribute("aria-valuenow", "3");
    expect(within(progressBar).getByText("3/4")).toBeInTheDocument();
    expect(within(chaptersList).getByText("Active")).toBeInTheDocument();
    expect(within(chaptersList).getByText("Locked")).toBeInTheDocument();
    expect(within(chaptersList).queryByText("Unlocked")).toBeNull();
    expect(within(ledger).getByText("150")).toBeInTheDocument();
    expect(within(ledger).queryByText("+50")).toBeNull();
    expect(within(ledger).getByText("1/3")).toBeInTheDocument();
    expect(within(ledger).getByText("Pass the Quiz to count this week.")).toBeInTheDocument();
    expect(within(ledger).getByText("Chapter 2 Badge")).toBeInTheDocument();
  });
});
