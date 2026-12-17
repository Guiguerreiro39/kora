import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  APPEARANCE_STORAGE_KEY,
  resetAppearanceMemoryState,
  THEME_COLOR_DARK,
} from "@/shared/lib/appearance";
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
    delete document.documentElement.dataset.darkOnly;
    resetAppearanceMemoryState();
  });

  it("enforces dark-only landing surface without Appearance picker and renders all redesigned sections, interactive HeroBranchingPath simulation, animated dark editorial illustrations, direct CTAs, and zero niche topics", async () => {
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
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.darkOnly).toBe("true");
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(
      THEME_COLOR_DARK,
    );
    expect(document.head.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(
      "dark",
    );
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");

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

    // Hero headline, single Create account CTA (no topic input), no invite-only microcopy, and interactive HeroBranchingPath simulation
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
    expect((heroSection as HTMLElement).querySelectorAll("img")).toHaveLength(0);

    const heroBranching = (heroSection as HTMLElement).querySelector(
      '[data-slot="hero-branching-path"]',
    ) as HTMLElement | null;
    expect(heroBranching).not.toBeNull();
    expect(heroBranching).toHaveAttribute("data-stage", "start");

    const desktopCanvas = (heroBranching as HTMLElement).querySelector(
      '[data-slot="hero-branching-desktop"]',
    ) as HTMLElement | null;
    expect(desktopCanvas).not.toBeNull();
    expect(
      (desktopCanvas as HTMLElement).querySelectorAll('[data-slot="hero-branch-node"]'),
    ).toHaveLength(4);
    expect(within(desktopCanvas as HTMLElement).getByText("Foundations")).toBeInTheDocument();
    expect(within(desktopCanvas as HTMLElement).getByText("Core Theory")).toBeInTheDocument();
    expect(within(desktopCanvas as HTMLElement).getByText("Applied Practice")).toBeInTheDocument();
    expect(within(desktopCanvas as HTMLElement).getByText("Capstone Project")).toBeInTheDocument();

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

  it("updates node states, strict-AND Prerequisite counts, active edges, caption, and pauses autoplay across HeroBranchingPath stages", async () => {
    mockAuthSession(null);
    mockAuthConfig(false);

    const { user } = await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    const simulation = document.querySelector(
      '[data-slot="hero-branching-path"]',
    ) as HTMLElement | null;
    expect(simulation).not.toBeNull();
    const sim = simulation as HTMLElement;

    const desktopCanvas = sim.querySelector(
      '[data-slot="hero-branching-desktop"]',
    ) as HTMLElement | null;
    expect(desktopCanvas).not.toBeNull();
    const desktop = desktopCanvas as HTMLElement;

    const getNode = (id: "ch-1" | "ch-2a" | "ch-2b" | "ch-3") => {
      const node = desktop.querySelector(`[data-chapter-id="${id}"]`) as HTMLElement | null;
      expect(node).not.toBeNull();
      return node as HTMLElement;
    };
    const getActiveEdgeStates = () =>
      Array.from(desktop.querySelectorAll("path[data-edge-active]")).map((el) =>
        el.getAttribute("data-edge-active"),
      );

    // Initial "Start" stage: autoplaying, Ch. 1 in-progress, Branches & Capstone locked (0/2), 0 active edges
    expect(sim).toHaveAttribute("data-stage", "start");
    expect(
      within(sim).getByText("Complete Chapter 1 to unlock the branching Path."),
    ).toBeInTheDocument();
    expect(
      within(sim).getByRole("button", { name: "Pause branching simulation" }),
    ).toBeInTheDocument();
    expect(getNode("ch-1")).toHaveAttribute("data-chapter-status", "in-progress");
    expect(getNode("ch-2a")).toHaveAttribute("data-chapter-status", "locked");
    expect(getNode("ch-2b")).toHaveAttribute("data-chapter-status", "locked");
    expect(getNode("ch-3")).toHaveAttribute("data-chapter-status", "locked");
    expect(within(getNode("ch-3")).getByText("0/2")).toBeInTheDocument();
    expect(getActiveEdgeStates()).toEqual(["false", "false", "false", "false"]);

    // Stage "Fork": Ch. 1 completes, both parallel Branches unlock, Capstone stays locked at 0/2, autoplay pauses
    await user.click(within(sim).getByRole("button", { name: "Fork" }));
    expect(sim).toHaveAttribute("data-stage", "fork");
    expect(within(sim).getByRole("button", { name: "Fork" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      within(sim).getByText("Chapter 1 complete. Two parallel Branches unlock at once."),
    ).toBeInTheDocument();
    expect(
      within(sim).getByRole("button", { name: "Play branching simulation" }),
    ).toBeInTheDocument();
    expect(getNode("ch-1")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-2a")).toHaveAttribute("data-chapter-status", "available");
    expect(getNode("ch-2b")).toHaveAttribute("data-chapter-status", "available");
    expect(getNode("ch-3")).toHaveAttribute("data-chapter-status", "locked");
    expect(within(getNode("ch-3")).getByText("0/2")).toBeInTheDocument();
    expect(getActiveEdgeStates()).toEqual(["true", "true", "false", "false"]);

    // Stage "Branch A": Core Theory finishes, Capstone remains locked at 1/2 Prerequisites (strict-AND), 3 edges active
    await user.click(within(sim).getByRole("button", { name: "Branch A" }));
    expect(sim).toHaveAttribute("data-stage", "branch-a");
    expect(
      within(sim).getByText("Branch A done. Capstone waits until both Prerequisites finish (1/2)."),
    ).toBeInTheDocument();
    expect(getNode("ch-1")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-2a")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-2b")).toHaveAttribute("data-chapter-status", "in-progress");
    expect(getNode("ch-3")).toHaveAttribute("data-chapter-status", "locked");
    expect(within(getNode("ch-3")).getByText("1/2")).toBeInTheDocument();
    expect(getActiveEdgeStates()).toEqual(["true", "true", "true", "false"]);

    // Stage "Merge": Both Branches complete, Capstone unlocks (in-progress, no locked Prerequisites footer), all 4 edges active
    await user.click(within(sim).getByRole("button", { name: "Merge" }));
    expect(sim).toHaveAttribute("data-stage", "merge");
    expect(
      within(sim).getByText("Both Branches finished (2/2). Capstone Chapter unlocks."),
    ).toBeInTheDocument();
    expect(getNode("ch-1")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-2a")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-2b")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-3")).toHaveAttribute("data-chapter-status", "in-progress");
    expect(within(getNode("ch-3")).queryByText("Prerequisites")).toBeNull();
    expect(getActiveEdgeStates()).toEqual(["true", "true", "true", "true"]);

    // Stage "Complete": All 4 Chapters completed, all 4 edges active
    await user.click(within(sim).getByRole("button", { name: "Complete" }));
    expect(sim).toHaveAttribute("data-stage", "complete");
    expect(
      within(sim).getByText("Path complete. Every Chapter and Prerequisite verified."),
    ).toBeInTheDocument();
    expect(getNode("ch-1")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-2a")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-2b")).toHaveAttribute("data-chapter-status", "completed");
    expect(getNode("ch-3")).toHaveAttribute("data-chapter-status", "completed");
    expect(getActiveEdgeStates()).toEqual(["true", "true", "true", "true"]);
  });

  it("jumps to a Chapter's target stage on direct node click and toggles Pause/Play cleanly", async () => {
    mockAuthSession(null);
    mockAuthConfig(false);

    const { user } = await renderAppRoutes({
      initialEntries: ["/"],
      user: null,
    });

    const simulation = document.querySelector(
      '[data-slot="hero-branching-path"]',
    ) as HTMLElement | null;
    expect(simulation).not.toBeNull();
    const sim = simulation as HTMLElement;

    const desktop = sim.querySelector('[data-slot="hero-branching-desktop"]') as HTMLElement;

    // Toggle Pause -> Play -> Pause
    await user.click(within(sim).getByRole("button", { name: "Pause branching simulation" }));
    const playButton = within(sim).getByRole("button", { name: "Play branching simulation" });
    expect(playButton).toHaveTextContent("Play");

    await user.click(playButton);
    const pauseButton = within(sim).getByRole("button", { name: "Pause branching simulation" });
    expect(pauseButton).toHaveTextContent("Pause");

    // Clicking Capstone Project node directly jumps to Complete stage and pauses autoplay
    const capstoneNode = desktop.querySelector('[data-chapter-id="ch-3"]') as HTMLElement;
    await user.click(capstoneNode);
    expect(sim).toHaveAttribute("data-stage", "complete");
    expect(
      within(sim).getByText("Path complete. Every Chapter and Prerequisite verified."),
    ).toBeInTheDocument();
    expect(
      within(sim).getByRole("button", { name: "Play branching simulation" }),
    ).toBeInTheDocument();
    expect(capstoneNode).toHaveAttribute("data-chapter-status", "completed");

    // Clicking Core Theory node jumps to Branch A stage
    const coreTheoryNode = desktop.querySelector('[data-chapter-id="ch-2a"]') as HTMLElement;
    await user.click(coreTheoryNode);
    expect(sim).toHaveAttribute("data-stage", "branch-a");
    expect(
      within(sim).getByText("Branch A done. Capstone waits until both Prerequisites finish (1/2)."),
    ).toBeInTheDocument();
  });
});
