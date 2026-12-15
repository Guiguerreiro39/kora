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
    expect(skipLink).toHaveClass(
      "sr-only",
      "focus:not-sr-only",
      "focus:fixed",
      "focus:px-4",
      "focus:py-2",
      "focus:min-h-[var(--hit)]",
    );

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

    // Interactive 4-topic Kora workspace preview mounted inside hero
    const previewTablist = within(main).getByRole("tablist", { name: /sample path topics/i });
    expect(within(previewTablist).getAllByRole("tab")).toHaveLength(4);

    // "Why it holds up in week 4" editorial contrast section + matched light/dark artwork
    const contrastSection = main.querySelector('[data-slot="landing-editorial-contrast"]');
    expect(contrastSection).not.toBeNull();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: /why it holds up in week 4/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: /verified external resources/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: /quiz-isolated tutor/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: /chapter summaries/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: /desktop and mobile sync/i,
      }),
    ).toBeInTheDocument();

    const lightArt = (contrastSection as HTMLElement).querySelectorAll("img.kora-art-light");
    const darkArt = (contrastSection as HTMLElement).querySelectorAll("img.kora-art-dark");
    expect(lightArt).toHaveLength(2);
    expect(darkArt).toHaveLength(2);
    expect(lightArt[0]).toHaveAttribute("src", "/illustrations/ledger-architecture-light.webp");
    expect(darkArt[0]).toHaveAttribute("src", "/illustrations/ledger-architecture-dark.webp");
    expect(lightArt[1]).toHaveAttribute("src", "/illustrations/ledger-compass-light.webp");
    expect(darkArt[1]).toHaveAttribute("src", "/illustrations/ledger-compass-dark.webp");
    for (const img of [...lightArt, ...darkArt]) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img.getAttribute("alt")).toBeTruthy();
    }

    // Footer includes Wordmark and auth links, omits private GitHub link
    expect(within(footer).getByRole("link", { name: "Kora" })).toHaveAttribute("href", "/");
    const footerSignIn = within(footer).getByRole("link", { name: "Sign in" });
    const footerCreateAccount = within(footer).getByRole("link", { name: "Create account" });
    expect(footerSignIn).toHaveAttribute("href", "/login");
    expect(footerSignIn).toHaveClass("min-h-[var(--hit)]", "min-w-[var(--hit)]");
    expect(footerCreateAccount).toHaveAttribute("href", "/signup");
    expect(footerCreateAccount).toHaveClass("min-h-[var(--hit)]", "min-w-[var(--hit)]");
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
