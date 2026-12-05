import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LoadingPanel, Spinner, ThinkingDots } from "@/shared/ui/loader";
import { SkeletonBar } from "@/shared/ui/skeleton";

describe("Loader primitives and animated SkeletonBar", () => {
  it("renders decorative Spinner by default across sizes and announces when labelled", () => {
    const { container, rerender } = render(<Spinner size="sm" />);
    const spinner = container.querySelector('[data-slot="spinner"]');
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(spinner).toHaveAttribute("data-size", "sm");
    expect(container.querySelector("svg.kora-spinner")).toHaveClass("size-4", "text-accent");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    rerender(<Spinner label="Saving note…" size="lg" tone="graphite" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Saving note…");
    expect(status).toHaveAttribute("data-size", "lg");
    expect(container.querySelector("svg.kora-spinner")).toHaveClass("size-7", "text-graphite");

    rerender(<Spinner aria-label="Loading quiz" size="md" tone="current" />);
    const iconOnly = screen.getByRole("status", { name: "Loading quiz" });
    expect(iconOnly).toBeInTheDocument();
    expect(container.querySelector("svg.kora-spinner")).toHaveClass("size-5", "text-current");
  });

  it("renders ThinkingDots with three animated dots and optional visible label", () => {
    const { container, rerender } = render(<ThinkingDots label="Kora is thinking" />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Kora is thinking");

    const dots = container.querySelectorAll(".kora-thinking-dot");
    expect(dots).toHaveLength(3);
    for (const dot of dots) {
      expect(dot).toHaveClass("bg-accent");
    }

    rerender(<ThinkingDots size="sm" tone="graphite" />);
    expect(screen.getByRole("status")).toHaveTextContent("Thinking…");
    expect(container.querySelectorAll(".kora-thinking-dot")).toHaveLength(3);
    expect(container.querySelector(".kora-thinking-dot")).toHaveClass("size-1", "bg-graphite");
  });

  it("renders LoadingPanel with spinner, title, subtitle, hint, and optional action children", () => {
    const { container } = render(
      <LoadingPanel
        hint="Usually takes 10–20 seconds."
        subtitle="Organizing your goals into Chapters and Steps."
        title="Generating your Draft Path…"
      >
        <button type="button">Cancel</button>
      </LoadingPanel>,
    );

    const panel = screen.getByRole("status");
    expect(panel).toHaveAttribute("aria-busy", "true");
    expect(panel).toHaveAttribute("aria-live", "polite");
    expect(panel).toHaveClass("border-rule", "bg-paper-2", "rounded-md");
    expect(container.querySelector("svg.kora-spinner")).toBeInTheDocument();
    expect(screen.getByText("Generating your Draft Path…")).toBeInTheDocument();
    expect(screen.getByText("Organizing your goals into Chapters and Steps.")).toBeInTheDocument();
    expect(screen.getByText("Usually takes 10–20 seconds.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("applies subtle pulse animation class to SkeletonBar while staying aria-hidden", () => {
    const { container } = render(<SkeletonBar className="h-4 w-32" />);
    const bar = container.querySelector('[data-slot="skeleton-bar"]');
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar).toHaveClass("kora-skeleton-pulse", "bg-rule", "h-4", "w-32");
  });
});
