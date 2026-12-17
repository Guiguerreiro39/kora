import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };

describe("app shell multi-Path navigation and switcher", () => {
  it("lists active Paths with compact progress counts, displays global XP and Streak, and switches cleanly between Paths across Today, Path, and Badges tabs", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
    });

    // Landing on / stays on permanent Home (no redirect) with Home active in desktop & mobile nav
    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome back, Learner" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");

    // Desktop sidebar Path switcher shows Home first + both active Paths with compact counts
    const pathsNav = screen.getByRole("navigation", { name: "Paths" });
    const sidebarHomeLink = within(pathsNav).getByRole("link", { name: /^Home$/i });
    const appSecLink = within(pathsNav).getByRole("link", { name: /Application Security/i });
    const rustLink = within(pathsNav).getByRole("link", { name: /Rust Systems/i });
    expect(sidebarHomeLink).toHaveAttribute("href", "/");
    expect(sidebarHomeLink).toHaveAttribute("aria-current", "page");
    expect(appSecLink).toHaveTextContent("2/7");
    expect(appSecLink).not.toHaveAttribute("aria-current", "page");
    expect(rustLink).toHaveTextContent("1/2");
    expect(within(pathsNav).getByRole("link", { name: /New Path/i })).toHaveAttribute(
      "href",
      "/new",
    );

    // Outside a Path (/), mobile bottom tab bar renders 3 tabs: Home | New Path | Settings
    const mobileNav = screen.getByRole("navigation", { name: "Primary" });
    expect(
      within(mobileNav)
        .getAllByRole("link")
        .map((link) => link.textContent?.trim()),
    ).toEqual(["Home", "New Path", "Settings"]);
    expect(within(mobileNav).getByRole("link", { name: /^Home$/i })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Sidebar displays global XP (100 + 50 = 150 XP) and global Streak (4 weeks)
    const globalTotals = screen.getByLabelText("Global totals");
    expect(within(globalTotals).getByText("150 XP")).toBeInTheDocument();
    expect(within(globalTotals).getByText("4")).toBeInTheDocument();

    // Navigate into Application Security from sidebar
    await user.click(appSecLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec");
    });
    expect(appSecLink).toHaveAttribute("aria-current", "page");
    expect(sidebarHomeLink).not.toHaveAttribute("aria-current", "page");

    // Inside a Path, mobile bottom tab bar switches to 4 tabs: Home | Today | Path | Settings
    expect(
      within(mobileNav)
        .getAllByRole("link")
        .map((link) => link.textContent?.trim()),
    ).toEqual(["Home", "Today", "Path", "Settings"]);
    expect(within(mobileNav).getByRole("link", { name: /^Today$/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(mobileNav).getByRole("link", { name: /^Home$/i })).not.toHaveAttribute(
      "aria-current",
      "page",
    );

    // Active Path shows Path-scoped tabs (Today, Path, Badges)
    const tabsNav = screen.getByRole("navigation", { name: "Path views" });
    expect(within(tabsNav).getByRole("link", { name: /Today/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await waitFor(() => {
      expect(within(tabsNav).getByRole("link", { name: /Path/i })).toHaveTextContent("2/7");
      expect(within(tabsNav).getByRole("link", { name: /Badges/i })).toHaveTextContent("1/4");
    });

    // Switch to Rust Systems via sidebar switcher
    await user.click(rustLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Ownership & Borrowing" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Build an Async TCP Echo Server")).toBeInTheDocument();
    expect(within(tabsNav).getByRole("link", { name: /Path/i })).toHaveTextContent("1/2");

    // Navigate to Path outline tab on Rust Systems
    await user.click(within(tabsNav).getByRole("link", { name: /Path/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/plan");
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Rust Systems" }),
    ).toBeInTheDocument();

    // Navigate to Badges tab on Rust Systems
    await user.click(within(tabsNav).getByRole("link", { name: /Badges/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/badges");
    });
    expect(await screen.findByText("1 of 3 earned in Rust Systems.")).toBeInTheDocument();
  });

  it("renders a clean zero-Path Home prompting newly registered Learners with zero Paths to start their first Path", async () => {
    installFakeProgressServer([]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome, Learner" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");

    const pathsNav = screen.getByRole("navigation", { name: "Paths" });
    expect(within(pathsNav).getByText("No active Paths")).toBeInTheDocument();

    const globalTotals = screen.getByLabelText("Global totals");
    expect(within(globalTotals).getByText("0 XP")).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Customize pace & level first" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
    });
    expect(await screen.findByRole("heading", { level: 1, name: "New Path" })).toBeInTheDocument();
  });

  it("provides a visible-on-focus skip-to-main-content link that moves focus to the main landmark", async () => {
    installFakeProgressServer([progressFixture]);

    const { user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    const skipLink = screen.getByRole("link", { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(skipLink).toHaveClass("sr-only", "focus:not-sr-only");
    expect(document.getElementById("main-content")).not.toBeNull();

    await user.click(skipLink);
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("opens a 44px-triggered dismissible slide-down mobile Path switcher sheet with overscroll containment", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Switch Path" });
    expect(trigger).toHaveClass("min-h-[var(--hit)]");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    // Opens dismissible slide-down sheet with overscroll-contain
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const sheet = await screen.findByRole("dialog", { name: /switch path/i });
    expect(sheet).toHaveClass("overscroll-contain");
    expect(within(sheet).getByRole("link", { name: /application security/i })).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: /rust systems/i })).toBeInTheDocument();

    // Esc dismisses the sheet
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /switch path/i })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    // Reopen and dismiss by clicking the backdrop overlay
    await user.click(trigger);
    await screen.findByRole("dialog", { name: /switch path/i });
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    expect(overlay).not.toBeNull();
    await user.click(overlay as Element);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /switch path/i })).not.toBeInTheDocument();
    });

    // Reopen and switch Path via sheet
    await user.click(trigger);
    const reopenedSheet = await screen.findByRole("dialog", { name: /switch path/i });
    await user.click(within(reopenedSheet).getByRole("link", { name: /rust systems/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
      expect(screen.queryByRole("dialog", { name: /switch path/i })).not.toBeInTheDocument();
    });
  });

  it("marks desktop sidebar 'New Path' active only on fresh /new and /new?topic= routes, keeping Draft active state exclusive on /new?intakeId=", async () => {
    installFakeProgressServer([]);
    server.use(
      http.get("*/api/v1/intakes", () =>
        HttpResponse.json({
          intakes: [
            {
              id: "intake-123",
              topic: "Kubernetes security",
              status: "in_progress",
              messageCount: 2,
              hasDraftPath: false,
              draftPathTitle: null,
              generationStatus: "idle",
              generationAttempts: 0,
              generationError: null,
              generationStartedAt: null,
              createdAt: "2026-12-01T10:00:00.000Z",
              updatedAt: "2026-12-01T10:00:00.000Z",
            },
          ],
        }),
      ),
      http.get("*/api/v1/intakes/intake-123", () =>
        HttpResponse.json({
          id: "intake-123",
          topic: "Kubernetes security",
          status: "in_progress",
          messages: [
            {
              id: "msg-1",
              role: "assistant",
              content: "What is your background with Kubernetes?",
              orderIndex: 0,
              createdAt: "2026-12-01T10:00:00.000Z",
            },
          ],
          draftPath: null,
          generationStatus: "idle",
          generationAttempts: 0,
          generationError: null,
          generationStartedAt: null,
          startedPathId: null,
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-01T10:00:00.000Z",
        }),
      ),
    );

    const { router } = await renderAppRoutes({
      initialEntries: ["/new?topic=Kubernetes%20security"],
      user: learner,
    });

    await screen.findByRole("heading", { name: "New Path" });

    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    const sidebarNewPath = within(sidebarNav).getByRole("link", { name: /^New Path$/i });
    const mobileNav = screen.getByRole("navigation", { name: "Primary" });
    const mobileNewPath = within(mobileNav).getByRole("link", { name: /^New Path$/i });

    expect(sidebarNewPath).toHaveAttribute("aria-current", "page");
    expect(sidebarNewPath.querySelector("svg")).toHaveClass("text-accent");
    expect(mobileNewPath).toHaveAttribute("aria-current", "page");

    // Plain /new without search params also keeps desktop New Path active
    await act(async () => {
      await router.navigate({ to: "/new" });
    });
    expect(sidebarNewPath).toHaveAttribute("aria-current", "page");
    expect(sidebarNewPath.querySelector("svg")).toHaveClass("text-accent");

    // Viewing/resuming a Draft on /new?intakeId=... highlights ONLY the matching Draft in the desktop sidebar
    const draftLink = await within(sidebarNav).findByRole("link", {
      name: /Kubernetes security/i,
    });
    await act(async () => {
      await router.navigate({ to: "/new", search: { intakeId: "intake-123" } });
    });
    await screen.findByRole("heading", { name: "Intake: Kubernetes security" });

    expect(sidebarNewPath).not.toHaveAttribute("aria-current", "page");
    expect(sidebarNewPath).not.toHaveAttribute("data-status", "active");
    expect(sidebarNewPath.querySelector("svg")).not.toHaveClass("text-accent");
    expect(draftLink).toHaveAttribute("aria-current", "page");
    const activeLinksInSidebar = Array.from(sidebarNav.querySelectorAll('a[aria-current="page"]'));
    expect(activeLinksInSidebar).toHaveLength(1);
    expect(activeLinksInSidebar[0]).toBe(draftLink);
    expect(mobileNewPath).toHaveAttribute("aria-current", "page");
  });

  it("bounds app-shell to min-h-dvh and keeps the desktop sidebar sticky to full viewport height", async () => {
    installFakeProgressServer([progressFixture]);

    const { container } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    await screen.findByRole("heading", { name: "Learn the attacks" });

    const shell = container.querySelector('[data-slot="app-shell"]');
    const sidebar = container.querySelector("aside");
    expect(shell).toHaveClass("min-h-dvh");
    expect(sidebar).toHaveClass("sticky", "top-0", "md:h-dvh", "md:self-start");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("surfaces all unfinished Intakes under sidebar Drafts in server order with 4 status icons/labels, links to /new?intakeId=<id>, and no Discard button", async () => {
    installFakeProgressServer([progressFixture]);
    const intakesPayload = {
      intakes: [
        {
          id: "draft-gen-1",
          topic: "Kubernetes Security",
          status: "in_progress",
          messageCount: 3,
          hasDraftPath: false,
          draftPathTitle: null,
          generationStatus: "generating",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: "2026-12-05T12:00:00.000Z",
          createdAt: "2026-12-05T11:55:00.000Z",
          updatedAt: "2026-12-05T12:00:00.000Z",
        },
        {
          id: "draft-ready-2",
          topic: "Rust Async",
          status: "in_progress",
          messageCount: 4,
          hasDraftPath: true,
          draftPathTitle: "Rust Async Internals",
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
          createdAt: "2026-12-05T11:40:00.000Z",
          updatedAt: "2026-12-05T11:45:00.000Z",
        },
        {
          id: "draft-failed-3",
          topic: "WebAssembly Sandboxing",
          status: "in_progress",
          messageCount: 2,
          hasDraftPath: false,
          draftPathTitle: null,
          generationStatus: "failed",
          generationAttempts: 3,
          generationError: "Timed out",
          generationStartedAt: null,
          createdAt: "2026-12-05T11:30:00.000Z",
          updatedAt: "2026-12-05T11:35:00.000Z",
        },
        {
          id: "draft-clarify-4",
          topic: "Pre-gen Clarifying Topic",
          status: "in_progress",
          messageCount: 1,
          hasDraftPath: false,
          draftPathTitle: null,
          generationStatus: "idle",
          generationAttempts: 0,
          generationError: null,
          generationStartedAt: null,
          createdAt: "2026-12-05T11:20:00.000Z",
          updatedAt: "2026-12-05T11:20:00.000Z",
        },
      ],
    };

    server.use(
      http.get("http://localhost:9999/api/v1/intakes", () => HttpResponse.json(intakesPayload)),
      http.get("http://localhost:3000/api/v1/intakes", () => HttpResponse.json(intakesPayload)),
      http.get("http://localhost:3001/api/v1/intakes", () => HttpResponse.json(intakesPayload)),
      http.get("/api/v1/intakes", () => HttpResponse.json(intakesPayload)),
      http.get("*/api/v1/intakes/draft-ready-2", () =>
        HttpResponse.json({
          id: "draft-ready-2",
          topic: "Rust Async",
          status: "in_progress",
          messages: [],
          draftPath: {
            title: "Rust Async Internals",
            description: "Learn async Rust",
            chapters: [
              {
                title: "Futures",
                description: "Future fundamentals",
                steps: [
                  {
                    title: "Poll trait",
                    studyBriefMarkdown: "Study Poll",
                    completionMode: "manual",
                    resources: [
                      {
                        title: "Async Book",
                        url: "https://rust-lang.github.io/async-book/",
                        kind: "article",
                        ogImageUrl: null,
                      },
                    ],
                  },
                ],
              },
            ],
          },
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
          startedPathId: null,
          createdAt: "2026-12-05T11:40:00.000Z",
          updatedAt: "2026-12-05T11:45:00.000Z",
        }),
      ),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    const draftSection = await screen.findByRole("region", { name: "Drafts" });
    expect(screen.queryByRole("region", { name: "Draft Paths" })).not.toBeInTheDocument();

    const draftLinks = within(draftSection).getAllByRole("link");
    expect(draftLinks).toHaveLength(4);
    expect(draftLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/new?intakeId=draft-gen-1",
      "/new?intakeId=draft-ready-2",
      "/new?intakeId=draft-failed-3",
      "/new?intakeId=draft-clarify-4",
    ]);

    const genLink = within(draftSection).getByRole("link", { name: /Kubernetes Security/i });
    const readyLink = within(draftSection).getByRole("link", { name: /Rust Async/i });
    const failedLink = within(draftSection).getByRole("link", { name: /WebAssembly Sandboxing/i });
    const clarifyLink = within(draftSection).getByRole("link", {
      name: /Pre-gen Clarifying Topic/i,
    });

    expect(genLink).toHaveAttribute("href", "/new?intakeId=draft-gen-1");
    expect(genLink).toHaveAttribute("title", "Kubernetes Security (Generating)");
    expect(genLink).toHaveTextContent("(Generating)");
    expect(genLink.querySelector(".kora-spinner")).not.toBeNull();
    expect(genLink.querySelector('[data-status="generating"]')).not.toBeNull();

    expect(readyLink).toHaveAttribute("href", "/new?intakeId=draft-ready-2");
    expect(readyLink).toHaveAttribute("title", "Rust Async (Ready)");
    expect(readyLink).toHaveTextContent("(Ready)");
    expect(readyLink.querySelector('[data-status="ready"]')).not.toBeNull();

    expect(failedLink).toHaveAttribute("href", "/new?intakeId=draft-failed-3");
    expect(failedLink).toHaveAttribute("title", "WebAssembly Sandboxing (Failed)");
    expect(failedLink).toHaveTextContent("(Failed)");
    expect(failedLink.querySelector('[data-status="failed"]')).toHaveClass("text-alarm");

    expect(clarifyLink).toHaveAttribute("href", "/new?intakeId=draft-clarify-4");
    expect(clarifyLink).toHaveAttribute("title", "Pre-gen Clarifying Topic (Clarifying)");
    expect(clarifyLink).toHaveTextContent("(Clarifying)");
    expect(clarifyLink.querySelector('[data-status="clarifying"]')).toHaveClass("text-pencil");

    expect(
      within(draftSection).queryByRole("button", { name: /discard|delete/i }),
    ).not.toBeInTheDocument();

    await user.click(readyLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
      expect(router.state.location.search).toEqual({ intakeId: "draft-ready-2" });
    });
    expect(readyLink).toHaveAttribute("aria-current", "page");
    expect(genLink).not.toHaveAttribute("aria-current", "page");
  });

  it("hides the sidebar Drafts section completely when there are zero unfinished Intakes", async () => {
    installFakeProgressServer([progressFixture]);
    const emptyIntakes = { intakes: [] };

    server.use(
      http.get("http://localhost:9999/api/v1/intakes", () => HttpResponse.json(emptyIntakes)),
      http.get("http://localhost:3000/api/v1/intakes", () => HttpResponse.json(emptyIntakes)),
      http.get("http://localhost:3001/api/v1/intakes", () => HttpResponse.json(emptyIntakes)),
      http.get("/api/v1/intakes", () => HttpResponse.json(emptyIntakes)),
    );

    await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    await screen.findByRole("heading", { name: "Learn the attacks" });
    expect(screen.queryByRole("region", { name: "Drafts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Drafts" })).not.toBeInTheDocument();
  });

  it("renders mobile Switch Path trigger and Drafts in the mobile sheet even when active Paths is empty", async () => {
    installFakeProgressServer([]);
    const intakesPayload = {
      intakes: [
        {
          id: "draft-mobile-1",
          topic: "Mobile Threat Modeling",
          status: "in_progress",
          messageCount: 3,
          hasDraftPath: true,
          draftPathTitle: "Mobile Threat Modeling",
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
          createdAt: "2026-12-05T11:40:00.000Z",
          updatedAt: "2026-12-05T11:45:00.000Z",
        },
        {
          id: "draft-mobile-2",
          topic: "Zero Trust Networks",
          status: "in_progress",
          messageCount: 2,
          hasDraftPath: false,
          draftPathTitle: null,
          generationStatus: "generating",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: "2026-12-05T12:00:00.000Z",
          createdAt: "2026-12-05T11:55:00.000Z",
          updatedAt: "2026-12-05T12:00:00.000Z",
        },
        {
          id: "draft-mobile-3",
          topic: "Threat Intel Basics",
          status: "in_progress",
          messageCount: 1,
          hasDraftPath: false,
          draftPathTitle: null,
          generationStatus: "idle",
          generationAttempts: 0,
          generationError: null,
          generationStartedAt: null,
          createdAt: "2026-12-05T11:30:00.000Z",
          updatedAt: "2026-12-05T11:30:00.000Z",
        },
      ],
    };

    server.use(
      http.get("http://localhost:9999/api/v1/intakes", () => HttpResponse.json(intakesPayload)),
      http.get("http://localhost:3000/api/v1/intakes", () => HttpResponse.json(intakesPayload)),
      http.get("http://localhost:3001/api/v1/intakes", () => HttpResponse.json(intakesPayload)),
      http.get("/api/v1/intakes", () => HttpResponse.json(intakesPayload)),
      http.get("*/api/v1/intakes/draft-mobile-1", () =>
        HttpResponse.json({
          id: "draft-mobile-1",
          topic: "Mobile Threat Modeling",
          status: "in_progress",
          messages: [],
          draftPath: {
            title: "Mobile Threat Modeling",
            description: "Threat modeling",
            chapters: [
              {
                title: "Basics",
                description: "Basics",
                steps: [
                  {
                    title: "STRIDE",
                    studyBriefMarkdown: "Study STRIDE",
                    completionMode: "manual",
                    resources: [
                      {
                        title: "OWASP",
                        url: "https://owasp.org/",
                        kind: "article",
                        ogImageUrl: null,
                      },
                    ],
                  },
                ],
              },
            ],
          },
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
          startedPathId: null,
          createdAt: "2026-12-05T11:40:00.000Z",
          updatedAt: "2026-12-05T11:45:00.000Z",
        }),
      ),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
    });

    const trigger = await screen.findByRole("button", { name: "Switch Path" });
    expect(trigger).toHaveTextContent("Drafts");
    await user.click(trigger);

    const sheet = await screen.findByRole("dialog", { name: /switch path/i });
    expect(sheet).toHaveAttribute("data-slot", "mobile-path-sheet");
    expect(within(sheet).getByText("Drafts")).toBeInTheDocument();

    const readyDraftLink = within(sheet).getByRole("link", { name: /Mobile Threat Modeling/i });
    const genDraftLink = within(sheet).getByRole("link", { name: /Zero Trust Networks/i });
    const clarifyDraftLink = within(sheet).getByRole("link", { name: /Threat Intel Basics/i });
    expect(readyDraftLink).toHaveAttribute("href", "/new?intakeId=draft-mobile-1");
    expect(readyDraftLink).toHaveTextContent("Ready");
    expect(readyDraftLink.querySelector('[data-status="ready"]')).not.toBeNull();
    expect(genDraftLink).toHaveTextContent("Generating");
    expect(genDraftLink.querySelector('[data-status="generating"]')).not.toBeNull();
    expect(clarifyDraftLink).toHaveAttribute("href", "/new?intakeId=draft-mobile-3");
    expect(clarifyDraftLink).toHaveTextContent("Clarifying");
    expect(clarifyDraftLink.querySelector('[data-status="clarifying"]')).not.toBeNull();

    await user.click(readyDraftLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
      expect(router.state.location.search).toEqual({ intakeId: "draft-mobile-1" });
      expect(screen.queryByRole("dialog", { name: /switch path/i })).not.toBeInTheDocument();
    });
  });

  it("polls active intakes every 3s while generating, stops when settled, suppresses initial-load toasts, and fires Review HUD on off-screen completion", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installFakeProgressServer([progressFixture]);

    let intakesCalls = 0;
    const baseReady = {
      id: "draft-already-ready",
      topic: "Already Ready Topic",
      status: "in_progress" as const,
      messageCount: 3,
      hasDraftPath: true,
      draftPathTitle: "Already Ready Topic",
      generationStatus: "idle" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:05:00.000Z",
    };
    const baseAlreadyFailed = {
      id: "draft-already-failed",
      topic: "Already Failed Topic",
      status: "in_progress" as const,
      messageCount: 2,
      hasDraftPath: false,
      draftPathTitle: null,
      generationStatus: "failed" as const,
      generationAttempts: 3,
      generationError: "Timed out",
      generationStartedAt: null,
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:05:00.000Z",
    };
    const generatingDraft = {
      id: "draft-bg-1",
      topic: "GraphQL Security",
      status: "in_progress" as const,
      messageCount: 3,
      hasDraftPath: false,
      draftPathTitle: null,
      generationStatus: "generating" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: new Date().toISOString(),
      createdAt: "2026-12-05T11:55:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    const handler = () => {
      intakesCalls += 1;
      if (intakesCalls <= 2) {
        return HttpResponse.json({
          intakes: [baseReady, baseAlreadyFailed, generatingDraft],
        });
      }
      return HttpResponse.json({
        intakes: [
          baseReady,
          baseAlreadyFailed,
          {
            ...generatingDraft,
            hasDraftPath: true,
            draftPathTitle: "GraphQL Security",
            generationStatus: "idle" as const,
            generationStartedAt: null,
          },
        ],
      });
    };

    server.use(
      http.get("http://localhost:9999/api/v1/intakes", handler),
      http.get("http://localhost:3000/api/v1/intakes", handler),
      http.get("http://localhost:3001/api/v1/intakes", handler),
      http.get("/api/v1/intakes", handler),
      http.get("*/api/v1/intakes/draft-bg-1", () =>
        HttpResponse.json({
          id: "draft-bg-1",
          topic: "GraphQL Security",
          status: "in_progress",
          messages: [],
          draftPath: {
            title: "GraphQL Security",
            description: "Secure GraphQL APIs",
            chapters: [
              {
                title: "Depth Limiting",
                description: "Prevent DoS",
                steps: [
                  {
                    title: "Query Complexity",
                    studyBriefMarkdown: "Study complexity",
                    completionMode: "manual",
                    resources: [
                      {
                        title: "OWASP GraphQL",
                        url: "https://owasp.org/",
                        kind: "article",
                        ogImageUrl: null,
                      },
                    ],
                  },
                ],
              },
            ],
          },
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
          startedPathId: null,
          createdAt: "2026-12-05T11:55:00.000Z",
          updatedAt: "2026-12-05T12:00:00.000Z",
        }),
      ),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    await screen.findByRole("heading", { name: "Learn the attacks" });
    const draftSection = await screen.findByRole("region", { name: "Drafts" });
    expect(
      within(draftSection).getByRole("link", { name: /GraphQL Security/i }),
    ).toBeInTheDocument();

    // Initial load must NOT trigger HUD for already-ready or already-failed Draft Paths
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(intakesCalls).toBe(1);

    // 3s later -> poll #1 (still generating, still no HUD)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(intakesCalls).toBe(2);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    // Another 3s -> poll #2 (settled to ready -> fires Review HUD)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(intakesCalls).toBe(3);

    const hud = await screen.findByRole("status");
    expect(hud).toHaveTextContent(/Draft Path ready: GraphQL Security/i);
    const reviewButton = within(hud).getByRole("button", { name: "Review" });

    // Advance 9s without clicking (actually hover/check polling stopped before auto-dismiss, wait: 9s would auto-dismiss HUD at 5s! Let's click Review first, then check polling stopped!)
    await user.click(reviewButton);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
      expect(router.state.location.search).toEqual({ intakeId: "draft-bg-1" });
    });
    expect(
      await screen.findByRole("heading", { name: /Intake: GraphQL Security/i }),
    ).toBeInTheDocument();

    // Polling stopped completely once none are generating
    const callsAtStop = intakesCalls;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9000);
    });
    expect(intakesCalls).toBe(callsAtStop);
  });

  it("fires View HUD when an off-screen Draft Path transitions from generating to failed and navigates on click", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installFakeProgressServer([progressFixture]);

    let intakesCalls = 0;
    const generatingDraft = {
      id: "draft-fail-bg",
      topic: "Kernel Fuzzing",
      status: "in_progress" as const,
      messageCount: 3,
      hasDraftPath: false,
      draftPathTitle: null,
      generationStatus: "generating" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: new Date().toISOString(),
      createdAt: "2026-12-05T11:55:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    const handler = () => {
      intakesCalls += 1;
      if (intakesCalls === 1) {
        return HttpResponse.json({ intakes: [generatingDraft] });
      }
      return HttpResponse.json({
        intakes: [
          {
            ...generatingDraft,
            generationStatus: "failed" as const,
            generationAttempts: 3,
            generationError: "Generation failed after 3 attempts.",
            generationStartedAt: null,
          },
        ],
      });
    };

    server.use(
      http.get("http://localhost:9999/api/v1/intakes", handler),
      http.get("http://localhost:3000/api/v1/intakes", handler),
      http.get("http://localhost:3001/api/v1/intakes", handler),
      http.get("/api/v1/intakes", handler),
      http.get("*/api/v1/intakes/draft-fail-bg", () =>
        HttpResponse.json({
          id: "draft-fail-bg",
          topic: "Kernel Fuzzing",
          status: "in_progress",
          messages: [],
          draftPath: null,
          generationStatus: "failed",
          generationAttempts: 3,
          generationError: "Generation failed after 3 attempts.",
          generationStartedAt: null,
          startedPathId: null,
          createdAt: "2026-12-05T11:55:00.000Z",
          updatedAt: "2026-12-05T12:00:00.000Z",
        }),
      ),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    await screen.findByRole("region", { name: "Drafts" });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    const hud = await screen.findByRole("status");
    expect(hud).toHaveTextContent(/Draft Path failed: Kernel Fuzzing/i);
    await user.click(within(hud).getByRole("button", { name: "View" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
      expect(router.state.location.search).toEqual({ intakeId: "draft-fail-bg" });
    });
    expect(
      await screen.findByRole("heading", { name: /Intake: Kernel Fuzzing/i }),
    ).toBeInTheDocument();
  });

  it("does not fire a HUD toast when the Learner is already viewing /new?intakeId=<id>", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installFakeProgressServer([progressFixture]);

    let settled = false;
    const generatingDraft = {
      id: "draft-on-screen",
      topic: "Supply Chain Security",
      status: "in_progress" as const,
      messageCount: 3,
      hasDraftPath: false,
      draftPathTitle: null,
      generationStatus: "generating" as const,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: new Date().toISOString(),
      createdAt: "2026-12-05T11:55:00.000Z",
      updatedAt: "2026-12-05T12:00:00.000Z",
    };

    const listHandler = () =>
      HttpResponse.json({
        intakes: [
          settled
            ? {
                ...generatingDraft,
                hasDraftPath: true,
                draftPathTitle: "Supply Chain Security",
                generationStatus: "idle" as const,
                generationStartedAt: null,
              }
            : generatingDraft,
        ],
      });

    server.use(
      http.get("http://localhost:9999/api/v1/intakes", listHandler),
      http.get("http://localhost:3000/api/v1/intakes", listHandler),
      http.get("http://localhost:3001/api/v1/intakes", listHandler),
      http.get("/api/v1/intakes", listHandler),
      http.get("*/api/v1/intakes/draft-on-screen", () =>
        HttpResponse.json({
          id: "draft-on-screen",
          topic: "Supply Chain Security",
          status: "in_progress",
          messages: [],
          draftPath: settled
            ? {
                title: "Supply Chain Security",
                description: "Secure builds",
                chapters: [
                  {
                    title: "SBOM",
                    description: "SBOM basics",
                    steps: [
                      {
                        title: "SLSA",
                        studyBriefMarkdown: "Study SLSA",
                        completionMode: "manual",
                        resources: [
                          {
                            title: "SLSA",
                            url: "https://slsa.dev/",
                            kind: "article",
                            ogImageUrl: null,
                          },
                        ],
                      },
                    ],
                  },
                ],
              }
            : null,
          generationStatus: settled ? "idle" : "generating",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: settled ? null : generatingDraft.generationStartedAt,
          startedPathId: null,
          createdAt: "2026-12-05T11:55:00.000Z",
          updatedAt: "2026-12-05T12:00:00.000Z",
        }),
      ),
    );

    const { router } = await renderAppRoutes({
      initialEntries: ["/new?intakeId=draft-on-screen"],
      user: learner,
    });

    expect(await screen.findByText(/building your draft path/i)).toBeInTheDocument();

    settled = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(await screen.findByText("SBOM")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    // Navigating away after it settled must not fire a delayed toast either
    await act(async () => {
      await router.navigate({ params: { pathId: "path-appsec" }, to: "/paths/$pathId" });
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("renders a clipped decorative app-canvas backdrop and architectural accent active states across desktop sidebar and mobile bottom tab bar", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);

    const { container, user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: learner,
    });

    await screen.findByRole("heading", { level: 1, name: "Welcome back, Learner" });

    // Clipped decorative backdrop inside app-shell-main without participating in flex/document flow
    const shellMain = container.querySelector('[data-slot="app-shell-main"]') as HTMLElement | null;
    const backdrop = container.querySelector(
      '[data-slot="app-canvas-backdrop"]',
    ) as HTMLElement | null;
    const shellInner = container.querySelector(
      '[data-slot="app-shell-inner"]',
    ) as HTMLElement | null;

    expect(shellMain).toHaveClass("relative", "overflow-x-clip");
    expect(backdrop).not.toBeNull();
    expect(backdrop?.parentElement).toBe(shellMain);
    expect(backdrop).toHaveAttribute("aria-hidden", "true");
    expect(backdrop).toHaveClass("pointer-events-none", "absolute", "overflow-hidden");
    expect(backdrop?.querySelector(".kora-app-canvas-glow")).not.toBeNull();
    expect(backdrop?.querySelector(".kora-app-canvas-grid")).not.toBeNull();
    expect(shellInner).toHaveClass("relative");

    // Active Home in desktop sidebar uses accent-wash + accent hairline border
    const pathsNav = screen.getByRole("navigation", { name: "Paths" });
    const sidebarHome = within(pathsNav).getByRole("link", { name: /^Home$/i });
    const appSecLink = within(pathsNav).getByRole("link", { name: /Application Security/i });

    expect(sidebarHome).toHaveAttribute("aria-current", "page");
    expect(sidebarHome).toHaveClass(
      "aria-[current=page]:bg-accent-wash",
      "aria-[current=page]:border-accent-border",
    );
    expect(appSecLink).not.toHaveClass("bg-accent-wash");
    // Path progress track uses bg-rule with bg-accent fill
    expect(appSecLink.querySelector("span.bg-rule > span.bg-accent")).not.toBeNull();

    // Outside-Path mobile tab bar puts a decorative 2px accent top indicator strictly on Home
    const mobileNav = screen.getByRole("navigation", { name: "Primary" });
    const mobileHome = within(mobileNav).getByRole("link", { name: /^Home$/i });
    const mobileNewPath = within(mobileNav).getByRole("link", { name: /^New Path$/i });
    const mobileSettings = within(mobileNav).getByRole("link", { name: /^Settings$/i });

    const homeIndicator = mobileHome.querySelector('[data-slot="mobile-tab-indicator"]');
    expect(homeIndicator).not.toBeNull();
    expect(homeIndicator).toHaveAttribute("aria-hidden", "true");
    expect(homeIndicator).toHaveClass("bg-accent", "h-[2px]", "pointer-events-none");
    expect(mobileNewPath.querySelector('[data-slot="mobile-tab-indicator"]')).toBeNull();
    expect(mobileSettings.querySelector('[data-slot="mobile-tab-indicator"]')).toBeNull();

    // Navigate into an active Path: active Path link gains accent-wash + border-accent-border,
    // and mobile bottom tab bar shifts the 2px accent indicator onto Today
    await user.click(appSecLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec");
    });

    expect(appSecLink).toHaveAttribute("aria-current", "page");
    expect(appSecLink).toHaveClass("bg-accent-wash", "border-accent-border");

    const mobileToday = within(mobileNav).getByRole("link", { name: /^Today$/i });
    const mobilePath = within(mobileNav).getByRole("link", { name: /^Path$/i });
    expect(mobileHome.querySelector('[data-slot="mobile-tab-indicator"]')).toBeNull();
    expect(mobileToday.querySelector('[data-slot="mobile-tab-indicator"]')).not.toBeNull();
    expect(mobilePath.querySelector('[data-slot="mobile-tab-indicator"]')).toBeNull();

    // Navigate to Settings: indicator moves to Settings
    await user.click(within(mobileNav).getByRole("link", { name: /^Settings$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/settings");
    });
    const activeSettings = within(mobileNav).getByRole("link", { name: /^Settings$/i });
    expect(activeSettings.querySelector('[data-slot="mobile-tab-indicator"]')).not.toBeNull();
    expect(
      within(mobileNav)
        .getByRole("link", { name: /^Home$/i })
        .querySelector('[data-slot="mobile-tab-indicator"]'),
    ).toBeNull();
  });
});
