import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, mockAuthSession, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = {
  id: "u-settings-1",
  name: "Alice Learner",
  email: "alice@example.com",
  timezone: "Europe/Lisbon",
};

describe("Settings route & Learner preferences", () => {
  it("navigates to /settings, displays Learner email & timezone, and saves timezone updates", async () => {
    let currentTimezone = learner.timezone;
    let patchReceived: unknown = null;

    const getMeHandler = () =>
      HttpResponse.json({
        id: learner.id,
        name: learner.name,
        email: learner.email,
        emailVerified: true,
        image: null,
        timezone: currentTimezone,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

    const patchMeHandler = async ({ request }: { request: Request }) => {
      const body = (await request.json()) as { timezone?: string };
      patchReceived = body;
      if (body.timezone) {
        currentTimezone = body.timezone;
      }
      mockAuthSession({ ...learner, timezone: currentTimezone });
      return HttpResponse.json({
        id: learner.id,
        name: learner.name,
        email: learner.email,
        emailVerified: true,
        image: null,
        timezone: currentTimezone,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    };

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
    });

    server.use(
      http.get("http://localhost:3000/api/v1/me", getMeHandler),
      http.get("http://localhost:3001/api/v1/me", getMeHandler),
      http.get("http://localhost:9999/api/v1/me", getMeHandler),
      http.get("/api/v1/me", getMeHandler),
      http.patch("http://localhost:3000/api/v1/me", patchMeHandler),
      http.patch("http://localhost:3001/api/v1/me", patchMeHandler),
      http.patch("http://localhost:9999/api/v1/me", patchMeHandler),
      http.patch("/api/v1/me", patchMeHandler),
    );

    const [settingsLink] = await screen.findAllByRole("link", { name: /settings/i });
    await user.click(settingsLink);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/settings");
    });

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(await screen.findByText("alice@example.com")).toBeInTheDocument();

    const tzSelect = (await screen.findByLabelText(/timezone/i)) as HTMLSelectElement;
    expect(tzSelect.value).toBe("Europe/Lisbon");

    await user.selectOptions(tzSelect, "Asia/Tokyo");
    await user.click(screen.getByRole("button", { name: /save timezone/i }));

    await waitFor(() => {
      expect(patchReceived).toEqual({ timezone: "Asia/Tokyo" });
    });

    expect(await screen.findByText(/timezone saved/i)).toBeInTheDocument();
    expect(tzSelect.value).toBe("Asia/Tokyo");
  });

  it("shows an error alert when saving timezone fails", async () => {
    const { user } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    const failPatch = () =>
      honoErrorResponse(422, "VALIDATION_ERROR", "Must be a valid IANA timezone");

    server.use(
      http.patch("http://localhost:3000/api/v1/me", failPatch),
      http.patch("http://localhost:3001/api/v1/me", failPatch),
      http.patch("http://localhost:9999/api/v1/me", failPatch),
      http.patch("/api/v1/me", failPatch),
    );

    expect(await screen.findByText("alice@example.com")).toBeInTheDocument();
    const tzSelect = (await screen.findByLabelText(/timezone/i)) as HTMLSelectElement;
    await user.selectOptions(tzSelect, "America/New_York");
    await user.click(screen.getByRole("button", { name: /save timezone/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/valid iana timezone/i);
  });

  it("signs out the Learner and redirects to /login", async () => {
    let signOutCalled = false;
    const { router, user } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    const signOutHandler = () => {
      signOutCalled = true;
      mockAuthSession(null);
      return HttpResponse.json({ success: true });
    };

    server.use(
      http.post("http://localhost:3000/api/auth/sign-out", signOutHandler),
      http.post("http://localhost:3001/api/auth/sign-out", signOutHandler),
      http.post("http://localhost:9999/api/auth/sign-out", signOutHandler),
      http.post("/api/auth/sign-out", signOutHandler),
    );

    const signOutButton = await screen.findByRole("button", { name: /sign out/i });
    await user.click(signOutButton);

    await waitFor(() => {
      expect(signOutCalled).toBe(true);
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
  });

  it("shows empty Archived Paths message when no Paths are archived", async () => {
    installFakeProgressServer([progressFixture]);

    await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Archived Paths" })).toBeInTheDocument();
    expect(await screen.findByText(/no archived paths/i)).toBeInTheDocument();
  });

  it("lists archived Paths in Settings and unarchives one in a single click while preserving global XP", async () => {
    const archivedRust = {
      ...rustPathFixture,
      path: { ...rustPathFixture.path, status: "archived" as const },
    };
    const fake = installFakeProgressServer([progressFixture, archivedRust]);

    const { user } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    const section = (await screen.findByRole("heading", { name: "Archived Paths" })).closest(
      "section",
    );
    if (!section) {
      throw new Error("Expected Archived Paths section");
    }

    expect(await within(section).findByText("Rust Systems")).toBeInTheDocument();
    expect(within(section).getByText("1/2")).toBeInTheDocument();
    expect(within(section).getByText("50 XP")).toBeInTheDocument();

    // Global totals in sidebar include archived Path XP (100 + 50 = 150 XP)
    const totals = await screen.findByLabelText("Global totals");
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();

    // Rust Systems is not yet in the active sidebar nav
    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    expect(within(sidebarNav).queryByRole("link", { name: /rust systems/i })).toBeNull();

    // One-click Unarchive
    await user.click(within(section).getByRole("button", { name: /unarchive/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "PATCH", pathId: "path-rust", body: { status: "active" } },
      ]);
    });

    await waitFor(() => {
      expect(within(section).queryByText("Rust Systems")).toBeNull();
    });

    // Restored to active sidebar nav with global XP still 150 XP
    expect(
      await within(sidebarNav).findByRole("link", { name: /rust systems/i }),
    ).toBeInTheDocument();
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();
  });

  it("requires confirmation before permanently deleting an archived Path and updates global XP", async () => {
    const archivedRust = {
      ...rustPathFixture,
      path: { ...rustPathFixture.path, status: "archived" as const },
    };
    const fake = installFakeProgressServer([progressFixture, archivedRust]);

    const { user } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    const section = (await screen.findByRole("heading", { name: "Archived Paths" })).closest(
      "section",
    );
    if (!section) {
      throw new Error("Expected Archived Paths section");
    }

    expect(await within(section).findByText("Rust Systems")).toBeInTheDocument();
    const totals = await screen.findByLabelText("Global totals");
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();

    // Click Delete -> opens confirmation warning without deleting yet
    await user.click(within(section).getByRole("button", { name: /^delete$/i }));
    expect(fake.lifecycleCalls).toEqual([]);
    expect(within(section).getByText(/permanently removes.*completions.*xp/i)).toBeInTheDocument();

    // Cancel keeps Path intact
    await user.click(within(section).getByRole("button", { name: /cancel/i }));
    expect(within(section).queryByRole("button", { name: /delete permanently/i })).toBeNull();
    expect(fake.lifecycleCalls).toEqual([]);

    // Delete again and confirm
    await user.click(within(section).getByRole("button", { name: /^delete$/i }));
    await user.click(within(section).getByRole("button", { name: /delete permanently/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([{ method: "DELETE", pathId: "path-rust", body: null }]);
    });

    await waitFor(() => {
      expect(within(section).queryByText("Rust Systems")).toBeNull();
    });

    // Global XP drops from 150 XP to 100 XP
    await waitFor(() => {
      expect(within(totals).getByText("100 XP")).toBeInTheDocument();
    });
  });
});
