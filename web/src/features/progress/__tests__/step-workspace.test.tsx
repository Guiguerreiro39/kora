import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { ResourceLine } from "@/features/progress/ui/resource-line";
import { StepResourcesSection } from "@/features/progress/ui/step-resources-section";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { installFakeQuizServer } from "@/test/fake-quiz-server";
import {
  branchingProgressFixture,
  lastChapterOneStepFixture,
  progressFixture,
  rustPathFixture,
} from "@/test/fixtures/progress.fixture";
import { server as mswServer } from "@/test/msw-server";
import { createTestQueryClient, renderAppRoutes, renderWithProviders } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;

async function settled(queryClient: ReturnType<typeof createTestQueryClient>) {
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
}

describe("Step workspace", () => {
  it("opens from a Path row and renders position, XP, Markdown Study Brief, external Resources, and prev/next navigation", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    const stepLink = await screen.findByRole("link", { name: "Apprentice labs: SSRF" });
    await view.user.click(stepLink);

    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-ssrf`),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Learn the attacks · Step 3 of 5")).toBeInTheDocument();
    expect(screen.queryByText(/Chapter 1 of 2/i)).not.toBeInTheDocument();
    expect(screen.getByText("50 XP")).toBeInTheDocument();
    expect(
      screen.getByText(/server-side request forgery coerces backends into calling internal/i),
    ).toBeInTheDocument();

    const resourceLink = screen.getByRole("link", {
      name: /Server-side request forgery \(SSRF\).*\(opens in a new tab\)/i,
    });
    expect(resourceLink).toHaveAttribute("href", "https://portswigger.net/web-security/ssrf");
    expect(resourceLink).toHaveAttribute("target", "_blank");
    expect(resourceLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(resourceLink).toHaveTextContent("portswigger.net");

    // Previous and Next Step links navigate cleanly
    expect(
      screen.getByRole("link", { name: /Apprentice labs: Authentication/i }),
    ).toBeInTheDocument();
    const nextLink = screen.getByRole("link", { name: /Apprentice labs: XXE injection/i });
    await view.user.click(nextLink);

    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-xxe`),
    );
  });

  it("hides Path-level tabs and Archive/Delete controls on Step routes in favor of a compact sticky breadcrumb header", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    // On Path Plan, Path-level tabs and Path actions menu are shown
    expect(await screen.findByRole("navigation", { name: "Path views" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Path actions" })).toBeInTheDocument();

    // Open a Step -> Path tabs and Path actions menu disappear
    await view.user.click(screen.getByRole("link", { name: "Apprentice labs: SSRF" }));
    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-ssrf`),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Path views" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Path actions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Archive$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete$/i })).not.toBeInTheDocument();

    // Compact sticky breadcrumb header shows Path back-link, position, status/XP, and Prev/Next links
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    const backLink = within(breadcrumb).getByRole("link", {
      name: /Back to Path: Application Security/i,
    });
    expect(backLink).toHaveAttribute("href", `/paths/${PATH_ID}/plan`);
    expect(breadcrumb).toHaveTextContent("Learn the attacks · Step 3 of 5");
    expect(breadcrumb).not.toHaveTextContent(/Chapter 1 of 2/i);
    expect(screen.getByText("50 XP")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Previous Step: Apprentice labs: Authentication/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Next Step: Apprentice labs: XXE injection/i }),
    ).toBeInTheDocument();
  });

  it("navigates with [ and ] shortcuts when focus is outside inputs and ignores them inside editable elements", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();

    // Typing [ or ] inside the Note textarea does NOT navigate
    const noteEditor = await screen.findByRole("textbox", { name: "Note" });
    await view.user.click(noteEditor);
    await view.user.keyboard("[[");
    await view.user.keyboard("]");
    expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-ssrf`);
    expect(noteEditor).toHaveValue("[]");

    // Typing [ or ] inside an Add Resource input does NOT navigate
    await view.user.click(screen.getByRole("button", { name: "Add Resource" }));
    const titleInput = screen.getByLabelText("Title");
    await view.user.click(titleInput);
    await view.user.keyboard("[[");
    await view.user.keyboard("]");
    expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-ssrf`);
    expect(titleInput).toHaveValue("[]");

    // Move focus out of form controls
    await view.user.click(screen.getByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }));

    // Modifier chords (Ctrl+], Meta+]) are ignored
    await view.user.keyboard("{Control>}]{/Control}");
    await view.user.keyboard("{Meta>}]{/Meta}");
    expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-ssrf`);

    // Pressing ] navigates to Next Step
    await view.user.keyboard("]");
    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-xxe`),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: XXE injection" }),
    ).toBeInTheDocument();

    // Pressing [ navigates back to Previous Step
    await view.user.keyboard("[[");
    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-ssrf`),
    );
  });

  it("renders a sticky companion rail alongside Study and syncs Study, Tutor, Notes, and Quiz sub-tabs with ?tab=", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();

    // Companion rail renders as a complementary aside landmark containing both Tutor and Notes
    const companionRail = screen.getByRole("complementary", { name: "Step companion" });
    expect(
      within(companionRail).getByRole("heading", { level: 2, name: "Notes" }),
    ).toBeInTheDocument();
    expect(await within(companionRail).findByRole("textbox", { name: "Note" })).toBeInTheDocument();

    // Mobile sub-tabs render with Study selected by default
    const tablist = screen.getByRole("tablist", { name: "Step sections" });
    const studyTab = within(tablist).getByRole("tab", { name: "Study" });
    const tutorTab = within(tablist).getByRole("tab", { name: "Tutor" });
    const notesTab = within(tablist).getByRole("tab", { name: "Notes" });
    const quizTab = within(tablist).getByRole("tab", { name: "Quiz" });

    expect(studyTab).toHaveAttribute("aria-selected", "true");
    expect(tutorTab).toHaveAttribute("aria-selected", "false");
    expect(notesTab).toHaveAttribute("aria-selected", "false");
    expect(quizTab).toHaveAttribute("aria-selected", "false");
    expect(companionRail).toHaveAttribute("data-state", "inactive");

    // Clicking Notes updates ?tab=notes and activates the Notes panel
    await view.user.click(notesTab);
    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ tab: "notes" });
    });
    expect(notesTab).toHaveAttribute("aria-selected", "true");
    expect(studyTab).toHaveAttribute("aria-selected", "false");
    expect(companionRail).toHaveAttribute("data-state", "active");

    // ArrowRight moves to Quiz and updates ?tab=quiz
    await view.user.keyboard("{ArrowRight}");
    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ tab: "quiz" });
    });
    expect(quizTab).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(quizTab);

    // Home jumps back to Study and updates ?tab=study
    await view.user.keyboard("{Home}");
    await waitFor(() => {
      expect(view.router.state.location.search).toEqual({ tab: "study" });
    });
    expect(studyTab).toHaveAttribute("aria-selected", "true");
  });

  it("deep-links directly to ?tab=notes and falls back to study for unknown tab params", async () => {
    installFakeProgressServer([progressFixture]);
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf?tab=notes`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    const tablist = screen.getByRole("tablist", { name: "Step sections" });
    expect(within(tablist).getByRole("tab", { name: "Notes" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("complementary", { name: "Step companion" })).toHaveAttribute(
      "data-state",
      "active",
    );
  });

  it("falls back to Study tab when ?tab= has an unrecognized value", async () => {
    installFakeProgressServer([progressFixture]);
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf?tab=invalid`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    const tablist = screen.getByRole("tablist", { name: "Step sections" });
    expect(within(tablist).getByRole("tab", { name: "Study" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("merges Quiz and Completion into one section and confirms Skip via modal before marking complete, then supports HUD Undo", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const queryClient = createTestQueryClient();
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
      queryClient,
    });

    // Only one unified Quiz section exists (no separate "Quiz & Completion" section)
    expect(await screen.findByRole("heading", { level: 2, name: "Quiz" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 2, name: "Quiz & Completion" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Take Quiz" })).toBeInTheDocument();

    // Clicking Skip opens a confirmation AlertDialog; cancelling does not complete the Step
    const skipButton = screen.getByRole("button", { name: "Skip" });
    await view.user.click(skipButton);
    const skipModal = await screen.findByRole("alertdialog", { name: "Skip this Quiz?" });
    await view.user.click(within(skipModal).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(server.calls).toHaveLength(0);

    // Confirming Skip & complete sends override completion
    await view.user.click(screen.getByRole("button", { name: "Skip" }));
    const confirmModal = await screen.findByRole("alertdialog", { name: "Skip this Quiz?" });
    await view.user.click(within(confirmModal).getByRole("button", { name: "Skip & complete" }));
    await settled(queryClient);

    expect(server.calls).toContainEqual({
      method: "PUT",
      stepId: "apprentice-ssrf",
      body: { override: true },
    });
    expect(await screen.findByText(/Completed \(skipped quiz\)/i)).toBeInTheDocument();
    expect(screen.getByText("Quiz skipped")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Practice Quiz" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo completion" })).toBeInTheDocument();

    // HUD offers Undo, which sends DELETE and reverts back to Take Quiz + Skip
    const hud = screen.getByRole("status");
    expect(hud).toHaveTextContent("Step 3 done");
    await view.user.click(within(hud).getByRole("button", { name: "Undo" }));
    await settled(queryClient);

    expect(server.calls.map((c) => `${c.method} ${c.stepId}`)).toEqual([
      "PUT apprentice-ssrf",
      "DELETE apprentice-ssrf",
    ]);
    expect(await screen.findByRole("button", { name: "Skip" })).toBeInTheDocument();
  });

  it("supports manual tick, untick, and HUD Undo on an unlocked manual Step", async () => {
    const server = installFakeProgressServer([rustPathFixture]);
    const queryClient = createTestQueryClient();
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${rustPathFixture.path.id}/steps/rust-echo-server`],
      user: learner,
      queryClient,
    });

    const markButton = await screen.findByRole("button", { name: "Mark complete" });
    await view.user.click(markButton);
    await settled(queryClient);

    expect(server.calls).toContainEqual({
      method: "PUT",
      stepId: "rust-echo-server",
      body: {},
    });
    const untickButton = await screen.findByRole("button", { name: "Undo completion" });
    await view.user.click(untickButton);
    await settled(queryClient);

    expect(await screen.findByRole("button", { name: "Mark complete" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Step 2 unticked");
  });

  it("unticks an overridden Step without deleting Completions on later Steps and restores override on HUD Undo", async () => {
    const server = installFakeProgressServer([lastChapterOneStepFixture]);
    const queryClient = createTestQueryClient();
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-authentication`],
      user: learner,
      queryClient,
    });

    const untickButton = await screen.findByRole("button", { name: "Undo completion" });
    await view.user.click(untickButton);
    await settled(queryClient);

    // Later completed Steps remain completed in the server state!
    const afterView = server.view(PATH_ID);
    const ssrf = afterView.chapters[0].steps.find((s) => s.id === "apprentice-ssrf");
    expect(ssrf?.completedAt).not.toBeNull();

    // Clicking Undo on HUD re-sends PUT with override: true so the quiz Step restores cleanly
    const hud = screen.getByRole("status");
    await view.user.click(within(hud).getByRole("button", { name: "Undo" }));
    await settled(queryClient);

    const lastCall = server.calls.at(-1);
    expect(lastCall?.method).toBe("PUT");
    expect(lastCall?.stepId).toBe("apprentice-authentication");
    expect(lastCall?.body?.override).toBe(true);
  });

  it("shows sticky completion status with no undo button on a Quiz-passed Step", async () => {
    installFakeProgressServer([progressFixture]);
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-sql-injection`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SQL injection" }),
    ).toBeInTheDocument();
    // Markdown bold and list from Study Brief rendered cleanly
    expect(screen.getByText("parameterized queries")).toBeInTheDocument();
    expect(screen.getByText(/Completed via Quiz/i)).toBeInTheDocument();
    expect(screen.getByText("Quiz passed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo completion" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Skip" })).not.toBeInTheDocument();
  });

  it("keeps locked future Steps readable ahead of time while blocking completion controls", async () => {
    installFakeProgressServer([progressFixture]);
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-xxe`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: XXE injection" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Complete earlier Steps in this Chapter to unlock\.\s+You can read/i),
    ).toBeInTheDocument();
    // Study Brief & Resources stay visible!
    expect(screen.getByText(/XML DTD external entities/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /XML external entity \(XXE\) injection/i }),
    ).toBeInTheDocument();
    // No completion trigger available on locked Step
    expect(screen.queryByRole("button", { name: "Skip" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
  });

  it("validates custom Resource URLs and supports inline Resource add and remove", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" });

    // Open progressive-disclosure Add Resource form
    await view.user.click(screen.getByRole("button", { name: "Add Resource" }));
    expect(screen.getByLabelText("URL")).toHaveAttribute(
      "placeholder",
      "https://cheatsheetseries.owasp.org/…",
    );

    // Submit invalid http:// URL -> shows validation error and does not add
    await view.user.type(screen.getByLabelText("Title"), "Insecure Link");
    await view.user.type(screen.getByLabelText("URL"), "http://insecure.example.com/ssrf");
    await view.user.click(screen.getByRole("button", { name: "Add Resource" }));

    expect(await screen.findByText(/valid https:\/\//i)).toBeInTheDocument();
    expect(server.calls.filter((c) => c.method === "POST")).toHaveLength(0);

    // Fix URL to valid https:// -> saves and renders immediately with host domain
    const urlInput = screen.getByLabelText("URL");
    await view.user.clear(urlInput);
    await view.user.type(urlInput, "https://cheatsheetseries.owasp.org/cheatsheets/SSRF.html");
    const titleInput = screen.getByLabelText("Title");
    await view.user.clear(titleInput);
    await view.user.type(titleInput, "OWASP SSRF Cheat Sheet");
    await view.user.click(screen.getByRole("button", { name: "Add Resource" }));

    const addedLink = await screen.findByRole("link", {
      name: /OWASP SSRF Cheat Sheet.*\(opens in a new tab\)/i,
    });
    expect(addedLink).toHaveAttribute(
      "href",
      "https://cheatsheetseries.owasp.org/cheatsheets/SSRF.html",
    );
    expect(addedLink).toHaveTextContent("cheatsheetseries.owasp.org");

    // Remove the newly added Resource optimistically -> shows 5s Undo HUD without sending DELETE yet
    await view.user.click(screen.getByRole("button", { name: "Remove “OWASP SSRF Cheat Sheet”" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: /OWASP SSRF Cheat Sheet/i }),
      ).not.toBeInTheDocument(),
    );
    const hud = await screen.findByRole("status");
    expect(hud).toHaveTextContent("Resource removed");
    expect(server.calls.filter((c) => c.method === "DELETE")).toHaveLength(0);

    // Clicking Undo restores the Resource without permanent deletion
    await view.user.click(within(hud).getByRole("button", { name: "Undo" }));
    expect(
      await screen.findByRole("link", { name: /OWASP SSRF Cheat Sheet/i }),
    ).toBeInTheDocument();
    expect(server.calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });

  it("commits custom Resource deletion after the 5-second Undo HUD dismisses", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" });

    // Add a custom Resource first
    await view.user.click(screen.getByRole("button", { name: "Add Resource" }));
    await view.user.type(screen.getByLabelText("Title"), "Deferred Delete Link");
    await view.user.type(screen.getByLabelText("URL"), "https://example.com/deferred");
    await view.user.click(screen.getByRole("button", { name: "Add Resource" }));
    await screen.findByRole("link", { name: /Deferred Delete Link/i });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Remove “Deferred Delete Link”" }));
      expect(screen.queryByRole("link", { name: /Deferred Delete Link/i })).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Resource removed");
      expect(server.calls.filter((c) => c.method === "DELETE")).toHaveLength(0);

      // Advance past the 5s HUD window -> DELETE commits cleanly
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });

      await waitFor(() => {
        expect(server.calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
      });
      expect(screen.queryByRole("link", { name: /Deferred Delete Link/i })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("restores an optimistically removed Resource and shows an alert if the committed DELETE fails", async () => {
    installFakeProgressServer([progressFixture]);
    mswServer.use(
      http.delete("*/api/v1/steps/:stepId/resources/:resourceId", () =>
        HttpResponse.json(
          { error: { code: "INTERNAL", message: "Could not delete resource" } },
          { status: 500 },
        ),
      ),
    );

    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(
        screen.getByRole("button", {
          name: /Remove “Server-side request forgery \(SSRF\)/i,
        }),
      );
      expect(
        screen.queryByRole("link", { name: /Server-side request forgery \(SSRF\)/i }),
      ).not.toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });

      expect(await screen.findByRole("alert")).toHaveTextContent(/could not delete resource/i);
      expect(
        await screen.findByRole("link", { name: /Server-side request forgery \(SSRF\)/i }),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("resets open Add Resource form and draft inputs when navigating between cached Steps", async () => {
    installFakeProgressServer([progressFixture]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 1000 * 60, retry: false } },
    });
    const { user, router } = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-authentication`],
      user: learner,
      queryClient,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: Authentication" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: /Previous Step/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        `/paths/${PATH_ID}/steps/apprentice-sql-injection`,
      );
    });

    await user.click(await screen.findByRole("button", { name: "Add Resource" }));
    await user.type(screen.getByLabelText("Title"), "SQLi Cheat Sheet");
    await user.type(screen.getByLabelText("URL"), "https://cheatsheetseries.owasp.org/sqli");

    await user.click(screen.getByRole("link", { name: /Next Step/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        `/paths/${PATH_ID}/steps/apprentice-authentication`,
      );
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: Authentication" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
  });

  it("never renders unsafe data: or javascript: Resource URLs as clickable links", async () => {
    const unsafeUrls = ["data:text/html,<script>alert(1)</script>", "javascript:alert(1)"];

    for (const unsafeUrl of unsafeUrls) {
      const unsafeResource = {
        id: "res-unsafe",
        orderIndex: 0,
        title: "Untrusted Resource",
        url: unsafeUrl,
        domain: "example.com",
        kind: "article",
        ogImageUrl: null,
      };

      const { container: lineContainer } = render(
        <ul>
          <ResourceLine resource={unsafeResource} />
        </ul>,
      );
      expect(lineContainer.querySelector("a")).toBeNull();
      expect(lineContainer).toHaveTextContent("Untrusted Resource");

      const { container: sectionContainer } = await renderWithProviders(
        <StepResourcesSection pathId="path-1" resources={[unsafeResource]} stepId="step-1" />,
        { user: learner },
      );
      expect(sectionContainer.querySelector("a")).toBeNull();
      expect(sectionContainer).toHaveTextContent("Untrusted Resource");
    }
  });

  it("delays the static layout-matched Step skeleton by 300ms and clears it once loaded", async () => {
    const fakeServer = installFakeProgressServer([progressFixture]);
    const detailPayload = fakeServer.stepDetail(PATH_ID, "apprentice-ssrf");
    let releaseDetail!: () => void;
    const detailGate = new Promise<void>((resolve) => {
      releaseDetail = resolve;
    });

    mswServer.use(
      http.get("*/api/v1/paths/:pathId/steps/:stepId", async () => {
        await detailGate;
        return HttpResponse.json(detailPayload);
      }),
    );

    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await renderAppRoutes({
        initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
        user: learner,
      });

      // Before 300ms: no skeleton flash
      expect(screen.queryByText("Loading Step…")).not.toBeInTheDocument();
      expect(document.querySelector('[data-slot="skeleton-region"]')).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      expect(screen.queryByText("Loading Step…")).not.toBeInTheDocument();

      // At 300ms+: layout-matched skeleton with calm reduced-motion-safe animation appears
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60);
      });
      expect(screen.getByText("Loading Step…")).toBeInTheDocument();
      const skeleton = document.querySelector('[data-slot="skeleton-region"]');
      expect(skeleton).not.toBeNull();
      expect(skeleton).toHaveAttribute("aria-busy", "true");
      expect(skeleton?.querySelectorAll('[data-slot="skeleton-bar"]').length).toBeGreaterThan(3);
      const spinner = skeleton?.querySelector('[data-slot="loading-spinner"]');
      expect(spinner).not.toBeNull();
      expect(spinner?.querySelector("svg.kora-spinner")).not.toBeNull();

      // Resolving the request clears the skeleton and renders the Step
      releaseDetail();
      expect(
        await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
      ).toBeInTheDocument();
      expect(document.querySelector('[data-slot="skeleton-region"]')).toBeNull();
    } finally {
      releaseDetail();
      vi.useRealTimers();
    }
  });

  it("animates the Step sub-tab layoutId indicator via __root.tsx LazyMotion when switching tabs", async () => {
    installFakeProgressServer([progressFixture]);

    const origRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const parentTab = this.closest('[role="tab"]');
      if (parentTab?.textContent?.includes("Study")) return new DOMRect(0, 40, 50, 2);
      if (parentTab?.textContent?.includes("Notes")) return new DOMRect(100, 40, 60, 2);
      return origRect.call(this);
    });

    try {
      const { user } = await renderAppRoutes({
        initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
        user: learner,
      });

      const tablist = await screen.findByRole("tablist", { name: "Step sections" });
      const notesTab = within(tablist).getByRole("tab", { name: "Notes" });
      await user.click(notesTab);
      await new Promise((resolve) => setTimeout(resolve, 40));

      const indicator = notesTab.querySelector("span.border-accent") as HTMLElement | null;
      expect(indicator).not.toBeNull();
      expect(indicator?.style.transform ?? "").not.toBe("");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("keeps an optimistically removed Resource hidden across refetches and round-trip Step navigation during the 5s Undo window", async () => {
    const fake = installFakeProgressServer([progressFixture]);
    const chapter1 = progressFixture.chapters[0];
    const step1 = chapter1?.steps[0];
    const step2 = chapter1?.steps[1];
    const firstResource = step1?.resources[0];
    if (!step1 || !step2 || !firstResource) {
      throw new Error("Expected progressFixture chapter 1 to have two steps with a resource");
    }

    const { user, router } = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/${step1.id}`],
      user: learner,
    });

    expect(await screen.findByRole("heading", { level: 1, name: step1.title })).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`Remove.*${firstResource.title}`, "i"),
      }),
    );

    expect(screen.queryByRole("link", { name: new RegExp(firstResource.title, "i") })).toBeNull();
    expect(await screen.findByText(/Resource removed/i)).toBeInTheDocument();

    // Trigger a refetch of Step 1 while DELETE is still deferred during the 5s Undo window
    await user.click(screen.getByRole("button", { name: /Add Resource/i }));
    await user.type(screen.getByLabelText(/^Title$/i), "Extra Guide");
    await user.type(screen.getByLabelText(/^URL$/i), "https://example.com/guide");
    await user.click(screen.getByRole("button", { name: /Add Resource/i }));
    expect(await screen.findByRole("link", { name: /Extra Guide/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: new RegExp(firstResource.title, "i") })).toBeNull();

    // Navigate away to Step 2 and back to Step 1 while Undo HUD is still open
    fireEvent.keyDown(window, { key: "]" });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/${step2.id}`);
    });
    expect(await screen.findByRole("heading", { level: 1, name: step2.title })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "[" });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/${step1.id}`);
    });
    expect(await screen.findByRole("heading", { level: 1, name: step1.title })).toBeInTheDocument();

    // Removed Resource must stay hidden across remount + refetch while Undo window is active
    expect(screen.queryByRole("link", { name: new RegExp(firstResource.title, "i") })).toBeNull();
    expect(screen.getByText(/Resource removed/i)).toBeInTheDocument();
    expect(fake.calls.filter((call) => call.method === "DELETE")).toHaveLength(0);

    // Clicking Undo restores the Resource immediately without ever firing DELETE
    await user.click(screen.getByRole("button", { name: /^Undo$/i }));
    expect(
      await screen.findByRole("link", { name: new RegExp(firstResource.title, "i") }),
    ).toBeInTheDocument();
    expect(fake.calls.filter((call) => call.method === "DELETE")).toHaveLength(0);
  });

  it("renders a lazy no-referrer hairline preview row for non-video Resources with safe ogImageUrl and falls back on image error", async () => {
    const withPreviews = {
      ...progressFixture,
      chapters: progressFixture.chapters.map((chapter) =>
        chapter.id !== "ch-learn-attacks"
          ? chapter
          : {
              ...chapter,
              steps: chapter.steps.map((step) =>
                step.id !== "apprentice-ssrf"
                  ? step
                  : {
                      ...step,
                      resources: [
                        {
                          id: "res-og-ok",
                          orderIndex: 0,
                          title: "PortSwigger SSRF Guide",
                          url: "https://portswigger.net/web-security/ssrf",
                          kind: "lab",
                          domain: "portswigger.net",
                          ogImageUrl: "https://portswigger.net/og/ssrf.png",
                        },
                        {
                          id: "res-og-unsafe",
                          orderIndex: 1,
                          title: "Insecure Image Resource",
                          url: "https://example.com/article",
                          kind: "article",
                          domain: "example.com",
                          ogImageUrl: "http://insecure.example.com/thumb.png",
                        },
                        {
                          id: "res-video-og",
                          orderIndex: 2,
                          title: "SSRF Walkthrough Video",
                          url: "https://www.youtube.com/watch?v=abc123",
                          kind: "video",
                          domain: "www.youtube.com",
                          ogImageUrl: "https://i.ytimg.com/vi/abc123/hqdefault.jpg",
                        },
                      ],
                    },
              ),
            },
      ),
    };

    installFakeProgressServer([withPreviews]);
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    const guideLink = await screen.findByRole("link", { name: /PortSwigger SSRF Guide/i });
    expect(guideLink).toHaveTextContent("Lab");
    expect(guideLink).toHaveTextContent("portswigger.net");

    const previewImg = guideLink.querySelector("img");
    expect(previewImg).not.toBeNull();
    expect(previewImg).toHaveAttribute("src", "https://portswigger.net/og/ssrf.png");
    expect(previewImg).toHaveAttribute("loading", "lazy");
    expect(previewImg).toHaveAttribute("referrerpolicy", "no-referrer");

    // Unsafe ogImageUrl and video resources do not render preview <img> here
    const unsafeLink = screen.getByRole("link", { name: /Insecure Image Resource/i });
    expect(unsafeLink.querySelector("img")).toBeNull();
    expect(unsafeLink).toHaveTextContent("Article");

    const videoLink = screen.getByRole("link", { name: /SSRF Walkthrough Video/i });
    expect(videoLink.querySelector("img")).toBeNull();
    expect(videoLink).toHaveTextContent("Video");

    // Image load error falls back seamlessly to plain hairline link row
    fireEvent.error(previewImg as HTMLImageElement);
    const updatedGuideLink = screen.getByRole("link", { name: /PortSwigger SSRF Guide/i });
    expect(updatedGuideLink.querySelector("img")).toBeNull();
    expect(updatedGuideLink).toHaveAttribute("href", "https://portswigger.net/web-security/ssrf");
    expect(updatedGuideLink).toHaveTextContent("Lab");
  });

  it("renders click-to-load 16:9 YouTube player regardless of stored kind, preserves start timestamp, and keeps Remove + Undo working", async () => {
    const withYouTube = {
      ...progressFixture,
      chapters: progressFixture.chapters.map((chapter) =>
        chapter.id !== "ch-learn-attacks"
          ? chapter
          : {
              ...chapter,
              steps: chapter.steps.map((step) =>
                step.id !== "apprentice-ssrf"
                  ? step
                  : {
                      ...step,
                      resources: [
                        {
                          id: "res-yt-legacy",
                          orderIndex: 0,
                          title: "SSRF Deep Dive Talk",
                          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s",
                          kind: "article",
                          domain: "www.youtube.com",
                          ogImageUrl: null,
                        },
                      ],
                    },
              ),
            },
      ),
    };

    installFakeProgressServer([withYouTube]);
    mswServer.use(
      http.get(
        "https://www.youtube-nocookie.com/embed/*",
        () => new HttpResponse("<html></html>", { headers: { "Content-Type": "text/html" } }),
      ),
    );
    const { user } = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    const playButton = await screen.findByRole("button", {
      name: "Play video: SSRF Deep Dive Talk",
    });

    // Zero third-party iframes before click
    expect(document.querySelector("iframe")).toBeNull();

    // Poster image uses lazy loading + no-referrer
    const posterImg = playButton.querySelector("img");
    expect(posterImg).not.toBeNull();
    expect(posterImg).toHaveAttribute("src", "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
    expect(posterImg).toHaveAttribute("loading", "lazy");
    expect(posterImg).toHaveAttribute("referrerpolicy", "no-referrer");

    // Hairline metadata bar preserves title, Video label (regardless of stored "article"), domain, external link, and Remove
    const externalLink = screen.getByRole("link", {
      name: /SSRF Deep Dive Talk.*\(opens in a new tab\)/i,
    });
    expect(externalLink).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s",
    );
    expect(externalLink).toHaveAttribute("target", "_blank");
    expect(externalLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(externalLink).toHaveTextContent("Video");
    expect(externalLink).toHaveTextContent("www.youtube.com");

    // Clicking Play swaps the poster into a privacy-enhanced youtube-nocookie iframe
    await user.click(playButton);
    expect(screen.queryByRole("button", { name: "Play video: SSRF Deep Dive Talk" })).toBeNull();

    const iframe = document.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe).toHaveAttribute("title", "SSRF Deep Dive Talk");
    expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1&start=90",
    );
    expect(iframe).toHaveAttribute(
      "allow",
      "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
    );
    expect(iframe).toHaveAttribute("allowfullscreen");
    expect(iframe).toHaveAttribute("referrerpolicy", "strict-origin-when-cross-origin");

    // Remove + 5s Undo HUD still works cleanly
    await user.click(screen.getByRole("button", { name: /Remove “SSRF Deep Dive Talk”/i }));
    expect(document.querySelector("iframe")).toBeNull();
    expect(await screen.findByText(/Resource removed/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Undo$/i }));
    expect(
      await screen.findByRole("button", { name: "Play video: SSRF Deep Dive Talk" }),
    ).toBeInTheDocument();
  });

  it("renders Vimeo click-to-load player with fallback surface when poster is missing, falls back gracefully on YouTube poster error, and keeps unsupported video hosts as link rows", async () => {
    const withMixedVideos = {
      ...progressFixture,
      chapters: progressFixture.chapters.map((chapter) =>
        chapter.id !== "ch-learn-attacks"
          ? chapter
          : {
              ...chapter,
              steps: chapter.steps.map((step) =>
                step.id !== "apprentice-ssrf"
                  ? step
                  : {
                      ...step,
                      resources: [
                        {
                          id: "res-vimeo",
                          orderIndex: 0,
                          title: "Vimeo Security Lecture",
                          url: "https://vimeo.com/76979871#t=45s",
                          kind: "video",
                          domain: "vimeo.com",
                          ogImageUrl: null,
                        },
                        {
                          id: "res-yt-fallback",
                          orderIndex: 1,
                          title: "YouTube Poster Fallback",
                          url: "https://youtu.be/M7lc1UVf-VE",
                          kind: "video",
                          domain: "youtu.be",
                          ogImageUrl: "https://cdn.example.com/yt-fallback.jpg",
                        },
                        {
                          id: "res-unsupported-video",
                          orderIndex: 2,
                          title: "Self-Hosted MP4 Talk",
                          url: "https://videos.example.com/talks/ssrf.mp4",
                          kind: "video",
                          domain: "videos.example.com",
                          ogImageUrl: null,
                        },
                      ],
                    },
              ),
            },
      ),
    };

    installFakeProgressServer([withMixedVideos]);
    mswServer.use(
      http.get(
        "https://player.vimeo.com/video/*",
        () => new HttpResponse("<html></html>", { headers: { "Content-Type": "text/html" } }),
      ),
    );
    const { user } = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    // Vimeo without poster renders clean fallback play button without <img>
    const vimeoButton = await screen.findByRole("button", {
      name: "Play video: Vimeo Security Lecture",
    });
    expect(vimeoButton.querySelector("img")).toBeNull();
    expect(vimeoButton).toHaveTextContent("Vimeo video");

    // Clicking Vimeo play loads player.vimeo.com iframe with #t=45s
    await user.click(vimeoButton);
    const vimeoIframe = document.querySelector("iframe");
    expect(vimeoIframe).not.toBeNull();
    expect(vimeoIframe).toHaveAttribute("title", "Vimeo Security Lecture");
    expect(vimeoIframe).toHaveAttribute(
      "src",
      "https://player.vimeo.com/video/76979871?autoplay=1#t=45s",
    );

    // YouTube poster error falls back to ogImageUrl, then to clean fallback surface
    const ytButton = screen.getByRole("button", {
      name: "Play video: YouTube Poster Fallback",
    });
    const ytPrimaryImg = ytButton.querySelector("img") as HTMLImageElement;
    expect(ytPrimaryImg).toHaveAttribute("src", "https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg");
    fireEvent.error(ytPrimaryImg);

    const ytFallbackImg = ytButton.querySelector("img") as HTMLImageElement;
    expect(ytFallbackImg).toHaveAttribute("src", "https://cdn.example.com/yt-fallback.jpg");
    fireEvent.error(ytFallbackImg);

    expect(ytButton.querySelector("img")).toBeNull();
    expect(ytButton).toHaveTextContent("YouTube video");

    // Unsupported video host stays a plain hairline link row with no play button or iframe
    expect(screen.queryByRole("button", { name: /Play video: Self-Hosted MP4 Talk/i })).toBeNull();
    const unsupportedLink = screen.getByRole("link", {
      name: /Self-Hosted MP4 Talk.*\(opens in a new tab\)/i,
    });
    expect(unsupportedLink).toHaveAttribute("href", "https://videos.example.com/talks/ssrf.mp4");
    expect(unsupportedLink).toHaveTextContent("Video");
  });

  it("renders click-to-load YouTube player for youtube.com/live/<ID> URLs with start timestamp", async () => {
    const withLiveVideo = {
      ...progressFixture,
      chapters: progressFixture.chapters.map((chapter) =>
        chapter.id !== "ch-learn-attacks"
          ? chapter
          : {
              ...chapter,
              steps: chapter.steps.map((step) =>
                step.id !== "apprentice-ssrf"
                  ? step
                  : {
                      ...step,
                      resources: [
                        {
                          id: "res-yt-live",
                          orderIndex: 0,
                          title: "SSRF Live Workshop",
                          url: "https://www.youtube.com/live/dQw4w9WgXcQ?t=1m30s",
                          kind: "video",
                          domain: "www.youtube.com",
                          ogImageUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
                        },
                      ],
                    },
              ),
            },
      ),
    };

    installFakeProgressServer([withLiveVideo]);
    mswServer.use(
      http.get(
        "https://www.youtube-nocookie.com/embed/*",
        () => new HttpResponse("<html></html>", { headers: { "Content-Type": "text/html" } }),
      ),
    );
    const { user } = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    const playButton = await screen.findByRole("button", {
      name: "Play video: SSRF Live Workshop",
    });
    await user.click(playButton);

    const iframe = document.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1&start=90",
    );
  });

  it("opens Study Guide in centered reading modal on demand, keeps Resources expanded, renders sticky header Regenerate + Quick Self-Check Ask Tutor + footer handoff, and preserves cached guide on Regenerate error", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();

    // Never auto-generates on mount; Resources disclosure starts expanded on quiz Step with no Study Guide
    expect(server.studyGuideCalls).toHaveLength(0);
    const resourcesToggle = screen.getByRole("button", { name: /^Resources \(1\)/i });
    expect(resourcesToggle).toHaveAttribute("aria-expanded", "true");

    // Explicit trigger opens centered wide reading modal immediately and streams Study Guide
    const generateTrigger = screen.getByRole("button", { name: "Generate Study Guide" });
    await view.user.click(generateTrigger);
    expect(server.studyGuideCalls).toHaveLength(1);

    const dialog = await screen.findByRole("dialog", { name: /Study Guide/i });
    expect(dialog).toHaveAttribute("data-variant", "reading");
    expect(await within(dialog).findByText(/How to approach this Step/i)).toBeInTheDocument();

    // Sticky header shows plain "Generated <Date>", Regenerate, and non-overlapping Close control
    expect(within(dialog).getByText(/^Generated\s+\d{1,2}\s+[A-Z][a-z]{2}$/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/Generated\s+Done/i)).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Regenerate" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Close Study Guide" })).toBeInTheDocument();
    expect(within(dialog).getByText(/Quick Self-Check/i)).toBeInTheDocument();

    // Sticky footer formative hand-off band renders Take the Quiz CTA inside modal
    const handoff = dialog.querySelector('[data-slot="study-guide-handoff"]') as HTMLElement;
    expect(handoff).not.toBeNull();
    expect(within(handoff).getByRole("button", { name: "Take the Quiz" })).toBeInTheDocument();

    // Close modal via Escape -> focus returns to inline trigger row ("Open Study Guide"), Resources stays expanded
    await view.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const openTrigger = screen.getByRole("button", { name: "Open Study Guide" });
    expect(document.activeElement).toBe(openTrigger);
    expect(screen.getByText(/^Generated\s+\d{1,2}\s+[A-Z][a-z]{2}$/)).toBeInTheDocument();
    expect(resourcesToggle).toHaveAttribute("aria-expanded", "true");

    // Reopen modal and click Ask Tutor -> closes modal FIRST, switches/focuses Tutor, and sends prompt
    await view.user.click(openTrigger);
    const reopenedDialog = await screen.findByRole("dialog", { name: /Study Guide/i });
    const askButtons = within(reopenedDialog).getAllByRole("button", { name: /^Ask Tutor:/i });
    const firstAskButton = askButtons[0];
    if (!firstAskButton) {
      throw new Error("Expected at least one Ask Tutor button");
    }
    await view.user.click(firstAskButton);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const tutorPanel = document.querySelector('[data-tab-panel="tutor"]') as HTMLElement;
    expect(tutorPanel).not.toBeNull();
    expect(tutorPanel.contains(document.activeElement)).toBe(true);
    expect(
      await within(tutorPanel).findByText(/What invariant protects Apprentice labs: SSRF/i),
    ).toBeInTheDocument();
    expect(await within(tutorPanel).findByText(/Tutor tip for/i)).toBeInTheDocument();

    // Reopen modal and trigger Regenerate failure -> preserves previously cached Study Guide + shows alert inside modal
    mswServer.use(
      http.post("*/api/v1/paths/:pathId/steps/:stepId/study-guide", () =>
        HttpResponse.json(
          { error: { code: "AI_QUOTA_EXCEEDED", message: "Daily Study Guide quota reached." } },
          { status: 429 },
        ),
      ),
    );
    await view.user.click(screen.getByRole("button", { name: "Open Study Guide" }));
    const errorDialog = await screen.findByRole("dialog", { name: /Study Guide/i });
    await view.user.click(within(errorDialog).getByRole("button", { name: "Regenerate" }));
    expect(await within(errorDialog).findByRole("alert")).toHaveTextContent(
      /Daily Study Guide quota reached/i,
    );
    expect(within(errorDialog).getByText(/How to approach this Step/i)).toBeInTheDocument();
  });

  it("keeps Resources expanded by default even with a cached Study Guide on manual Steps and supports Variant A Tutor starter chips, Append to Notes, indicator dot, Reset, [ / ] suppression, and Quick action shortcuts", async () => {
    const server = installFakeProgressServer([rustPathFixture]);
    server.seedStudyGuide(
      "rust-echo-server",
      [
        "## Deliverable & Approach",
        "Bind `TcpListener` on localhost and echo full frames cleanly.",
        "## Verification Checklist",
        "- [ ] Echoes multi-line payloads",
        "- [ ] Handles client EOF gracefully",
        "Finished the deliverable? Mark this Step complete.",
      ].join("\n\n"),
    );

    const queryClient = createTestQueryClient();
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${rustPathFixture.path.id}/steps/rust-echo-server`],
      user: learner,
      queryClient,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Build an Async TCP Echo Server" }),
    ).toBeInTheDocument();

    // Manual Step: Resources stays expanded by default even when Study Guide is cached
    const resourcesToggle = screen.getByRole("button", { name: /^Resources \(/i });
    expect(resourcesToggle).toHaveAttribute("aria-expanded", "true");

    // Mobile tab for manual Step quiz/completion is labeled "Complete"
    const mobileTablist = screen.getByRole("tablist", { name: "Step sections" });
    expect(within(mobileTablist).getByRole("tab", { name: "Complete" })).toBeInTheDocument();
    expect(within(mobileTablist).queryByRole("tab", { name: "Quiz" })).toBeNull();

    // Companion rail defaults to Tutor; clicking starter chip sends prompt & persists turn
    const railTablist = screen.getByRole("tablist", { name: "Companion rail" });
    expect(within(railTablist).getByRole("tab", { name: "Tutor" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(document.querySelector('[data-slot="notes-indicator-dot"]')).toBeNull();

    // Typing [ or ] inside Tutor composer does NOT navigate away
    const tutorInput = screen.getByRole("textbox", { name: "Ask Tutor" });
    await view.user.click(tutorInput);
    await view.user.keyboard("[[");
    await view.user.keyboard("]");
    expect(view.router.state.location.pathname).toBe(
      `/paths/${rustPathFixture.path.id}/steps/rust-echo-server`,
    );
    expect(tutorInput).toHaveValue("[]");
    await view.user.clear(tutorInput);

    // Click manual starter chip -> streams Tutor reply -> Append to Notes updates Note & lights up dot
    await view.user.click(screen.getByRole("button", { name: "Break down the deliverable steps" }));
    expect(await screen.findByText(/Tutor tip for/i)).toBeInTheDocument();

    await view.user.click(screen.getByRole("button", { name: "Append to Notes" }));
    expect(await screen.findByText("Appended to Notes")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="notes-indicator-dot"]')).not.toBeNull();

    await view.user.click(within(railTablist).getByRole("tab", { name: "Notes" }));
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue(
      "Tutor tip for **Build an Async TCP Echo Server**: ground your answer in the boundary invariant (Break down the deliverable steps).",
    );

    // Switch back to Tutor and Reset -> clears Tutor thread without clearing Study Guide or Notes
    await view.user.click(within(railTablist).getByRole("tab", { name: "Tutor" }));
    await view.user.click(screen.getByRole("button", { name: "Reset Tutor conversation" }));
    const tutorPanelAfterReset = document.querySelector('[data-tab-panel="tutor"]') as HTMLElement;
    expect(tutorPanelAfterReset).not.toBeNull();
    await waitFor(() => {
      expect(within(tutorPanelAfterReset).queryByText(/Tutor tip for/i)).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Open Study Guide" })).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Note" }).getAttribute("value") ??
        (screen.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement).value,
    ).toContain("Build an Async TCP Echo Server");

    // Sticky breadcrumb Quick action button completes manual Step
    await view.user.click(screen.getByRole("button", { name: "Quick action: Mark complete" }));
    await settled(queryClient);
    expect(await screen.findByRole("button", { name: "Undo completion" })).toBeInTheDocument();
  });

  it("deep-links to ?tab=tutor and disables Study Guide generation and Tutor composer on locked Steps", async () => {
    installFakeProgressServer([progressFixture]);
    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-xxe?tab=tutor`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: XXE injection" }),
    ).toBeInTheDocument();

    const mobileTablist = screen.getByRole("tablist", { name: "Step sections" });
    expect(within(mobileTablist).getByRole("tab", { name: "Tutor" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("button", { name: "Generate Study Guide" })).toBeDisabled();
    expect(screen.getByText(/Locked — unlock earlier Steps first/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Ask Tutor" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Ask Tutor" })).toHaveAttribute(
      "placeholder",
      "Unlock this Step to ask Tutor",
    );
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Explain the core mental model" })).toBeNull();
  });

  it("keeps Study Guide SSE stream alive when modal is closed mid-stream, shows accumulated text on reopen, and aborts on Step navigation", async () => {
    installFakeProgressServer([progressFixture]);
    const encoder = new TextEncoder();
    const controllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const signals: AbortSignal[] = [];

    mswServer.use(
      http.post("*/api/v1/paths/:pathId/steps/:stepId/study-guide", ({ request }) => {
        signals.push(request.signal);
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controllers.push(controller);
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream; charset=utf-8" },
        });
      }),
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();

    // Start generation -> modal opens immediately with Writing…
    await view.user.click(screen.getByRole("button", { name: "Generate Study Guide" }));
    const dialog = await screen.findByRole("dialog", { name: /Study Guide/i });
    expect(within(dialog).getByText("Writing Study Guide…")).toBeInTheDocument();
    await waitFor(() => {
      expect(controllers).toHaveLength(1);
    });

    // Close modal mid-stream via Escape -> SSE stays alive, inline trigger shows Writing… + Open Study Guide
    await view.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(signals[0]?.aborted).toBe(false);
    expect(screen.getByText("Writing…")).toBeInTheDocument();
    const openBtn = screen.getByRole("button", { name: "Open Study Guide" });
    expect(document.activeElement).toBe(openBtn);

    // Emit partial chunk while modal is closed -> reopen immediately displays accumulated content
    act(() => {
      controllers[0]?.enqueue(
        encoder.encode(
          `event: chunk\ndata: ${JSON.stringify({ delta: "## Mental Model\n\nLive streamed draft." })}\n\n`,
        ),
      );
    });
    await view.user.click(openBtn);
    const reopenedDialog = await screen.findByRole("dialog", { name: /Study Guide/i });
    expect(await within(reopenedDialog).findByText(/Live streamed draft\./i)).toBeInTheDocument();

    // Complete stream cleanly -> shows Generated date, Regenerate, and Take the Quiz
    const markdown =
      "## Mental Model\n\nLive streamed draft.\n\n## Quick Self-Check\n\n1. Why validate URLs?";
    act(() => {
      controllers[0]?.enqueue(
        encoder.encode(
          `event: done\ndata: ${JSON.stringify({
            stepId: "apprentice-ssrf",
            studyGuideMarkdown: markdown,
            studyGuideGeneratedAt: "2026-12-05T14:00:00.000Z",
          })}\n\n`,
        ),
      );
      controllers[0]?.close();
    });

    expect(
      await within(reopenedDialog).findByRole("button", { name: "Regenerate" }),
    ).toBeInTheDocument();
    expect(
      within(reopenedDialog).getByRole("button", { name: "Take the Quiz" }),
    ).toBeInTheDocument();

    // Trigger Regenerate and close mid-stream -> inline shows Regenerating…
    await view.user.click(within(reopenedDialog).getByRole("button", { name: "Regenerate" }));
    await waitFor(() => {
      expect(controllers).toHaveLength(2);
    });
    await view.user.click(
      within(reopenedDialog).getByRole("button", { name: "Close Study Guide" }),
    );
    expect(screen.getByText("Regenerating…")).toBeInTheDocument();
    expect(signals[1]?.aborted).toBe(false);

    // Navigating to another Step via ] aborts the active SSE stream cleanly
    await view.user.keyboard("]");
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/apprentice-xxe`);
    });
    expect(signals[1]?.aborted).toBe(true);
  });

  it("closes Study Guide modal before opening Quiz Runner on Take the Quiz, preserves Mark Step complete on manual Steps, and switches to ?tab=tutor on narrow screens", async () => {
    const server = installFakeProgressServer([progressFixture, rustPathFixture]);
    server.seedStudyGuide(
      "apprentice-ssrf",
      "## Overview\n\nSSRF basics.\n\n## Quick Self-Check\n\n1. What is an allowlist?",
    );
    server.seedStudyGuide(
      "rust-echo-server",
      "## Deliverable & Approach\n\nBuild the echo loop.\n\nFinished the deliverable? Mark this Step complete.",
    );

    // 1. Take the Quiz inside Study Guide modal closes Study Guide first, then opens Step Quiz Sheet without stacking
    const quizView = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });
    await quizView.user.click(await screen.findByRole("button", { name: "Open Study Guide" }));
    const guideDialog = await screen.findByRole("dialog", { name: /Study Guide/i });
    await quizView.user.click(within(guideDialog).getByRole("button", { name: "Take the Quiz" }));

    await waitFor(() => {
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
    });
    const quizSheet = screen.getByRole("dialog", { name: "Step Quiz" });
    expect(quizSheet).toHaveAttribute("data-variant", "sheet");
    expect(screen.queryByRole("dialog", { name: /Study Guide/i })).not.toBeInTheDocument();
    await quizView.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // 2. Manual Step preserves Mark Step complete handoff inside modal
    const manualQueryClient = createTestQueryClient();
    const manualView = await renderAppRoutes({
      initialEntries: [`/paths/${rustPathFixture.path.id}/steps/rust-echo-server`],
      user: learner,
      queryClient: manualQueryClient,
    });
    await manualView.user.click(await screen.findByRole("button", { name: "Open Study Guide" }));
    const manualDialog = await screen.findByRole("dialog", { name: /Study Guide/i });
    await manualView.user.click(
      within(manualDialog).getByRole("button", { name: "Mark Step complete" }),
    );
    await settled(manualQueryClient);
    expect(server.calls).toContainEqual({
      method: "PUT",
      stepId: "rust-echo-server",
      body: {},
    });
    await manualView.user.keyboard("{Escape}");

    // 3. Narrow (<1120px) Ask Tutor closes modal, updates ?tab=tutor, and focuses Tutor
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(max-width: 1119px)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;

    try {
      const mobileView = await renderAppRoutes({
        initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
        user: learner,
      });
      await mobileView.user.click(await screen.findByRole("button", { name: "Open Study Guide" }));
      const mobileGuide = await screen.findByRole("dialog", { name: /Study Guide/i });
      await mobileView.user.click(
        within(mobileGuide).getByRole("button", { name: "Ask Tutor: What is an allowlist?" }),
      );

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => {
        expect(mobileView.router.state.location.search).toEqual({ tab: "tutor" });
      });
      const tutorPanel = document.querySelector('[data-tab-panel="tutor"]') as HTMLElement;
      expect(tutorPanel.contains(document.activeElement)).toBe(true);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("renders a compact icon-only Tutor composer with scroll containment and empty/whitespace disabled state", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf?tab=tutor`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();

    const tutorPanel = document.querySelector('[data-tab-panel="tutor"]') as HTMLElement;
    expect(tutorPanel).not.toBeNull();

    const scrollContainer = tutorPanel.querySelector(".overflow-y-auto");
    expect(scrollContainer).not.toBeNull();
    expect(scrollContainer).toHaveClass("overscroll-contain");

    const tutorInput = within(tutorPanel).getByRole("textbox", { name: "Ask Tutor" });
    expect(tutorInput).toHaveAttribute("rows", "1");
    expect(tutorInput).toHaveAttribute("placeholder", "Ask about this Step…");

    const sendButton = within(tutorPanel).getByRole("button", { name: "Send" });
    expect(sendButton).toBeDisabled();
    expect(sendButton).toHaveTextContent("");
    expect(sendButton.querySelector("svg")).not.toBeNull();

    // Whitespace-only input keeps Send disabled
    await view.user.type(tutorInput, "   ");
    expect(sendButton).toBeDisabled();
    expect(server.tutorCalls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("auto-resizes Tutor composer up to 140px, supports Shift+Enter newline vs Enter submit, ignores composing Enter, and resets height on send", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf?tab=tutor`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();

    const tutorPanel = document.querySelector('[data-tab-panel="tutor"]') as HTMLElement;
    const tutorInput = within(tutorPanel).getByRole("textbox", {
      name: "Ask Tutor",
    }) as HTMLTextAreaElement;
    const sendButton = within(tutorPanel).getByRole("button", { name: "Send" });

    let simulatedScrollHeight = 72;
    Object.defineProperty(tutorInput, "scrollHeight", {
      configurable: true,
      get: () => simulatedScrollHeight,
    });

    await view.user.click(tutorInput);
    await view.user.type(tutorInput, "Line 1");
    expect(sendButton).toBeEnabled();
    expect(tutorInput.style.height).toBe("72px");

    // Shift+Enter inserts a newline instead of submitting and expands up to 140px cap
    simulatedScrollHeight = 220;
    await view.user.keyboard("{Shift>}{Enter}{/Shift}");
    await view.user.type(tutorInput, "Line 2");
    expect(tutorInput).toHaveValue("Line 1\nLine 2");
    expect(tutorInput.style.height).toBe("140px");
    expect(server.tutorCalls.filter((c) => c.method === "POST")).toHaveLength(0);

    // IME composing Enter does not submit
    fireEvent.keyDown(tutorInput, { key: "Enter", isComposing: true });
    expect(server.tutorCalls.filter((c) => c.method === "POST")).toHaveLength(0);

    // Enter submits, clears draft, resets height cleanly, and displays reply
    await view.user.keyboard("{Enter}");
    expect(await within(tutorPanel).findByText(/Tutor tip for/i)).toBeInTheDocument();
    expect(within(tutorPanel).getAllByText(/Line 1/).length).toBeGreaterThanOrEqual(1);
    expect(tutorInput).toHaveValue("");
    expect(tutorInput.style.height).toBe("auto");
    expect(sendButton).toBeDisabled();

    // Clicking the icon-only Send button also submits a typed prompt
    simulatedScrollHeight = 44;
    await view.user.type(tutorInput, "How do allowlists help?");
    expect(sendButton).toBeEnabled();
    await view.user.click(sendButton);

    expect(await within(tutorPanel).findByText("How do allowlists help?")).toBeInTheDocument();
    expect(server.tutorCalls.filter((c) => c.method === "POST")).toHaveLength(2);
  });

  it("shows aria-busy and spinner on the Send button while Tutor reply is streaming and restores idle state on completion", async () => {
    installFakeProgressServer([progressFixture]);
    let releaseStream!: () => void;
    const streamGate = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });

    mswServer.use(
      http.post("*/api/v1/paths/:pathId/steps/:stepId/tutor/messages", async () => {
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(
              encoder.encode(`event: chunk\ndata: ${JSON.stringify({ delta: "Thinking " })}\n\n`),
            );
            await streamGate;
            const userMessage = {
              id: "tutor-stream-u1",
              role: "user",
              content: "Why does DNS rebinding matter?",
              orderIndex: 0,
              createdAt: "2026-12-05T14:05:01.000Z",
            };
            const assistantMessage = {
              id: "tutor-stream-a1",
              role: "assistant",
              content: "Thinking through DNS rebinding protections.",
              orderIndex: 1,
              createdAt: "2026-12-05T14:05:02.000Z",
            };
            controller.enqueue(
              encoder.encode(
                `event: done\ndata: ${JSON.stringify({
                  userMessage,
                  assistantMessage,
                  messages: [userMessage, assistantMessage],
                })}\n\n`,
              ),
            );
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream; charset=utf-8" },
        });
      }),
    );

    try {
      const view = await renderAppRoutes({
        initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf?tab=tutor`],
        user: learner,
      });

      expect(
        await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
      ).toBeInTheDocument();

      const tutorPanel = document.querySelector('[data-tab-panel="tutor"]') as HTMLElement;
      const tutorInput = within(tutorPanel).getByRole("textbox", { name: "Ask Tutor" });
      const sendButton = within(tutorPanel).getByRole("button", { name: "Send" });

      await view.user.type(tutorInput, "Why does DNS rebinding matter?");
      await view.user.click(sendButton);

      await waitFor(() => {
        expect(sendButton).toHaveAttribute("aria-busy", "true");
      });
      expect(sendButton).toBeDisabled();
      expect(tutorInput).toBeDisabled();
      expect(sendButton.querySelector('[data-slot="spinner"]')).not.toBeNull();

      releaseStream();

      expect(
        await within(tutorPanel).findByText("Thinking through DNS rebinding protections."),
      ).toBeInTheDocument();
      expect(sendButton).not.toHaveAttribute("aria-busy");
      expect(sendButton.querySelector('[data-slot="spinner"]')).toBeNull();
      expect(sendButton.querySelector("svg")).not.toBeNull();
      expect(tutorInput).toBeEnabled();
    } finally {
      releaseStream();
    }
  });

  it("shows prerequisite lock banners and Choose next Branch / View Path recap hand-offs on fork, waiting-merge, and final Steps", async () => {
    const server = installFakeProgressServer([branchingProgressFixture, rustPathFixture]);
    const queryClient = createTestQueryClient();

    // 1. Prerequisite-locked Capstone shows missing Prerequisite Chapter names in breadcrumb header & Quiz section
    await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}/steps/step-capstone-audit`],
      user: learner,
      queryClient,
    });

    const capstoneBreadcrumb = await screen.findByRole("navigation", { name: "Breadcrumb" });
    expect(capstoneBreadcrumb).toHaveTextContent("Security Review Capstone · Step 1 of 2");
    expect(
      screen.getByText(
        /Complete Frontend XSS Defense & Backend API Hardening to unlock Security Review Capstone\. You can read/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Complete Frontend XSS Defense & Backend API Hardening to unlock Security Review Capstone.",
      ),
    ).toBeInTheDocument();

    // 2. Fork Step shows newly unlocked Branches + Choose next Branch link
    await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}/steps/step-cookie-flags`],
      user: learner,
      queryClient: createTestQueryClient(),
    });
    expect(
      await screen.findByText(
        "Newly unlocked Branches: Frontend XSS Defense & Backend API Hardening.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose next Branch" })).toHaveAttribute(
      "href",
      `/paths/${branchingProgressFixture.path.id}/plan`,
    );

    // 3. Completing a parallel Branch that is waiting on its sibling at a merge shows missing Prerequisite cue
    const waitingView = await renderAppRoutes({
      initialEntries: [`/paths/${branchingProgressFixture.path.id}/steps/step-csp-policy`],
      user: learner,
      queryClient: createTestQueryClient(),
    });
    await waitingView.user.click(await screen.findByRole("button", { name: "Mark complete" }));
    await waitFor(() => expect(server.calls.length).toBeGreaterThanOrEqual(1));
    expect(
      await screen.findByText("Complete Backend API Hardening to unlock Security Review Capstone."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose next Branch" })).toHaveAttribute(
      "href",
      `/paths/${branchingProgressFixture.path.id}/plan`,
    );

    // 4. Completing the final remaining Step of a Path shows View Path recap
    const finalView = await renderAppRoutes({
      initialEntries: [`/paths/${rustPathFixture.path.id}/steps/rust-echo-server`],
      user: learner,
      queryClient: createTestQueryClient(),
    });
    await finalView.user.click(await screen.findByRole("button", { name: "Mark complete" }));
    expect(
      await screen.findByText("Every Chapter and Step in this Path is complete."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View Path recap" })).toHaveAttribute(
      "href",
      `/paths/${rustPathFixture.path.id}`,
    );
  });

  it("locks the desktop Step companion rail to a fixed remaining-viewport height across Tutor and Notes tabs", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();

    const companionRail = screen.getByRole("complementary", { name: "Step companion" });
    expect(companionRail).toHaveClass("wide:sticky", "wide:top-16", "wide:h-[calc(100dvh-5rem)]");
    expect(companionRail).not.toHaveClass("wide:max-h-[calc(100vh-5rem)]");

    const railTablistHeader = within(companionRail).getByRole("tablist", { name: "Companion rail" })
      .parentElement as HTMLElement;
    expect(railTablistHeader).toHaveClass("shrink-0");

    const tutorPanel = companionRail.querySelector('[data-tab-panel="tutor"]') as HTMLElement;
    expect(tutorPanel).toHaveClass("flex", "min-h-0", "flex-1", "flex-col");
    const tutorThread = tutorPanel.querySelector(".overflow-y-auto") as HTMLElement;
    expect(tutorThread).toHaveClass("min-h-0", "flex-1", "overflow-y-auto", "overscroll-contain");
    const tutorComposerForm = within(tutorPanel)
      .getByRole("textbox", { name: "Ask Tutor" })
      .closest("form") as HTMLElement;
    expect(tutorComposerForm).toHaveClass("shrink-0");

    // Switching to Notes preserves the exact same fixed-height companion rail container
    const railTablist = within(companionRail).getByRole("tablist", { name: "Companion rail" });
    await view.user.click(within(railTablist).getByRole("tab", { name: "Notes" }));

    const notesPanel = companionRail.querySelector('[data-tab-panel="notes"]') as HTMLElement;
    expect(notesPanel).toHaveClass("flex", "min-h-0", "flex-1", "flex-col");
    expect(companionRail).toHaveClass("wide:h-[calc(100dvh-5rem)]");
  });

  it("applies compact viewport-lock on Tutor and Notes tabs below 1120px while preserving document scroll on Study and Quiz tabs", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    const heading = await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" });
    const main = heading.closest("main") as HTMLElement;
    const tablist = screen.getByRole("tablist", { name: "Step sections" });
    const companionRail = screen.getByRole("complementary", { name: "Step companion" });

    // Study tab (default) retains normal document scroll
    expect(main).not.toHaveAttribute("data-viewport-lock");
    expect(companionRail).not.toHaveClass("max-wide:flex-1");

    // Switching to Tutor activates compact viewport lock and pins composer inside flex rail
    await view.user.click(within(tablist).getByRole("tab", { name: "Tutor" }));
    await waitFor(() => {
      expect(main).toHaveAttribute("data-viewport-lock", "compact");
    });
    expect(main).toHaveClass("max-wide:flex", "max-wide:min-h-0", "max-wide:flex-col");
    expect(companionRail).toHaveClass(
      "max-wide:flex",
      "max-wide:min-h-0",
      "max-wide:flex-1",
      "max-wide:flex-col",
    );
    const studyTabPanel = document.querySelector('[data-tab-panel="study"]') as HTMLElement;
    expect(studyTabPanel.parentElement).toHaveClass("max-wide:hidden");

    // Switching to Notes keeps compact viewport lock active and stretches Notes section
    await view.user.click(within(tablist).getByRole("tab", { name: "Notes" }));
    expect(main).toHaveAttribute("data-viewport-lock", "compact");
    const notesSection = within(companionRail)
      .getByRole("textbox", { name: "Note" })
      .closest("section") as HTMLElement;
    expect(notesSection).toHaveClass("flex", "h-full", "min-h-0", "flex-col");

    // Switching to Quiz releases compact viewport lock for normal document scroll
    await view.user.click(within(tablist).getByRole("tab", { name: "Quiz" }));
    await waitFor(() => {
      expect(main).not.toHaveAttribute("data-viewport-lock");
    });
    expect(companionRail).not.toHaveClass("max-wide:flex-1");
  });

  it("restores focus to a live visible control when closing StepQuizSheet opened from Study Guide Take the Quiz, without breaking direct Take Quiz or Quick action focus return", async () => {
    const server = installFakeProgressServer([progressFixture]);
    installFakeQuizServer(server);
    server.seedStudyGuide(
      "apprentice-ssrf",
      "## Overview\n\nSSRF basics.\n\n## Quick Self-Check\n\n1. What is an allowlist?",
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    const openGuideBtn = await screen.findByRole("button", { name: "Open Study Guide" });

    // 1. Open Study Guide -> Take the Quiz -> Escape returns focus to Open Study Guide (not document.body)
    await view.user.click(openGuideBtn);
    const guideDialog = await screen.findByRole("dialog", { name: /Study Guide/i });
    await view.user.click(within(guideDialog).getByRole("button", { name: "Take the Quiz" }));

    const quizSheet = await screen.findByRole("dialog", { name: "Step Quiz" });
    expect(quizSheet).toBeInTheDocument();
    await view.user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(openGuideBtn);

    // 2. Open Study Guide -> Take the Quiz -> Close Quiz button also returns focus to Open Study Guide
    await view.user.click(openGuideBtn);
    const guideDialog2 = await screen.findByRole("dialog", { name: /Study Guide/i });
    await view.user.click(within(guideDialog2).getByRole("button", { name: "Take the Quiz" }));

    const quizSheet2 = await screen.findByRole("dialog", { name: "Step Quiz" });
    await view.user.click(within(quizSheet2).getByRole("button", { name: "Close Quiz" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(openGuideBtn);

    // 3. Direct Take Quiz button -> Escape returns focus to Take Quiz
    const takeQuizBtn = screen.getByRole("button", { name: "Take Quiz" });
    await view.user.click(takeQuizBtn);
    await screen.findByRole("dialog", { name: "Step Quiz" });
    await view.user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(takeQuizBtn);

    // 4. Desktop Quick action button -> Escape returns focus to Quick action
    const quickActionBtn = screen.getByRole("button", { name: "Quick action: Take Quiz" });
    await view.user.click(quickActionBtn);
    await screen.findByRole("dialog", { name: "Step Quiz" });
    await view.user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(quickActionBtn);
  });

  it("frames the desktop Step companion rail with a crisp header bar while keeping the 640px reading spine and compact tabs unboxed", async () => {
    installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Apprentice labs: SSRF",
    });
    expect(heading).toHaveClass("tracking-[-0.025em]", "md:tracking-[-0.03em]");

    const companionRail = screen.getByRole("complementary", { name: "Step companion" });
    expect(companionRail).toHaveClass(
      "wide:border-rule",
      "wide:bg-paper",
      "wide:rounded-md",
      "wide:border",
      "wide:overflow-hidden",
    );
    // Compact (< 1120px) stays full-width and unboxed (no unprefixed box border or radius)
    expect(companionRail).not.toHaveClass("border", "rounded-md", "bg-paper");

    const railTablist = within(companionRail).getByRole("tablist", { name: "Companion rail" });
    const railHeaderBar = railTablist.parentElement as HTMLElement;
    expect(railHeaderBar).toHaveClass("bg-paper-2", "border-b", "border-rule", "shrink-0");

    // Keyboard arrow navigation works across Companion rail tabs
    const tutorRailTab = within(railTablist).getByRole("tab", { name: "Tutor" });
    const notesRailTab = within(railTablist).getByRole("tab", { name: "Notes" });
    expect(tutorRailTab).toHaveAttribute("aria-selected", "true");
    tutorRailTab.focus();
    await view.user.keyboard("{ArrowRight}");
    expect(notesRailTab).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(notesRailTab);
    await view.user.keyboard("{ArrowLeft}");
    expect(tutorRailTab).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(tutorRailTab);

    // 640px reading spine stays Tier 3 open and unboxed (no DraftingFrame or registration marks)
    const studyPanel = document.querySelector('[data-tab-panel="study"]') as HTMLElement;
    expect(studyPanel.querySelector('[data-slot="drafting-frame"]')).toBeNull();
    expect(studyPanel.querySelector('[data-slot="registration-mark"]')).toBeNull();
  });

  it("styles Step Tutor Learner and Tutor turns with architectural borders and You / Tutor speaker labels across streaming and persisted states", async () => {
    installFakeProgressServer([progressFixture]);
    let releaseStream!: () => void;
    const streamGate = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });

    mswServer.use(
      http.post("*/api/v1/paths/:pathId/steps/:stepId/tutor/messages", async () => {
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(
              encoder.encode(
                `event: chunk\ndata: ${JSON.stringify({ delta: "Checking **hostname** validation" })}\n\n`,
              ),
            );
            await streamGate;
            const userMessage = {
              id: "tutor-framed-u1",
              role: "user",
              content: "Why check both DNS and IP ranges?",
              orderIndex: 0,
              createdAt: "2026-12-05T14:05:01.000Z",
            };
            const assistantMessage = {
              id: "tutor-framed-a1",
              role: "assistant",
              content: "Checking **hostname** validation blocks rebinding before sockets connect.",
              orderIndex: 1,
              createdAt: "2026-12-05T14:05:02.000Z",
            };
            controller.enqueue(
              encoder.encode(
                `event: done\ndata: ${JSON.stringify({
                  userMessage,
                  assistantMessage,
                  messages: [userMessage, assistantMessage],
                })}\n\n`,
              ),
            );
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream; charset=utf-8" },
        });
      }),
    );

    try {
      const view = await renderAppRoutes({
        initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf?tab=tutor`],
        user: learner,
      });

      expect(
        await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
      ).toBeInTheDocument();

      const tutorPanel = document.querySelector('[data-tab-panel="tutor"]') as HTMLElement;
      const tutorInput = within(tutorPanel).getByRole("textbox", { name: "Ask Tutor" });
      await view.user.type(tutorInput, "Why check both DNS and IP ranges?");
      await view.user.click(within(tutorPanel).getByRole("button", { name: "Send" }));

      // Streaming turns carry You / Tutor speaker labels and architectural framing
      await waitFor(() => {
        expect(tutorPanel.querySelectorAll('[data-slot="tutor-turn"]')).toHaveLength(2);
      });
      const streamingUserTurn = tutorPanel.querySelector(
        '[data-slot="tutor-turn"][data-role="user"]',
      ) as HTMLElement;
      const streamingTutorTurn = tutorPanel.querySelector(
        '[data-slot="tutor-turn"][data-role="assistant"]',
      ) as HTMLElement;
      expect(streamingUserTurn).toHaveClass("border-rule", "bg-paper", "rounded-md", "border");
      expect(within(streamingUserTurn).getByText("You")).toBeInTheDocument();
      expect(
        within(streamingUserTurn).getByText("Why check both DNS and IP ranges?"),
      ).toBeInTheDocument();

      expect(streamingTutorTurn).toHaveClass("border-rule", "bg-paper-2", "rounded-md", "border");
      expect(within(streamingTutorTurn).getByText("Tutor")).toBeInTheDocument();

      releaseStream();

      // Persisted turns keep architectural framing, You / Tutor labels, and Append to Notes action
      expect(
        await within(tutorPanel).findByText(/blocks rebinding before sockets connect/i),
      ).toBeInTheDocument();

      const persistedUserTurn = tutorPanel.querySelector(
        '[data-slot="tutor-turn"][data-role="user"]',
      ) as HTMLElement;
      const persistedTutorTurn = tutorPanel.querySelector(
        '[data-slot="tutor-turn"][data-role="assistant"]',
      ) as HTMLElement;

      expect(persistedUserTurn).toHaveClass("border-rule", "bg-paper", "rounded-md", "border");
      expect(within(persistedUserTurn).getByText("You")).toBeInTheDocument();
      expect(persistedTutorTurn).toHaveClass("border-rule", "bg-paper-2", "rounded-md", "border");
      expect(within(persistedTutorTurn).getByText("Tutor")).toBeInTheDocument();

      await view.user.click(
        within(persistedTutorTurn).getByRole("button", { name: "Append to Notes" }),
      );
      expect(within(persistedTutorTurn).getByRole("status")).toHaveTextContent("Appended to Notes");
    } finally {
      releaseStream();
    }
  });

  it("ignores modifier-key browser navigation shortcuts (Meta/Alt/Ctrl + Arrow) on companion rail and mobile Step tabs while keeping plain Arrow navigation working", async () => {
    installFakeProgressServer([progressFixture]);

    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" });

    const railTablist = screen.getByRole("tablist", { name: "Companion rail" });
    const tutorTab = within(railTablist).getByRole("tab", { name: "Tutor" });
    const notesTab = within(railTablist).getByRole("tab", { name: "Notes" });

    tutorTab.focus();
    expect(tutorTab).toHaveAttribute("aria-selected", "true");

    for (const init of [
      { key: "ArrowLeft", metaKey: true },
      { key: "ArrowRight", altKey: true },
      { key: "ArrowRight", ctrlKey: true },
    ]) {
      const event = new KeyboardEvent("keydown", {
        ...init,
        bubbles: true,
        cancelable: true,
      });
      act(() => {
        tutorTab.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(false);
      expect(tutorTab).toHaveAttribute("aria-selected", "true");
      expect(notesTab).toHaveAttribute("aria-selected", "false");
      expect(document.activeElement).toBe(tutorTab);
    }

    // Mobile Step sections tablist also ignores modifier-key shortcuts
    const mobileTablist = screen.getByRole("tablist", { name: "Step sections" });
    const studyMobileTab = within(mobileTablist).getByRole("tab", { name: "Study" });
    studyMobileTab.focus();
    const mobileAltArrowRight = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      studyMobileTab.dispatchEvent(mobileAltArrowRight);
    });
    expect(mobileAltArrowRight.defaultPrevented).toBe(false);
    expect(studyMobileTab).toHaveAttribute("aria-selected", "true");

    // Plain unmodified ArrowRight still switches companion rail tab from Tutor -> Notes
    tutorTab.focus();
    const plainArrowRight = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      tutorTab.dispatchEvent(plainArrowRight);
    });
    expect(plainArrowRight.defaultPrevented).toBe(true);
    expect(notesTab).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(notesTab);
  });
});
