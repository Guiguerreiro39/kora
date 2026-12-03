import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };

describe("app shell multi-Path navigation and switcher", () => {
  it("lists active Paths with compact progress counts, displays global XP and Streak, and switches cleanly between Paths across Today, Path, and Badges tabs", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
    });

    // Landing on / redirects to the first active Path's Today view
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec");
    });

    // Desktop sidebar Path switcher shows both active Paths with compact counts
    const pathsNav = screen.getByRole("navigation", { name: "Paths" });
    const appSecLink = within(pathsNav).getByRole("link", { name: /Application Security/i });
    const rustLink = within(pathsNav).getByRole("link", { name: /Rust Systems/i });
    expect(appSecLink).toHaveTextContent("2/7");
    expect(appSecLink).toHaveAttribute("aria-current", "page");
    expect(rustLink).toHaveTextContent("1/2");
    expect(within(pathsNav).getByRole("link", { name: /New Path/i })).toHaveAttribute(
      "href",
      "/new",
    );

    // Sidebar displays global XP (100 + 50 = 150 XP) and global Streak (4 weeks)
    const globalTotals = screen.getByLabelText("Global totals");
    expect(within(globalTotals).getByText("150 XP")).toBeInTheDocument();
    expect(within(globalTotals).getByText("4")).toBeInTheDocument();

    // Active Path shows Path-scoped tabs (Today, Path, Badges)
    const tabsNav = screen.getByRole("navigation", { name: "Path views" });
    expect(within(tabsNav).getByRole("link", { name: /Today/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await waitFor(() => {
      expect(within(tabsNav).getByRole("link", { name: /Path/i })).toHaveTextContent("2/7");
      expect(within(tabsNav).getByRole("link", { name: /Badges/i })).toHaveTextContent("1/4");
    });

    // Switch to Rust Systems via sidebar switcher
    await user.click(rustLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Ownership & Borrowing" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Build an Async TCP Echo Server")).toBeInTheDocument();
    expect(within(tabsNav).getByRole("link", { name: /Path/i })).toHaveTextContent("1/2");

    // Navigate to Path outline tab on Rust Systems
    await user.click(within(tabsNav).getByRole("link", { name: /Path/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/plan");
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Rust Systems" }),
    ).toBeInTheDocument();

    // Navigate to Badges tab on Rust Systems
    await user.click(within(tabsNav).getByRole("link", { name: /Badges/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/badges");
    });
    expect(await screen.findByText("1 of 3 earned in Rust Systems.")).toBeInTheDocument();
  });

  it("renders a clean empty state prompting newly registered Learners with zero Paths to create their first Path", async () => {
    installFakeProgressServer([]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Start your first Path" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");

    const pathsNav = screen.getByRole("navigation", { name: "Paths" });
    expect(within(pathsNav).getByText("No active Paths")).toBeInTheDocument();

    const globalTotals = screen.getByLabelText("Global totals");
    expect(within(globalTotals).getByText("0 XP")).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "+ New Path" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
    });
    expect(await screen.findByRole("heading", { level: 1, name: "New Path" })).toBeInTheDocument();
  });
});
