import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { APPEARANCE_STORAGE_KEY, resetAppearanceMemoryState } from "@/shared/lib/appearance";
import { mockAuthConfig, mockAuthSession, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

describe("Public Landing Page (/)", () => {
  afterEach(() => {
    window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    delete document.documentElement.dataset.theme;
    resetAppearanceMemoryState();
  });

  it("renders semantic landmarks, hairline header with Appearance toggle, Hero, 3-stage loop, starter topics, and minimal footer without GitHub links", async () => {
    mockAuthSession(null);
    mockAuthConfig(false);

    const { user } = await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    const skipLink = screen.getByRole("link", { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute("href", "#main-content");

    const banner = screen.getByRole("banner");
    const main = screen.getByRole("main");
    const footer = screen.getByRole("contentinfo");
    expect(main).toHaveAttribute("id", "main-content");

    // Header Wordmark, Appearance toggle, Sign in, Create account
    const headerWordmark = within(banner).getByRole("link", { name: "Kora" });
    expect(headerWordmark).toHaveAttribute("href", "/");
    expect(within(banner).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(within(banner).getByRole("link", { name: "Create account" })).toHaveAttribute(
      "href",
      "/signup",
    );

    const systemRadio = within(banner).getByRole("radio", { name: "System" });
    const lightRadio = within(banner).getByRole("radio", { name: "Light" });
    const darkRadio = within(banner).getByRole("radio", { name: "Dark" });
    expect(systemRadio).toBeChecked();

    await user.click(darkRadio);
    expect(darkRadio).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("dark");

    await user.click(lightRadio);
    expect(lightRadio).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");

    await user.click(systemRadio);
    expect(systemRadio).toBeChecked();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBeNull();

    // Hero headline + CTAs + no invite-only microcopy when inviteCodeRequired is false
    expect(
      within(main).getByRole("heading", { level: 1, name: /structured learning path/i }),
    ).toBeInTheDocument();
    expect(within(main).queryByText(/invite code/i)).toBeNull();

    // 3-stage loop using canonical glossary vocabulary
    expect(
      within(main).getByRole("heading", { level: 2, name: /how kora works/i }),
    ).toBeInTheDocument();
    expect(within(main).getByText("01")).toBeInTheDocument();
    expect(
      within(main).getByRole("heading", { level: 3, name: "Intake & Draft Path" }),
    ).toBeInTheDocument();
    expect(within(main).getByText("02")).toBeInTheDocument();
    expect(
      within(main).getByRole("heading", { level: 3, name: "Study Guides, Tutor & Quizzes" }),
    ).toBeInTheDocument();
    expect(within(main).getByText("03")).toBeInTheDocument();
    expect(
      within(main).getByRole("heading", { level: 3, name: "A ledger, not a game board" }),
    ).toBeInTheDocument();

    // Footer includes Wordmark and auth links, omits private GitHub link
    expect(within(footer).getByRole("link", { name: "Kora" })).toHaveAttribute("href", "/");
    expect(within(footer).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(within(footer).getByRole("link", { name: "Create account" })).toHaveAttribute(
      "href",
      "/signup",
    );
    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("href") ?? "").not.toMatch(/github\.com/i);
    }
  });

  it("displays understated invite-only microcopy only when inviteCodeRequired is true", async () => {
    mockAuthSession(null);
    mockAuthConfig(true);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    expect(await screen.findByText(/invite code/i)).toBeInTheDocument();
  });

  it("hands off starter topic chips through /signup into /new with topic prefilled", async () => {
    mockAuthSession(null);
    mockAuthConfig(false);

    const postHandler = async () => {
      mockAuthSession({
        id: "u-starter-1",
        name: "Starter Learner",
        email: "starter@example.com",
      });
      return HttpResponse.json({
        user: {
          id: "u-starter-1",
          name: "Starter Learner",
          email: "starter@example.com",
          emailVerified: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        token: "token-starter-1",
      });
    };

    server.use(
      http.post("http://localhost:3000/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:3001/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:9999/api/auth/sign-up/email", postHandler),
      http.post("/api/auth/sign-up/email", postHandler),
    );

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    const sqlChip = screen.getByRole("link", { name: "SQL & Database Internals" });
    expect(sqlChip.getAttribute("href")).toContain("/signup");

    await user.click(sqlChip);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/signup");
    });

    await user.type(screen.getByLabelText(/^name$/i), "Starter Learner");
    await user.type(screen.getByLabelText(/^email$/i), "starter@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /^create account$/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
    });
    expect(router.state.location.search).toEqual({ topic: "SQL & Database Internals" });
    expect(await screen.findByLabelText(/what do you want to learn/i)).toHaveValue(
      "SQL & Database Internals",
    );
  });
});
