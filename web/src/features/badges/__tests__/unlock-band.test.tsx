import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import { UnlockBand } from "@/features/badges/ui/unlock-band";
import type { BadgeView } from "@/shared/api/generated/models/badgeView";
import { badgesFixture, progressFixture } from "@/test/fixtures/progress.fixture";
import { renderWithProviders } from "@/test/render";

function badge(id: string): BadgeView {
  const found = badgesFixture.find((entry) => entry.id === id);
  if (!found) throw new Error(`no fixture Badge ${id}`);
  return found;
}

const phases = progressFixture.phases;

describe("unlock band", () => {
  it("shows the earned Badge with a 64px ring, its title, why and a link to Badges", async () => {
    await renderWithProviders(
      <UnlockBand badges={[badge("learned-the-attacks")]} phases={phases} />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Badge earned: Learned the attacks" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("All 28 Steps of phase 1 are done. Phase 2 is next."),
    ).toBeInTheDocument();
    const ring = screen.getByRole("img", { name: "Earned" });
    expect(ring).toHaveAttribute("width", "64");
    expect(ring).toHaveTextContent("1");
    const link = screen.getByRole("link", { name: "See Badges" });
    expect(link).toHaveAttribute("href", "/badges");
    expect(link).toHaveClass("border-rule-strong");
  });

  it("is an accent-wash band, a polite live region and not a status", async () => {
    const { container } = await renderWithProviders(
      <UnlockBand badges={[badge("learned-the-attacks")]} phases={phases} />,
    );

    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
    expect(container.querySelector(".bg-accent-wash")).not.toBeNull();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes the last 7% of the ring", async () => {
    const { container } = await renderWithProviders(
      <UnlockBand badges={[badge("learned-the-attacks")]} phases={phases} />,
    );

    expect(container.querySelector('[data-slot="closing-arc"]')).toHaveClass("ring-close");
  });

  it("does not run the ring animation anywhere else", async () => {
    const { container } = await renderWithProviders(<BadgeRing earned glyph="flag" size={64} />);

    expect(container.querySelector('[data-slot="closing-arc"]')).toBeNull();
  });

  it("says the last phase has no next phase", async () => {
    await renderWithProviders(<UnlockBand badges={[badge("kept-going")]} phases={phases} />);

    expect(screen.getByText("All 3 Steps of phase 4 are done.")).toBeInTheDocument();
  });

  it("names the Step for a Step Badge, with its glyph", async () => {
    await renderWithProviders(<UnlockBand badges={[badge("bscp-passed")]} phases={phases} />);

    expect(screen.getByText("“Pass the BSCP exam” is done.")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Earned" }).querySelector('[data-slot="glyph"]'),
    ).not.toBeNull();
  });

  it("says the first Step is done for the First Step Badge", async () => {
    await renderWithProviders(<UnlockBand badges={[badge("first-step")]} phases={phases} />);

    expect(screen.getByText("Your first Step is done.")).toBeInTheDocument();
  });

  it("stacks several Badges in the order given with one See Badges button", async () => {
    await renderWithProviders(
      <UnlockBand badges={[badge("proved-it"), badge("bscp-passed")]} phases={phases} />,
    );

    const titles = screen.getAllByRole("heading", { level: 2 }).map((el) => el.textContent);
    expect(titles).toEqual(["Badge earned: Proved it", "Badge earned: BSCP passed"]);
    expect(screen.getAllByRole("img", { name: "Earned" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "See Badges" })).toHaveLength(1);
    expect(screen.queryByText(/more/)).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Badges earned" })).getAllByRole("heading"),
    ).toHaveLength(2);
  });

  it("renders nothing visible without Badges but keeps the live region", async () => {
    const { container } = await renderWithProviders(<UnlockBand badges={[]} phases={phases} />);

    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "See Badges" })).not.toBeInTheDocument();
  });
});
