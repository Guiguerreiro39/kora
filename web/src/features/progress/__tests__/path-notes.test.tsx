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
    expect(chapterHeadings).toEqual(["Chapter 1: Learn the attacks", "Chapter 2: Prove it"]);

    const stepLinks = screen
      .getAllByRole("link", { name: /Step \d/ })
      .map((link) => link.textContent);
    expect(stepLinks).toEqual([
      "Step 1: Apprentice labs: SQL injection",
      "Step 3: Apprentice labs: SSRF",
      "Step 2: Write your first Semgrep rules",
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
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();

    release();
    expect(await screen.findByRole("heading", { level: 1, name: "Notes" })).toBeInTheDocument();
    expect(screen.queryByText("Loading Notes")).not.toBeInTheDocument();
  });
});
