import { QueryClient } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  progressFixture,
  rustPathFixture,
  zeroStreakFixture,
} from "@/test/fixtures/progress.fixture";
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

  it("clears the entire QueryClient cache on sign-out and sign-in so Learner B never sees Learner A's cached Paths or profile", async () => {
    const learnerB = {
      id: "u-settings-2",
      name: "Bob Fresh",
      email: "bob@example.com",
      timezone: "America/New_York",
    };
    let activeLearner: "A" | "B" = "A";
    installFakeProgressServer([progressFixture]);

    const pathsHandler = ({ request }: { request: Request }) => {
      const url = new URL(request.url);
      if (url.searchParams.get("status") === "archived" || activeLearner === "B") {
        return HttpResponse.json({
          paths: [],
          totals: { xp: 0, activePathCount: 0, archivedPathCount: 0 },
          streak: zeroStreakFixture,
        });
      }
      return HttpResponse.json({
        paths: [
          {
            id: progressFixture.path.id,
            title: progressFixture.path.title,
            description: progressFixture.path.description,
            status: "active",
            intakeId: null,
            done: 2,
            total: 4,
            xp: 100,
            xpTotal: 250,
            chapterCount: 2,
            createdAt: progressFixture.path.createdAt,
            updatedAt: progressFixture.path.updatedAt,
          },
        ],
        totals: { xp: 100, activePathCount: 1, archivedPathCount: 0 },
        streak: progressFixture.streak,
      });
    };

    const meHandler = () => {
      const who = activeLearner === "A" ? learner : learnerB;
      return HttpResponse.json({
        id: who.id,
        name: who.name,
        email: who.email,
        emailVerified: true,
        image: null,
        timezone: who.timezone,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      });
    };

    server.use(
      http.get("*/api/v1/paths", pathsHandler),
      http.get("*/api/v1/me", meHandler),
      http.post("*/api/auth/sign-out", () => {
        mockAuthSession(null);
        return HttpResponse.json({ success: true });
      }),
      http.post("*/api/auth/sign-in/email", () => {
        activeLearner = "B";
        mockAuthSession(learnerB);
        return HttpResponse.json({
          user: {
            ...learnerB,
            emailVerified: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          token: "token-b",
        });
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 1000 * 60, retry: false } },
    });

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
      queryClient,
    });

    expect(await screen.findByText("Alice Learner")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Application Security/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });

    expect(queryClient.getQueryData(["/api/v1/me"])).toBeUndefined();

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: learnerB.email } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "Password123!" } });
    const form = screen.getByRole("button", { name: "Sign in" }).closest("form");
    if (form) {
      fireEvent.submit(form);
    }

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(screen.queryByRole("link", { name: /Application Security/i })).not.toBeInTheDocument();
  });

  it("switches Appearance between System, Light, and Dark in Settings and persists across reloads", async () => {
    const { user, unmount } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Appearance" })).toBeInTheDocument();

    const systemRadio = screen.getByRole("radio", { name: /^system/i });
    const darkRadio = screen.getByRole("radio", { name: /^dark$/i });

    expect(systemRadio).toBeChecked();
    expect(screen.getByRole("radio", { name: /^light$/i })).not.toBeChecked();

    await user.click(darkRadio);
    expect(darkRadio).toBeChecked();
    expect(localStorage.getItem("kora:appearance")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      "#0a0a0a",
    );

    // Simulate reload by unmounting and remounting the full route tree
    unmount();
    const remounted = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });

    expect(await screen.findByRole("radio", { name: /^dark$/i })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe("dark");

    await remounted.user.click(screen.getByRole("radio", { name: /^light$/i }));
    expect(localStorage.getItem("kora:appearance")).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      "#ffffff",
    );

    await remounted.user.click(screen.getByRole("radio", { name: /^system/i }));
    expect(localStorage.getItem("kora:appearance")).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light dark",
    );
  });
});
