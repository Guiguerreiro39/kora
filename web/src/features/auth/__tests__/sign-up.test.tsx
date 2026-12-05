import { fireEvent, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockAuthConfig, mockAuthSession, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Sign Up route & Invite Code gate", () => {
  it("links between /login and /signup", async () => {
    mockAuthSession(null);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/login"],
      user: null,
    });

    const createLink = screen.getByRole("link", { name: /create an account/i });
    await user.click(createLink);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/signup");
    });
    expect(screen.getByRole("heading", { name: /create account/i })).toBeInTheDocument();

    const signInLink = screen.getByRole("link", { name: /sign in/i });
    await user.click(signInLink);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
  });

  it("redirects an already authenticated Learner away from /signup", async () => {
    const testUser = {
      id: "u-member-1",
      name: "Member User",
      email: "member@example.com",
    };

    const { router } = await renderAppRoutes({
      initialEntries: ["/signup?redirect=/"],
      user: testUser,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  it("hides Invite Code when not required and sends auto-detected browser timezone on sign-up", async () => {
    mockAuthSession(null);
    mockAuthConfig(false);

    const originalResolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (
      this: Intl.DateTimeFormat,
    ) {
      return {
        ...originalResolvedOptions.call(this),
        timeZone: "America/New_York",
      };
    });

    let signUpBody: unknown = null;
    const postHandler = async ({ request }: { request: Request }) => {
      signUpBody = await request.json();
      mockAuthSession({
        id: "u-new-1",
        name: "New Learner",
        email: "new@example.com",
        timezone: "America/New_York",
      });
      return HttpResponse.json({
        user: {
          id: "u-new-1",
          name: "New Learner",
          email: "new@example.com",
          timezone: "America/New_York",
          emailVerified: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        token: "token-new-1",
      });
    };

    server.use(
      http.post("http://localhost:3000/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:3001/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:9999/api/auth/sign-up/email", postHandler),
      http.post("/api/auth/sign-up/email", postHandler),
    );

    const { router } = await renderAppRoutes({
      initialEntries: ["/signup"],
      user: null,
    });

    expect(screen.getByRole("heading", { name: /create account/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/invite code/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "New Learner" } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: "Password123!" },
    });

    const submitButton = screen.getByRole("button", { name: /create account/i });
    const form = submitButton.closest("form");
    if (form) {
      fireEvent.submit(form);
    }

    await waitFor(() => {
      expect(signUpBody).toEqual({
        name: "New Learner",
        email: "new@example.com",
        password: "Password123!",
        timezone: "America/New_York",
      });
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
  });

  it("shows Invite Code input when required, surfaces server rejection, and succeeds with valid code", async () => {
    mockAuthSession(null);
    mockAuthConfig(true);

    const receivedBodies: Array<Record<string, unknown>> = [];
    const postHandler = async ({ request }: { request: Request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      receivedBodies.push(body);
      if (body.inviteCode !== "kora-beta-42") {
        return HttpResponse.json(
          {
            code: "INVALID_INVITE_CODE",
            message: "A valid invite code is required to sign up.",
          },
          { status: 422 },
        );
      }
      mockAuthSession({
        id: "u-invited-1",
        name: "Invited Learner",
        email: "invited@example.com",
        timezone: "UTC",
      });
      return HttpResponse.json({
        user: {
          id: "u-invited-1",
          name: "Invited Learner",
          email: "invited@example.com",
          timezone: "UTC",
          emailVerified: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        token: "token-invited-1",
      });
    };

    server.use(
      http.post("http://localhost:3000/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:3001/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:9999/api/auth/sign-up/email", postHandler),
      http.post("/api/auth/sign-up/email", postHandler),
    );

    const { router } = await renderAppRoutes({
      initialEntries: ["/signup"],
      user: null,
    });

    const inviteInput = await screen.findByLabelText(/invite code/i);
    expect(inviteInput).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Invited Learner" } });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "invited@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: "Password123!" },
    });
    fireEvent.change(inviteInput, { target: { value: "wrong-code" } });

    const submitButton = screen.getByRole("button", { name: /create account/i });
    const form = submitButton.closest("form");
    if (form) {
      fireEvent.submit(form);
    }

    expect(
      await screen.findByText(/a valid invite code is required to sign up/i),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/signup");

    fireEvent.change(inviteInput, { target: { value: "kora-beta-42" } });
    if (form) {
      fireEvent.submit(form);
    }

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    expect(receivedBodies[1]?.inviteCode).toBe("kora-beta-42");
  });

  it("reveals the invite code field and displays a visible alert when server returns INVALID_INVITE_CODE even if config initially reported false", async () => {
    mockAuthSession(null);
    mockAuthConfig(false);

    const postHandler = () =>
      HttpResponse.json(
        {
          code: "INVALID_INVITE_CODE",
          message: "A valid invite code is required to sign up.",
        },
        { status: 422 },
      );

    server.use(
      http.post("http://localhost:3000/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:3001/api/auth/sign-up/email", postHandler),
      http.post("http://localhost:9999/api/auth/sign-up/email", postHandler),
      http.post("/api/auth/sign-up/email", postHandler),
    );

    await renderAppRoutes({ initialEntries: ["/signup"], user: null });

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Jane" } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "jane@example.com" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "Password123!" } });
    const form = screen.getByRole("button", { name: /create account/i }).closest("form");
    if (form) {
      fireEvent.submit(form);
    }

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /a valid invite code is required to sign up/i,
    );
    expect(screen.getByLabelText(/invite code/i)).toBeInTheDocument();
  });

  it("validates Sign Up fields inline on blur, focuses first invalid field on failed submit, toggles password visibility, and disables spellcheck on email & invite code", async () => {
    mockAuthSession(null);
    mockAuthConfig(true);

    const { user } = await renderAppRoutes({
      initialEntries: ["/signup"],
      user: null,
    });

    const nameInput = screen.getByLabelText(/^name$/i);
    const emailInput = screen.getByLabelText(/^email$/i);
    const passwordInput = screen.getByLabelText(/^password$/i);
    const inviteInput = await screen.findByLabelText(/^invite code$/i);

    // Email and invite code disable spellcheck
    expect(emailInput).toHaveAttribute("spellcheck", "false");
    expect(inviteInput).toHaveAttribute("spellcheck", "false");

    // Password toggle works with accessible aria-label & aria-pressed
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

    // Inline onBlur validation on Email does not flag untouched fields
    await user.type(emailInput, "bad-email");
    await user.tab();

    expect(await screen.findByText(/please enter a valid email address/i)).toBeInTheDocument();
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText(/please enter your name/i)).toBeNull();
    expect(screen.queryByText(/at least 8 characters/i)).toBeNull();

    // Failed submit focuses Name (first invalid field in DOM order)
    const submitButton = screen.getByRole("button", { name: /^create account$/i });
    await user.click(submitButton);
    await waitFor(() => {
      expect(nameInput).toHaveFocus();
    });

    // Fixing Name then submitting focuses Email
    await user.type(nameInput, "Alice Learner");
    await user.click(submitButton);
    await waitFor(() => {
      expect(emailInput).toHaveFocus();
    });

    // Fixing Email then submitting with short Password focuses Password
    await user.clear(emailInput);
    await user.type(emailInput, "alice@example.com");
    await user.type(passwordInput, "short");
    await user.click(submitButton);
    expect(await screen.findByText(/at least 8 characters/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(passwordInput).toHaveFocus();
    });

    // Fixing Password then submitting with empty required Invite code focuses Invite code
    await user.clear(passwordInput);
    await user.type(passwordInput, "Password123!");
    await user.click(submitButton);
    expect(await screen.findByText(/please enter your invite code/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(inviteInput).toHaveFocus();
    });
  });
});
