import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { APPEARANCE_STORAGE_KEY, resetAppearanceMemoryState } from "@/shared/lib/appearance";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  branchingProgressFixture,
  progressFixture,
  rustPathFixture,
} from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-qs-1", name: "Learner", email: "learner@example.com" };

const appSecWithIntake = {
  ...progressFixture,
  path: {
    ...progressFixture.path,
    intakeId: "intake-appsec-1",
  },
};

describe("Quick Switcher (⌘K / Ctrl+K) and keyboard shortcut guards", () => {
  afterEach(() => {
    window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    delete document.documentElement.dataset.theme;
    resetAppearanceMemoryState();
  });

  it("opens via ⌘K, Ctrl+K, and search triggers; filters Paths, Chapters, Steps, destinations, and Appearance; and navigates cleanly", async () => {
    installFakeProgressServer([appSecWithIntake, rustPathFixture]);

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    // Open with Cmd+K
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const dialog = await screen.findByRole("dialog", { name: /quick switcher/i });
    const searchInput = within(dialog).getByRole("combobox", { name: /jump to/i });
    expect(searchInput).toBeInTheDocument();
    expect(searchInput).toHaveClass(
      "outline-none",
      "focus:outline-none",
      "focus-visible:outline-none",
      "ring-0",
      "focus:ring-0",
    );

    // Lists active Paths with progress counts
    const listbox = within(dialog).getByRole("listbox");
    expect(
      within(listbox).getByRole("option", { name: /Application Security.*2\/7/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /Rust Systems.*1\/2/i }),
    ).toBeInTheDocument();

    // Lists current Path Chapters and Steps with completion / lock state
    expect(
      within(listbox).getByRole("option", { name: /^Learn the attacks/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /Apprentice labs: SQL injection.*Done/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /Apprentice labs: SSRF.*Current/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /Apprentice labs: XXE injection.*Locked/i }),
    ).toBeInTheDocument();

    // ArrowDown moves selection to the second option and updates aria-selected
    const initialOptions = within(listbox).getAllByRole("option");
    expect(initialOptions[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}");
    expect(initialOptions[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}");
    expect(initialOptions[0]).toHaveAttribute("aria-selected", "true");

    // Lists global destinations with Home first, including Original Intake when intakeId exists
    const destinationsGroup = within(listbox).getByText("Destinations").parentElement;
    expect(destinationsGroup).not.toBeNull();
    const destinationOptions = within(destinationsGroup as HTMLElement).getAllByRole("option");
    expect(destinationOptions[0]).toHaveTextContent(/Home/i);
    expect(destinationOptions[1]).toHaveTextContent(/New Path/i);
    expect(within(listbox).getByRole("option", { name: /Home/i })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: /New Path/i })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: /Settings/i })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: /Path Notes/i })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: /Badges/i })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: /Original Intake/i })).toBeInTheDocument();

    // Lists Appearance options
    expect(
      within(listbox).getByRole("option", { name: /Appearance: System/i }),
    ).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: /Appearance: Light/i })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: /Appearance: Dark/i })).toBeInTheDocument();

    // Filter to a Step and press Enter (while ensuring IME composing Enter is ignored)
    await user.type(searchInput, "SSRF");
    expect(within(listbox).getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(searchInput, { key: "Enter", isComposing: true });
    expect(screen.getByRole("dialog", { name: /quick switcher/i })).toBeInTheDocument();

    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec/steps/apprentice-ssrf");
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });

    // Open with Ctrl+K and switch to another Path
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const reopened = await screen.findByRole("dialog", { name: /quick switcher/i });
    const reopenedInput = within(reopened).getByRole("combobox", { name: /jump to/i });
    await user.type(reopenedInput, "Rust Systems");
    await user.click(within(reopened).getByRole("option", { name: /Rust Systems/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust");
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });

    // Open via search trigger button and jump to a Chapter in Plan view
    const searchTriggers = screen.getAllByRole("button", { name: /open quick switcher/i });
    expect(searchTriggers.length).toBeGreaterThanOrEqual(2);
    await user.click(searchTriggers[0] as HTMLElement);
    const viaButton = await screen.findByRole("dialog", { name: /quick switcher/i });
    const viaButtonInput = within(viaButton).getByRole("combobox", { name: /jump to/i });
    await user.type(viaButtonInput, "Ownership");
    await user.click(within(viaButton).getByRole("option", { name: /^Ownership & Borrowing/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/plan");
      expect(router.state.location.search).toEqual({ open: "ch-rust-ownership" });
    });

    // Open Quick Switcher and jump to Home destination
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const homeDialog = await screen.findByRole("dialog", { name: /quick switcher/i });
    const homeInput = within(homeDialog).getByRole("combobox", { name: /jump to/i });
    await user.type(homeInput, "Home");
    await user.click(within(homeDialog).getByRole("option", { name: /^Home/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });
  });

  it("defaults Appearance to Dark in Quick Switcher and switches between Light, System, and Dark with explicit persistence", async () => {
    installFakeProgressServer([progressFixture]);

    const { user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    // Open Quick Switcher and verify Appearance ordering & default Dark Active state
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const dialog = await screen.findByRole("dialog", { name: /quick switcher/i });
    const listbox = within(dialog).getByRole("listbox");
    const appearanceGroup = within(listbox).getByText("Appearance").parentElement;
    expect(appearanceGroup).not.toBeNull();
    const appearanceOptions = within(appearanceGroup as HTMLElement).getAllByRole("option");
    expect(appearanceOptions[0]).toHaveTextContent(/Appearance: Dark.*Active/i);
    expect(appearanceOptions[1]).toHaveTextContent(/Appearance: Light/i);
    expect(appearanceOptions[2]).toHaveTextContent(/Appearance: System/i);

    // Searching "default" matches Appearance: Dark rather than System
    const input = within(dialog).getByRole("combobox", { name: /jump to/i });
    await user.type(input, "default");
    expect(within(listbox).getByRole("option", { name: /Appearance: Dark/i })).toBeInTheDocument();
    expect(
      within(listbox).queryByRole("option", { name: /Appearance: System/i }),
    ).not.toBeInTheDocument();

    // Switch to Light
    await user.clear(input);
    await user.type(input, "light");
    await user.click(within(dialog).getByRole("option", { name: /Appearance: Light/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("light");

    // Reopen and switch to System (explicitly stored as "system")
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const systemDialog = await screen.findByRole("dialog", { name: /quick switcher/i });
    const systemInput = within(systemDialog).getByRole("combobox", { name: /jump to/i });
    await user.type(systemInput, "system");
    await user.click(within(systemDialog).getByRole("option", { name: /Appearance: System/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("system");

    // Reopen, verify System is Active, and switch back to Dark
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const darkDialog = await screen.findByRole("dialog", { name: /quick switcher/i });
    expect(
      within(darkDialog).getByRole("option", { name: /Appearance: System.*Active/i }),
    ).toBeInTheDocument();
    const darkInput = within(darkDialog).getByRole("combobox", { name: /jump to/i });
    await user.type(darkInput, "dark");
    await user.click(within(darkDialog).getByRole("option", { name: /Appearance: Dark/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("dark");
  });

  it("ignores global ⌘K / Ctrl+K shortcuts while focus is inside form controls or contenteditable elements", async () => {
    installFakeProgressServer([progressFixture]);

    await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    // Test <input>, <textarea>, <select>, and contenteditable
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    document.body.append(input, textarea, select, editable);

    try {
      for (const control of [input, textarea, select, editable]) {
        control.focus();
        fireEvent.keyDown(control, { key: "k", metaKey: true, bubbles: true });
        fireEvent.keyDown(control, { key: "k", ctrlKey: true, bubbles: true });
        expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
      }
    } finally {
      input.remove();
      textarea.remove();
      select.remove();
      editable.remove();
    }
  });

  it("toggles Quick Switcher closed on a second ⌘K / Ctrl+K from its search input and refuses to open over blocking dialogs", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);

    const { user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    // Open with Cmd+K -> search input gets focus -> pressing Cmd+K again closes Quick Switcher
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const searchInput = await screen.findByRole("combobox", { name: /jump to/i });
    expect(document.activeElement).toBe(searchInput);

    fireEvent.keyDown(searchInput, { key: "k", metaKey: true, bubbles: true });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });

    // Also works with Ctrl+K toggle
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const reopenedInput = await screen.findByRole("combobox", { name: /jump to/i });
    fireEvent.keyDown(reopenedInput, { key: "k", ctrlKey: true, bubbles: true });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });

    // Opening Delete Path AlertDialog blocks Cmd+K / Ctrl+K from stacking Quick Switcher on top
    await user.click(screen.getByRole("button", { name: "Path actions" }));
    await user.click(await screen.findByRole("menuitem", { name: /Delete Path/i }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("lists all unfinished Intakes under a Drafts group with Clarifying/Generating/Ready/Failed badges and navigates to /new?intakeId=<id> on selection", async () => {
    installFakeProgressServer([progressFixture]);
    const intakesPayload = {
      intakes: [
        {
          id: "draft-qs-gen",
          topic: "Distributed Consensus",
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
          id: "draft-qs-ready",
          topic: "TLS Internals",
          status: "in_progress",
          messageCount: 4,
          hasDraftPath: true,
          draftPathTitle: "TLS Internals",
          generationStatus: "idle",
          generationAttempts: 1,
          generationError: null,
          generationStartedAt: null,
          createdAt: "2026-12-05T11:40:00.000Z",
          updatedAt: "2026-12-05T11:45:00.000Z",
        },
        {
          id: "draft-qs-failed",
          topic: "eBPF Tracing",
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
          id: "draft-qs-clarify",
          topic: "Pre-gen Clarify Only",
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
      http.get("*/api/v1/intakes/draft-qs-ready", () =>
        HttpResponse.json({
          id: "draft-qs-ready",
          topic: "TLS Internals",
          status: "in_progress",
          messages: [],
          draftPath: {
            title: "TLS Internals",
            description: "Learn TLS",
            chapters: [
              {
                title: "Handshake",
                description: "Handshake",
                steps: [
                  {
                    title: "TLS 1.3",
                    studyBriefMarkdown: "Study TLS 1.3",
                    completionMode: "manual",
                    resources: [
                      {
                        title: "RFC 8446",
                        url: "https://datatracker.ietf.org/doc/html/rfc8446",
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

    await screen.findByRole("heading", { name: "Learn the attacks" });
    fireEvent.keyDown(window, { key: "k", metaKey: true });

    const dialog = await screen.findByRole("dialog", { name: /quick switcher/i });
    expect(dialog).toHaveAccessibleDescription(/Drafts/i);
    const listbox = within(dialog).getByRole("listbox");

    expect(within(listbox).getByText("Drafts")).toBeInTheDocument();
    expect(within(listbox).queryByText("Draft Paths")).not.toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", {
        name: /Distributed Consensus.*Draft Path.*Generating/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /TLS Internals.*Draft Path.*Ready/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /eBPF Tracing.*Draft Path.*Failed/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", {
        name: /Pre-gen Clarify Only.*Intake draft.*Clarifying/i,
      }),
    ).toBeInTheDocument();

    const input = within(dialog).getByRole("combobox", { name: /jump to/i });
    await user.type(input, "clarifying");
    expect(within(listbox).getAllByRole("option")).toHaveLength(1);
    expect(
      within(listbox).getByRole("option", { name: /Pre-gen Clarify Only.*Clarifying/i }),
    ).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "TLS Internals");
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
      expect(router.state.location.search).toEqual({ intakeId: "draft-qs-ready" });
      expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();
    });
  });

  it("displays openBranchCount and distinguishes Current vs Unlocked sibling frontiers in Quick Switcher", async () => {
    installFakeProgressServer([branchingProgressFixture]);

    await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}`],
      user: learner,
    });

    await screen.findByRole("heading", { name: "Frontend XSS Defense" });
    fireEvent.keyDown(window, { key: "k", metaKey: true });

    const dialog = await screen.findByRole("dialog", { name: /quick switcher/i });
    const listbox = within(dialog).getByRole("listbox");

    expect(
      within(listbox).getByRole("option", {
        name: /AppSec Architecture.*Current Path · 2 open Branches.*3\/8/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /^Frontend XSS Defense.*1\/2/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /^Backend API Hardening.*0\/2/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /Enforce Content Security Policy.*Current/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /Parameterize SQL queries.*Unlocked/i }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole("option", { name: /Perform full-stack threat review.*Locked/i }),
    ).toBeInTheDocument();
  });
});
