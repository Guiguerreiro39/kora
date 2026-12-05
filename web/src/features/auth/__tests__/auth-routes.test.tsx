import { fireEvent, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { mockAuthSession, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

describe("Auth Routes & Guards", () => {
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
    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();
    expect(screen.getByText("Kora")).toBeInTheDocument();
  });

  it("redirects unauthenticated access from protected route to /login?redirect=...", async () => {
    mockAuthSession(null);

    const { router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });

    expect(router.state.location.search).toEqual({ redirect: "/" });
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
});
