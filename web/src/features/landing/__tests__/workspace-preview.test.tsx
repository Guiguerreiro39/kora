import { screen, within } from "@testing-library/react";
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

    // Keyboard navigation: ArrowRight -> Rust Systems Programming, End -> SQL & Database Internals, Home -> Web Application Security, ArrowLeft wraps to SQL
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
      within(sqlPanel).getByRole("heading", { level: 2, name: /B-Tree/i }),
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
      within(k8sPanel).getByRole("heading", { level: 2, name: /Pod Scheduling/i }),
    ).toBeInTheDocument();
  });

  it("renders branching Prerequisite unlock state, focal Next Step, and switchable Study Guide / Tutor / Quiz preview tabs", async () => {
    const { user } = await renderWithProviders(<WorkspacePreview />);

    const panel = screen.getByRole("tabpanel", { name: "Web Application Security" });

    // Branching Prerequisite unlock state
    expect(within(panel).getByText("Prerequisite")).toBeInTheDocument();
    expect(within(panel).getByText("Unlocked")).toBeInTheDocument();
    expect(within(panel).getByText("Locked")).toBeInTheDocument();
    expect(within(panel).getByText("1/2 Prerequisites complete")).toBeInTheDocument();

    // Focal --accent-wash Next Step
    const nextStepSlot = panel.querySelector('[data-slot="preview-next-step"]');
    expect(nextStepSlot).not.toBeNull();
    expect(nextStepSlot).toHaveClass("bg-accent-wash");
    expect(within(nextStepSlot as HTMLElement).getByText(/\+50/)).toBeInTheDocument();

    // Nested Study Guide / Tutor / Quiz tablist with keyboard navigation
    const toolTablist = within(panel).getByRole("tablist", { name: /step workspace tools/i });
    const toolTabs = within(toolTablist).getAllByRole("tab");
    expect(toolTabs.map((tab) => tab.textContent?.trim())).toEqual([
      "Study Guide",
      "Tutor",
      "Quiz",
    ]);

    expect(toolTabs[0]).toHaveAttribute("aria-selected", "true");
    expect(within(panel).getByRole("tabpanel", { name: "Study Guide" })).toBeInTheDocument();

    toolTabs[0]?.focus();
    await user.keyboard("{ArrowRight}");
    expect(toolTabs[1]).toHaveFocus();
    expect(toolTabs[1]).toHaveAttribute("aria-selected", "true");
    const tutorPanel = within(panel).getByRole("tabpanel", { name: "Tutor" });
    expect(within(tutorPanel).getByText(/isolated from Quiz answers/i)).toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    expect(toolTabs[2]).toHaveFocus();
    expect(toolTabs[2]).toHaveAttribute("aria-selected", "true");
    const quizPanel = within(panel).getByRole("tabpanel", { name: "Quiz" });
    expect(within(quizPanel).getByText(/Pass/i)).toBeInTheDocument();

    await user.keyboard("{Home}");
    expect(toolTabs[0]).toHaveFocus();
    expect(toolTabs[0]).toHaveAttribute("aria-selected", "true");
  });
});
