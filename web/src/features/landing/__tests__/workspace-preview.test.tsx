import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WorkspacePreview } from "@/features/landing/ui/workspace-preview";
import { renderWithProviders } from "@/test/render";

describe("WorkspacePreview", () => {
  it("switches across all 4 curated topics via click and ARIA keyboard navigation", async () => {
    const { user } = await renderWithProviders(<WorkspacePreview />);

    const topicTablist = screen.getByRole("tablist", { name: /sample path topics/i });
    const topicTabs = within(topicTablist).getAllByRole("tab");
    expect(topicTabs).toHaveLength(4);
    expect(topicTabs.map((tab) => tab.textContent?.trim())).toEqual([
      "Web Application Security",
      "Rust Systems Programming",
      "Kubernetes & Cloud Infrastructure",
      "SQL & Database Internals",
    ]);

    expect(topicTabs[0]).toHaveAttribute("aria-selected", "true");
    const initialPanelId = topicTabs[0]?.getAttribute("aria-controls");
    expect(initialPanelId).toBeTruthy();

    const panel = screen.getByRole("tabpanel", { name: "Web Application Security" });
    expect(panel).toHaveAttribute("id", initialPanelId);
    expect(within(panel).getByRole("progressbar")).toBeInTheDocument();
    expect(within(panel).getByText("4/6")).toBeInTheDocument();
    expect(within(panel).getByText(/450/)).toBeInTheDocument();
    expect(within(panel).getByRole("img", { name: /last 12 weeks/i })).toBeInTheDocument();

    // Keyboard navigation: ArrowRight -> Rust, End -> SQL, Home -> WebSec, ArrowLeft wraps to SQL
    topicTabs[0]?.focus();
    await user.keyboard("{ArrowRight}");
    expect(topicTabs[1]).toHaveFocus();
    expect(topicTabs[1]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Rust Systems Programming" })).toBeInTheDocument();

    await user.keyboard("{End}");
    expect(topicTabs[3]).toHaveFocus();
    expect(topicTabs[3]).toHaveAttribute("aria-selected", "true");
    const sqlPanel = screen.getByRole("tabpanel", { name: "SQL & Database Internals" });
    expect(
      within(sqlPanel).getByRole("heading", { level: 3, name: /B-Tree/i }),
    ).toBeInTheDocument();

    await user.keyboard("{Home}");
    expect(topicTabs[0]).toHaveFocus();
    expect(topicTabs[0]).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowLeft}");
    expect(topicTabs[3]).toHaveFocus();
    expect(topicTabs[3]).toHaveAttribute("aria-selected", "true");

    // Pointer click -> Kubernetes & Cloud Infrastructure
    const k8sTab = topicTabs[2];
    expect(k8sTab).toBeDefined();
    if (k8sTab) {
      await user.click(k8sTab);
    }
    expect(topicTabs[2]).toHaveAttribute("aria-selected", "true");
    const k8sPanel = screen.getByRole("tabpanel", {
      name: "Kubernetes & Cloud Infrastructure",
    });
    expect(
      within(k8sPanel).getByRole("heading", { level: 3, name: /Pod Scheduling/i }),
    ).toBeInTheDocument();
  });

  it("supports clicking parallel Branches and switching Study Guide / Tutor / Quiz / Notes tabs", async () => {
    const { user } = await renderWithProviders(<WorkspacePreview />);

    const panel = screen.getByRole("tabpanel", { name: "Web Application Security" });

    // Branching Prerequisite unlock state & clickable parallel Branches
    const branchFlow = within(panel).getByRole("region", {
      name: "Branching Prerequisite unlock state",
    });
    expect(within(branchFlow).getByText("Prerequisite")).toBeInTheDocument();
    expect(within(branchFlow).getByText("Unlocked")).toBeInTheDocument();
    expect(within(branchFlow).getByText("Locked")).toBeInTheDocument();
    expect(within(branchFlow).getByText(/Prerequisites complete/i)).toBeInTheDocument();

    const branch2a = within(branchFlow).getByRole("button", {
      name: /Ch\. 2a Server-Side Exploitation/i,
    });
    const branch2b = within(branchFlow).getByRole("button", {
      name: /Ch\. 2b Browser Trust Boundaries/i,
    });
    expect(branch2a).toHaveAttribute("aria-pressed", "true");
    expect(branch2b).toHaveAttribute("aria-pressed", "false");
    expect(within(branchFlow).getByText(/Active Branch: SSRF/i)).toBeInTheDocument();

    await user.click(branch2b);
    expect(branch2a).toHaveAttribute("aria-pressed", "false");
    expect(branch2b).toHaveAttribute("aria-pressed", "true");
    expect(within(branchFlow).getByText(/Parallel Branch: SameSite cookies/i)).toBeInTheDocument();

    // Focal --accent-wash Next Step
    const nextStepSlot = panel.querySelector('[data-slot="preview-next-step"]');
    expect(nextStepSlot).not.toBeNull();
    expect(nextStepSlot).toHaveClass("bg-accent-wash");
    expect(within(nextStepSlot as HTMLElement).getByText(/\+50/)).toBeInTheDocument();

    // Nested Study Guide / Tutor / Quiz / Notes tablist
    const toolTablist = within(panel).getByRole("tablist", { name: /step workspace tools/i });
    const toolTabs = within(toolTablist).getAllByRole("tab");
    expect(toolTabs.map((tab) => tab.textContent?.trim())).toEqual([
      "Study Guide",
      "Tutor",
      "Quiz",
      "Notes",
    ]);

    // Default Study Guide tab
    expect(toolTabs[0]).toHaveAttribute("aria-selected", "true");
    const guidePanel = within(panel).getByRole("tabpanel", { name: "Study Guide" });
    expect(
      within(guidePanel).getByText(/validate resolved IP after final socket dial/i),
    ).toBeInTheDocument();
    expect(within(guidePanel).getByText("Worked practice")).toBeInTheDocument();
    expect(within(guidePanel).getByText("Common pitfall")).toBeInTheDocument();

    // Interactive Tutor tab: ask follow-up & reset thread
    toolTabs[0]?.focus();
    await user.keyboard("{ArrowRight}");
    expect(toolTabs[1]).toHaveFocus();
    expect(toolTabs[1]).toHaveAttribute("aria-selected", "true");

    const tutorPanel = within(panel).getByRole("tabpanel", { name: "Tutor" });
    expect(within(tutorPanel).getByText(/isolated from Quiz answers/i)).toBeInTheDocument();
    expect(within(tutorPanel).queryByRole("button", { name: "Reset thread" })).toBeNull();

    const followUpButton = within(tutorPanel).getByRole("button", {
      name: /Does IMDSv2 eliminate the need for egress IP validation/i,
    });
    await user.click(followUpButton);

    expect(
      await within(tutorPanel).findByText(
        /IMDSv2 blocks simple GET requests to the AWS metadata endpoint/i,
      ),
    ).toBeInTheDocument();
    const resetThreadButton = within(tutorPanel).getByRole("button", { name: "Reset thread" });
    await user.click(resetThreadButton);

    await waitFor(() => {
      expect(
        within(tutorPanel).queryByText(
          /IMDSv2 blocks simple GET requests to the AWS metadata endpoint/i,
        ),
      ).toBeNull();
    });
    expect(
      within(tutorPanel).getByRole("button", {
        name: /Does IMDSv2 eliminate the need for egress IP validation/i,
      }),
    ).toBeInTheDocument();
  });

  it("handles Quiz wrong feedback, right answer Completion updates, SQL Chapter unlock, and Reset demo", async () => {
    const { user } = await renderWithProviders(<WorkspacePreview />);

    // Start on SQL & Database Internals (5/6 done) so passing the Quiz also completes Chapter 2 and unlocks Chapter 3
    const topicTablist = screen.getByRole("tablist", { name: /sample path topics/i });
    await user.click(within(topicTablist).getByRole("tab", { name: "SQL & Database Internals" }));

    const panel = screen.getByRole("tabpanel", { name: "SQL & Database Internals" });
    const ledger = within(panel).getByRole("complementary", { name: "Sample Path ledger" });

    expect(within(panel).getByText("5/6")).toBeInTheDocument();
    expect(within(panel).getByText("Active Chapter")).toBeInTheDocument();
    expect(within(panel).getByText("Locked")).toBeInTheDocument();
    expect(within(ledger).getByText("550")).toBeInTheDocument();
    expect(within(ledger).getByText("1/4")).toBeInTheDocument();
    expect(
      within(ledger).getByText("Answer the Step Quiz to count this week."),
    ).toBeInTheDocument();
    expect(within(ledger).getByText("Chapter 2 Badge")).toBeInTheDocument();

    const toolTablist = within(panel).getByRole("tablist", { name: /step workspace tools/i });
    await user.click(within(toolTablist).getByRole("tab", { name: "Quiz" }));

    const quizPanel = within(panel).getByRole("tabpanel", { name: "Quiz" });

    // Wrong answer shows inline alarm feedback and does not complete the Step
    const wrongOption = within(quizPanel).getByRole("radio", {
      name: /The updated row fits in free space on the same 8 KB heap page/i,
    });
    await user.click(wrongOption);

    expect(within(quizPanel).getByText("Not quite")).toBeInTheDocument();
    expect(
      within(quizPanel).getByText(/Pick another answer to verify this Step/i),
    ).toBeInTheDocument();
    expect(within(panel).getByText("5/6")).toBeInTheDocument();
    expect(within(ledger).getByText("550")).toBeInTheDocument();
    expect(within(panel).getByText("Locked")).toBeInTheDocument();

    // Right answer completes the Step and updates SegmentedProgress, Path XP +50, WeekStrip, Badge, and Ch. 3 unlock
    const rightOption = within(quizPanel).getByRole("radio", {
      name: /The UPDATE modifies a column included in any index on the table/i,
    });
    await user.click(rightOption);

    expect(within(quizPanel).getByText("Step verified")).toBeInTheDocument();
    expect(within(panel).getByText("6/6")).toBeInTheDocument();
    expect(within(panel).getByText("Chapter complete")).toBeInTheDocument();
    expect(within(panel).getByText("Step complete")).toBeInTheDocument();
    const branchFlow = within(panel).getByRole("region", {
      name: "Branching Prerequisite unlock state",
    });
    expect(
      within(branchFlow).getByText(
        (_, element) =>
          element?.tagName === "P" && element.textContent?.trim() === "2/2 Prerequisites ready",
      ),
    ).toBeInTheDocument();
    expect(within(panel).queryByText("Locked")).toBeNull();

    // Ledger Path XP, +50 delta, Chapters count, WeekStrip status, and earned Badge
    expect(within(ledger).getByText("600")).toBeInTheDocument();
    expect(within(ledger).getByText("+50")).toBeInTheDocument();
    expect(within(ledger).getByText("2/4")).toBeInTheDocument();
    expect(within(ledger).getByText("This week counted in your Streak.")).toBeInTheDocument();
    expect(within(ledger).getByText("Chapter 2 Badge earned")).toBeInTheDocument();

    // Reset demo restores pre-completion state
    const resetButtons = within(panel).getAllByRole("button", { name: "Reset demo" });
    expect(resetButtons.length).toBeGreaterThanOrEqual(1);
    const resetButton = resetButtons[0];
    if (resetButton) {
      await user.click(resetButton);
    }

    expect(within(panel).getByText("5/6")).toBeInTheDocument();
    expect(within(panel).getByText("Active Chapter")).toBeInTheDocument();
    expect(within(panel).getByText("Locked")).toBeInTheDocument();
    expect(within(ledger).getByText("550")).toBeInTheDocument();
    expect(within(ledger).queryByText("+50")).toBeNull();
    expect(within(ledger).getByText("1/4")).toBeInTheDocument();
    expect(
      within(ledger).getByText("Answer the Step Quiz to count this week."),
    ).toBeInTheDocument();
    expect(within(ledger).getByText("Chapter 2 Badge")).toBeInTheDocument();
  });

  it("supports editing Step Notes and toggling between Write and Preview modes", async () => {
    const { user } = await renderWithProviders(<WorkspacePreview />);

    const panel = screen.getByRole("tabpanel", { name: "Web Application Security" });
    const toolTablist = within(panel).getByRole("tablist", { name: /step workspace tools/i });
    await user.click(within(toolTablist).getByRole("tab", { name: "Notes" }));

    const notesPanel = within(panel).getByRole("tabpanel", { name: "Notes" });
    const writeButton = within(notesPanel).getByRole("button", { name: "Write" });
    const previewButton = within(notesPanel).getByRole("button", { name: "Preview" });
    expect(writeButton).toHaveAttribute("aria-pressed", "true");
    expect(previewButton).toHaveAttribute("aria-pressed", "false");

    const textarea = within(notesPanel).getByRole("textbox", {
      name: "Step Note",
    }) as HTMLTextAreaElement;
    expect(textarea.value).toContain("SSRF defense checklist");
    expect(within(notesPanel).queryByRole("button", { name: "Reset note" })).toBeNull();

    await user.type(textarea, "\n- Enforce **egress proxy** CIDR rules.");
    expect(within(notesPanel).getByRole("button", { name: "Reset note" })).toBeInTheDocument();

    // Switch to Preview mode and verify rendered Markdown
    await user.click(previewButton);
    expect(previewButton).toHaveAttribute("aria-pressed", "true");
    expect(writeButton).toHaveAttribute("aria-pressed", "false");
    expect(within(notesPanel).queryByRole("textbox", { name: "Step Note" })).toBeNull();
    expect(within(notesPanel).getByText("egress proxy")).toBeInTheDocument();
    expect(within(notesPanel).getByText("SSRF defense checklist")).toBeInTheDocument();

    // Switch back to Write and reset note
    await user.click(writeButton);
    const reopenedTextarea = within(notesPanel).getByRole("textbox", {
      name: "Step Note",
    }) as HTMLTextAreaElement;
    expect(reopenedTextarea.value).toContain("egress proxy");

    await user.click(within(notesPanel).getByRole("button", { name: "Reset note" }));
    expect(
      (within(notesPanel).getByRole("textbox", { name: "Step Note" }) as HTMLTextAreaElement).value,
    ).not.toContain("egress proxy");
    expect(within(notesPanel).queryByRole("button", { name: "Reset note" })).toBeNull();
  });
});
