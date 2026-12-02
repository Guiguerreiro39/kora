import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WeekStrip } from "@/features/streak/ui/week-strip";
import { progressFixture } from "@/test/fixtures/progress.fixture";

const notYet = progressFixture.streak;
const counted = {
  ...notYet,
  current: 5,
  longest: 5,
  thisWeekCounted: true,
  weeks: notYet.weeks.map((week, index) =>
    index === notYet.weeks.length - 1 ? { ...week, counted: true } : week,
  ),
};

describe("week strip", () => {
  it("labels the mockup strip when this week is not yet counted", () => {
    render(<WeekStrip streak={notYet} />);

    const strip = screen.getByRole("img", {
      name: "Last 12 weeks; 4 in a row, this week not yet",
    });
    const weeks = strip.querySelectorAll("[data-week]");
    expect(weeks).toHaveLength(12);
    expect([...weeks].map((week) => week.getAttribute("data-week"))).toEqual([
      "empty",
      "empty",
      "empty",
      "empty",
      "counted",
      "empty",
      "empty",
      "counted",
      "counted",
      "counted",
      "counted",
      "current",
    ]);
    expect(weeks[11]).toHaveAttribute("title", "This week");
    expect(screen.getByText("12 weeks ago")).toBeInTheDocument();
    expect(screen.getByText("This week")).toBeInTheDocument();
  });

  it("labels the strip when this week counts and marks the current square counted", () => {
    render(<WeekStrip streak={counted} />);

    const strip = screen.getByRole("img", {
      name: "Last 12 weeks; 5 in a row, this week counted",
    });
    const weeks = strip.querySelectorAll("[data-week]");
    expect(weeks[11]).toHaveAttribute("data-week", "current-counted");
    expect(weeks[11]).toHaveAttribute("title", "This week");
    expect(weeks[11]).not.toHaveClass("week-fill");
  });

  it("plays week-fill only when growThisWeek is set", () => {
    const { rerender } = render(<WeekStrip streak={counted} />);
    const square = () => screen.getByRole("img").querySelectorAll("[data-week]")[11];

    expect(square()).not.toHaveClass("week-fill");

    rerender(<WeekStrip growThisWeek streak={counted} />);
    expect(square()).toHaveClass("week-fill");
  });
});
