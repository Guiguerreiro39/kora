import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { progressFixture } from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server as mswServer } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;

describe("Path Notes tab", () => {
  it("shows a Notes tab in the Path navigation and a clean empty state when no Notes exist", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}`],
      user: learner,
    });

    const nav = await screen.findByRole("navigation", { name: "Path views" });
    await view.user.click(within(nav).getByRole("link", { name: "Notes" }));

    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/notes`),
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Notes" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No Notes yet" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Notes" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const writeNoteCta = await screen.findByRole("link", { name: /Write Note for Step 3/i });
    expect(writeNoteCta).toHaveAttribute(
      "href",
      `/paths/${PATH_ID}/steps/apprentice-ssrf?tab=notes`,
    );

    await view.user.click(writeNoteCta);
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-ssrf`);
    });
    expect(view.router.state.location.search).toMatchObject({ tab: "notes" });
  });

  it("rolls up non-empty Notes grouped by Chapter and Step with links back to each Step", async () => {
    const server = installFakeProgressServer([progressFixture]);
    server.seedNote("write-first-semgrep-rules", "Taint mode needs **sources** and sinks.");
    server.seedNote("apprentice-ssrf", "Allowlist outbound hosts.");
    server.seedNote("apprentice-sql-injection", "Use parameterized queries.");
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/notes`],
      user: learner,
    });

    expect(await screen.findByRole("heading", { level: 1, name: "Notes" })).toBeInTheDocument();
    expect(screen.getByText(/3 Notes in Application Security/)).toBeInTheDocument();

    const chapterHeadings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(chapterHeadings).toEqual(["Learn the attacks", "Prove it"]);

    const stepLinks = screen
      .getAllByRole("link", { name: /Step \d/ })
      .map((link) => link.getAttribute("aria-label"));
    expect(stepLinks).toEqual([
      "Open Step 1: Apprentice labs: SQL injection",
      "Open Step 3: Apprentice labs: SSRF",
      "Open Step 2: Write your first Semgrep rules",
    ]);

    expect(screen.getByText("sources").tagName).toBe("STRONG");
    expect(screen.getByText("Allowlist outbound hosts.")).toBeInTheDocument();

    await view.user.click(screen.getByRole("link", { name: /Step 3: Apprentice labs: SSRF/ }));
    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-ssrf`),
    );
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveValue(
      "Allowlist outbound hosts.",
    );
  });

  it("opens only the most recently updated Note by default and supports individual and Expand all / Collapse all toggles", async () => {
    installFakeProgressServer([progressFixture]);
    mswServer.use(
      http.get("*/api/v1/paths/:pathId/notes", () =>
        HttpResponse.json({
          path: { id: PATH_ID, title: "Application Security" },
          totalNotes: 3,
          chapters: [
            {
              id: "ch-learn-attacks",
              number: 1,
              orderIndex: 0,
              title: "Learn the attacks",
              notes: [
                {
                  stepId: "apprentice-sql-injection",
                  stepNumber: 1,
                  stepOrderIndex: 0,
                  stepTitle: "Apprentice labs: SQL injection",
                  contentMarkdown: "Oldest note body",
                  updatedAt: "2026-12-01T10:00:00.000Z",
                },
                {
                  stepId: "apprentice-ssrf",
                  stepNumber: 3,
                  stepOrderIndex: 2,
                  stepTitle: "Apprentice labs: SSRF",
                  contentMarkdown: "Latest **SSRF** takeaway",
                  updatedAt: "2026-12-04T18:30:00.000Z",
                },
              ],
            },
            {
              id: "ch-prove-it",
              number: 2,
              orderIndex: 1,
              title: "Prove it",
              notes: [
                {
                  stepId: "write-first-semgrep-rules",
                  stepNumber: 2,
                  stepOrderIndex: 1,
                  stepTitle: "Write your first Semgrep rules",
                  contentMarkdown: "Middle note body",
                  updatedAt: "2026-12-02T12:00:00.000Z",
                },
              ],
            },
          ],
        }),
      ),
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/notes`],
      user: learner,
    });

    const sqliToggle = await screen.findByRole("button", {
      name: /Apprentice labs: SQL injection/i,
    });
    const ssrfToggle = screen.getByRole("button", { name: /Apprentice labs: SSRF/i });
    const semgrepToggle = screen.getByRole("button", {
      name: /Write your first Semgrep rules/i,
    });

    // Latest updated note (SSRF) is expanded by default; older notes are collapsed
    expect(ssrfToggle).toHaveAttribute("aria-expanded", "true");
    expect(sqliToggle).toHaveAttribute("aria-expanded", "false");
    expect(semgrepToggle).toHaveAttribute("aria-expanded", "false");

    const ssrfPanelId = ssrfToggle.getAttribute("aria-controls");
    const sqliPanelId = sqliToggle.getAttribute("aria-controls");
    expect(document.getElementById(ssrfPanelId ?? "")).toHaveAttribute("data-state", "open");
    expect(document.getElementById(sqliPanelId ?? "")).toHaveAttribute("data-state", "closed");
    expect(screen.getByText("SSRF").tagName).toBe("STRONG");

    // Clicking a collapsed note expands it smoothly
    await view.user.click(sqliToggle);
    expect(sqliToggle).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(sqliPanelId ?? "")).toHaveAttribute("data-state", "open");

    // Expand all opens every note and flips to Collapse all
    await view.user.click(screen.getByRole("button", { name: "Expand all" }));
    expect(sqliToggle).toHaveAttribute("aria-expanded", "true");
    expect(ssrfToggle).toHaveAttribute("aria-expanded", "true");
    expect(semgrepToggle).toHaveAttribute("aria-expanded", "true");

    // Collapse all closes every note
    await view.user.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(sqliToggle).toHaveAttribute("aria-expanded", "false");
    expect(ssrfToggle).toHaveAttribute("aria-expanded", "false");
    expect(semgrepToggle).toHaveAttribute("aria-expanded", "false");
  });

  it("reflects a Note written in the Step workspace and drops it again once cleared", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    const editor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.type(editor, "Check redirects too");
    expect(await screen.findByText("Saved", {}, { timeout: 4000 })).toBeInTheDocument();

    await act(() =>
      view.router.navigate({ to: "/paths/$pathId/notes", params: { pathId: PATH_ID } }),
    );
    expect(await screen.findByText("Check redirects too")).toBeInTheDocument();

    await act(() =>
      view.router.navigate({
        to: "/paths/$pathId/steps/$stepId",
        params: { pathId: PATH_ID, stepId: "apprentice-ssrf" },
      }),
    );
    const again = await screen.findByRole("textbox", { name: "Note" });
    await waitFor(() => expect(again).toHaveValue("Check redirects too"));
    await view.user.clear(again);
    expect(await screen.findByText("Saved", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(server.noteFor("apprentice-ssrf")).toBeNull();

    await act(() =>
      view.router.navigate({ to: "/paths/$pathId/notes", params: { pathId: PATH_ID } }),
    );
    expect(await screen.findByRole("heading", { name: "No Notes yet" })).toBeInTheDocument();
  });

  it("offers a reload when the roll-up fails to load and recovers", async () => {
    const server = installFakeProgressServer([progressFixture]);
    server.seedNote("apprentice-ssrf", "Recovered note");
    let failed = false;
    mswServer.use(
      http.get("*/api/v1/paths/:pathId/notes", () => {
        if (!failed) {
          failed = true;
          return honoErrorResponse(500, "INTERNAL", "boom");
        }
        return HttpResponse.json({
          path: { id: PATH_ID, title: "Application Security" },
          totalNotes: 1,
          chapters: [
            {
              id: "ch-learn-attacks",
              number: 1,
              orderIndex: 0,
              title: "Learn the attacks",
              notes: [
                {
                  stepId: "apprentice-ssrf",
                  stepNumber: 3,
                  stepOrderIndex: 2,
                  stepTitle: "Apprentice labs: SSRF",
                  contentMarkdown: "Recovered note",
                  updatedAt: "2026-12-01T10:00:00.000Z",
                },
              ],
            },
          ],
        });
      }),
    );
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/notes`],
      user: learner,
    });

    await view.user.click(await screen.findByRole("button", { name: "Reload" }));
    expect(await screen.findByText("Recovered note")).toBeInTheDocument();
  });

  it("shows a layout-matched static skeleton on Path Notes only after 300ms while loading", async () => {
    installFakeProgressServer([progressFixture]);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mswServer.use(
      http.get("*/api/v1/paths/:pathId/notes", async () => {
        await gate;
        return HttpResponse.json({
          path: { id: PATH_ID, title: "Application Security" },
          totalNotes: 0,
          chapters: [],
        });
      }),
    );

    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/notes`],
      user: learner,
    });

    expect(screen.queryByText("Loading Notes")).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByText("Loading Notes")).not.toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByText("Loading Notes")).toBeInTheDocument();
      },
      { timeout: 200 },
    );
    const busyRegion = document.querySelector("[aria-busy='true']");
    expect(busyRegion).not.toBeNull();
    const spinner = busyRegion?.querySelector('[data-slot="loading-spinner"]');
    expect(spinner).not.toBeNull();
    expect(spinner?.querySelector("svg.kora-spinner")).not.toBeNull();

    release();
    expect(await screen.findByRole("heading", { level: 1, name: "Notes" })).toBeInTheDocument();
    expect(screen.queryByText("Loading Notes")).not.toBeInTheDocument();
  });

  it("frames the empty Path Notes state in Tier 1 DraftingFrame while keeping populated Note accordions Tier 3 open and aligning heading tracking", async () => {
    installFakeProgressServer([progressFixture]);
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/notes`],
      user: learner,
    });

    const emptyHeading = await screen.findByRole("heading", { level: 1, name: "Notes" });
    expect(emptyHeading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const emptyRegion = screen.getByRole("region", { name: "No Notes yet" });
    expect(emptyRegion).toHaveAttribute("data-slot", "drafting-frame");
    expect(emptyRegion).toHaveClass("bg-paper", "border-rule", "rounded-md", "border");

    const marks = emptyRegion.querySelectorAll('svg[data-slot="registration-mark"]');
    expect(marks).toHaveLength(4);
    for (const mark of marks) {
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none");
    }

    const accentRule = emptyRegion.querySelector('[data-slot="accent-rule-bar"]');
    expect(accentRule).not.toBeNull();
    expect(accentRule).toHaveAttribute("aria-hidden", "true");
    expect(accentRule?.children).toHaveLength(3);

    // Populated Notes roll-up stays Tier 3 open with zero DraftingFrame or corner marks
    const populatedServer = installFakeProgressServer([progressFixture]);
    populatedServer.seedNote("apprentice-ssrf", "Allowlist outbound hosts.");
    const populatedView = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/notes`],
      user: learner,
    });
    expect(
      await within(populatedView.container).findByText("Allowlist outbound hosts."),
    ).toBeInTheDocument();
    expect(populatedView.container.querySelector('[data-slot="drafting-frame"]')).toBeNull();
    expect(populatedView.container.querySelector('[data-slot="registration-mark"]')).toBeNull();
  });
});
