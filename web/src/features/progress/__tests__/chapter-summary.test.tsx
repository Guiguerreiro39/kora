import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { completeProgressFixture, progressFixture } from "@/test/fixtures/progress.fixture";
import { renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com", timezone: "UTC" };
const PATH_ID = progressFixture.path.id;
const CH1_ID = progressFixture.chapters[0].id;

describe("Chapter Summaries on Path view", () => {
  it("streams a first-time Chapter Summary reflecting Steps and Notes, renders sanitized Markdown, and shows timestamp and Regenerate action", async () => {
    const fake = installFakeProgressServer([progressFixture]);
    fake.seedNote(
      "apprentice-sql-injection",
      "Bind parameters strictly and verify <script>alert(1)</script> never executes.",
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    const ch1Heading = await screen.findByRole("heading", { name: /Learn the attacks/ });
    const ch1Section = ch1Heading.closest("section") as HTMLElement;

    const toggle = within(ch1Section).getByRole("button", { name: /Chapter Summary/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await view.user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    // GET checks cache first; no POST until Learner triggers generation
    const generateBtn = await within(ch1Section).findByRole("button", {
      name: /Generate Chapter Summary/i,
    });
    expect(fake.summaryCalls).toEqual([{ method: "GET", chapterId: CH1_ID }]);

    await view.user.click(generateBtn);

    await within(ch1Section).findByRole("heading", { name: "Key Takeaways" });
    expect(within(ch1Section).getByText(/From Your Notes/i)).toBeInTheDocument();
    expect(
      within(ch1Section).getByText(/Bind parameters strictly and verify/i),
    ).toBeInTheDocument();
    // Sanitized rendering: never mounts executable <script> tags
    expect(ch1Section.querySelector("script")).toBeNull();

    // Timestamp and Regenerate action appear once finalized
    expect(within(ch1Section).getByText(/Generated 4 Dec 2026/)).toBeInTheDocument();
    expect(within(ch1Section).getByRole("button", { name: "Regenerate" })).toBeInTheDocument();

    expect(fake.summaryCalls).toEqual([
      { method: "GET", chapterId: CH1_ID },
      { method: "POST", chapterId: CH1_ID, regenerate: false },
    ]);
  });

  it("loads a cached Chapter Summary via GET without triggering generation, regenerates with updated Notes, and shows clear 429 quota feedback while preserving the cached summary", async () => {
    const fake = installFakeProgressServer([progressFixture]);
    fake.seedChapterSummary(
      CH1_ID,
      "## Learn the attacks\n\n### Key Takeaways\n- Initial cached takeaway.",
      "2026-11-20T12:00:00.000Z",
    );
    fake.setSummaryQuotaLimit(1);

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;

    await view.user.click(within(ch1Section).getByRole("button", { name: /Chapter Summary/i }));

    expect(await within(ch1Section).findByText("Initial cached takeaway.")).toBeInTheDocument();
    expect(within(ch1Section).getByText(/Generated 20 Nov 2026/)).toBeInTheDocument();
    expect(fake.summaryCalls).toEqual([{ method: "GET", chapterId: CH1_ID }]);

    // Learner adds a Note and clicks Regenerate (consumes 1/1 quota)
    fake.seedNote("apprentice-ssrf", "Block cloud metadata 169.254.169.254 at egress firewall.");
    await view.user.click(within(ch1Section).getByRole("button", { name: "Regenerate" }));

    expect(
      await within(ch1Section).findByText(/Block cloud metadata 169\.254\.169\.254/i),
    ).toBeInTheDocument();
    expect(fake.summaryCalls).toContainEqual({
      method: "POST",
      chapterId: CH1_ID,
      regenerate: true,
    });

    // Clicking Regenerate again hits 429 quota limit; error displays and cached summary stays visible
    await view.user.click(within(ch1Section).getByRole("button", { name: "Regenerate" }));

    const alert = await within(ch1Section).findByRole("alert");
    expect(alert).toHaveTextContent(/AI quota reached for Chapter Summaries/i);
    expect(
      within(ch1Section).getByText(/Block cloud metadata 169\.254\.169\.254/i),
    ).toBeInTheDocument();
  });

  it("highlights a subtle Chapter Summary callout when a Chapter reaches 100% completion", async () => {
    const fake = installFakeProgressServer([completeProgressFixture]);

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;

    // Uncached 100%-complete Chapter invites generating a Chapter Summary
    expect(within(ch1Section).getByText(/Chapter complete/i)).toBeInTheDocument();
    const calloutGenerateBtn = within(ch1Section).getByRole("button", {
      name: "Generate Chapter Summary",
    });
    await view.user.click(calloutGenerateBtn);

    await within(ch1Section).findByRole("heading", { name: "Key Takeaways" });
    await waitFor(() => {
      expect(fake.summaryCalls.some((c) => c.method === "POST" && c.chapterId === CH1_ID)).toBe(
        true,
      );
    });
  });

  it("invites reviewing an existing cached Summary in the 100%-complete Chapter callout without calling POST", async () => {
    const fake = installFakeProgressServer([completeProgressFixture]);
    fake.seedChapterSummary(
      CH1_ID,
      "## Learn the attacks\n\n### Key Takeaways\n- Ready to review cached note.",
      "2026-11-22T12:00:00.000Z",
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;

    const reviewBtn = within(ch1Section).getByRole("button", {
      name: "Review Chapter Summary",
    });
    await view.user.click(reviewBtn);

    expect(await within(ch1Section).findByText("Ready to review cached note.")).toBeInTheDocument();
    expect(fake.summaryCalls).toEqual([{ method: "GET", chapterId: CH1_ID }]);
  });
});
