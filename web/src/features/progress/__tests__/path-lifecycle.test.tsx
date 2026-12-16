import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = {
  id: "u-lifecycle-1",
  name: "Alice Learner",
  email: "alice@example.com",
  timezone: "Europe/Lisbon",
};

describe("Path lifecycle actions menu (Archive with Undo HUD and Delete AlertDialog)", () => {
  it("moves Archive and Delete behind a ⋯ menu, archives immediately with 5s Undo HUD, and restores via Undo", async () => {
    const fake = installFakeProgressServer([progressFixture, rustPathFixture]);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();
    const totals = await screen.findByLabelText("Global totals");
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();

    // Permanently exposed Archive / Delete buttons are gone
    expect(screen.queryByRole("button", { name: /^archive$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^delete$/i })).toBeNull();

    // Open ⋯ Path actions menu and click Archive Path
    await user.click(screen.getByRole("button", { name: "Path actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /archive path/i }));

    // Executes immediately without an inline confirmation banner
    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "PATCH", pathId: "path-appsec", body: { status: "archived" } },
      ]);
    });

    // Navigates cleanly to the remaining active Path and preserves 150 XP
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });

    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await waitFor(() => {
      expect(within(sidebarNav).queryByRole("link", { name: /application security/i })).toBeNull();
    });
    expect(within(sidebarNav).getByRole("link", { name: /rust systems/i })).toBeInTheDocument();
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();

    // Undo HUD pill appears and clicking Undo restores the Path via unarchive
    const hud = await screen.findByRole("status");
    expect(hud).toHaveTextContent(/path archived/i);
    await user.click(within(hud).getByRole("button", { name: /undo/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "PATCH", pathId: "path-appsec", body: { status: "archived" } },
        { method: "PATCH", pathId: "path-appsec", body: { status: "active" } },
      ]);
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec");
    });
    await waitFor(() => {
      expect(
        within(sidebarNav).getByRole("link", { name: /application security/i }),
      ).toBeInTheDocument();
    });
  });

  it("navigates to / when archiving the last active Path and still supports Undo from the HUD", async () => {
    const fake = installFakeProgressServer([progressFixture]);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Path actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /archive path/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "PATCH", pathId: "path-appsec", body: { status: "archived" } },
      ]);
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome back, Alice" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view archived paths/i })).toHaveAttribute(
      "href",
      "/settings",
    );

    // Undo still works even though PathLifecycleActions unmounted on navigation to /
    const hud = await screen.findByRole("status");
    expect(hud).toHaveTextContent(/path archived/i);
    await user.click(within(hud).getByRole("button", { name: /undo/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "PATCH", pathId: "path-appsec", body: { status: "archived" } },
        { method: "PATCH", pathId: "path-appsec", body: { status: "active" } },
      ]);
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec");
    });
  });

  it("confirms permanent deletion inside a Radix AlertDialog, removes XP, and navigates to the next active Path", async () => {
    const fake = installFakeProgressServer([progressFixture, rustPathFixture]);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();
    const totals = await screen.findByLabelText("Global totals");
    expect(within(totals).getByText("150 XP")).toBeInTheDocument();

    // Open Delete AlertDialog from ⋯ menu
    await user.click(screen.getByRole("button", { name: "Path actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /delete path/i }));
    expect(fake.lifecycleCalls).toEqual([]);

    const alertDialog = await screen.findByRole("alertdialog");
    expect(alertDialog).toHaveTextContent(/permanently removes.*completions.*earned xp/i);

    // Cancel keeps Path active
    await user.click(within(alertDialog).getByRole("button", { name: /cancel/i }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(router.state.location.pathname).toBe("/paths/path-appsec");

    // Reopen and confirm delete
    await user.click(screen.getByRole("button", { name: "Path actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /delete path/i }));
    const confirmDialog = await screen.findByRole("alertdialog");
    await user.click(within(confirmDialog).getByRole("button", { name: /delete permanently/i }));

    await waitFor(() => {
      expect(fake.lifecycleCalls).toEqual([
        { method: "DELETE", pathId: "path-appsec", body: null },
      ]);
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });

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

    await user.click(screen.getByRole("button", { name: "Path actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /delete path/i }));
    const confirmDialog = await screen.findByRole("alertdialog");
    await user.click(within(confirmDialog).getByRole("button", { name: /delete permanently/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome, Alice" }),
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

    await user.click(screen.getByRole("button", { name: "Path actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /delete path/i }));
    const confirmDialog = await screen.findByRole("alertdialog");
    await user.click(within(confirmDialog).getByRole("button", { name: /delete permanently/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not delete path/i);
    expect(router.state.location.pathname).toBe("/paths/path-appsec");
  });

  it("does not refetch the deleted Path with a 404 after DELETE and clears its cache after navigating away", async () => {
    installFakeProgressServer([progressFixture]);

    const postDeletePathRequests: Array<{ method: string; url: string }> = [];
    const postDeletePathResponses: Array<{ method: string; url: string; status: number }> = [];
    let sawDelete = false;
    const onRequestStart = ({ request }: { request: Request }) => {
      const { pathname } = new URL(request.url, "http://localhost:9999");
      if (request.method === "DELETE" && pathname === "/api/v1/paths/path-appsec") {
        sawDelete = true;
        return;
      }
      if (sawDelete && pathname.startsWith("/api/v1/paths/path-appsec")) {
        postDeletePathRequests.push({ method: request.method, url: pathname });
      }
    };
    const onMockedResponse = ({ request, response }: { request: Request; response: Response }) => {
      const { pathname } = new URL(request.url, "http://localhost:9999");
      if (request.method === "DELETE" && pathname === "/api/v1/paths/path-appsec") {
        return;
      }
      if (sawDelete && pathname.startsWith("/api/v1/paths/path-appsec")) {
        postDeletePathResponses.push({
          method: request.method,
          url: pathname,
          status: response.status,
        });
      }
    };
    server.events.on("request:start", onRequestStart);
    server.events.on("response:mocked", onMockedResponse);

    try {
      const { queryClient, router, user } = await renderAppRoutes({
        initialEntries: ["/paths/path-appsec"],
        user: learner,
      });

      expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Path actions" }));
      await user.click(await screen.findByRole("menuitem", { name: /delete path/i }));
      const confirmDialog = await screen.findByRole("alertdialog");
      await user.click(within(confirmDialog).getByRole("button", { name: /delete permanently/i }));

      await waitFor(() => {
        expect(router.state.location.pathname).toBe("/");
      });
      expect(
        await screen.findByRole("heading", { level: 1, name: "Welcome, Alice" }),
      ).toBeInTheDocument();

      expect(postDeletePathRequests).toEqual([]);
      expect(postDeletePathResponses).toEqual([]);
      expect(
        queryClient.getQueryCache().findAll({
          predicate: (query) =>
            typeof query.queryKey[0] === "string" &&
            (query.queryKey[0] === "/api/v1/paths/path-appsec" ||
              query.queryKey[0].startsWith("/api/v1/paths/path-appsec/")),
        }),
      ).toHaveLength(0);
    } finally {
      server.events.removeListener("request:start", onRequestStart);
      server.events.removeListener("response:mocked", onMockedResponse);
    }
  });
});
