import { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeView } from "@/shared/api/generated/models/homeView";
import type { IntakeSummaryView } from "@/shared/api/generated/models/intakeSummaryView";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { FAKE_CORRECT_ANSWERS, installFakeQuizServer } from "@/test/fake-quiz-server";
import {
  branchingProgressFixture,
  defaultHomeFixture,
  progressFixture,
  rustPathFixture,
} from "@/test/fixtures/progress.fixture";
import { server } from "@/test/msw-server";
import { renderAppRoutes } from "@/test/render";

const BASES = [
  "http://localhost:9999",
  "http://localhost:3000",
  "http://localhost:3001",
  "",
] as const;

const ada = {
  id: "u-ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  timezone: "UTC",
};

function stubHome(home: HomeView) {
  server.use(
    ...BASES.map((base) => http.get(`${base}/api/v1/home`, () => HttpResponse.json(home))),
  );
}

function stubActiveIntakes(intakes: readonly IntakeSummaryView[]) {
  server.use(
    ...BASES.map((base) =>
      http.get(`${base}/api/v1/intakes`, () => HttpResponse.json({ intakes })),
    ),
  );
}

function makeDraft(
  overrides: Partial<IntakeSummaryView> & { id: string; topic: string },
): IntakeSummaryView {
  return {
    status: "in_progress",
    messageCount: 2,
    hasDraftPath: false,
    draftPathTitle: null,
    generationStatus: "idle",
    generationStage: null,
    generationChaptersCompleted: null,
    generationChaptersTotal: null,
    generationAttempts: 0,
    generationError: null,
    generationStartedAt: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-02T10:00:00.000Z",
    ...overrides,
  };
}

function createFreshCacheQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 60_000, gcTime: 60_000 },
      mutations: { retry: false },
    },
  });
}

describe("Home Needs attention queue", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides the Needs attention section completely when there are zero Drafts, failed Quizzes, or pending Chapter Summaries", async () => {
    installFakeProgressServer([progressFixture, rustPathFixture]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome back, Ada" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Needs attention" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Needs attention" })).not.toBeInTheDocument();
  });

  it("prioritizes Drafts (Failed -> Ready -> Generating -> Clarifying) ahead of failed Quizzes and pending Chapter Summaries, capping visible rows at 4", async () => {
    stubHome({
      ...defaultHomeFixture,
      attention: {
        failedQuizzes: [
          {
            pathId: "path-appsec",
            pathTitle: "Application Security",
            stepId: "apprentice-ssrf",
            stepTitle: "Apprentice labs: SSRF",
            lastScorePercent: 40,
            attemptedAt: "2026-12-02T11:00:00.000Z",
          },
        ],
        pendingChapterSummaries: [
          {
            pathId: "path-appsec",
            pathTitle: "Application Security",
            chapterId: "ch-learn-attacks",
            chapterTitle: "Learn the attacks",
            completedAt: "2026-12-02T09:00:00.000Z",
          },
        ],
      },
    });
    // Intentionally out of priority order from the server
    stubActiveIntakes([
      makeDraft({
        id: "draft-clarifying",
        topic: "Watercolor landscapes",
        updatedAt: "2026-12-02T12:00:00.000Z",
      }),
      makeDraft({
        id: "draft-generating",
        topic: "PostgreSQL internals",
        generationStatus: "generating",
        generationStage: "expanding_chapters",
        generationChaptersCompleted: 2,
        generationChaptersTotal: 5,
        updatedAt: "2026-12-02T11:30:00.000Z",
      }),
      makeDraft({
        id: "draft-ready",
        topic: "Macroeconomics",
        hasDraftPath: true,
        draftPathTitle: "Macroeconomics Foundations",
        updatedAt: "2026-12-02T10:30:00.000Z",
      }),
      makeDraft({
        id: "draft-failed",
        topic: "Conversational Spanish",
        generationStatus: "failed",
        generationError: "Generation timed out",
        updatedAt: "2026-12-02T10:00:00.000Z",
      }),
    ]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const attentionRegion = await screen.findByRole("region", { name: "Needs attention" });
    const continueRegion = screen.getByRole("region", { name: "Continue studying" });
    const pathsRegion = screen.getByRole("region", { name: "Your Paths" });

    // Positioned strictly between Continue studying and Your Paths
    expect(
      Boolean(
        continueRegion.compareDocumentPosition(attentionRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      Boolean(
        attentionRegion.compareDocumentPosition(pathsRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    const rows = within(attentionRegion).getAllByRole("link");
    expect(rows).toHaveLength(4);

    // 1. Failed Draft
    expect(rows[0]).toHaveAttribute("href", "/new?intakeId=draft-failed");
    expect(rows[0]).toHaveTextContent("Conversational Spanish");
    expect(rows[0]).toHaveTextContent(/Retry/i);

    // 2. Ready Draft
    expect(rows[1]).toHaveAttribute("href", "/new?intakeId=draft-ready");
    expect(rows[1]).toHaveTextContent("Macroeconomics");
    expect(rows[1]).toHaveTextContent(/Review & start/i);

    // 3. Generating Draft with spinner + live stage & Chapter count
    expect(rows[2]).toHaveAttribute("href", "/new?intakeId=draft-generating");
    expect(rows[2]).toHaveTextContent("PostgreSQL internals");
    expect(rows[2]).toHaveTextContent(/Expanding Chapters/i);
    expect(rows[2]).toHaveTextContent("2/5");

    // 4. Clarifying Draft
    expect(rows[3]).toHaveAttribute("href", "/new?intakeId=draft-clarifying");
    expect(rows[3]).toHaveTextContent("Watercolor landscapes");
    expect(rows[3]).toHaveTextContent(/Continue Intake/i);

    // 5th & 6th items (failed quiz & pending chapter summary) are capped out
    expect(within(attentionRegion).queryByText(/Retry Quiz/i)).not.toBeInTheDocument();
    expect(
      within(attentionRegion).queryByText(/Generate Chapter Summary/i),
    ).not.toBeInTheDocument();
  });

  it("merges Drafts, failed Quiz retries, and pending Chapter Summaries in strict priority order with direct links", async () => {
    stubHome({
      ...defaultHomeFixture,
      attention: {
        failedQuizzes: [
          {
            pathId: "path-appsec",
            pathTitle: "Application Security",
            stepId: "apprentice-ssrf",
            stepTitle: "Apprentice labs: SSRF",
            lastScorePercent: 60,
            attemptedAt: "2026-12-02T11:00:00.000Z",
          },
        ],
        pendingChapterSummaries: [
          {
            pathId: "path-appsec",
            pathTitle: "Application Security",
            chapterId: "ch-learn-attacks",
            chapterTitle: "Learn the attacks",
            completedAt: "2026-12-02T09:00:00.000Z",
          },
          {
            pathId: "path-rust",
            pathTitle: "Rust Systems",
            chapterId: "ch-rust-ownership",
            chapterTitle: "Ownership & Borrowing",
            completedAt: "2026-12-01T09:00:00.000Z",
          },
        ],
      },
    });
    stubActiveIntakes([
      makeDraft({
        id: "draft-ready-1",
        topic: "Linear Algebra",
        hasDraftPath: true,
        draftPathTitle: "Linear Algebra",
      }),
    ]);

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
    });

    const attentionRegion = await screen.findByRole("region", { name: "Needs attention" });
    const rows = within(attentionRegion).getAllByRole("link");
    expect(rows).toHaveLength(4);

    // 1. Draft
    expect(rows[0]).toHaveAttribute("href", "/new?intakeId=draft-ready-1");
    expect(rows[0]).toHaveTextContent("Linear Algebra");
    expect(rows[0]).toHaveTextContent("Review & start");

    // 2. Failed Quiz retry
    expect(rows[1]).toHaveAttribute("href", "/paths/path-appsec/steps/apprentice-ssrf");
    expect(rows[1]).toHaveTextContent("Apprentice labs: SSRF");
    expect(rows[1]).toHaveTextContent("Application Security");
    expect(rows[1]).toHaveTextContent("Retry Quiz (last score 60%)");

    // 3 & 4. Pending Chapter Summaries linking to /paths/$pathId/plan?open=<chapterId>
    expect(rows[2]).toHaveAttribute("href", "/paths/path-appsec/plan?open=ch-learn-attacks");
    expect(rows[2]).toHaveTextContent("Learn the attacks");
    expect(rows[2]).toHaveTextContent("Application Security");
    expect(rows[2]).toHaveTextContent("Generate Chapter Summary");

    expect(rows[3]).toHaveAttribute("href", "/paths/path-rust/plan?open=ch-rust-ownership");
    expect(rows[3]).toHaveTextContent("Ownership & Borrowing");
    expect(rows[3]).toHaveTextContent("Rust Systems");
    expect(rows[3]).toHaveTextContent("Generate Chapter Summary");
  });

  it("updates generating Drafts live on Home via AuthenticatedLayout's shared 3s poll without duplicate polling and invalidates Home when generation finishes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const queryClient = createFreshCacheQueryClient();

    let intakePollCount = 0;
    let homeFetchCount = 0;
    let currentDraft = makeDraft({
      id: "draft-live",
      topic: "Distributed Consensus",
      generationStatus: "generating",
      generationStage: "planning_blueprint",
      generationChaptersCompleted: 0,
      generationChaptersTotal: 0,
    });

    server.use(
      ...BASES.flatMap((base) => [
        http.get(`${base}/api/v1/home`, () => {
          homeFetchCount += 1;
          return HttpResponse.json(defaultHomeFixture);
        }),
        http.get(`${base}/api/v1/intakes`, () => {
          intakePollCount += 1;
          return HttpResponse.json({ intakes: [currentDraft] });
        }),
      ]),
    );

    await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
      queryClient,
    });

    const attentionRegion = await screen.findByRole("region", { name: "Needs attention" });
    expect(within(attentionRegion).getByText("Distributed Consensus")).toBeInTheDocument();
    expect(within(attentionRegion).getByText(/Planning blueprint/i)).toBeInTheDocument();
    expect(intakePollCount).toBe(1);
    const initialHomeFetches = homeFetchCount;

    // Advance one 3s interval -> live stage & chapter count update with exactly 1 additional poll
    currentDraft = {
      ...currentDraft,
      generationStage: "expanding_chapters",
      generationChaptersCompleted: 3,
      generationChaptersTotal: 4,
    };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });

    await waitFor(() => {
      expect(within(attentionRegion).getByText(/Expanding Chapters/i)).toBeInTheDocument();
    });
    expect(within(attentionRegion).getByText("3/4")).toBeInTheDocument();
    expect(intakePollCount).toBe(2);

    // Advance next 3s interval -> generation finishes ready, Home updates to Review & start & invalidates /api/v1/home
    currentDraft = {
      ...currentDraft,
      generationStatus: "idle",
      generationStage: null,
      hasDraftPath: true,
      draftPathTitle: "Distributed Consensus Mastery",
    };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });

    await waitFor(() => {
      expect(within(attentionRegion).getByText("Review & start")).toBeInTheDocument();
    });
    expect(intakePollCount).toBe(3);
    await waitFor(() => {
      expect(homeFetchCount).toBeGreaterThan(initialHomeFetches);
    });

    // Once no draft is generating, polling stops completely
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6500);
    });
    expect(intakePollCount).toBe(3);
  });

  it("refreshes Home Needs attention after both failing and passing a Quiz submission", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    installFakeQuizServer(progress);
    const queryClient = createFreshCacheQueryClient();

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
      queryClient,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Welcome back, Ada" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Needs attention" })).not.toBeInTheDocument();

    // Jump into the Quiz Step from Continue studying
    const continueRegion = screen.getByRole("region", { name: "Continue studying" });
    await user.click(within(continueRegion).getByRole("link", { name: "Continue Step" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec/steps/apprentice-ssrf");
    });

    // Take Quiz and submit all-wrong answers -> fails with 0%
    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const dialog = await screen.findByRole("dialog");
    const wrongAnswers = FAKE_CORRECT_ANSWERS.map((correct) => (correct.includes(0) ? [1] : [0]));
    for (const [idx, selected] of wrongAnswers.entries()) {
      expect(
        await within(dialog).findByText(`Question ${idx + 1} of ${wrongAnswers.length}`),
      ).toBeInTheDocument();
      const group = await within(dialog).findByRole("group");
      const inputs = [...group.querySelectorAll<HTMLInputElement>("input")];
      for (const optionIdx of selected) {
        const input = inputs[optionIdx];
        if (!input) {
          throw new Error(`Missing option input at index ${optionIdx}`);
        }
        await user.click(input);
      }
      if (idx === wrongAnswers.length - 1) {
        await user.click(within(dialog).getByRole("button", { name: "Submit answers" }));
      } else {
        await user.click(within(dialog).getByRole("button", { name: "Next" }));
      }
    }
    expect(await within(dialog).findByText("Not passed")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /close/i }));

    // Navigate back to Home -> failed Quiz retry row appears immediately
    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    const attentionRegion = await screen.findByRole("region", { name: "Needs attention" });
    const retryLink = within(attentionRegion).getByRole("link", { name: /Apprentice labs: SSRF/i });
    expect(retryLink).toHaveAttribute("href", "/paths/path-appsec/steps/apprentice-ssrf");
    expect(retryLink).toHaveTextContent("Retry Quiz (last score 0%)");

    // Click the retry link, pass the Quiz, and return to Home -> row disappears
    await user.click(retryLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-appsec/steps/apprentice-ssrf");
    });
    const takeQuizButtons = await screen.findAllByRole("button", { name: "Take Quiz" });
    const firstTakeQuizButton = takeQuizButtons[0];
    if (!firstTakeQuizButton) {
      throw new Error("Expected Take Quiz button");
    }
    await user.click(firstTakeQuizButton);
    const passDialog = await screen.findByRole("dialog");
    for (const [idx, selected] of FAKE_CORRECT_ANSWERS.entries()) {
      expect(
        await within(passDialog).findByText(
          `Question ${idx + 1} of ${FAKE_CORRECT_ANSWERS.length}`,
        ),
      ).toBeInTheDocument();
      const group = await within(passDialog).findByRole("group");
      const inputs = [...group.querySelectorAll<HTMLInputElement>("input")];
      for (const optionIdx of selected) {
        const input = inputs[optionIdx];
        if (!input) {
          throw new Error(`Missing option input at index ${optionIdx}`);
        }
        await user.click(input);
      }
      if (idx === FAKE_CORRECT_ANSWERS.length - 1) {
        await user.click(within(passDialog).getByRole("button", { name: "Submit answers" }));
      } else {
        await user.click(within(passDialog).getByRole("button", { name: "Next" }));
      }
    }
    expect(await within(passDialog).findByText("Passed")).toBeInTheDocument();
    await user.click(within(passDialog).getByRole("button", { name: /close/i }));

    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Needs attention" })).not.toBeInTheDocument();
    });
  });

  it("navigates from a pending Chapter Summary prompt to Path Plan with ?open=<chapterId> and removes the item after generating the summary", async () => {
    installFakeProgressServer([branchingProgressFixture]);
    const queryClient = createFreshCacheQueryClient();

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
      queryClient,
    });

    const attentionRegion = await screen.findByRole("region", { name: "Needs attention" });
    const summaryLink = within(attentionRegion).getByRole("link", {
      name: /HTTP Security Foundations/i,
    });
    expect(summaryLink).toHaveAttribute("href", "/paths/path-branching/plan?open=ch-http-basics");
    expect(summaryLink).toHaveTextContent("Generate Chapter Summary");

    // Click into Path Plan and generate the Chapter Summary
    await user.click(summaryLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-branching/plan");
      expect(router.state.location.search).toEqual({ open: "ch-http-basics" });
    });

    const generateButtons = await screen.findAllByRole("button", {
      name: "Generate Chapter Summary",
    });
    const firstGenerateButton = generateButtons[0];
    if (!firstGenerateButton) {
      throw new Error("Expected Generate Chapter Summary button");
    }
    await user.click(firstGenerateButton);
    const modal = await screen.findByRole("dialog");
    expect(await within(modal).findByText(/Key Takeaways/i)).toBeInTheDocument();
    await user.click(within(modal).getByRole("button", { name: "Close Chapter Summary" }));

    // Return to Home -> pending summary prompt is gone and Needs attention hides
    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Needs attention" })).not.toBeInTheDocument();
    });
  });

  it("invalidates Home and removes a Draft from Needs attention after discarding it", async () => {
    installFakeProgressServer([progressFixture]);
    const queryClient = createFreshCacheQueryClient();

    let homeFetchCount = 0;
    const draftIntake: IntakeSummaryView = makeDraft({
      id: "draft-discard-me",
      topic: "Organic Chemistry",
      hasDraftPath: true,
      draftPathTitle: "Organic Chemistry",
    });
    let activeIntakes: IntakeSummaryView[] = [draftIntake];

    const fullIntakeDetail = {
      id: draftIntake.id,
      topic: draftIntake.topic,
      status: "in_progress",
      brief: {
        goal: "Learn Organic Chemistry",
        background: "Beginner",
        horizon: "8 weeks",
        depth: "Foundational",
        constraints: [],
        readyToGenerate: true,
      },
      draftPath: {
        title: "Organic Chemistry",
        description: "Intro organic chemistry",
        chapters: [
          {
            key: "ch-1",
            title: "Bonding & Structure",
            description: "Hybridization and orbitals",
            prerequisiteKeys: [],
            steps: [
              {
                title: "Orbitals",
                studyBriefMarkdown: "Learn sp3 orbitals.",
                xp: 50,
                completionMode: "manual",
                resources: [],
              },
            ],
          },
        ],
      },
      generationStatus: "idle",
      generationStage: null,
      generationChaptersCompleted: null,
      generationChaptersTotal: null,
      generationProgress: null,
      generationAttempts: 1,
      generationError: null,
      generationStartedAt: null,
      messages: [],
      createdAt: draftIntake.createdAt,
      updatedAt: draftIntake.updatedAt,
    };

    server.use(
      ...BASES.flatMap((base) => [
        http.get(`${base}/api/v1/home`, () => {
          homeFetchCount += 1;
          return HttpResponse.json(defaultHomeFixture);
        }),
        http.get(`${base}/api/v1/intakes`, () => {
          return HttpResponse.json({ intakes: activeIntakes });
        }),
        http.get(`${base}/api/v1/intakes/:intakeId`, () => {
          return HttpResponse.json(fullIntakeDetail);
        }),
        http.post(`${base}/api/v1/intakes/:intakeId/discard`, () => {
          activeIntakes = [];
          return HttpResponse.json({
            ...fullIntakeDetail,
            status: "discarded",
          });
        }),
      ]),
    );

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/"],
      user: ada,
      queryClient,
    });

    const attentionRegion = await screen.findByRole("region", { name: "Needs attention" });
    const draftLink = within(attentionRegion).getByRole("link", { name: /Organic Chemistry/i });
    const homeFetchesBeforeDiscard = homeFetchCount;

    await user.click(draftLink);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/new");
    });

    const discardButton = await screen.findByRole("button", { name: "Discard draft" });
    await user.click(discardButton);

    // Confirm in AlertDialog if present, or wait for discard to finish
    const confirmDiscard = screen.queryByRole("button", { name: /discard/i });
    if (confirmDiscard && confirmDiscard !== discardButton) {
      await user.click(confirmDiscard);
    }

    const sidebarNav = screen.getByRole("navigation", { name: "Paths" });
    await user.click(within(sidebarNav).getByRole("link", { name: /^Home$/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/");
    });

    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Needs attention" })).not.toBeInTheDocument();
    });
    expect(homeFetchCount).toBeGreaterThan(homeFetchesBeforeDiscard);
  });
});
