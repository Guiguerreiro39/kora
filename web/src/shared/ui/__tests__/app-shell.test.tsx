import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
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

  it("provides a visible-on-focus skip-to-main-content link that moves focus to the main landmark", async () => {
    installFakeProgressServer([progressFixture]);

    const { user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    const skipLink = screen.getByRole("link", { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(skipLink).toHaveClass("sr-only", "focus:not-sr-only");
    expect(document.getElementById("main-content")).not.toBeNull();

    await user.click(skipLink);
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("opens a 44px-triggered dismissible slide-down mobile Path switcher sheet with overscroll containment", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Switch Path" });
    expect(trigger).toHaveClass("min-h-[var(--hit)]");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    // Opens dismissible slide-down sheet with overscroll-contain
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const sheet = await screen.findByRole("dialog", { name: /switch path/i });
    expect(sheet).toHaveClass("overscroll-contain");
    expect(within(sheet).getByRole("link", { name: /application security/i })).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: /rust systems/i })).toBeInTheDocument();

    // Esc dismisses the sheet
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /switch path/i })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    // Reopen and dismiss by clicking the backdrop overlay
    await user.click(trigger);
    await screen.findByRole("dialog", { name: /switch path/i });
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    expect(overlay).not.toBeNull();
    await user.click(overlay as Element);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /switch path/i })).not.toBeInTheDocument();
    });

    // Reopen and switch Path via sheet
    await user.click(trigger);
    const reopenedSheet = await screen.findByRole("dialog", { name: /switch path/i });
    await user.click(within(reopenedSheet).getByRole("link", { name: /rust systems/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
      expect(screen.queryByRole("dialog", { name: /switch path/i })).not.toBeInTheDocument();
    });
  });

  it("keeps sidebar and mobile 'New Path' links active when /new has ?topic= or ?intakeId= search params", async () => {
    installFakeProgressServer([]);
    server.use(
      http.get("*/api/v1/intakes/intake-123", () =>
        HttpResponse.json({
          id: "intake-123",
          topic: "Kubernetes security",
          status: "in_progress",
          messages: [],
          draftPath: null,
          generationStatus: "idle",
          generationAttempts: 0,
          generationError: null,
          generationStartedAt: null,
          startedPathId: null,
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-01T10:00:00.000Z",
        }),
      ),
    );

    const { router } = await renderAppRoutes({
      initialEntries: ["/new?topic=Kubernetes%20security"],
      user: learner,
    });

    await screen.findByRole("heading", { name: "New Path" });

    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    const sidebarNewPath = within(sidebarNav).getByRole("link", { name: /^New Path$/i });
    const mobileNav = screen.getByRole("navigation", { name: "Primary" });
    const mobileNewPath = within(mobileNav).getByRole("link", { name: /^New Path$/i });

    expect(sidebarNewPath).toHaveAttribute("aria-current", "page");
    expect(mobileNewPath).toHaveAttribute("aria-current", "page");

    await act(async () => {
      await router.navigate({ to: "/new", search: { intakeId: "intake-123" } });
    });
    await screen.findByRole("heading", { name: "Intake: Kubernetes security" });

    expect(sidebarNewPath).toHaveAttribute("aria-current", "page");
    expect(mobileNewPath).toHaveAttribute("aria-current", "page");
  });

  it("bounds app-shell to min-h-dvh and keeps the desktop sidebar sticky to full viewport height", async () => {
    installFakeProgressServer([progressFixture]);

    const { container } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    await screen.findByRole("heading", { name: "Learn the attacks" });

    const shell = container.querySelector('[data-slot="app-shell"]');
    const sidebar = container.querySelector("aside");
    expect(shell).toHaveClass("min-h-dvh");
    expect(sidebar).toHaveClass("sticky", "top-0", "md:h-dvh", "md:self-start");
  });
});
