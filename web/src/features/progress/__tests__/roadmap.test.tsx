import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  branchingProgressFixture,
  completeProgressFixture,
  progressFixture,
} from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;
const PATH_DETAIL_URLS = [
  `http://localhost:9999/api/v1/paths/${PATH_ID}`,
  `http://localhost:3000/api/v1/paths/${PATH_ID}`,
  `http://localhost:3001/api/v1/paths/${PATH_ID}`,
  `/api/v1/paths/${PATH_ID}`,
] as const;

async function renderPathOutline() {
  return renderAppRoutes({
    initialEntries: [`/paths/${PATH_ID}/plan`],
    user: learner,
  });
}

describe("Path outline view", () => {
  it("renders ordered Chapters, segmented progress, lock/completion states, current Chapter expanded, and later Chapters collapsed", async () => {
    await renderPathOutline();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Application Security" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/2 Chapters, 7 Steps\./)).toBeInTheDocument();

    const overall = screen.getByRole("progressbar", { name: "Path progress" });
    expect(overall).toHaveTextContent("2/7 Steps");

    const ch1 = screen.getByRole("heading", { name: /Learn the attacks/ }).closest("section");
    expect(ch1).not.toBeNull();
    expect(within(ch1 as HTMLElement).getByText("2/5")).toBeInTheDocument();
    expect(
      within(ch1 as HTMLElement).getByRole("progressbar", { name: "Learn the attacks progress" }),
    ).toHaveAttribute("aria-valuenow", "2");

    // Step 1 completed via sticky Quiz has non-untickable status indicator
    expect(
      screen.getByRole("img", { name: "“Apprentice labs: SQL injection” completed via Quiz" }),
    ).toBeInTheDocument();

    // Step 2 completed via override stays untickable via checkbox
    const doneAuth = screen.getByRole("checkbox", {
      name: "Untick “Apprentice labs: Authentication”",
    });
    expect(doneAuth).toBeChecked();

    // Step 3 is current unlocked Quiz Step linking cleanly to Step workspace
    expect(screen.getByRole("link", { name: "Open Step “Apprentice labs: SSRF”" })).toHaveAttribute(
      "href",
      `/paths/${PATH_ID}/steps/apprentice-ssrf`,
    );
    expect(screen.getByText("03")).toBeInTheDocument();
    expect(screen.getByText(/Next Step, Quiz/)).toBeInTheDocument();

    // Future Step 4 is locked (no tick checkbox) but its title stays clickable to read ahead
    expect(
      screen.getByRole("img", { name: "“Apprentice labs: XXE injection” is locked" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apprentice labs: XXE injection" })).toHaveAttribute(
      "href",
      `/paths/${PATH_ID}/steps/apprentice-xxe`,
    );

    const ch2 = screen.getByRole("heading", { name: /Prove it/ }).closest("section");
    expect(ch2).not.toBeNull();
    expect(within(ch2 as HTMLElement).getByText("0/2")).toBeInTheDocument();
    expect(within(ch2 as HTMLElement).getByText(/350 XP/)).toBeInTheDocument();

    const show2 = screen.getByRole("button", { name: "Show 2 Steps" });
    expect(show2).toHaveAttribute("aria-expanded", "false");
    const panelId = show2.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    const panel = document.getElementById(panelId as string);
    expect(panel).toHaveAttribute("data-state", "closed");
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("link", { name: "Pass the BSCP exam" })).not.toBeInTheDocument();
  });

  it("expands a collapsed Chapter smoothly, syncs ?open= in the URL, and collapses cleanly", async () => {
    const view = await renderPathOutline();
    const show2 = await screen.findByRole("button", { name: "Show 2 Steps" });
    expect(show2).toHaveAttribute("aria-expanded", "false");
    const panelId = show2.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    const panel = document.getElementById(panelId as string);
    expect(panel).toHaveAttribute("data-state", "closed");

    await view.user.click(show2);

    const hide2 = await screen.findByRole("button", { name: "Hide 2 Steps" });
    expect(hide2).toHaveAttribute("aria-expanded", "true");
    expect(panel).toHaveAttribute("data-state", "open");
    expect(panel).toHaveAttribute("aria-hidden", "false");
    expect(await screen.findByRole("link", { name: "Pass the BSCP exam" })).toBeInTheDocument();
    await waitFor(() => {
      expect(view.router.state.location.searchStr).toBe("?open=ch-prove-it");
    });

    await view.user.click(hide2);

    expect(await screen.findByRole("button", { name: "Show 2 Steps" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(panel).toHaveAttribute("data-state", "closed");
    expect(panel).toHaveAttribute("aria-hidden", "true");
    await waitFor(() => {
      expect(view.router.state.location.searchStr).toBe("");
    });
  });

  it("preserves scroll position (passes resetScroll: false and avoids scrolling to top) when toggling Show/Hide Steps", async () => {
    const view = await renderPathOutline();
    const show2 = await screen.findByRole("button", { name: "Show 2 Steps" });

    const navigateSpy = vi.spyOn(view.router, "navigate");
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});

    try {
      await view.user.click(show2);
      const hide2 = await screen.findByRole("button", { name: "Hide 2 Steps" });
      await waitFor(() => {
        expect(view.router.state.location.searchStr).toBe("?open=ch-prove-it");
      });
      expect(navigateSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          replace: true,
          resetScroll: false,
        }),
      );
      expect(scrollToSpy).not.toHaveBeenCalled();

      await view.user.click(hide2);
      await screen.findByRole("button", { name: "Show 2 Steps" });
      await waitFor(() => {
        expect(view.router.state.location.searchStr).toBe("");
      });
      expect(navigateSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          replace: true,
          resetScroll: false,
        }),
      );
      expect(scrollToSpy).not.toHaveBeenCalled();
    } finally {
      navigateSpy.mockRestore();
      scrollToSpy.mockRestore();
    }
  });

  it("restores expanded non-current Chapters from ?open= search params on initial load", async () => {
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan?open=ch-prove-it`],
      user: learner,
    });

    const hide2 = await screen.findByRole("button", { name: "Hide 2 Steps" });
    expect(hide2).toHaveAttribute("aria-expanded", "true");
    const panelId = hide2.getAttribute("aria-controls");
    expect(document.getElementById(panelId as string)).toHaveAttribute("data-state", "open");
    expect(screen.getByRole("link", { name: "Pass the BSCP exam" })).toBeInTheDocument();
  });

  it("opens a locked future Step in the dedicated Step workspace for reading ahead", async () => {
    const view = await renderPathOutline();

    await view.user.click(
      await screen.findByRole("link", { name: "Apprentice labs: XXE injection" }),
    );

    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-xxe`),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: XXE injection" }),
    ).toBeInTheDocument();
  });

  it("keeps the last Chapter open and earlier Chapters collapsed when every Step is done", async () => {
    installFakeProgressServer([completeProgressFixture]);
    await renderPathOutline();

    const lastChapter =
      completeProgressFixture.chapters[completeProgressFixture.chapters.length - 1];
    const lastStep = lastChapter.steps[lastChapter.steps.length - 1];
    expect(
      await screen.findByRole("checkbox", { name: `Untick “${lastStep.title}”` }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Show \d+ Steps$/ })).toHaveLength(
      completeProgressFixture.chapters.length - 1,
    );
  });

  it("shows a layout-matched static skeleton on Path Plan only after 300ms while loading", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      ...PATH_DETAIL_URLS.map((url) =>
        http.get(url, async () => {
          await gate;
          return HttpResponse.json(progressFixture);
        }),
      ),
    );

    await renderPathOutline();

    expect(screen.queryByText("Loading Path plan")).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByText("Loading Path plan")).not.toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByText("Loading Path plan")).toBeInTheDocument();
      },
      { timeout: 200 },
    );
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();

    release();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Application Security" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading Path plan")).not.toBeInTheDocument();
  });

  it("keeps linear Paths on the vertical accordion outline with no Skill Tree, no DraftingFrame, and unified h1 tracking", async () => {
    const view = await renderPathOutline();

    const heading = await screen.findByRole("heading", { level: 1, name: "Application Security" });
    expect(heading).toBeInTheDocument();
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");
    expect(screen.queryByRole("region", { name: "Path skill tree" })).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Chapter inspector" })).toBeNull();
    expect(view.container.querySelector('[data-slot="drafting-frame"]')).toBeNull();
    expect(view.container.querySelector('[data-slot="registration-mark"]')).toBeNull();
  });

  it("renders Variant A Skill-Tree for branching Paths with inspector selection, dependency jumps, arrow navigation, mobile tiers, and upstream-untick preservation", async () => {
    installFakeProgressServer([branchingProgressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}/plan`],
      user: learner,
    });

    const heading = await screen.findByRole("heading", { level: 1, name: "AppSec Architecture" });
    expect(heading).toBeInTheDocument();
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const tree = screen.getByRole("region", { name: "Path skill tree" });
    const inspector = screen.getByRole("complementary", { name: "Chapter inspector" });
    expect(inspector.closest('[data-slot="drafting-frame"]')).toBeNull();
    expect(inspector.querySelector('[data-slot="registration-mark"]')).toBeNull();

    // Default selection focuses active frontier Chapter in single inspector
    expect(
      within(inspector).getByRole("heading", { level: 2, name: "Frontend XSS Defense" }),
    ).toBeInTheDocument();

    // Mobile collapsed tier headings appear cleanly alongside Choose any order indicator
    expect(screen.getByRole("heading", { level: 2, name: "Foundation" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Parallel Branches" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Capstone" })).toBeInTheDocument();
    expect(screen.getByText("Choose any order")).toBeInTheDocument();

    // Selecting sibling parallel branch updates Inspector and Unlocks jump navigates to merge Capstone
    const sqliNode = within(tree).getByRole("button", { name: /Backend API Hardening/i });
    await view.user.click(sqliNode);
    expect(
      within(inspector).getByRole("heading", { level: 2, name: "Backend API Hardening" }),
    ).toBeInTheDocument();

    await view.user.click(
      within(inspector).getByRole("button", { name: /Security Review Capstone/i }),
    );
    expect(
      within(inspector).getByRole("heading", { level: 2, name: "Security Review Capstone" }),
    ).toBeInTheDocument();
    expect(within(inspector).getByText("Locked (0/2 Prerequisites complete)")).toBeInTheDocument();

    // Roving keyboard navigation across layers & siblings
    const xssNode = within(tree).getByRole("button", { name: /Frontend XSS Defense/i });
    await view.user.click(xssNode);
    xssNode.focus();
    await view.user.keyboard("{ArrowRight}");
    expect(sqliNode).toHaveFocus();
    await view.user.keyboard("{ArrowDown}");
    const capstoneNode = within(tree).getByRole("button", { name: /Security Review Capstone/i });
    expect(capstoneNode).toHaveFocus();
    await view.user.keyboard("{Home}");
    const rootNode = within(tree).getByRole("button", { name: /HTTP Security Foundations/i });
    expect(rootNode).toHaveFocus();

    // Lineage dimming highlights ancestors/direct unlocks and dims unrelated sibling branches on hover
    await view.user.hover(xssNode);
    expect(sqliNode).toHaveClass("opacity-45");
    expect(rootNode).not.toHaveClass("opacity-45");
    await view.user.unhover(xssNode);
    expect(sqliNode).not.toHaveClass("opacity-45");

    // Unticking upstream manual Step re-locks dependents while preserving prior Completions
    await view.user.click(rootNode);
    await view.user.click(
      within(inspector).getByRole("checkbox", { name: "Untick “Harden session cookie flags”" }),
    );
    await view.user.click(xssNode);

    expect(
      await within(inspector).findByText("Locked (0/1 Prerequisites complete)"),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByText("1 prior Completion preserved until Prerequisites are restored."),
    ).toBeInTheDocument();
    expect(within(inspector).getByText(/Saved/)).toBeInTheDocument();
  });

  it("mounts wide viewport-lock slots and independent scroll containment on branching Path Plan while keeping linear Path Plan in document scroll", async () => {
    const linearView = await renderPathOutline();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Application Security" }),
    ).toBeInTheDocument();

    expect(linearView.container.querySelector("[data-viewport-lock]")).toBeNull();
    expect(linearView.container.querySelector('[data-slot="app-shell-main"]')).not.toBeNull();
    expect(linearView.container.querySelector('[data-slot="app-shell-inner"]')).not.toBeNull();
    expect(linearView.container.querySelector('[data-slot="path-layout"]')).not.toBeNull();
    expect(linearView.container.querySelector('[data-slot="path-plan-main"]')).not.toBeNull();
    linearView.unmount();

    installFakeProgressServer([branchingProgressFixture]);
    const branchingView = await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}/plan`],
      user: learner,
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "AppSec Architecture" }),
    ).toBeInTheDocument();

    const shell = branchingView.container.querySelector('[data-slot="app-shell"]');
    const sidebar = shell?.querySelector("aside");
    const tabsHeader = branchingView.container.querySelector('[data-slot="path-layout"] > header');
    expect(sidebar).toHaveClass("shrink-0");
    expect(tabsHeader).toHaveClass("shrink-0");

    const viewportRoot = branchingView.container.querySelector('[data-viewport-lock="wide"]');
    expect(viewportRoot).not.toBeNull();
    expect(viewportRoot).toHaveClass("wide:min-h-0", "wide:flex-1", "wide:pb-0");

    const tree = screen.getByRole("region", { name: "Path skill tree" });
    const treeScroller = tree.parentElement;
    expect(treeScroller).toHaveClass(
      "wide:min-h-0",
      "wide:flex-1",
      "wide:overflow-auto",
      "wide:overscroll-contain",
    );

    const dagFrame = treeScroller?.parentElement;
    expect(dagFrame).toHaveAttribute("data-slot", "drafting-frame");
    expect(dagFrame).toHaveClass(
      "bg-paper",
      "border-rule",
      "rounded-md",
      "border",
      "wide:flex",
      "wide:min-h-0",
      "wide:flex-1",
      "wide:flex-col",
    );
    expect(dagFrame).not.toHaveClass("overflow-hidden", "overflow-auto");
    const dagMarks = dagFrame?.querySelectorAll('svg[data-slot="registration-mark"]') ?? [];
    expect(dagMarks).toHaveLength(4);
    for (const mark of dagMarks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }
    expect(dagFrame?.querySelector('[data-slot="accent-rule-bar"]')).toBeNull();
    const dagGrid = dagFrame?.querySelector('[data-slot="drafting-frame-grid"]');
    expect(dagGrid).not.toBeNull();
    expect(dagGrid).toHaveAttribute("aria-hidden", "true");
    expect(dagGrid?.querySelector(".kora-drafting-grid-soft")).not.toBeNull();
    expect(branchingView.container.querySelectorAll('[data-slot="drafting-frame"]')).toHaveLength(
      1,
    );

    const graphColumn = dagFrame?.parentElement;
    expect(graphColumn).toHaveClass("wide:flex", "wide:min-h-0", "wide:flex-col");

    const splitContainer = graphColumn?.parentElement;
    expect(splitContainer).toHaveClass(
      "wide:min-h-0",
      "wide:flex-1",
      "wide:flex-row",
      "wide:items-stretch",
    );

    const inspector = screen.getByRole("complementary", { name: "Chapter inspector" });
    expect(inspector).toHaveClass(
      "w-full",
      "wide:h-full",
      "wide:min-h-0",
      "wide:w-[340px]",
      "wide:shrink-0",
      "wide:overflow-x-hidden",
      "wide:overflow-y-auto",
      "wide:overscroll-contain",
      "wide:border-t-0",
      "wide:border-l",
      "wide:pt-0",
      "wide:pb-4",
      "wide:pl-6",
    );
    expect(inspector).not.toHaveClass("wide:sticky", "max-w-[var(--column)]");
  });

  it("renders contained current-Step rows without -mx-3 bleed inside Chapter inspector while linear Path Plan keeps -mx-3 bleed", async () => {
    const linearView = await renderPathOutline();
    const linearCurrentLink = await screen.findByRole("link", {
      name: "Apprentice labs: SSRF",
    });
    const linearCurrentRow = linearCurrentLink.closest("li");
    expect(linearCurrentRow).toHaveClass(
      "min-w-0",
      "bg-accent-wash",
      "-mx-3",
      "rounded-md",
      "px-3",
    );
    expect(linearCurrentRow).not.toHaveClass("px-2");
    linearView.unmount();

    installFakeProgressServer([branchingProgressFixture]);
    await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}/plan`],
      user: learner,
    });

    const inspector = await screen.findByRole("complementary", { name: "Chapter inspector" });
    const inspectorCurrentLink = within(inspector).getByRole("link", {
      name: "Enforce Content Security Policy",
    });
    const inspectorCurrentRow = inspectorCurrentLink.closest("li");
    expect(inspectorCurrentRow).toHaveClass("min-w-0", "bg-accent-wash", "rounded-md", "px-2");
    expect(inspectorCurrentRow).not.toHaveClass("-mx-3", "px-3");
  });
});
