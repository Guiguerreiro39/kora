import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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

  it("keeps Path tab and mobile bottom nav active when URL search params (?open=) are present on /plan", async () => {
    installFakeProgressServer([pathWithIntake]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec/plan"],
      user: learner,
    });

    const nav = await screen.findByRole("navigation", { name: "Path views" });
    const pathLink = within(nav).getByRole("link", { name: /^Path/i });
    const mobileNav = screen.getByRole("navigation", { name: "Primary" });
    const mobilePathLink = within(mobileNav).getByRole("link", { name: /^Path$/i });

    expect(pathLink).toHaveAttribute("aria-current", "page");
    expect(pathLink.querySelector('[data-slot="path-tab-indicator"]')).not.toBeNull();
    expect(mobilePathLink).toHaveAttribute("aria-current", "page");

    const showBtn = await screen.findByRole("button", { name: /^Show \d+ Steps?$/i });
    await user.click(showBtn);

    await waitFor(() => {
      expect(router.state.location.searchStr).toContain("open=");
    });

    expect(pathLink).toHaveAttribute("aria-current", "page");
    expect(pathLink.querySelector('[data-slot="path-tab-indicator"]')).not.toBeNull();
    expect(mobilePathLink).toHaveAttribute("aria-current", "page");
  });

  it("animates the PathTabs active indicator via strict LazyMotion domMax when switching tabs", async () => {
    installFakeProgressServer([pathWithIntake]);

    const origRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const parentLink = this.closest("a");
      if (parentLink?.textContent?.includes("Today")) return new DOMRect(0, 40, 50, 2);
      if (parentLink?.textContent?.includes("Path")) return new DOMRect(120, 40, 70, 2);
      return origRect.call(this);
    });

    try {
      const { user } = await renderAppRoutes({
        initialEntries: ["/paths/path-appsec"],
        user: learner,
      });

      const nav = await screen.findByRole("navigation", { name: "Path views" });
      const pathLink = within(nav).getByRole("link", { name: /^Path/i });
      await user.click(pathLink);
      await new Promise((resolve) => setTimeout(resolve, 40));

      const indicator = pathLink.querySelector(
        '[data-slot="path-tab-indicator"]',
      ) as HTMLElement | null;
      expect(indicator).not.toBeNull();
      expect(indicator?.style.transform ?? "").not.toBe("");
    } finally {
      vi.restoreAllMocks();
    }
  });
});
