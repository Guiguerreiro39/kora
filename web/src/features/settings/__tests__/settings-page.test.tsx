import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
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
});
