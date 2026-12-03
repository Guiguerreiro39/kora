import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BadgeRing } from "@/features/badges/ui/badge-ring";

function arcOf(ring: HTMLElement) {
  return ring.querySelector('[data-slot="arc"]');
}

describe("badge ring", () => {
  it("draws the arc at done/total: 8/28 leaves a dashoffset of about 71.4 on a 100-long path", () => {
    render(<BadgeRing glyph="numeral" numeral={1} progress={{ done: 8, total: 28 }} />);

    const arc = arcOf(screen.getByRole("img", { name: "Locked" }));
    expect(arc).not.toBeNull();
    expect(arc).toHaveAttribute("pathLength", "100");
    expect(arc).toHaveAttribute("stroke-dasharray", "100");
    const offset = Number(arc?.getAttribute("stroke-dashoffset"));
    expect(100 - offset).toBeCloseTo(28.57, 1);
    expect(arc?.getAttribute("stroke-width")).toBe("3");
  });

  it("draws no arc at 0 progress or without progress", () => {
    const { rerender } = render(
      <BadgeRing glyph="numeral" numeral={2} progress={{ done: 0, total: 9 }} />,
    );
    expect(arcOf(screen.getByRole("img", { name: "Locked" }))).toBeNull();

    rerender(<BadgeRing glyph="award" />);
    expect(arcOf(screen.getByRole("img", { name: "Locked" }))).toBeNull();
  });

  it("shows the Phase numeral in the ring", () => {
    render(<BadgeRing glyph="numeral" numeral={3} progress={{ done: 0, total: 8 }} />);

    expect(screen.getByRole("img", { name: "Locked" })).toHaveTextContent("3");
  });

  it.each(["flag", "award", "bug", "pen"] as const)(
    "draws a line glyph for %s, not a numeral",
    (glyph) => {
      render(<BadgeRing glyph={glyph} />);

      const ring = screen.getByRole("img", { name: "Locked" });
      expect(ring.querySelector('[data-slot="glyph"]')).not.toBeNull();
      expect(ring).not.toHaveTextContent(/\d/);
    },
  );

  it("closes the ring when earned, with no arc", () => {
    render(<BadgeRing earned glyph="flag" progress={null} />);

    const ring = screen.getByRole("img", { name: "Earned" });
    expect(arcOf(ring)).toBeNull();
    expect(ring.querySelector('[data-slot="track"]')).toHaveClass("stroke-accent");
    expect(ring.querySelector('[data-slot="glyph"]')).toHaveClass("stroke-accent");
  });

  it("keeps the locked track on the rule colour and the glyph graphite", () => {
    render(<BadgeRing glyph="pen" />);

    const ring = screen.getByRole("img", { name: "Locked" });
    expect(ring.querySelector('[data-slot="track"]')).toHaveClass("stroke-rule");
    expect(ring.querySelector('[data-slot="glyph"]')).toHaveClass("stroke-graphite");
  });

  it("is 40px by default and 64px when asked, with a 3px stroke on the same 40 viewBox", () => {
    const { rerender } = render(<BadgeRing glyph="flag" />);
    let ring = screen.getByRole("img", { name: "Locked" });
    expect(ring).toHaveAttribute("width", "40");
    expect(ring).toHaveAttribute("height", "40");
    expect(ring).toHaveAttribute("viewBox", "0 0 40 40");
    expect(ring.querySelector('[data-slot="track"]')?.getAttribute("stroke-width")).toBe("3");

    rerender(<BadgeRing glyph="flag" size={64} />);
    ring = screen.getByRole("img", { name: "Locked" });
    expect(ring).toHaveAttribute("width", "64");
    expect(ring).toHaveAttribute("height", "64");
    expect(ring).toHaveAttribute("viewBox", "0 0 40 40");
  });

  it("has no animation classes, so reduced motion never sees a sweep", () => {
    const { container } = render(
      <BadgeRing glyph="numeral" numeral={1} progress={{ done: 8, total: 28 }} />,
    );

    expect(container.innerHTML).not.toMatch(/animate|transition|ring-close/);
  });
});
