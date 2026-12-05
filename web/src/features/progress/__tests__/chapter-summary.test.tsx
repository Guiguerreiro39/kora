import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { streamChapterSummary } from "@/features/progress/api/chapter-summary";
import { ChapterSummaryPanel } from "@/features/progress/ui/chapter-summary-panel";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { completeProgressFixture, progressFixture } from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes, renderWithProviders } from "@/test/render";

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
    const panelId = toggle.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    const panel = document.getElementById(panelId as string);
    expect(panel).toHaveAttribute("data-state", "closed");
    expect(panel).toHaveAttribute("aria-hidden", "true");

    await view.user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).toHaveAttribute("data-state", "open");
    expect(panel).toHaveAttribute("aria-hidden", "false");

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

    // Uncached 100%-complete Chapter invites generating a Chapter Summary without a side-tab stripe
    const calloutText = within(ch1Section).getByText(/Chapter complete/i);
    expect(calloutText).toBeInTheDocument();
    expect(calloutText.parentElement?.className).not.toMatch(/\bborder-l-2\b/);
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

  it("handles split CRLF (\\r\\n\\r + \\n) across SSE chunks in streamChapterSummary", async () => {
    const encoder = new TextEncoder();
    server.use(
      http.post("*/api/v1/chapters/ch-split/summary", () => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('event: chunk\r\ndata: {"delta":"# Summary"}\r\n\r'));
            controller.enqueue(
              encoder.encode(
                '\nevent: done\r\ndata: {"summary":{"chapterId":"ch-split","summaryMarkdown":"# Summary","summaryGeneratedAt":"2026-01-01T00:00:00.000Z"},"cached":false}\r\n\r\n',
              ),
            );
            controller.close();
          },
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }),
    );

    const chunks: string[] = [];
    let doneCalled = false;
    await streamChapterSummary("ch-split", {
      onChunk: (d) => chunks.push(d),
      onDone: () => {
        doneCalled = true;
      },
    });

    expect(chunks).toEqual(["# Summary"]);
    expect(doneCalled).toBe(true);
  });

  it("keeps streaming state active when collapsing and re-opening/re-triggering while a summary stream is in flight", async () => {
    const firstChapter = progressFixture.chapters[0];
    if (!firstChapter) {
      throw new Error("Expected fixture chapter");
    }
    const completedChapter = {
      ...firstChapter,
      done: firstChapter.total,
      summaryGeneratedAt: null,
    };

    let releaseStream!: () => void;
    let streamCount = 0;
    const encoder = new TextEncoder();

    server.use(
      http.post(`*/api/v1/chapters/${completedChapter.id}/summary`, ({ request }) => {
        streamCount += 1;
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode('event: chunk\ndata: {"delta":"Live chunk"}\n\n'));
            await new Promise<void>((resolve) => {
              releaseStream = resolve;
              request.signal.addEventListener("abort", () => {
                try {
                  controller.error(new DOMException("Aborted", "AbortError"));
                } catch {}
                resolve();
              });
            });
            try {
              controller.enqueue(
                encoder.encode(
                  `event: done\ndata: {"summary":{"chapterId":"${completedChapter.id}","summaryMarkdown":"Complete summary","summaryGeneratedAt":"2026-01-01T00:00:00.000Z"},"cached":false}\n\n`,
                ),
              );
              controller.close();
            } catch {}
          },
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }),
    );

    const { user } = await renderWithProviders(
      <ChapterSummaryPanel chapter={completedChapter} pathId={PATH_ID} />,
      { user: learner },
    );

    await user.click(screen.getByRole("button", { name: "Generate Chapter Summary" }));
    expect(await screen.findByText(/Generating Chapter Summary/i)).toBeInTheDocument();
    const streamingIndicator = document.querySelector('[data-slot="summary-streaming-indicator"]');
    expect(streamingIndicator).not.toBeNull();
    expect(streamingIndicator?.querySelector(".motion-safe\\:animate-spin")).not.toBeNull();

    // Collapse panel while stream is active, then click callout button again
    await user.click(screen.getByRole("button", { name: /Chapter Summary/i }));
    await user.click(screen.getByRole("button", { name: "Generate Chapter Summary" }));

    await new Promise((r) => setTimeout(r, 80));

    expect(screen.queryByText(/Generating Chapter Summary/i)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeDisabled();
    expect(streamCount).toBe(1);

    releaseStream?.();
    expect(await screen.findByText("Complete summary")).toBeInTheDocument();
  });

  it("hides Chapter Summary controls on unreached future Chapters and reveals them once a Chapter is reached", async () => {
    installFakeProgressServer([progressFixture]);

    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    // Chapter 1 is reached (current Chapter with unlocked/completed Steps)
    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;
    expect(
      within(ch1Section).getByRole("button", { name: /Chapter Summary/i }),
    ).toBeInTheDocument();

    // Chapter 2 is unreached (all Steps locked, no cached summary) — trigger & Generate hidden
    const ch2Section = screen
      .getByRole("heading", { name: /Prove it/ })
      .closest("section") as HTMLElement;
    expect(
      within(ch2Section).queryByRole("button", { name: /Chapter Summary/i }),
    ).not.toBeInTheDocument();
    expect(
      within(ch2Section).queryByRole("button", { name: /Generate Chapter Summary/i }),
    ).not.toBeInTheDocument();
  });
});
