import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { streamChapterSummary } from "@/features/progress/api/chapter-summary";
import { ChapterSummaryPanel } from "@/features/progress/ui/chapter-summary-panel";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import {
  branchingProgressFixture,
  completeProgressFixture,
  progressFixture,
} from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes, renderWithProviders } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com", timezone: "UTC" };
const PATH_ID = progressFixture.path.id;
const CH1_ID = progressFixture.chapters[0].id;
const BRANCHING_PATH_ID = branchingProgressFixture.path.id;

describe("Chapter Summaries on Path view", () => {
  it("opens centered reading modal on linear Path Plan, streams sanitized Markdown, keeps Steps in view, and returns focus on Escape", async () => {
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

    // Compact hairline trigger row without inline accordion disclosure; Steps stay visible
    expect(within(ch1Section).getByText("Chapter Summary")).toBeInTheDocument();
    expect(
      within(ch1Section).getByRole("link", { name: "Open Step “Apprentice labs: SSRF”" }),
    ).toBeInTheDocument();

    const generateBtn = within(ch1Section).getByRole("button", { name: "Generate" });
    expect(generateBtn).not.toHaveAttribute("aria-expanded");

    await view.user.click(generateBtn);

    const dialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(dialog).toHaveAttribute("data-variant", "reading");
    const header = dialog.querySelector('[data-slot="dialog-reading-header"]') as HTMLElement;
    expect(header).not.toBeNull();
    expect(within(header).getByText("Learn the attacks")).toBeInTheDocument();
    expect(
      await within(dialog).findByRole("heading", { name: "Key Takeaways" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/From Your Notes/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Bind parameters strictly and verify/i)).toBeInTheDocument();
    expect(dialog.querySelector("script")).toBeNull();

    // Sticky header shows generated date, Regenerate, and Close controls
    expect(within(dialog).getByText(/Generated 4 Dec 2026/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Regenerate" })).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Close Chapter Summary" }),
    ).toBeInTheDocument();

    expect(fake.summaryCalls).toEqual([{ method: "POST", chapterId: CH1_ID, regenerate: false }]);

    // Pressing Escape dismisses the modal and returns focus to the inline Open trigger
    await view.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const openBtn = within(ch1Section).getByRole("button", { name: "Open" });
    expect(document.activeElement).toBe(openBtn);
    expect(within(ch1Section).getByText("4 Dec 2026")).toBeInTheDocument();
  });

  it("lazily loads a cached Chapter Summary inside the reading modal, regenerates with updated Notes, and preserves cached content on 429 quota error", async () => {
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

    // Lazy loading: GET is not called until the modal is opened
    expect(within(ch1Section).getByText("20 Nov 2026")).toBeInTheDocument();
    expect(fake.summaryCalls).toEqual([]);

    await view.user.click(within(ch1Section).getByRole("button", { name: "Open" }));

    const dialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(await within(dialog).findByText("Initial cached takeaway.")).toBeInTheDocument();
    expect(within(dialog).getByText(/Generated 20 Nov 2026/)).toBeInTheDocument();
    expect(fake.summaryCalls).toEqual([{ method: "GET", chapterId: CH1_ID }]);

    // Learner adds a Note and clicks Regenerate inside the modal (consumes 1/1 quota)
    fake.seedNote("apprentice-ssrf", "Block cloud metadata 169.254.169.254 at egress firewall.");
    await view.user.click(within(dialog).getByRole("button", { name: "Regenerate" }));

    expect(
      await within(dialog).findByText(/Block cloud metadata 169\.254\.169\.254/i),
    ).toBeInTheDocument();
    expect(fake.summaryCalls).toContainEqual({
      method: "POST",
      chapterId: CH1_ID,
      regenerate: true,
    });

    // Clicking Regenerate again hits 429 quota limit; alert displays and cached summary remains visible
    await view.user.click(within(dialog).getByRole("button", { name: "Regenerate" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(/AI quota reached for Chapter Summaries/i);
    expect(
      within(dialog).getByText(/Block cloud metadata 169\.254\.169\.254/i),
    ).toBeInTheDocument();
  });

  it("upgrades 100%-complete uncached Chapter into a single accent-wash trigger row without stacked duplicate triggers", async () => {
    const fake = installFakeProgressServer([completeProgressFixture]);

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;

    const calloutText = within(ch1Section).getByText(/Chapter complete/i);
    expect(calloutText).toBeInTheDocument();
    expect(calloutText.parentElement?.className).not.toMatch(/\bborder-l-2\b/);

    // Single trigger row only: no separate stacked Generate/Open button
    const generateBtn = within(ch1Section).getByRole("button", {
      name: "Generate Chapter Summary",
    });
    expect(within(ch1Section).queryByRole("button", { name: "Generate" })).toBeNull();
    expect(within(ch1Section).queryByRole("button", { name: "Open" })).toBeNull();

    await view.user.click(generateBtn);

    const dialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(dialog).toHaveAttribute("data-variant", "reading");
    expect(
      await within(dialog).findByRole("heading", { name: "Key Takeaways" }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(fake.summaryCalls.some((c) => c.method === "POST" && c.chapterId === CH1_ID)).toBe(
        true,
      );
    });
  });

  it("upgrades 100%-complete cached Chapter into a single Review Chapter Summary trigger row and lazily loads via GET", async () => {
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
    expect(within(ch1Section).queryByRole("button", { name: "Open" })).toBeNull();

    await view.user.click(reviewBtn);

    const dialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(await within(dialog).findByText("Ready to review cached note.")).toBeInTheDocument();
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

  it("keeps SSE stream alive when modal is closed mid-stream, shows inline Generating status + Open button, and resumes seamlessly on reopen", async () => {
    const firstChapter = progressFixture.chapters[0];
    if (!firstChapter) {
      throw new Error("Expected fixture chapter");
    }
    const completedChapter = {
      ...firstChapter,
      done: firstChapter.total,
      summaryGeneratedAt: null,
    };

    const controllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const signals: AbortSignal[] = [];
    let streamCount = 0;
    const encoder = new TextEncoder();

    server.use(
      http.post(`*/api/v1/chapters/${completedChapter.id}/summary`, ({ request }) => {
        streamCount += 1;
        signals.push(request.signal);
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controllers.push(controller);
            controller.enqueue(encoder.encode('event: chunk\ndata: {"delta":"Live chunk"}\n\n'));
          },
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }),
    );

    const { user, unmount } = await renderWithProviders(
      <ChapterSummaryPanel chapter={completedChapter} pathId={PATH_ID} />,
      { user: learner },
    );

    await user.click(screen.getByRole("button", { name: "Generate Chapter Summary" }));
    const dialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(await within(dialog).findByText(/Generating Chapter Summary/i)).toBeInTheDocument();
    const streamingIndicator = within(dialog)
      .getByText(/Generating Chapter Summary/i)
      .closest('[data-slot="summary-streaming-indicator"]');
    expect(streamingIndicator).not.toBeNull();
    expect(streamingIndicator?.querySelector("svg.kora-spinner")).not.toBeNull();
    expect(await within(dialog).findByText("Live chunk")).toBeInTheDocument();

    // Close modal mid-stream -> SSE stays alive, inline trigger row shows Generating… + Open
    await user.click(within(dialog).getByRole("button", { name: "Close Chapter Summary" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(signals[0]?.aborted).toBe(false);
    expect(screen.getByText("Generating…")).toBeInTheDocument();

    const openBtn = screen.getByRole("button", { name: "Open" });
    expect(document.activeElement).toBe(openBtn);

    // Emit more chunks while modal is closed
    act(() => {
      controllers[0]?.enqueue(encoder.encode('event: chunk\ndata: {"delta":" while closed."}\n\n'));
    });

    // Reopen modal -> immediately shows accumulated content without starting another stream
    await user.click(openBtn);
    const reopenedDialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(await within(reopenedDialog).findByText("Live chunk while closed.")).toBeInTheDocument();
    expect(within(reopenedDialog).getByRole("button", { name: "Regenerate" })).toBeDisabled();
    expect(streamCount).toBe(1);

    // Finish stream cleanly
    act(() => {
      controllers[0]?.enqueue(
        encoder.encode(
          `event: done\ndata: {"summary":{"chapterId":"${completedChapter.id}","summaryMarkdown":"Complete summary","summaryGeneratedAt":"2026-01-01T00:00:00.000Z"},"cached":false}\n\n`,
        ),
      );
      controllers[0]?.close();
    });

    expect(await within(reopenedDialog).findByText("Complete summary")).toBeInTheDocument();
    expect(within(reopenedDialog).getByRole("button", { name: "Regenerate" })).toBeEnabled();

    // Unmounting aborts any remaining stream cleanly
    unmount();
  });

  it("hides Chapter Summary controls on unreached future Chapters and reveals them once a Chapter is reached", async () => {
    installFakeProgressServer([progressFixture]);

    await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    // Chapter 1 is reached
    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;
    expect(within(ch1Section).getByText("Chapter Summary")).toBeInTheDocument();
    expect(within(ch1Section).getByRole("button", { name: "Generate" })).toBeInTheDocument();

    // Chapter 2 is unreached — no trigger rendered
    const ch2Section = screen
      .getByRole("heading", { name: /Prove it/ })
      .closest("section") as HTMLElement;
    expect(within(ch2Section).queryByText("Chapter Summary")).not.toBeInTheDocument();
    expect(within(ch2Section).queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();
    expect(
      within(ch2Section).queryByRole("button", { name: /Generate Chapter Summary/i }),
    ).not.toBeInTheDocument();
  });

  it("renders reading modal trigger in branching Path Plan Chapter inspector and mobile disclosures, keeping Steps visible and resetting/aborting on Chapter switch", async () => {
    const fake = installFakeProgressServer([branchingProgressFixture]);
    fake.seedChapterSummary(
      "ch-http-basics",
      "## HTTP Security Foundations\n\n### Key Takeaways\n- Enforce HttpOnly and SameSite cookies.",
      "2026-11-21T10:00:00.000Z",
    );

    const controllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const signals: AbortSignal[] = [];
    const encoder = new TextEncoder();

    server.use(
      http.post("*/api/v1/chapters/ch-xss-defense/summary", ({ request }) => {
        signals.push(request.signal);
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controllers.push(controller);
            controller.enqueue(
              encoder.encode('event: chunk\ndata: {"delta":"XSS defense draft"}\n\n'),
            );
          },
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }),
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${BRANCHING_PATH_ID}/plan`],
      user: learner,
    });

    const tree = await screen.findByRole("region", { name: "Path skill tree" });
    const inspector = screen.getByRole("complementary", { name: "Chapter inspector" });

    // Default selected frontier Chapter ("Frontend XSS Defense") is incomplete & reached
    expect(
      within(inspector).getByRole("heading", { level: 2, name: "Frontend XSS Defense" }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByRole("link", { name: "Enforce Content Security Policy" }),
    ).toBeInTheDocument();

    // Start streaming XSS Defense summary, then close modal mid-stream
    await view.user.click(within(inspector).getByRole("button", { name: "Generate" }));
    const xssDialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(within(xssDialog).getByText("Frontend XSS Defense")).toBeInTheDocument();
    expect(await within(xssDialog).findByText("XSS defense draft")).toBeInTheDocument();

    await view.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(inspector).getByText("Generating…")).toBeInTheDocument();
    expect(signals[0]?.aborted).toBe(false);

    // Switching Chapters in inspector aborts the in-flight stream and resets state cleanly
    await view.user.click(within(tree).getByRole("button", { name: /Backend API Hardening/i }));
    expect(
      within(inspector).getByRole("heading", { level: 2, name: "Backend API Hardening" }),
    ).toBeInTheDocument();
    expect(signals[0]?.aborted).toBe(true);
    expect(within(inspector).queryByText("Generating…")).not.toBeInTheDocument();
    expect(within(inspector).getByRole("button", { name: "Generate" })).toBeInTheDocument();

    // Completed Chapter ("HTTP Security Foundations") upgrades to single Review Chapter Summary trigger
    await view.user.click(within(tree).getByRole("button", { name: /HTTP Security Foundations/i }));
    expect(
      within(inspector).getByRole("button", { name: "Review Chapter Summary" }),
    ).toBeInTheDocument();
    expect(within(inspector).queryByRole("button", { name: "Open" })).toBeNull();
    expect(
      within(inspector).getByRole("link", { name: "Harden session cookie flags" }),
    ).toBeInTheDocument();

    await view.user.click(
      within(inspector).getByRole("button", { name: "Review Chapter Summary" }),
    );
    const httpDialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(
      await within(httpDialog).findByText("Enforce HttpOnly and SameSite cookies."),
    ).toBeInTheDocument();
    await view.user.keyboard("{Escape}");

    // Unreached locked Chapter ("Security Review Capstone") renders no trigger
    await view.user.click(within(tree).getByRole("button", { name: /Security Review Capstone/i }));
    expect(within(inspector).queryByText("Chapter Summary")).not.toBeInTheDocument();
    expect(within(inspector).queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();

    // Mobile chapter disclosure also opens the centered reading modal
    const mobileHttpToggle = screen.getByRole("button", {
      name: /HTTP Security Foundations/i,
      expanded: false,
    });
    await view.user.click(mobileHttpToggle);
    const mobileDisclosure = mobileHttpToggle.nextElementSibling as HTMLElement;
    const mobileReviewBtn = within(mobileDisclosure).getByRole("button", {
      name: "Review Chapter Summary",
    });
    await view.user.click(mobileReviewBtn);

    const mobileDialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(
      await within(mobileDialog).findByText("Enforce HttpOnly and SameSite cookies."),
    ).toBeInTheDocument();
    expect(fake.summaryCalls).toContainEqual({ method: "GET", chapterId: "ch-http-basics" });
  });

  it("handles inline GET load failure with Reload and first-time POST failure with Try again inside the reading modal", async () => {
    const fake = installFakeProgressServer([progressFixture]);
    fake.seedChapterSummary(
      CH1_ID,
      "## Learn the attacks\n\n### Key Takeaways\n- Recovered after reload.",
      "2026-11-20T12:00:00.000Z",
    );

    let failGet = true;
    server.use(
      http.get(`*/api/v1/chapters/${CH1_ID}/summary`, () => {
        if (failGet) {
          return HttpResponse.json(
            { error: { code: "INTERNAL_ERROR", message: "Temporary storage failure." } },
            { status: 500 },
          );
        }
        return HttpResponse.json({
          chapterId: CH1_ID,
          summaryMarkdown: "## Learn the attacks\n\n### Key Takeaways\n- Recovered after reload.",
          summaryGeneratedAt: "2026-11-20T12:00:00.000Z",
        });
      }),
    );

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;
    await view.user.click(within(ch1Section).getByRole("button", { name: "Open" }));

    const dialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(await within(dialog).findByText("Couldn’t load Chapter Summary.")).toBeInTheDocument();

    failGet = false;
    await view.user.click(within(dialog).getByRole("button", { name: "Reload" }));
    expect(await within(dialog).findByText("Recovered after reload.")).toBeInTheDocument();
  });

  it("shows inline stream error and Try again when first-time POST generation fails", async () => {
    installFakeProgressServer([progressFixture]);

    let failPost = true;
    server.use(
      http.post(`*/api/v1/chapters/${CH1_ID}/summary`, () => {
        if (failPost) {
          return HttpResponse.json(
            { error: { code: "AI_ERROR", message: "Upstream model timed out." } },
            { status: 502 },
          );
        }
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode('event: chunk\ndata: {"delta":"Retry succeeded."}\n\n'),
            );
            controller.enqueue(
              encoder.encode(
                `event: done\ndata: {"summary":{"chapterId":"${CH1_ID}","summaryMarkdown":"Retry succeeded.","summaryGeneratedAt":"2026-12-04T12:00:00.000Z"},"cached":false}\n\n`,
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

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });

    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;
    await view.user.click(within(ch1Section).getByRole("button", { name: "Generate" }));

    const dialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /Upstream model timed out\./i,
    );

    failPost = false;
    await view.user.click(within(dialog).getByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByText("Retry succeeded.")).toBeInTheDocument();
  });

  it("treats a prematurely closed Chapter Summary SSE stream as an error, clears partial draft, preserves cached summary on regenerate, and exposes retry + closed-row alert", async () => {
    const encoder = new TextEncoder();

    // 1. Unit check: aborted stream does NOT fire onStreamError
    const abortController = new AbortController();
    server.use(
      http.post("*/api/v1/chapters/ch-aborted/summary", () => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('event: chunk\ndata: {"delta":"Partial"}\n\n'));
            abortController.abort();
            controller.close();
          },
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }),
    );
    let abortedStreamErrorCalled = false;
    await streamChapterSummary("ch-aborted", {
      signal: abortController.signal,
      onChunk: () => {},
      onStreamError: () => {
        abortedStreamErrorCalled = true;
      },
    }).catch(() => {});
    expect(abortedStreamErrorCalled).toBe(false);

    // 2. First-time generation: stream closes after chunk without done/error -> alert + Try again + partial cleared
    const fake = installFakeProgressServer([progressFixture]);
    let failFirstPrematurely = true;
    server.use(
      http.post(`*/api/v1/chapters/${CH1_ID}/summary`, () => {
        if (failFirstPrematurely) {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                encoder.encode('event: chunk\ndata: {"delta":"Partial incomplete draft"}\n\n'),
              );
              controller.close();
            },
          });
          return new HttpResponse(stream, {
            status: 200,
            headers: { "content-type": "text/event-stream" },
          });
        }
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode('event: chunk\ndata: {"delta":"Full summary after retry."}\n\n'),
            );
            controller.enqueue(
              encoder.encode(
                `event: done\ndata: {"summary":{"chapterId":"${CH1_ID}","summaryMarkdown":"Full summary after retry.","summaryGeneratedAt":"2026-12-05T12:00:00.000Z"},"cached":false}\n\n`,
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

    const view = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/plan`],
      user: learner,
    });
    const ch1Section = (await screen.findByRole("heading", { name: /Learn the attacks/ })).closest(
      "section",
    ) as HTMLElement;
    await view.user.click(within(ch1Section).getByRole("button", { name: "Generate" }));

    const dialog = await screen.findByRole("dialog", { name: /Chapter Summary/i });
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(/ended unexpectedly/i);
    expect(within(dialog).queryByText("Partial incomplete draft")).not.toBeInTheDocument();
    const tryAgainBtn = within(dialog).getByRole("button", { name: "Try again" });
    expect(tryAgainBtn).toBeEnabled();

    // Retry succeeds cleanly
    failFirstPrematurely = false;
    await view.user.click(tryAgainBtn);
    expect(await within(dialog).findByText("Full summary after retry.")).toBeInTheDocument();

    // 3. Regenerating with cached summary: stream closes prematurely -> alert + Regenerate enabled + cached preserved
    let closeController!: ReadableStreamDefaultController<Uint8Array>;
    server.use(
      http.post(`*/api/v1/chapters/${CH1_ID}/summary`, () => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            closeController = controller;
            controller.enqueue(
              encoder.encode('event: chunk\ndata: {"delta":"Truncated regen"}\n\n'),
            );
          },
        });
        return new HttpResponse(stream, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      }),
    );

    await view.user.click(within(dialog).getByRole("button", { name: "Regenerate" }));
    expect(await within(dialog).findByText("Truncated regen")).toBeInTheDocument();

    act(() => {
      closeController.close();
    });

    const regenAlert = await within(dialog).findByRole("alert");
    expect(regenAlert).toHaveTextContent(/ended unexpectedly/i);
    expect(within(dialog).queryByText("Truncated regen")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Full summary after retry.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Regenerate" })).toBeEnabled();

    // 4. Closing modal mid-stream on premature close renders inline role="alert" on trigger row
    await view.user.click(within(dialog).getByRole("button", { name: "Regenerate" }));
    expect(await within(dialog).findByText("Truncated regen")).toBeInTheDocument();
    await view.user.click(within(dialog).getByRole("button", { name: "Close Chapter Summary" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    act(() => {
      closeController.close();
    });

    const rowAlert = await within(ch1Section).findByRole("alert");
    expect(rowAlert).toHaveTextContent(/ended unexpectedly/i);
    expect(within(rowAlert).getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(fake.summaryCalls).toBeDefined();
  });
});
