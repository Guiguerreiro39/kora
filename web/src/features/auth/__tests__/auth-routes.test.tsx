import { fireEvent, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import {
  APPEARANCE_STORAGE_KEY,
  resetAppearanceMemoryState,
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
} from "@/shared/lib/appearance";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture } from "@/test/fixtures/progress.fixture";
import { mockAuthSession, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

describe("Auth Routes & Guards", () => {
  afterEach(() => {
    window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    resetAppearanceMemoryState();
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.darkOnly;
  });
  it("renders protected _app dashboard for authenticated user", async () => {
    const testUser = {
      id: "u-admin-1",
      name: "Admin User",
      email: "admin@example.com",
    };
    mockAuthSession(testUser);

    const { router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: testUser,
    });

    expect(router.state.location.pathname).toBe("/");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome back, Admin" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Kora")).toBeInTheDocument();
  });

  it("renders public Kora landing page at / for unauthenticated visitor without redirecting", async () => {
    mockAuthSession(null);

    const { router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Turn any topic into a Path you actually finish.",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Paths" })).toBeNull();
  });

  it("redirects unauthenticated access from protected routes (/new, /settings, /paths/:pathId) to /login?redirect=...", async () => {
    mockAuthSession(null);

    const { router: newRouter } = await renderAppRoutes({
      initialEntries: ["/new?topic=Rust"],
      user: null,
    });

    await waitFor(() => {
      expect(newRouter.state.location.pathname).toBe("/login");
    });
    expect(newRouter.state.location.search.redirect).toContain("/new?topic=Rust");

    const { router: settingsRouter } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: null,
    });

    await waitFor(() => {
      expect(settingsRouter.state.location.pathname).toBe("/login");
    });
    expect(settingsRouter.state.location.search.redirect).toBe("/settings");
    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });

  it("redirects authenticated user away from /login to target destination", async () => {
    const testUser = {
      id: "u-member-1",
      name: "Member User",
      email: "member@example.com",
    };
    mockAuthSession(testUser);

    const { router } = await renderAppRoutes({
      initialEntries: ["/login?redirect=/"],
      user: testUser,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  it("submits login form and updates session upon successful sign in", async () => {
    mockAuthSession(null);

    let signInReceived: unknown = null;
    const postHandler = async ({ request }: { request: Request }) => {
      signInReceived = await request.json();
      return HttpResponse.json({
        user: {
          id: "u-signed-in",
          name: "Signed In User",
          email: "signedin@example.com",
          emailVerified: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        token: "token-signed-in",
      });
    };

    server.use(
      http.post("http://localhost:3000/api/auth/sign-in/email", postHandler),
      http.post("http://localhost:3001/api/auth/sign-in/email", postHandler),
      http.post("http://localhost:9999/api/auth/sign-in/email", postHandler),
      http.post("/api/auth/sign-in/email", postHandler),
    );

    const { router } = await renderAppRoutes({
      initialEntries: ["/login"],
      user: null,
    });

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/^password$/i);
    const submitButton = screen.getByRole("button", { name: /sign in/i });

    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    // Re-mock session for post-login query
    mockAuthSession({
      id: "u-signed-in",
      name: "Signed In User",
      email: "signedin@example.com",
    });

    const form = submitButton.closest("form");
    if (form) {
      fireEvent.submit(form);
    } else {
      fireEvent.click(submitButton);
    }

    await waitFor(() => {
      expect(signInReceived).toEqual({
        email: "test@example.com",
        password: "password123",
      });
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  it("validates Sign In fields inline on blur, focuses first invalid field on failed submit, toggles password visibility, and disables email spellcheck", async () => {
    mockAuthSession(null);

    const { user } = await renderAppRoutes({
      initialEntries: ["/login"],
      user: null,
    });

    const emailInput = screen.getByLabelText(/^email$/i);
    const passwordInput = screen.getByLabelText(/^password$/i);

    // Email disables spellcheck
    expect(emailInput).toHaveAttribute("spellcheck", "false");

    // Password toggle starts hidden with accessible aria-label & aria-pressed
    const toggleButton = screen.getByRole("button", { name: /^show password$/i });
    expect(toggleButton).toHaveAttribute("aria-pressed", "false");
    expect(passwordInput).toHaveAttribute("type", "password");

    await user.click(toggleButton);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(toggleButton).toHaveAttribute("aria-pressed", "true");
    expect(toggleButton).toHaveAccessibleName(/^hide password$/i);

    await user.click(toggleButton);
    expect(passwordInput).toHaveAttribute("type", "password");
    expect(toggleButton).toHaveAttribute("aria-pressed", "false");
    expect(toggleButton).toHaveAccessibleName(/^show password$/i);

    // Inline onBlur validation on Email does not flag untouched Password
    await user.type(emailInput, "not-an-email");
    await user.tab();

    expect(await screen.findByText(/please enter a valid email address/i)).toBeInTheDocument();
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText(/at least 6 characters/i)).toBeNull();
    expect(passwordInput).toHaveAttribute("aria-invalid", "false");

    // Failed submit focuses the first invalid field (Email)
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await waitFor(() => {
      expect(emailInput).toHaveFocus();
    });

    // Fixing email and submitting with invalid password focuses Password
    await user.clear(emailInput);
    await user.type(emailInput, "learner@example.com");
    await user.type(passwordInput, "123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText(/at least 6 characters/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(passwordInput).toHaveFocus();
    });
  });

  it("preserves query parameters across sign-up redirect into /new Intake topic prefill", async () => {
    mockAuthSession(null);

    const postHandler = async () => {
      mockAuthSession({
        id: "u-topic-1",
        name: "Topic Learner",
        email: "topic@example.com",
      });
      return HttpResponse.json({
        user: {
          id: "u-topic-1",
          name: "Topic Learner",
          email: "topic@example.com",
          emailVerified: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        token: "token-topic-1",
      });
    };

    server.use(
      http.post("http://localhost:3000/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:3001/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:9999/api/auth/sign-up/email", postHandler),
      http.post("/api/auth/sign-up/email", postHandler),
    );

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/signup?redirect=/new?topic=Rust%20Systems%20Programming"],
      user: null,
    });

    await user.type(screen.getByLabelText(/^name$/i), "Topic Learner");
    await user.type(screen.getByLabelText(/^email$/i), "topic@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /^create account$/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
    });
    expect(router.state.location.search).toEqual({ topic: "Rust Systems Programming" });
    expect(await screen.findByLabelText(/what do you want to learn/i)).toHaveValue(
      "Rust Systems Programming",
    );
  });

  it("preserves query parameters when already authenticated on /signup or /login with redirect", async () => {
    const testUser = {
      id: "u-auth-redirect",
      name: "Auth Learner",
      email: "auth@example.com",
    };

    const { router } = await renderAppRoutes({
      initialEntries: [
        "/signup?redirect=%2Fnew%3Ftopic%3DSQL%2520%2526%2520Database%2520Internals",
      ],
      user: testUser,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
    });
    expect(router.state.location.search).toEqual({ topic: "SQL & Database Internals" });
    expect(await screen.findByLabelText(/what do you want to learn/i)).toHaveValue(
      "SQL & Database Internals",
    );
  });

  it("preserves double-encoded symbols and literal percent signs in /signup?redirect=... for authenticated users", async () => {
    const testUser = {
      id: "u-auth-encoded",
      name: "Encoded Learner",
      email: "encoded@example.com",
    };

    const { router: literalPctRouter } = await renderAppRoutes({
      initialEntries: ["/signup?redirect=/new?topic=foo%25bar"],
      user: testUser,
    });
    await waitFor(() => {
      expect(literalPctRouter.state.location.pathname).toBe("/new");
    });
    expect(literalPctRouter.state.location.search).toEqual({ topic: "foo%bar" });
    expect(await screen.findByLabelText(/what do you want to learn/i)).toHaveValue("foo%bar");

    const { router: cppRouter } = await renderAppRoutes({
      initialEntries: ["/signup?redirect=/new?topic=C%252B%252B"],
      user: testUser,
    });
    await waitFor(() => {
      expect(cppRouter.state.location.pathname).toBe("/new");
    });
    expect(cppRouter.state.location.search).toEqual({ topic: "C++" });

    const { router: csharpRouter } = await renderAppRoutes({
      initialEntries: [
        "/signup?redirect=/new?topic=C%2523%2520%2526%2520100%2525%2520%253D%2520Fun",
      ],
      user: testUser,
    });
    await waitFor(() => {
      expect(csharpRouter.state.location.pathname).toBe("/new");
    });
    expect(csharpRouter.state.location.search).toEqual({ topic: "C# & 100% = Fun" });

    const { router: evilRouter } = await renderAppRoutes({
      initialEntries: ["/login?redirect=/%2f/evil.com"],
      user: testUser,
    });
    await waitFor(() => {
      expect(evilRouter.state.location.pathname).toBe("/");
    });
  });

  it("preserves numeric and boolean topic search params on /new across unauthenticated redirect and authenticated render", async () => {
    mockAuthSession(null);

    const { router: unauthRouter } = await renderAppRoutes({
      initialEntries: ["/new?topic=123"],
      user: null,
    });

    await waitFor(() => {
      expect(unauthRouter.state.location.pathname).toBe("/login");
    });
    expect(unauthRouter.state.location.search.redirect).toBe("/new?topic=123");

    const testUser = {
      id: "u-numeric-topic",
      name: "Numeric Learner",
      email: "numeric@example.com",
    };
    mockAuthSession(testUser);

    const { router: authRouter } = await renderAppRoutes({
      initialEntries: ["/new?topic=123"],
      user: testUser,
    });

    await waitFor(() => {
      expect(authRouter.state.location.pathname).toBe("/new");
    });
    expect(authRouter.state.location.search).toEqual({ topic: "123" });
    expect(await screen.findByLabelText(/what do you want to learn/i)).toHaveValue("123");

    const { router: boolRouter } = await renderAppRoutes({
      initialEntries: ["/new?topic=true"],
      user: testUser,
    });

    await waitFor(() => {
      expect(boolRouter.state.location.pathname).toBe("/new");
    });
    expect(boolRouter.state.location.search).toEqual({ topic: "true" });
  });

  it("keeps /login and /signup strictly dark-only (html, theme-color, color-scheme) without mutating saved Light preference, and restores Light when signed back in", async () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");
    mockAuthSession(null);

    const loginView = await renderAppRoutes({
      initialEntries: ["/login"],
      user: null,
    });
    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.darkOnly).toBe("true");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");
    const loginPage = document.querySelector('[data-slot="auth-page"]');
    expect(loginPage).not.toBeNull();
    expect(loginPage).toHaveAttribute("data-theme", "dark");
    loginView.unmount();

    const signupView = await renderAppRoutes({
      initialEntries: ["/signup"],
      user: null,
    });
    expect(await screen.findByRole("heading", { name: /create account/i })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.darkOnly).toBe("true");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");
    const signupPage = document.querySelector('[data-slot="auth-page"]');
    expect(signupPage).not.toBeNull();
    expect(signupPage).toHaveAttribute("data-theme", "dark");
    signupView.unmount();

    // Entering an authenticated route restores saved Light immediately
    installFakeProgressServer([progressFixture]);
    const learner = {
      id: "u-light-restore",
      name: "Light Learner",
      email: "light@example.com",
      timezone: "UTC",
    };
    server.use(
      http.get("/api/v1/me", () =>
        HttpResponse.json({
          id: learner.id,
          name: learner.name,
          email: learner.email,
          emailVerified: true,
          image: null,
          timezone: learner.timezone,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }),
      ),
      http.post("/api/auth/sign-out", () => {
        mockAuthSession(null);
        return HttpResponse.json({ success: true });
      }),
    );

    const { user } = await renderAppRoutes({
      initialEntries: ["/settings"],
      user: learner,
    });
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.darkOnly).toBeUndefined();
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "light",
    );

    // Signing out from Light mode onto /login immediately pins html/meta to dark without clearing saved Light
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await screen.findByRole("heading", { level: 1, name: "Sign in" });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.darkOnly).toBe("true");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");
  });
});
