import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { APPEARANCE_STORAGE_KEY, resetAppearanceMemoryState } from "@/shared/lib/appearance";
import { mockAuthConfig, mockAuthSession, server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const REMOVED_NICHE_TOPICS = [
  "Web Application Security",
  "Rust Systems Programming",
  "Kubernetes & Cloud Infrastructure",
  "SQL & Database Internals",
];

describe("Public Landing Page (/)", () => {
  afterEach(() => {
    window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    delete document.documentElement.dataset.theme;
    resetAppearanceMemoryState();
  });

  it("renders semantic landmarks, header with anchor nav and Appearance toggle, Hero, 3-step explainer, WorkspacePreview, EditorialContrast, closing topic form, and minimal footer with zero niche topics", async () => {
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

    // Header Wordmark, anchor navigation, Appearance toggle, Sign in, Create account
    const headerWordmark = within(banner).getByRole("link", { name: "Kora" });
    expect(headerWordmark).toHaveAttribute("href", "/");

    const sectionsNav = within(banner).getByRole("navigation", { name: "Sections" });
    expect(within(sectionsNav).getByRole("link", { name: "How it works" })).toHaveAttribute(
      "href",
      "#how-it-works",
    );
    expect(within(sectionsNav).getByRole("link", { name: "Try it" })).toHaveAttribute(
      "href",
      "#try-it",
    );
    expect(within(sectionsNav).getByRole("link", { name: "Why Kora" })).toHaveAttribute(
      "href",
      "#why-kora",
    );

    const accountNav = within(banner).getByRole("navigation", { name: "Account" });
    expect(within(accountNav).getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(within(accountNav).getByRole("link", { name: "Create account" })).toHaveAttribute(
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

    // Hero headline, generic topic input + Start a Path CTA, Nano Banana 3 artwork with kora-art-blend, and no invite-only microcopy
    const heroSection = main.querySelector('[data-slot="landing-hero"]') as HTMLElement | null;
    expect(heroSection).not.toBeNull();
    expect(
      within(heroSection as HTMLElement).getByRole("heading", {
        level: 1,
        name: "Turn any topic into a Path you actually finish.",
      }),
    ).toBeInTheDocument();

    expect(
      within(heroSection as HTMLElement).getByRole("textbox", {
        name: "What do you want to learn?",
      }),
    ).toBeInTheDocument();
    expect(
      within(heroSection as HTMLElement).getByRole("button", { name: "Start a Path" }),
    ).toHaveAttribute("type", "submit");
    expect(within(heroSection as HTMLElement).queryByText(/invite code/i)).toBeNull();

    const heroLightArt = (heroSection as HTMLElement).querySelectorAll("img.kora-art-light");
    const heroDarkArt = (heroSection as HTMLElement).querySelectorAll("img.kora-art-dark");
    expect(heroLightArt).toHaveLength(1);
    expect(heroDarkArt).toHaveLength(1);
    expect(heroLightArt[0]).toHaveAttribute("src", "/illustrations/ledger-architecture-light.webp");
    expect(heroDarkArt[0]).toHaveAttribute("src", "/illustrations/ledger-architecture-dark.webp");
    expect(heroLightArt[0]).toHaveClass("kora-art-blend");
    expect(heroDarkArt[0]).toHaveClass("kora-art-blend");
    expect(heroLightArt[0]?.getAttribute("alt")).toBeTruthy();
    expect(heroDarkArt[0]?.getAttribute("alt")).toBeTruthy();
    expect(within(heroSection as HTMLElement).getByText("Short Intake")).toBeInTheDocument();
    expect(within(heroSection as HTMLElement).getByText("Verified Path")).toBeInTheDocument();
    expect(within(heroSection as HTMLElement).getByText("Focused Steps")).toBeInTheDocument();
    expect(within(heroSection as HTMLElement).getByText("Weekly Streak")).toBeInTheDocument();

    // 3-step visual explainer (LandingStages)
    const stagesSection = main.querySelector('[data-slot="landing-stages"]') as HTMLElement | null;
    expect(stagesSection).not.toBeNull();
    expect(stagesSection).toHaveAttribute("id", "how-it-works");
    expect(
      within(stagesSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: "How Kora turns a goal into a habit",
      }),
    ).toBeInTheDocument();
    expect(
      within(stagesSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "Shape your Path in minutes",
      }),
    ).toBeInTheDocument();
    expect(
      within(stagesSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "Study one Step at a time",
      }),
    ).toBeInTheDocument();
    expect(
      within(stagesSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "Verify recall and stay steady",
      }),
    ).toBeInTheDocument();

    // Dedicated WorkspacePreview section
    const workspaceSection = main.querySelector(
      '[data-slot="workspace-preview"]',
    ) as HTMLElement | null;
    expect(workspaceSection).not.toBeNull();
    expect(workspaceSection).toHaveAttribute("id", "try-it");
    expect(
      within(workspaceSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: "See how a Step feels",
      }),
    ).toBeInTheDocument();
    expect(
      within(workspaceSection as HTMLElement).getByRole("textbox", {
        name: "Personalize preview topic",
      }),
    ).toBeInTheDocument();
    const previewTablist = within(workspaceSection as HTMLElement).getByRole("tablist", {
      name: /step workspace tools/i,
    });
    expect(within(previewTablist).getAllByRole("tab")).toHaveLength(3);

    // EditorialContrast section + lazy-loaded light/dark artwork with kora-art-blend
    const contrastSection = main.querySelector(
      '[data-slot="landing-editorial-contrast"]',
    ) as HTMLElement | null;
    expect(contrastSection).not.toBeNull();
    expect(contrastSection).toHaveAttribute("id", "why-kora");
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: "Built to keep you studying past week one",
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "Verified links, not dead ends",
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "A Tutor that protects your Quizzes",
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "Chapter Summaries from your Notes",
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "Calm weekly cadence across devices",
      }),
    ).toBeInTheDocument();

    const lightArt = (contrastSection as HTMLElement).querySelectorAll("img.kora-art-light");
    const darkArt = (contrastSection as HTMLElement).querySelectorAll("img.kora-art-dark");
    expect(lightArt).toHaveLength(2);
    expect(darkArt).toHaveLength(2);
    expect(lightArt[0]).toHaveAttribute("src", "/illustrations/ledger-study-light.webp");
    expect(darkArt[0]).toHaveAttribute("src", "/illustrations/ledger-study-dark.webp");
    expect(lightArt[1]).toHaveAttribute("src", "/illustrations/ledger-compass-light.webp");
    expect(darkArt[1]).toHaveAttribute("src", "/illustrations/ledger-compass-dark.webp");
    for (const img of [...lightArt, ...darkArt]) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveClass("kora-art-blend");
      expect(img.getAttribute("alt")).toBeTruthy();
    }

    // Closing generic topic form (LandingStarterTopics)
    const closingSection = main.querySelector(
      '[data-slot="landing-starter-topics"]',
    ) as HTMLElement | null;
    expect(closingSection).not.toBeNull();
    expect(
      within(closingSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: "What do you want to master next?",
      }),
    ).toBeInTheDocument();
    expect(
      within(closingSection as HTMLElement).getByRole("textbox", {
        name: "Topic to start with",
      }),
    ).toBeInTheDocument();
    expect(
      within(closingSection as HTMLElement).getByRole("button", { name: "Create account" }),
    ).toHaveAttribute("type", "submit");

    // Footer includes Wordmark and auth links, omits GitHub links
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

    // Zero hardcoded niche topics anywhere on the landing page
    const pageText = document.body.textContent ?? "";
    for (const nicheTopic of REMOVED_NICHE_TOPICS) {
      expect(pageText).not.toContain(nicheTopic);
    }
  });

  it("routes Hero topic bar to /signup?redirect=/new?topic=... when filled", async () => {
    mockAuthSession(null);
    mockAuthConfig(false);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    const heroSection = screen
      .getByRole("main")
      .querySelector('[data-slot="landing-hero"]') as HTMLElement | null;
    expect(heroSection).not.toBeNull();

    const heroInput = within(heroSection as HTMLElement).getByRole("textbox", {
      name: "What do you want to learn?",
    });
    await user.type(heroInput, "Music theory");
    await user.click(
      within(heroSection as HTMLElement).getByRole("button", { name: "Start a Path" }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/signup");
    });
    expect(router.state.location.search).toEqual({
      redirect: "/new?topic=Music%20theory",
    });
  });

  it("routes Hero topic bar directly to /signup when submitted empty", async () => {
    mockAuthSession(null);
    mockAuthConfig(false);

    const { router, user } = await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    const heroSection = screen
      .getByRole("main")
      .querySelector('[data-slot="landing-hero"]') as HTMLElement | null;
    expect(heroSection).not.toBeNull();

    await user.click(
      within(heroSection as HTMLElement).getByRole("button", { name: "Start a Path" }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/signup");
    });
    expect(router.state.location.search).toEqual({});
  });

  it("displays understated invite-only microcopy only when inviteCodeRequired is true", async () => {
    mockAuthSession(null);
    mockAuthConfig(true);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    expect(
      await screen.findByText("Invite code required to create an account."),
    ).toBeInTheDocument();
  });

  it("hands off closing generic topic form through /signup into /new with topic prefilled", async () => {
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

    const closingSection = screen
      .getByRole("main")
      .querySelector('[data-slot="landing-starter-topics"]') as HTMLElement | null;
    expect(closingSection).not.toBeNull();

    const topicInput = within(closingSection as HTMLElement).getByRole("textbox", {
      name: "Topic to start with",
    });
    await user.type(topicInput, "Macroeconomics");
    await user.click(
      within(closingSection as HTMLElement).getByRole("button", { name: "Create account" }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/signup");
    });
    expect(router.state.location.search).toEqual({
      redirect: "/new?topic=Macroeconomics",
    });

    await user.type(screen.getByLabelText(/^name$/i), "Starter Learner");
    await user.type(screen.getByLabelText(/^email$/i), "starter@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /^create account$/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
    });
    expect(router.state.location.search).toEqual({ topic: "Macroeconomics" });
    expect(await screen.findByLabelText(/what do you want to learn/i)).toHaveValue(
      "Macroeconomics",
    );
  });
});
