import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { APPEARANCE_STORAGE_KEY, resetAppearanceMemoryState } from "@/shared/lib/appearance";
import { mockAuthConfig, mockAuthSession } from "@/test/msw-server";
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

  it("enforces dark-only landing surface without Appearance picker and renders all redesigned sections, animated dark illustrations, direct CTAs, and zero niche topics", async () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, "light");
    document.documentElement.dataset.theme = "light";
    mockAuthSession(null);
    mockAuthConfig(false);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    const landingRoot = document.querySelector('[data-slot="landing-page"]') as HTMLElement | null;
    expect(landingRoot).not.toBeNull();
    expect(landingRoot).toHaveAttribute("data-theme", "dark");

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

    // Header Wordmark, anchor navigation, Sign in, Create account — NO Appearance radio picker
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

    expect(within(banner).queryAllByRole("radio")).toHaveLength(0);
    expect(screen.queryByRole("radio", { name: "System" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Light" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Dark" })).toBeNull();

    // Hero headline, single Create account CTA (no topic input), no invite-only microcopy, and animated dark HeroArchitecturePlate
    const heroSection = main.querySelector('[data-slot="landing-hero"]') as HTMLElement | null;
    expect(heroSection).not.toBeNull();
    expect(
      within(heroSection as HTMLElement).getByRole("heading", {
        level: 1,
        name: "Turn any topic into a Path you actually finish.",
      }),
    ).toBeInTheDocument();

    expect(within(heroSection as HTMLElement).queryByRole("textbox")).toBeNull();
    const heroCta = within(heroSection as HTMLElement).getByRole("link", {
      name: "Create account",
    });
    expect(heroCta).toHaveAttribute("href", "/signup");
    expect(within(heroSection as HTMLElement).queryByText(/invite code/i)).toBeNull();

    const heroArt = (heroSection as HTMLElement).querySelectorAll("img.kora-art-blend-dark");
    expect(heroArt).toHaveLength(1);
    expect(heroArt[0]).toHaveAttribute("src", "/illustrations/ledger-architecture-dark.webp");
    expect(heroArt[0]).toHaveClass("kora-art-blend-dark");
    expect(heroArt[0]?.getAttribute("alt")).toBeTruthy();
    expect((heroSection as HTMLElement).querySelectorAll("img.kora-art-light")).toHaveLength(0);

    const heroPlateSvg = heroArt[0]?.parentElement?.querySelector('svg[aria-hidden="true"]');
    expect(heroPlateSvg).not.toBeNull();
    expect(heroPlateSvg?.querySelector(".kora-ill-signal")).not.toBeNull();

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

    // Streamlined WorkspacePreview section (no personalizer input)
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
    expect(within(workspaceSection as HTMLElement).queryByRole("textbox")).toBeNull();
    expect(
      within(workspaceSection as HTMLElement).queryByRole("textbox", {
        name: "Personalize preview topic",
      }),
    ).toBeNull();
    const previewTablist = within(workspaceSection as HTMLElement).getByRole("tablist", {
      name: /step workspace tools/i,
    });
    expect(within(previewTablist).getAllByRole("tab")).toHaveLength(3);

    // EditorialContrast section + lazy-loaded dark artwork with animated SVG overlays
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

    const contrastDarkArt = (contrastSection as HTMLElement).querySelectorAll(
      "img.kora-art-blend-dark",
    );
    expect(contrastDarkArt).toHaveLength(2);
    expect((contrastSection as HTMLElement).querySelectorAll("img.kora-art-light")).toHaveLength(0);
    expect(contrastDarkArt[0]).toHaveAttribute("src", "/illustrations/ledger-study-dark.webp");
    expect(contrastDarkArt[1]).toHaveAttribute("src", "/illustrations/ledger-compass-dark.webp");
    for (const img of contrastDarkArt) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveClass("kora-art-blend-dark");
      expect(img.getAttribute("alt")).toBeTruthy();
      expect(img.parentElement?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    }

    // Closing band (LandingStarterTopics) with single Create account CTA (no topic input)
    const closingSection = main.querySelector(
      '[data-slot="landing-starter-topics"]',
    ) as HTMLElement | null;
    expect(closingSection).not.toBeNull();
    expect(
      within(closingSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: "Ready to finish what you start?",
      }),
    ).toBeInTheDocument();
    expect(within(closingSection as HTMLElement).queryByRole("textbox")).toBeNull();
    expect(
      within(closingSection as HTMLElement).getByRole("link", { name: "Create account" }),
    ).toHaveAttribute("href", "/signup");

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

  it("navigates directly to /signup from Hero and closing Create account CTAs", async () => {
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
      within(heroSection as HTMLElement).getByRole("link", { name: "Create account" }),
    );
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/signup");
    });
    expect(router.state.location.search).toEqual({});

    await user.click(screen.getByRole("link", { name: "Kora" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    const closingSection = screen
      .getByRole("main")
      .querySelector('[data-slot="landing-starter-topics"]') as HTMLElement | null;
    expect(closingSection).not.toBeNull();

    await user.click(
      within(closingSection as HTMLElement).getByRole("link", { name: "Create account" }),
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
});
