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

const chapters = progressFixture.chapters;
const pathId = progressFixture.path.id;

describe("unlock band", () => {
  it("shows the earned Badge with a 64px ring, its title, why and a Path-scoped link to Badges", async () => {
    await renderWithProviders(
      <UnlockBand
        badges={[badge("chapter-ch-learn-attacks")]}
        chapters={chapters}
        pathId={pathId}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Badge earned: Learn the attacks" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("All 5 Steps of Learn the attacks are done. Prove it is next."),
    ).toBeInTheDocument();
    const ring = screen.getByRole("img", { name: "Earned" });
    expect(ring).toHaveAttribute("width", "64");
    expect(ring).toHaveTextContent("1");
    const link = screen.getByRole("link", { name: "See Badges" });
    expect(link).toHaveAttribute("href", `/paths/${pathId}/badges`);
    expect(link).toHaveClass("border-rule-strong");
  });

  it("is an accent-wash band with crisp border-accent-border hairline framing, a polite live region, and not a status", async () => {
    const { container } = await renderWithProviders(
      <UnlockBand
        badges={[badge("chapter-ch-learn-attacks")]}
        chapters={chapters}
        pathId={pathId}
      />,
    );

    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
    const band = screen.getByRole("region", { name: "Badges earned" });
    expect(band).toHaveClass("bg-accent-wash", "border-accent-border", "border-b", "md:border");
    expect(band).not.toHaveClass("border-rule", "md:border-b-0");
    expect(band.querySelector('[data-slot="registration-mark"]')).toBeNull();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes the last 7% of the ring", async () => {
    const { container } = await renderWithProviders(
      <UnlockBand
        badges={[badge("chapter-ch-learn-attacks")]}
        chapters={chapters}
        pathId={pathId}
      />,
    );

    expect(container.querySelector('[data-slot="closing-arc"]')).toHaveClass("ring-close");
  });

  it("does not run the ring animation anywhere else", async () => {
    const { container } = await renderWithProviders(<BadgeRing earned glyph="flag" size={64} />);

    expect(container.querySelector('[data-slot="closing-arc"]')).toBeNull();
  });

  it("says the last Chapter has no next Chapter", async () => {
    await renderWithProviders(
      <UnlockBand badges={[badge("chapter-ch-prove-it")]} chapters={chapters} pathId={pathId} />,
    );

    expect(screen.getByText("All 2 Steps of Prove it are done.")).toBeInTheDocument();
  });

  it("explains Path Complete when every Step is finished", async () => {
    await renderWithProviders(
      <UnlockBand badges={[badge("path-complete")]} chapters={chapters} pathId={pathId} />,
    );

    expect(screen.getByText("Every Step in this Path is done.")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Earned" }).querySelector('[data-slot="glyph"]'),
    ).not.toBeNull();
  });

  it("says the first Step is done for the First Step Badge", async () => {
    await renderWithProviders(
      <UnlockBand badges={[badge("first-step")]} chapters={chapters} pathId={pathId} />,
    );

    expect(screen.getByText("Your first Step is done.")).toBeInTheDocument();
  });

  it("stacks several Badges in the order given with one See Badges button", async () => {
    await renderWithProviders(
      <UnlockBand
        badges={[badge("chapter-ch-prove-it"), badge("path-complete")]}
        chapters={chapters}
        pathId={pathId}
      />,
    );

    const titles = screen.getAllByRole("heading", { level: 2 }).map((el) => el.textContent);
    expect(titles).toEqual(["Badge earned: Prove it", "Badge earned: Path Complete"]);
    expect(screen.getAllByRole("img", { name: "Earned" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "See Badges" })).toHaveLength(1);
    expect(
      within(screen.getByRole("region", { name: "Badges earned" })).getAllByRole("heading"),
    ).toHaveLength(2);
  });

  it("renders nothing visible without Badges but keeps the live region", async () => {
    const { container } = await renderWithProviders(
      <UnlockBand badges={[]} chapters={chapters} pathId={pathId} />,
    );

    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "See Badges" })).not.toBeInTheDocument();
  });
});
