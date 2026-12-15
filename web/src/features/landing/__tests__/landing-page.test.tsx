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

  it("renders semantic landmarks, header with anchor nav and Appearance toggle, Hero, 4-stage walkthrough, WorkspacePreview, EditorialContrast, starter topics, and minimal footer", async () => {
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
    expect(within(sectionsNav).getByRole("link", { name: "Workspace" })).toHaveAttribute(
      "href",
      "#workspace",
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

    // Hero headline, single primary CTA, Nano Banana 3 architecture artwork, and no invite-only microcopy
    const heroSection = main.querySelector('[data-slot="landing-hero"]') as HTMLElement | null;
    expect(heroSection).not.toBeNull();
    expect(
      within(heroSection as HTMLElement).getByRole("heading", {
        level: 1,
        name: "Turn any deep topic into a Path you actually finish.",
      }),
    ).toBeInTheDocument();

    const heroLinks = within(heroSection as HTMLElement).getAllByRole("link");
    expect(heroLinks).toHaveLength(1);
    expect(heroLinks[0]).toHaveAccessibleName("Create account");
    expect(heroLinks[0]).toHaveAttribute("href", "/signup");
    expect(within(heroSection as HTMLElement).queryByText(/invite code/i)).toBeNull();

    const heroLightArt = (heroSection as HTMLElement).querySelectorAll("img.kora-art-light");
    const heroDarkArt = (heroSection as HTMLElement).querySelectorAll("img.kora-art-dark");
    expect(heroLightArt).toHaveLength(1);
    expect(heroDarkArt).toHaveLength(1);
    expect(heroLightArt[0]).toHaveAttribute("src", "/illustrations/ledger-architecture-light.webp");
    expect(heroDarkArt[0]).toHaveAttribute("src", "/illustrations/ledger-architecture-dark.webp");
    expect(heroLightArt[0]?.getAttribute("alt")).toBeTruthy();
    expect(heroDarkArt[0]?.getAttribute("alt")).toBeTruthy();
    expect(within(heroSection as HTMLElement).getByText("Intake Brief")).toBeInTheDocument();
    expect(within(heroSection as HTMLElement).getByText("Branching Chapters")).toBeInTheDocument();
    expect(within(heroSection as HTMLElement).getByText("Verified Steps")).toBeInTheDocument();
    expect(within(heroSection as HTMLElement).getByText("Weekly Ledger")).toBeInTheDocument();

    // Interactive 4-stage walkthrough (LandingStages)
    const stagesSection = main.querySelector('[data-slot="landing-stages"]') as HTMLElement | null;
    expect(stagesSection).not.toBeNull();
    expect(stagesSection).toHaveAttribute("id", "how-it-works");
    expect(
      within(stagesSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: "From a rough topic to verified mastery",
      }),
    ).toBeInTheDocument();

    const stagesTablist = within(stagesSection as HTMLElement).getByRole("tablist", {
      name: "Four stages of a Kora Path",
    });
    const stageTabs = within(stagesTablist).getAllByRole("tab");
    expect(stageTabs).toHaveLength(4);
    expect(stageTabs[0]).toHaveAttribute("aria-selected", "true");
    expect(
      within(stagesSection as HTMLElement).getByRole("tabpanel", {
        name: /clarify goals in an intake/i,
      }),
    ).toHaveTextContent(/Intake dialogue/i);

    // Tab click -> Stage 2 (Draft Path)
    const draftPathTab = stageTabs[1];
    expect(draftPathTab).toBeDefined();
    if (draftPathTab) {
      await user.click(draftPathTab);
    }
    expect(stageTabs[1]).toHaveAttribute("aria-selected", "true");
    expect(
      await within(stagesSection as HTMLElement).findByText(/Multi-pass Draft Path ledger/i),
    ).toBeInTheDocument();

    // Keyboard navigation across stages: ArrowDown -> Stage 3, End -> Stage 4, Home -> Stage 1, ArrowUp -> Stage 4
    stageTabs[1]?.focus();
    await user.keyboard("{ArrowDown}");
    expect(stageTabs[2]).toHaveFocus();
    expect(stageTabs[2]).toHaveAttribute("aria-selected", "true");
    expect(
      await within(stagesSection as HTMLElement).findByText(
        /Index-only scans and visibility maps/i,
      ),
    ).toBeInTheDocument();

    await user.keyboard("{End}");
    expect(stageTabs[3]).toHaveFocus();
    expect(stageTabs[3]).toHaveAttribute("aria-selected", "true");
    expect(
      await within(stagesSection as HTMLElement).findByText(
        /Completion recorded and Chapter 4 unlocked/i,
      ),
    ).toBeInTheDocument();

    await user.keyboard("{Home}");
    expect(stageTabs[0]).toHaveFocus();
    expect(stageTabs[0]).toHaveAttribute("aria-selected", "true");
    expect(
      await within(stagesSection as HTMLElement).findByText(/Intake dialogue/i),
    ).toBeInTheDocument();

    await user.keyboard("{ArrowUp}");
    expect(stageTabs[3]).toHaveFocus();
    expect(stageTabs[3]).toHaveAttribute("aria-selected", "true");

    // Dedicated WorkspacePreview section
    const workspaceSection = main.querySelector(
      '[data-slot="workspace-preview"]',
    ) as HTMLElement | null;
    expect(workspaceSection).not.toBeNull();
    expect(workspaceSection).toHaveAttribute("id", "workspace");
    expect(
      within(workspaceSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: "Try the workspace before you sign up",
      }),
    ).toBeInTheDocument();
    const previewTablist = within(workspaceSection as HTMLElement).getByRole("tablist", {
      name: /sample path topics/i,
    });
    expect(within(previewTablist).getAllByRole("tab")).toHaveLength(4);

    // "Built for week four, not day one" EditorialContrast section + lazy-loaded light/dark artwork
    const contrastSection = main.querySelector(
      '[data-slot="landing-editorial-contrast"]',
    ) as HTMLElement | null;
    expect(contrastSection).not.toBeNull();
    expect(contrastSection).toHaveAttribute("id", "why-kora");
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 2,
        name: "Built for week four, not day one",
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "Verified external Resources",
      }),
    ).toBeInTheDocument();
    expect(
      within(contrastSection as HTMLElement).getByRole("heading", {
        level: 3,
        name: "Quiz-isolated Tutor",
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
      expect(img.getAttribute("alt")).toBeTruthy();
    }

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

  it("hands off starter topic links through /signup into /new with topic prefilled", async () => {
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

    const starterSection = screen
      .getByRole("main")
      .querySelector('[data-slot="landing-starter-topics"]') as HTMLElement | null;
    expect(starterSection).not.toBeNull();

    const sqlLink = within(starterSection as HTMLElement).getByRole("link", {
      name: "SQL & Database Internals",
    });
    expect(sqlLink.getAttribute("href")).toContain("/signup");

    await user.click(sqlLink);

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
