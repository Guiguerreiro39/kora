import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture } from "@/test/fixtures/progress.fixture";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-tabs-1", name: "Learner", email: "learner@example.com" };

const pathWithIntake = {
  ...progressFixture,
  path: {
    ...progressFixture.path,
    intakeId: "intake-tabs-1",
  },
};

describe("PathTabs horizontal scroll, edge fades, and sliding active indicator", () => {
  it("renders horizontally scrollable single-line tabs with edge fade class and moves the active indicator across views", async () => {
    installFakeProgressServer([pathWithIntake]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Path views" });
    expect(nav).toHaveClass("overflow-x-auto", "scroll-fade-x");

    const todayLink = within(nav).getByRole("link", { name: /^Today$/i });
    const pathLink = within(nav).getByRole("link", { name: /^Path/i });
    const badgesLink = within(nav).getByRole("link", { name: /^Badges/i });
    const notesLink = within(nav).getByRole("link", { name: /^Notes$/i });
    const intakeLink = within(nav).getByRole("link", { name: /^Original Intake$/i });

    for (const tab of [todayLink, pathLink, badgesLink, notesLink, intakeLink]) {
      expect(tab).toHaveClass("shrink-0", "whitespace-nowrap");
    }

    // Active indicator starts under Today
    expect(todayLink.querySelector('[data-slot="path-tab-indicator"]')).not.toBeNull();
    expect(pathLink.querySelector('[data-slot="path-tab-indicator"]')).toBeNull();

    // Switching to Path moves the active indicator to Path
    await user.click(pathLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec/plan");
    });
    expect(pathLink.querySelector('[data-slot="path-tab-indicator"]')).not.toBeNull();
    expect(todayLink.querySelector('[data-slot="path-tab-indicator"]')).toBeNull();

    // Switching to Notes moves the active indicator to Notes
    await user.click(notesLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec/notes");
    });
    expect(notesLink.querySelector('[data-slot="path-tab-indicator"]')).not.toBeNull();
    expect(pathLink.querySelector('[data-slot="path-tab-indicator"]')).toBeNull();
  });
});
