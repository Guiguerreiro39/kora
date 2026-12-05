import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { APPEARANCE_STORAGE_KEY, resetAppearanceMemoryState } from "@/shared/lib/appearance";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture, rustPathFixture } from "@/test/fixtures/progress.fixture";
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
      within(listbox).getByRole("option", { name: /^Chapter 1: Learn the attacks/i }),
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

    // Lists global destinations including Original Intake when intakeId exists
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
    await user.click(
      within(viaButton).getByRole("option", { name: /^Chapter 1: Ownership & Borrowing/i }),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/plan");
      expect(router.state.location.search).toEqual({ open: "ch-rust-ownership" });
    });
  });

  it("switches Appearance from Quick Switcher and closes the dialog", async () => {
    installFakeProgressServer([progressFixture]);

    const { user } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const dialog = await screen.findByRole("dialog", { name: /quick switcher/i });
    const input = within(dialog).getByRole("combobox", { name: /jump to/i });

    await user.type(input, "dark");
    await user.click(within(dialog).getByRole("option", { name: /Appearance: Dark/i }));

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
});
