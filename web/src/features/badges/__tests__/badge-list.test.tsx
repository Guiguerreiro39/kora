import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BadgeList } from "@/features/badges/ui/badge-list";
import { badgesFixture, progressFixture } from "@/test/fixtures/progress.fixture";

const earned = badgesFixture.filter((badge) => badge.earnedAt !== null);
const locked = badgesFixture.filter((badge) => badge.earnedAt === null);

function rowsOf(list: HTMLElement) {
  return within(list).getAllByRole("listitem");
}

describe("badge list", () => {
  it("lists earned Badges with the ring closed, name, description and an accent mono date", () => {
    render(<BadgeList badges={earned} chapters={progressFixture.chapters} title="Earned" />);

    expect(screen.getByRole("heading", { level: 2, name: "Earned 1" })).toBeInTheDocument();
    const [row] = rowsOf(screen.getByRole("list"));
    expect(within(row).getByText("First Step")).toBeInTheDocument();
    expect(within(row).getByText("Complete your first Step in this Path.")).toBeInTheDocument();
    expect(within(row).getByRole("img", { name: "Earned" })).toBeInTheDocument();
    const date = within(row).getByText("2 Nov 2026");
    expect(date).toHaveClass("text-accent", "font-mono");
  });

  it("lists locked deterministic per-Path Badges with unlock rules and progress", () => {
    render(<BadgeList badges={locked} chapters={progressFixture.chapters} title="Locked" />);

    expect(screen.getByRole("heading", { level: 2, name: "Locked 3" })).toBeInTheDocument();
    const rows = rowsOf(screen.getByRole("list"));
    const expected = [
      ["Learn the attacks", "Unlocks when you complete all 5 Steps in Learn the attacks.", "2/5"],
      ["Prove it", "Unlocks when you complete all 2 Steps in Prove it.", "0/2"],
      ["Path Complete", "Unlocks when you complete every Step in this Path.", "2/7"],
    ] as const;
    expect(rows).toHaveLength(expected.length);
    expected.forEach(([name, rule, meta], index) => {
      const row = rows[index];
      expect(within(row).getByText(name)).toBeInTheDocument();
      expect(within(row).getByText(rule)).toBeInTheDocument();
      expect(within(row).getByText(meta)).toBeInTheDocument();
    });
  });

  it("sets Chapter progress in mono pencil text", () => {
    render(<BadgeList badges={locked} chapters={progressFixture.chapters} title="Locked" />);

    const rows = rowsOf(screen.getByRole("list"));
    const progress = within(rows[0]).getByText("2/5");
    expect(progress).toHaveClass("font-mono", "text-pencil");
    expect(progress).not.toHaveClass("text-accent");
  });

  it("puts the Chapter numeral in each Chapter ring and draws arcs only where progress > 0", () => {
    render(<BadgeList badges={locked} chapters={progressFixture.chapters} title="Locked" />);

    const rings = screen.getAllByRole("img", { name: "Locked" });
    expect(rings).toHaveLength(3);
    expect(rings[0]).toHaveTextContent("1");
    expect(rings[1]).toHaveTextContent("2");
    const arcs = rings.map((ring) => ring.querySelector('[data-slot="arc"]'));
    expect(arcs.map((arc) => arc !== null)).toEqual([true, false, true]);
    expect(100 - Number(arcs[0]?.getAttribute("stroke-dashoffset"))).toBeCloseTo(40, 1);
  });

  it("renders an earned Chapter Badge with its numeral and date", () => {
    const chapterBadge = {
      ...badgesFixture[1],
      earnedAt: "2026-12-01T09:00:00.000Z",
      progress: { done: 5, total: 5 },
    };
    render(
      <BadgeList badges={[chapterBadge]} chapters={progressFixture.chapters} title="Earned" />,
    );

    const ring = screen.getByRole("img", { name: "Earned" });
    expect(ring).toHaveTextContent("1");
    expect(screen.getByText("1 Dec 2026")).toBeInTheDocument();
  });
});
