import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResourceLine } from "@/features/progress/ui/resource-line";
import { StepResourcesSection } from "@/features/progress/ui/step-resources-section";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  lastChapterOneStepFixture,
  progressFixture,
  rustPathFixture,
} from "@/test/fixtures/progress.fixture";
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
    expect(screen.getByText(/Chapter 1 of 2/)).toBeInTheDocument();
    expect(screen.getByText(/Step 3 of 5/)).toBeInTheDocument();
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

  it("lets the Learner skip quiz & mark complete on an unlocked quiz Step, then undo via HUD", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const queryClient = createTestQueryClient();
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
      queryClient,
    });

    const skipButton = await screen.findByRole("button", { name: "Skip quiz & mark complete" });
    await view.user.click(skipButton);
    await settled(queryClient);

    expect(server.calls).toContainEqual({
      method: "PUT",
      stepId: "apprentice-ssrf",
      body: { override: true },
    });
    expect(await screen.findByText(/Completed \(skipped quiz\)/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Untick Step" })).toBeInTheDocument();

    // HUD offers Undo, which sends DELETE and reverts back to Skip quiz button
    const hud = screen.getByRole("status");
    expect(hud).toHaveTextContent("Step 3 done");
    await view.user.click(within(hud).getByRole("button", { name: "Undo" }));
    await settled(queryClient);

    expect(server.calls.map((c) => `${c.method} ${c.stepId}`)).toEqual([
      "PUT apprentice-ssrf",
      "DELETE apprentice-ssrf",
    ]);
    expect(
      await screen.findByRole("button", { name: "Skip quiz & mark complete" }),
    ).toBeInTheDocument();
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
    const untickButton = await screen.findByRole("button", { name: "Untick Step" });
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

    const untickButton = await screen.findByRole("button", { name: "Untick Step" });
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

  it("shows sticky completion status with no untick button on a Quiz-passed Step", async () => {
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
    expect(screen.queryByRole("button", { name: "Untick Step" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Skip quiz & mark complete" }),
    ).not.toBeInTheDocument();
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
    expect(screen.getByText(/Locked until you complete earlier Steps/i)).toBeInTheDocument();
    // Study Brief & Resources stay visible!
    expect(screen.getByText(/XML DTD external entities/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /XML external entity \(XXE\) injection/i }),
    ).toBeInTheDocument();
    // No completion trigger available on locked Step
    expect(
      screen.queryByRole("button", { name: "Skip quiz & mark complete" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
  });

  it("validates custom Resource URLs and supports inline Resource add and remove", async () => {
    const server = installFakeProgressServer([progressFixture]);
    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/apprentice-ssrf`],
      user: learner,
    });

    await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" });

    // Open inline Add Resource form
    await view.user.click(screen.getByRole("button", { name: "Add Resource" }));

    // Submit invalid http:// URL -> shows validation error and does not add
    await view.user.type(screen.getByLabelText("Title"), "Insecure Link");
    await view.user.type(screen.getByLabelText("URL"), "http://insecure.example.com/ssrf");
    await view.user.click(screen.getByRole("button", { name: "Save Resource" }));

    expect(await screen.findByText(/valid https:\/\//i)).toBeInTheDocument();
    expect(server.calls.filter((c) => c.method === "POST")).toHaveLength(0);

    // Fix URL to valid https:// -> saves and renders immediately with host domain
    const urlInput = screen.getByLabelText("URL");
    await view.user.clear(urlInput);
    await view.user.type(urlInput, "https://cheatsheetseries.owasp.org/cheatsheets/SSRF.html");
    const titleInput = screen.getByLabelText("Title");
    await view.user.clear(titleInput);
    await view.user.type(titleInput, "OWASP SSRF Cheat Sheet");
    await view.user.click(screen.getByRole("button", { name: "Save Resource" }));

    const addedLink = await screen.findByRole("link", {
      name: /OWASP SSRF Cheat Sheet.*\(opens in a new tab\)/i,
    });
    expect(addedLink).toHaveAttribute(
      "href",
      "https://cheatsheetseries.owasp.org/cheatsheets/SSRF.html",
    );
    expect(addedLink).toHaveTextContent("cheatsheetseries.owasp.org");

    // Remove the newly added Resource inline
    await view.user.click(screen.getByRole("button", { name: "Remove “OWASP SSRF Cheat Sheet”" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: /OWASP SSRF Cheat Sheet/i }),
      ).not.toBeInTheDocument(),
    );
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
});
