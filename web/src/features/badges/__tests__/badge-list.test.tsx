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
    render(<BadgeList badges={earned} phases={progressFixture.phases} title="Earned" />);

    expect(screen.getByRole("heading", { level: 2, name: "Earned 1" })).toBeInTheDocument();
    const [row] = rowsOf(screen.getByRole("list"));
    expect(within(row).getByText("First Step")).toBeInTheDocument();
    expect(within(row).getByText("Complete your first Step.")).toBeInTheDocument();
    expect(within(row).getByRole("img", { name: "Earned" })).toBeInTheDocument();
    const date = within(row).getByText("2 Nov 2026");
    expect(date).toHaveClass("text-accent", "font-mono");
  });

  it("lists locked Badges in file order with the unlock rule and real progress", () => {
    render(<BadgeList badges={locked} phases={progressFixture.phases} title="Locked" />);

    expect(screen.getByRole("heading", { level: 2, name: "Locked 7" })).toBeInTheDocument();
    const rows = rowsOf(screen.getByRole("list"));
    const expected = [
      ["Learned the attacks", "Unlocks when you complete all 28 Steps in phase 1.", "8/28"],
      ["Proved it", "Unlocks when you complete all 9 Steps in phase 2.", "0/9"],
      ["BSCP passed", "Unlocks when you complete “Pass the BSCP exam”, phase 2.", "Phase 2"],
      [
        "First report",
        "Unlocks when you complete “Submit your first bug bounty report”, phase 2.",
        "Phase 2",
      ],
      ["First write-up", "Unlocks when you complete “Publish write-up #1”, phase 2.", "Phase 2"],
      ["Got the title", "Unlocks when you complete all 8 Steps in phase 3.", "0/8"],
      ["Kept going", "Unlocks when you complete all 3 Steps in phase 4.", "0/3"],
    ] as const;
    expect(rows).toHaveLength(expected.length);
    expected.forEach(([name, rule, meta], index) => {
      const row = rows[index];
      expect(within(row).getByText(name)).toBeInTheDocument();
      expect(within(row).getByText(rule)).toBeInTheDocument();
      expect(within(row).getByText(meta)).toBeInTheDocument();
    });
  });

  it("sets Phase progress in mono and Phase N in plain pencil text", () => {
    render(<BadgeList badges={locked} phases={progressFixture.phases} title="Locked" />);

    const rows = rowsOf(screen.getByRole("list"));
    const progress = within(rows[0]).getByText("8/28");
    expect(progress).toHaveClass("font-mono", "text-pencil");
    expect(progress).not.toHaveClass("text-accent");
    const phase = within(rows[2]).getByText("Phase 2");
    expect(phase).toHaveClass("text-pencil");
    expect(phase).not.toHaveClass("font-mono");
  });

  it("puts the Phase numeral in each Phase ring and draws the arc only where progress is above zero", () => {
    render(<BadgeList badges={locked} phases={progressFixture.phases} title="Locked" />);

    const rings = screen.getAllByRole("img", { name: "Locked" });
    expect(rings).toHaveLength(7);
    expect(rings[0]).toHaveTextContent("1");
    expect(rings[1]).toHaveTextContent("2");
    expect(rings[5]).toHaveTextContent("3");
    expect(rings[6]).toHaveTextContent("4");
    const arcs = rings.map((ring) => ring.querySelector('[data-slot="arc"]'));
    expect(arcs.map((arc) => arc !== null)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(100 - Number(arcs[0]?.getAttribute("stroke-dashoffset"))).toBeCloseTo(28.57, 1);
  });

  it("renders a Phase Badge that is earned with its numeral and date", () => {
    const phaseBadge = {
      ...badgesFixture[1],
      earnedAt: "2026-12-01T09:00:00.000Z",
      progress: { done: 28, total: 28 },
    };
    render(<BadgeList badges={[phaseBadge]} phases={progressFixture.phases} title="Earned" />);

    const ring = screen.getByRole("img", { name: "Earned" });
    expect(ring).toHaveTextContent("1");
    expect(screen.getByText("1 Dec 2026")).toBeInTheDocument();
  });
});
