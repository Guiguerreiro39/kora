import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hud } from "@/shared/ui/hud";

const item = { id: 1, message: "Step 9 done", accent: "+50 XP" };

describe("hud", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps an aria-live polite region mounted and shows nothing without an item", () => {
    const { container } = render(<Hud item={null} onDismiss={vi.fn()} onUndo={vi.fn()} />);

    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("renders one status inside the live region with the message, accent and a 44px Undo", () => {
    const { container } = render(<Hud item={item} onDismiss={vi.fn()} onUndo={vi.fn()} />);

    const status = screen.getByRole("status");
    expect(container.querySelector('[aria-live="polite"]')).toContainElement(status);
    expect(status).toHaveTextContent("Step 9 done");
    expect(status).toHaveTextContent("+50 XP");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Undo" })).toHaveClass("h-[var(--hit)]");
    expect(status).not.toHaveTextContent(/streak/i);
  });

  it("adds a Streak segment when streakChanged, with a mono count", () => {
    const { container } = render(
      <Hud item={{ ...item, streakCurrent: 5 }} onDismiss={vi.fn()} onUndo={vi.fn()} />,
    );

    const status = screen.getByRole("status");
    expect(container.querySelector('[aria-live="polite"]')).toContainElement(status);
    expect(status).toHaveTextContent("Step 9 done");
    expect(status).toHaveTextContent("+50 XP");
    expect(status).toHaveTextContent("Streak 5 weeks");
    expect(status.querySelector(".truncate")).toBeNull();
    const count = status.querySelector("span.font-mono");
    expect(count).toHaveTextContent("5");
  });

  it("reads Streak 1 week when the count is 1", () => {
    render(<Hud item={{ ...item, streakCurrent: 1 }} onDismiss={vi.fn()} onUndo={vi.fn()} />);

    expect(screen.getByRole("status")).toHaveTextContent(/Streak 1 week(?!s)/);
    expect(screen.getByRole("status")).not.toHaveTextContent("weeks");
  });

  it("calls onUndo when Undo is pressed", () => {
    const onUndo = vi.fn();
    render(<Hud item={item} onDismiss={vi.fn()} onUndo={onUndo} />);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("dismisses after 5 seconds", () => {
    const onDismiss = vi.fn();
    render(<Hud item={item} onDismiss={onDismiss} onUndo={vi.fn()} />);

    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("pauses while hovered and resumes with the time left", () => {
    const onDismiss = vi.fn();
    render(<Hud item={item} onDismiss={onDismiss} onUndo={vi.fn()} />);
    const status = screen.getByRole("status");

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    fireEvent.mouseEnter(status);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.mouseLeave(status);
    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("pauses while Undo has focus", () => {
    const onDismiss = vi.fn();
    render(<Hud item={item} onDismiss={onDismiss} onUndo={vi.fn()} />);
    const undo = screen.getByRole("button", { name: "Undo" });

    fireEvent.focus(undo);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.blur(undo);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("restarts the 5 seconds when a new item replaces the old one", () => {
    const onDismiss = vi.fn();
    const { rerender } = render(<Hud item={item} onDismiss={onDismiss} onUndo={vi.fn()} />);

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    rerender(
      <Hud
        item={{ id: 2, message: "Step 10 done", accent: "+50 XP" }}
        onDismiss={onDismiss}
        onUndo={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Step 10 done");

    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("supports custom undoLabel and renders cleanly without Undo for confirmation notices", () => {
    const { rerender } = render(
      <Hud item={{ id: 3, message: "Timezone saved" }} onDismiss={vi.fn()} />,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Timezone saved");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    const onUndo = vi.fn();
    rerender(
      <Hud
        item={{ id: 4, message: "Path archived", undoLabel: "Undo" }}
        onDismiss={vi.fn()}
        onUndo={onUndo}
      />,
    );

    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Path archived");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("removes active role=status immediately when item transitions to null", () => {
    const { rerender } = render(<Hud item={item} onDismiss={vi.fn()} onUndo={vi.fn()} />);
    expect(screen.getByRole("status")).toBeInTheDocument();

    rerender(<Hud item={null} onDismiss={vi.fn()} onUndo={vi.fn()} />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("supports a non-undo action button (Review / View) and alarm tone", () => {
    const onAction = vi.fn();
    const { rerender } = render(
      <Hud
        item={{ id: 5, message: "Draft Path ready: Rust Async", actionLabel: "Review" }}
        onAction={onAction}
        onDismiss={vi.fn()}
      />,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Draft Path ready: Rust Async");
    const reviewButton = screen.getByRole("button", { name: "Review" });
    expect(reviewButton).toHaveClass("h-[var(--hit)]");
    fireEvent.click(reviewButton);
    expect(onAction).toHaveBeenCalledTimes(1);

    const onView = vi.fn();
    rerender(
      <Hud
        item={{
          id: 6,
          message: "Draft Path failed: Rust Async",
          actionLabel: "View",
          tone: "alarm",
        }}
        onAction={onView}
        onDismiss={vi.fn()}
      />,
    );

    const failedStatus = screen.getByRole("status");
    expect(failedStatus).toHaveTextContent("Draft Path failed: Rust Async");
    expect(failedStatus.querySelector('[data-tone="alarm"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(onView).toHaveBeenCalledTimes(1);
  });
});
