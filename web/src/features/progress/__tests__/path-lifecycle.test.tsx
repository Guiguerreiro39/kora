import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { renderAppRoutes } from "@/test/render";

const learner = {
  id: "u-lifecycle-1",
  name: "Alice Learner",
  email: "alice@example.com",
  timezone: "Europe/Lisbon",
};

describe("Path lifecycle actions on active Path views", () => {
  it("archives an active Path with clear copy, preserves global XP, and navigates to the next active Path", async () => {
    const fake = installFakeProgressServer([progressFixture, rustPathFixture]);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    // Wait for Path header & totals
    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();
    const totals = await screen.findByLabelText("Global totals");
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();

    // Open Archive confirmation panel
    await user.click(screen.getByRole("button", { name: /^archive$/i }));
    expect(fake.lifecycleCalls).toEqual([]);
    expect(
      screen.getByText(/keeping all of its completions, xp, streak history, and notes/i),
    ).toBeInTheDocument();

    // Confirm archive
    await user.click(screen.getByRole("button", { name: /archive path/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "PATCH", pathId: "path-appsec", body: { status: "archived" } },
      ]);
    });

    // Navigates cleanly to the remaining active Path
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });

    // Archived Path removed from active sidebar, global XP remains 150 XP
    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await waitFor(() => {
      expect(within(sidebarNav).queryByRole("link", { name: /application security/i })).toBeNull();
    });
    expect(within(sidebarNav).getByRole("link", { name: /rust systems/i })).toBeInTheDocument();
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();
  });

  it("navigates to / and offers a link to Settings when archiving the last active Path", async () => {
    const fake = installFakeProgressServer([progressFixture]);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^archive$/i }));
    await user.click(screen.getByRole("button", { name: /archive path/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "PATCH", pathId: "path-appsec", body: { status: "archived" } },
      ]);
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(
      await screen.findByRole("heading", { name: /start your first path/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view archived paths/i })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("requires confirmation before permanently deleting an active Path, removes XP, and navigates to next active Path", async () => {
    const fake = installFakeProgressServer([progressFixture, rustPathFixture]);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();
    const totals = await screen.findByLabelText("Global totals");
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();

    // Open Delete confirmation panel
    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    expect(fake.lifecycleCalls).toEqual([]);
    expect(screen.getByText(/permanently removes.*completions.*earned xp/i)).toBeInTheDocument();

    // Cancel keeps Path active
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.queryByRole("button", { name: /delete permanently/i })).toBeNull();
    expect(router.state.location.pathname).toBe("/paths/path-appsec");

    // Reopen and confirm delete
    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    await user.click(screen.getByRole("button", { name: /delete permanently/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "DELETE", pathId: "path-appsec", body: null },
      ]);
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });

    // Global XP recalculated down to 50 XP (Rust only)
    await waitFor(() => {
      expect(within(totals).getByText("50 XP")).toBeInTheDocument();
    });
  });

  it("navigates to / and recalculates global XP and Streak to zero when deleting the last Path", async () => {
    installFakeProgressServer([progressFixture]);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();
    const totals = await screen.findByLabelText("Global totals");
    expect(within(totals).getByText("100 XP")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    await user.click(screen.getByRole("button", { name: /delete permanently/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(
      await screen.findByRole("heading", { name: /start your first path/i }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(within(totals).getByText("0 XP")).toBeInTheDocument();
    });
    expect(totals).toHaveTextContent(/0\s*weeks/i);
  });

  it("shows an error alert and stays on the Path if deleting fails", async () => {
    const fake = installFakeProgressServer([progressFixture]);
    fake.failNextLifecycle("DELETE", "path-appsec");

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    await user.click(screen.getByRole("button", { name: /delete permanently/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not delete path/i);
    expect(router.state.location.pathname).toBe("/paths/path-appsec");
  });
});
