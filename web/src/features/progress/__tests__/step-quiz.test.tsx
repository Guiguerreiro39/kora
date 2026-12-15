import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1PathsPathIdQueryKey,
} from "@/shared/api/generated/endpoints";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { FAKE_CORRECT_ANSWERS, installFakeQuizServer } from "@/test/fake-quiz-server";
import {
  badgesForChapters,
  branchingProgressFixture,
  progressFixture,
  rustPathFixture,
  withSequentialLockState,
  zeroStreakFixture,
} from "@/test/fixtures/progress.fixture";
import { createTestQueryClient, renderAppRoutes } from "@/test/render";

const learner = { id: "u-1", name: "Learner", email: "learner@example.com" };
const PATH_ID = progressFixture.path.id;
const QUIZ_STEP = "apprentice-ssrf";

/** A Path with nothing completed yet so the first quiz pass earns the First Step Badge. */
const freshRustPath = (() => {
  const chapters = withSequentialLockState(
    rustPathFixture.chapters.map((chapter) => ({
      ...chapter,
      done: 0,
      steps: chapter.steps.map((step) => ({
        ...step,
        completedAt: null,
        completionMethod: null,
      })),
    })),
  );
  return {
    ...rustPathFixture,
    chapters,
    current: { chapterId: "ch-rust-ownership", stepId: "rust-stack-heap" },
    totals: { ...rustPathFixture.totals, xp: 0, done: 0 },
    learnerTotals: { ...rustPathFixture.learnerTotals, xp: 0, activePathCount: 1 },
    streak: zeroStreakFixture,
    badges: badgesForChapters(chapters),
  };
})();

async function settled(queryClient: ReturnType<typeof createTestQueryClient>) {
  await waitFor(() => expect(queryClient.isMutating()).toBe(0));
}

async function renderStep(pathId: string, stepId: string) {
  const queryClient = createTestQueryClient();
  const view = await renderAppRoutes({
    initialEntries: [`/paths/${pathId}/steps/${stepId}`],
    user: learner,
    queryClient,
  });
  return { ...view, queryClient };
}

/** Walks through the one-question-at-a-time runner sheet by clicking option cards and Next/Submit. */
async function completeRunnerWithClicks(
  user: Awaited<ReturnType<typeof renderStep>>["user"],
  dialog: HTMLElement,
  answers: readonly (readonly number[])[],
) {
  for (const [questionIndex, selected] of answers.entries()) {
    expect(
      await within(dialog).findByText(`Question ${questionIndex + 1} of ${answers.length}`),
    ).toBeInTheDocument();

    const group = await within(dialog).findByRole("group");
    const inputs = [...group.querySelectorAll<HTMLInputElement>("input")];
    for (const optionIndex of selected) {
      const input = inputs[optionIndex];
      if (!input) {
        throw new Error(`Missing option ${optionIndex} for question ${questionIndex}`);
      }
      await user.click(input);
    }

    const isLast = questionIndex === answers.length - 1;
    if (isLast) {
      const submit = within(dialog).getByRole("button", { name: "Submit answers" });
      expect(submit).toBeEnabled();
      await user.click(submit);
    } else {
      const next = within(dialog).getByRole("button", { name: "Next" });
      expect(next).toBeEnabled();
      await user.click(next);
    }
  }
}

describe("Step quiz section", () => {
  it("opens the focused Quiz sheet immediately with a calm animated loading state and Cancel action while lazy generation is pending", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    const releaseFirstLoad = quiz.holdNextQuizLoad();
    const { user } = await renderStep(PATH_ID, QUIZ_STEP);

    try {
      await user.click(await screen.findByRole("button", { name: "Take Quiz" }));

      const dialog = await screen.findByRole("dialog");
      expect(dialog).toHaveAttribute("data-variant", "sheet");
      expect(dialog).toHaveClass("overscroll-contain");
      expect(within(dialog).getByText("Preparing your Quiz questions…")).toBeInTheDocument();
      expect(
        within(dialog).getByText("Building active-recall questions from this Step’s Study Brief…"),
      ).toBeInTheDocument();

      const skeleton = dialog.querySelector('[data-slot="skeleton-region"]');
      expect(skeleton).not.toBeNull();
      expect(skeleton).toHaveAttribute("aria-busy", "true");
      expect(skeleton?.querySelectorAll('[data-slot="skeleton-bar"]').length).toBeGreaterThan(2);
      const spinner = skeleton?.querySelector('[data-slot="loading-spinner"]');
      expect(spinner).not.toBeNull();
      expect(spinner?.querySelector("svg.kora-spinner")).not.toBeNull();

      // Cancel closes the sheet immediately and leaves the Step button ready to retry
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      const takeButton = screen.getByRole("button", { name: "Take Quiz" });
      expect(takeButton).toBeEnabled();

      // Resolving the abandoned first request does not re-open the sheet
      releaseFirstLoad();
      await waitFor(() => expect(quiz.calls).toHaveLength(1));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      // Opening again loads Question 1 of 6 inside the sheet
      await user.click(takeButton);
      const reopened = await screen.findByRole("dialog");
      expect(await within(reopened).findByText("Question 1 of 6")).toBeInTheDocument();
      expect(
        within(reopened).getByText(/Which option is correct for question one \(v1\)\?/i),
      ).toBeInTheDocument();
    } finally {
      releaseFirstLoad();
    }
  });

  it("presents one question at a time with segmented progress, hairline option cards, Back/Next preservation, and in-sheet pass review with Continue to Next Step", async () => {
    const progress = installFakeProgressServer([freshRustPath]);
    const quiz = installFakeQuizServer(progress);
    const { user, queryClient, router } = await renderStep("path-rust", "rust-stack-heap");

    // Seed a pending Note draft to verify Continue to Next Step flushes Notes before navigating
    const noteEditor = await screen.findByRole("textbox", { name: "Note" });
    await user.type(noteEditor, "Stack frames unwind deterministically.");
    expect(progress.noteCalls).toHaveLength(0);

    expect(quiz.calls).toEqual([]);
    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));

    const dialog = await screen.findByRole("dialog", { name: "Step Quiz" });
    expect(await within(dialog).findByText("Question 1 of 6")).toBeInTheDocument();
    const progressBar = within(dialog).getByRole("progressbar", { name: "Question 1 of 6" });
    expect(progressBar).toHaveAttribute("aria-valuenow", "1");
    expect(progressBar).toHaveAttribute("aria-valuemax", "6");

    // Only one question group is shown at a time
    expect(within(dialog).getAllByRole("group")).toHaveLength(1);
    const q1Radios = within(dialog).getAllByRole("radio");
    expect(q1Radios).toHaveLength(4);
    expect(within(dialog).queryByText(/holds for question/i)).not.toBeInTheDocument();

    // Next is disabled until Question 1 is answered; Back is disabled on Question 1
    expect(within(dialog).getByRole("button", { name: "Back" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Next" })).toBeDisabled();

    // Selecting an option marks its hairline card selected (--accent-wash)
    await user.click(q1Radios[1] as HTMLElement);
    const selectedLabel = dialog.querySelector('label[data-selected="true"]');
    expect(selectedLabel).not.toBeNull();
    expect(selectedLabel).toHaveClass("bg-accent-wash");
    expect(selectedLabel).toHaveClass("border-accent");

    // Advance to Question 2 (multi-select checkboxes)
    await user.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(await within(dialog).findByText("Question 2 of 6")).toBeInTheDocument();
    const q2Checkboxes = within(dialog).getAllByRole("checkbox");
    expect(q2Checkboxes).toHaveLength(4);
    await user.click(q2Checkboxes[0] as HTMLElement);
    await user.click(q2Checkboxes[2] as HTMLElement);

    // Navigate Back to Question 1 -> selection is preserved
    await user.click(within(dialog).getByRole("button", { name: "Back" }));
    expect(await within(dialog).findByText("Question 1 of 6")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("radio")[1]).toBeChecked();

    // Move forward to Question 2 -> multi-select selections are preserved
    await user.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(await within(dialog).findByText("Question 2 of 6")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("checkbox")[0]).toBeChecked();
    expect(within(dialog).getAllByRole("checkbox")[2]).toBeChecked();

    // Finish Questions 3 through 6 and submit
    await user.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(await within(dialog).findByText("Question 3 of 6")).toBeInTheDocument();
    await user.click(within(dialog).getAllByRole("radio")[2] as HTMLElement);
    await user.click(within(dialog).getByRole("button", { name: "Next" }));

    expect(await within(dialog).findByText("Question 4 of 6")).toBeInTheDocument();
    const q4Checkboxes = within(dialog).getAllByRole("checkbox");
    await user.click(q4Checkboxes[1] as HTMLElement);
    await user.click(q4Checkboxes[3] as HTMLElement);
    await user.click(within(dialog).getByRole("button", { name: "Next" }));

    expect(await within(dialog).findByText("Question 5 of 6")).toBeInTheDocument();
    await user.click(within(dialog).getAllByRole("radio")[0] as HTMLElement);
    await user.click(within(dialog).getByRole("button", { name: "Next" }));

    expect(await within(dialog).findByText("Question 6 of 6")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Submit answers" })).toBeDisabled();
    const q6Checkboxes = within(dialog).getAllByRole("checkbox");
    await user.click(q6Checkboxes[0] as HTMLElement);
    await user.click(q6Checkboxes[3] as HTMLElement);
    await user.click(within(dialog).getByRole("button", { name: "Submit answers" }));
    await settled(queryClient);

    expect(quiz.calls.at(-1)).toMatchObject({
      kind: "attempt",
      body: { quizId: "quiz-1", answers: FAKE_CORRECT_ANSWERS },
    });

    // In-sheet Results & Review renders score, pass status, XP, earned Badge, and explanations
    expect(await within(dialog).findByText("Passed")).toBeInTheDocument();
    expect(within(dialog).getByText("100%")).toBeInTheDocument();
    expect(within(dialog).getByText("+50 XP")).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Options A and C hold for question two \(v1\)/),
    ).toBeInTheDocument();
    expect(await within(dialog).findByText(/Badge earned: First Step/)).toBeInTheDocument();

    // Clicking Continue to Next Step flushes pending Notes, closes sheet, and navigates to Step 2
    await user.click(within(dialog).getByRole("button", { name: "Continue to Next Step" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/steps/rust-echo-server");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(progress.noteFor("rust-stack-heap")?.contentMarkdown).toBe(
        "Stack frames unwind deterministically.",
      );
    });

    // Sticky Completion HUD is shown without an Undo button
    const hud = await screen.findByRole("status");
    expect(hud).toHaveTextContent("+50 XP");
    expect(within(hud).queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();

    // Returning to Step 1 confirms sticky Completion via Quiz (no Undo completion)
    await user.click(screen.getByRole("link", { name: /Previous Step/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/paths/path-rust/steps/rust-stack-heap");
    });
    expect(await screen.findByText(/Completed via Quiz/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo completion" })).not.toBeInTheDocument();
  });

  it("supports keyboard shortcuts (1–4, Enter, ArrowLeft, Esc) inside the open sheet without leaking to Step [ / ] navigation", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    const { user, queryClient, router } = await renderStep(PATH_ID, QUIZ_STEP);

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Question 1 of 6")).toBeInTheDocument();

    // Step Workspace [ and ] shortcuts must NOT navigate while the Quiz sheet is open
    await user.keyboard("]");
    await user.keyboard("[[");
    expect(router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/${QUIZ_STEP}`);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Pressing Enter before answering does NOT advance
    await user.keyboard("{Enter}");
    expect(within(dialog).getByText("Question 1 of 6")).toBeInTheDocument();

    // Press 2 to select option B (index 1), then Enter to advance to Question 2
    await user.keyboard("2");
    expect(within(dialog).getAllByRole("radio")[1]).toBeChecked();
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 2 of 6")).toBeInTheDocument();

    // Multi-select: 1 and 3 select options A and C; pressing 3 again toggles C off, then 3 back on
    await user.keyboard("1");
    await user.keyboard("3");
    expect(within(dialog).getAllByRole("checkbox")[0]).toBeChecked();
    expect(within(dialog).getAllByRole("checkbox")[2]).toBeChecked();
    await user.keyboard("3");
    expect(within(dialog).getAllByRole("checkbox")[2]).not.toBeChecked();
    await user.keyboard("3");
    expect(within(dialog).getAllByRole("checkbox")[2]).toBeChecked();

    // ArrowLeft goes back to Question 1 even if an option input has focus
    (within(dialog).getAllByRole("checkbox")[0] as HTMLElement).focus();
    await user.keyboard("{ArrowLeft}");
    expect(await within(dialog).findByText("Question 1 of 6")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("radio")[1]).toBeChecked();

    // Enter advances back to Question 2, then Enter advances to Question 3
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 2 of 6")).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 3 of 6")).toBeInTheDocument();

    // Enter while focused on Back activates Back rather than advancing forward
    await user.keyboard("3");
    const backButton = within(dialog).getByRole("button", { name: "Back" });
    backButton.focus();
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 2 of 6")).toBeInTheDocument();

    // Move focus off Back into the dialog, then advance through Q3–Q6 via Enter and submit
    dialog.focus();
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 3 of 6")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("radio")[2]).toBeChecked();
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 4 of 6")).toBeInTheDocument();

    await user.keyboard("2");
    await user.keyboard("4");
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 5 of 6")).toBeInTheDocument();

    await user.keyboard("1");
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 6 of 6")).toBeInTheDocument();

    await user.keyboard("1");
    await user.keyboard("4");
    await user.keyboard("{Enter}");
    await settled(queryClient);

    expect(quiz.calls.at(-1)).toMatchObject({
      kind: "attempt",
      body: { quizId: "quiz-1", answers: FAKE_CORRECT_ANSWERS },
    });
    expect(await within(dialog).findByText("Passed")).toBeInTheDocument();

    // Esc closes the sheet safely
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("preserves mid-attempt answers silently on close with a Resume Quiz (k/n) CTA and resets cleanly when navigating to another Step", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 1000 * 60, retry: false } },
    });
    const { user, router } = await renderAppRoutes({
      initialEntries: [`/paths/${PATH_ID}/steps/${QUIZ_STEP}`],
      user: learner,
      queryClient,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Take Quiz" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Question 1 of 6")).toBeInTheDocument();

    // Answer Questions 1 and 2, then close with Esc mid-attempt
    await user.keyboard("2");
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByText("Question 2 of 6")).toBeInTheDocument();
    await user.keyboard("1");
    await user.keyboard("3");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    // Step CTA reflects mid-attempt progress
    const resumeButton = screen.getByRole("button", { name: "Resume Quiz (2/6)" });
    expect(resumeButton).toBeInTheDocument();

    // Reopening restores the exact question and selections with zero extra network calls
    await user.click(resumeButton);
    const resumed = await screen.findByRole("dialog");
    expect(await within(resumed).findByText("Question 2 of 6")).toBeInTheDocument();
    expect(within(resumed).getAllByRole("checkbox")[0]).toBeChecked();
    expect(within(resumed).getAllByRole("checkbox")[2]).toBeChecked();
    expect(quiz.calls.filter((call) => call.kind === "quiz")).toHaveLength(1);

    // Close again, then navigate to another Step and back -> Quiz state resets cleanly
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("link", { name: /Previous Step/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        `/paths/${PATH_ID}/steps/apprentice-authentication`,
      );
    });
    expect(await screen.findByRole("button", { name: "Practice Quiz" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Resume Quiz/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /Next Step/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/${QUIZ_STEP}`);
    });
    expect(await screen.findByRole("button", { name: "Take Quiz" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Resume Quiz/i })).not.toBeInTheDocument();
  });

  it("shows graded review on a failed attempt and lets the Learner Retake the same set or request a New question set", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    const { user, queryClient } = await renderStep(PATH_ID, QUIZ_STEP);

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const dialog = await screen.findByRole("dialog");

    // Four of six correct is 67%, below the 80% pass mark.
    await completeRunnerWithClicks(user, dialog, [[1], [0, 2], [2], [0], [0], [0]]);
    await settled(queryClient);

    expect(await within(dialog).findByText("Not passed")).toBeInTheDocument();
    expect(within(dialog).getByText("67%")).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Options B and D hold for question four \(v1\)/),
    ).toBeInTheDocument();
    expect(within(dialog).getAllByText(/Correct answer/i).length).toBeGreaterThan(0);
    expect(
      within(dialog).queryByRole("button", { name: "Continue to Next Step" }),
    ).not.toBeInTheDocument();

    // Retake resets answers and jumps back to Question 1 of v1 without re-fetching
    await user.click(within(dialog).getByRole("button", { name: "Retake" }));
    expect(within(dialog).queryByText("Not passed")).not.toBeInTheDocument();
    expect(await within(dialog).findByText("Question 1 of 6")).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Which option is correct for question one \(v1\)\?/),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Next" })).toBeDisabled();
    expect(quiz.calls.filter((call) => call.kind === "quiz")).toHaveLength(1);

    // Fail again and request a New question set -> loads v2 inside the sheet
    await completeRunnerWithClicks(user, dialog, [[1], [0, 2], [2], [0], [0], [0]]);
    await settled(queryClient);
    await user.click(await within(dialog).findByRole("button", { name: "New question set" }));

    expect(
      await within(dialog).findByText(/Which option is correct for question one \(v2\)\?/),
    ).toBeInTheDocument();
    expect(quiz.calls.at(-1)).toMatchObject({
      method: "POST",
      kind: "quiz",
      body: { fresh: true },
    });

    // Closing the sheet leaves the Step uncompleted with Skip available
    await user.keyboard("{Escape}");
    expect(screen.queryByText(/Completed via Quiz/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
  });

  it("explains the AI quota inside the sheet when generating a Quiz returns 429 and recovers on Try again", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    quiz.failNextGenerationWithQuota();
    const { user } = await renderStep(PATH_ID, QUIZ_STEP);

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const dialog = await screen.findByRole("dialog");

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(/quiz generation limit/i);
    expect(alert).toHaveTextContent(/try again after/i);
    expect(within(dialog).queryByRole("group")).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByText("Question 1 of 6")).toBeInTheDocument();
    expect(within(dialog).getByRole("group")).toBeInTheDocument();
  });

  it("treats a passed Quiz as practice that keeps the Completion and awards no new XP", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    const { user, queryClient } = await renderStep(PATH_ID, "apprentice-sql-injection");

    expect(screen.queryByRole("button", { name: "Take Quiz" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Practice Quiz" }));
    const dialog = await screen.findByRole("dialog", { name: "Practice Quiz" });

    await completeRunnerWithClicks(user, dialog, FAKE_CORRECT_ANSWERS);
    await settled(queryClient);

    expect(await within(dialog).findByText("Passed")).toBeInTheDocument();
    expect(within(dialog).getByText(/Practice attempt/i)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Retake" })).toBeInTheDocument();
    expect(quiz.calls.some((call) => call.kind === "attempt")).toBe(true);

    // Close sheet -> no Completion HUD appeared, Completion stays via Quiz
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText(/Completed via Quiz/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review last results" })).toBeInTheDocument();
  });

  it("offers an optional practice Quiz on a manual Step without completing it", async () => {
    const progress = installFakeProgressServer([rustPathFixture]);
    installFakeQuizServer(progress);
    const { user, queryClient } = await renderStep("path-rust", "rust-echo-server");

    await user.click(await screen.findByRole("button", { name: "Practice Quiz" }));
    const dialog = await screen.findByRole("dialog", { name: "Practice Quiz" });
    await completeRunnerWithClicks(user, dialog, FAKE_CORRECT_ANSWERS);
    await settled(queryClient);

    expect(await within(dialog).findByText("Passed")).toBeInTheDocument();
    expect(within(dialog).getByText(/Practice attempt/i)).toBeInTheDocument();
    // Last step of Path has no next Step, so primary CTA is Done instead of Continue to Next Step
    expect(
      within(dialog).queryByRole("button", { name: "Continue to Next Step" }),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Done" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark complete" })).toBeInTheDocument();
    expect(screen.queryByText(/^Completed/)).not.toBeInTheDocument();
  });

  it("does not offer a Quiz on a locked Step", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    installFakeQuizServer(progress);
    await renderStep(PATH_ID, "apprentice-xxe");

    expect(await screen.findByText(/Locked Step/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Take Quiz|Practice Quiz/ }),
    ).not.toBeInTheDocument();
  });

  it("invalidates other cached Paths for fresh global XP/Streak and invalidates AI Quotas on Quiz load", async () => {
    const progress = installFakeProgressServer([progressFixture, freshRustPath]);
    installFakeQuizServer(progress);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 1000 * 60, retry: false } },
    });
    queryClient.setQueryData(getGetApiV1AiQuotasQueryKey(), {
      quotas: [
        {
          operation: "quiz_generate",
          used: 0,
          limit: 20,
          remaining: 20,
          windowHours: 24,
          resetAt: null,
        },
      ],
    });

    const { user, router } = await renderAppRoutes({
      initialEntries: ["/paths/path-appsec"],
      user: learner,
      queryClient,
    });

    expect(await screen.findByRole("heading", { name: "Learn the attacks" })).toBeInTheDocument();

    await act(async () => {
      await router.navigate({
        to: "/paths/$pathId/steps/$stepId",
        params: { pathId: "path-rust", stepId: "rust-stack-heap" },
      });
    });

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const dialog = await screen.findByRole("dialog");
    await completeRunnerWithClicks(user, dialog, FAKE_CORRECT_ANSWERS);
    expect(await within(dialog).findByText("Passed")).toBeInTheDocument();

    expect(
      queryClient.getQueryState(getGetApiV1PathsPathIdQueryKey("path-appsec"))?.isInvalidated,
    ).toBe(true);
    expect(queryClient.getQueryState(getGetApiV1AiQuotasQueryKey())?.isInvalidated).toBe(true);

    // Navigating back to Path A refetches fresh global XP (100 + 50 from rust-stack-heap = 150)
    await act(async () => {
      await router.navigate({ to: "/paths/$pathId", params: { pathId: "path-appsec" } });
    });
    await waitFor(() => {
      const updated = queryClient.getQueryData<{ learnerTotals: { xp: number } }>(
        getGetApiV1PathsPathIdQueryKey("path-appsec"),
      );
      expect(updated?.learnerTotals.xp).toBe(150);
    });

    // Manual completion in Path B via useCompletionActions also invalidates cached Path A
    await act(async () => {
      await router.navigate({
        to: "/paths/$pathId/steps/$stepId",
        params: { pathId: "path-rust", stepId: "rust-echo-server" },
      });
    });
    await user.click(await screen.findByRole("button", { name: "Mark complete" }));
    await settled(queryClient);

    expect(
      queryClient.getQueryState(getGetApiV1PathsPathIdQueryKey("path-appsec"))?.isInvalidated,
    ).toBe(true);
  });

  it("keeps the sheet title as 'Step Quiz' on the passing graded results screen, then switches to 'Practice Quiz' on retake", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    installFakeQuizServer(progress);
    const { user } = await renderStep(PATH_ID, QUIZ_STEP);

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const dialog = await screen.findByRole("dialog", { name: "Step Quiz" });
    await completeRunnerWithClicks(user, dialog, FAKE_CORRECT_ANSWERS);

    expect(await within(dialog).findByText("Passed")).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Step Quiz" })).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("heading", { name: "Practice Quiz" }),
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Retake" }));
    expect(
      await within(dialog).findByRole("heading", { name: "Practice Quiz" }),
    ).toBeInTheDocument();
  });

  it("blocks ⌘K Quick Switcher over an open Quiz sheet and guards Quiz shortcuts against editable targets and topmost dialogs", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    installFakeQuizServer(progress);
    const { user } = await renderStep(PATH_ID, QUIZ_STEP);

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const quizDialog = await screen.findByRole("dialog", { name: "Step Quiz" });
    await within(quizDialog).findByText("Question 1 of 6");

    // Advance to Question 2 so ArrowLeft is armed too
    await user.keyboard("1");
    await user.keyboard("{Enter}");
    await within(quizDialog).findByText("Question 2 of 6");

    // Pressing Cmd+K while Quiz sheet is open does NOT stack Quick Switcher on top
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(screen.queryByRole("dialog", { name: /quick switcher/i })).not.toBeInTheDocument();

    // Typing digits or ArrowLeft into an editable text input must NOT be hijacked by StepQuizSheet
    const externalInput = document.createElement("input");
    externalInput.type = "text";
    document.body.append(externalInput);
    try {
      externalInput.focus();
      fireEvent.keyDown(externalInput, { key: "1", bubbles: true });
      fireEvent.keyDown(externalInput, { key: "ArrowLeft", bubbles: true });
      expect(quizDialog.querySelectorAll('[data-selected="true"]')).toHaveLength(0);
      expect(within(quizDialog).getByText("Question 2 of 6")).toBeInTheDocument();
    } finally {
      externalInput.remove();
    }

    // If another dialog mounts on top of StepQuizSheet, StepQuizSheet ignores keystrokes
    const topDialog = document.createElement("div");
    topDialog.setAttribute("role", "dialog");
    topDialog.setAttribute("tabindex", "-1");
    document.body.append(topDialog);
    try {
      topDialog.focus();
      fireEvent.keyDown(topDialog, { key: "2", bubbles: true });
      fireEvent.keyDown(topDialog, { key: "ArrowLeft", bubbles: true });
      expect(quizDialog.querySelectorAll('[data-selected="true"]')).toHaveLength(0);
      expect(within(quizDialog).getByText("Question 2 of 6")).toBeInTheDocument();
    } finally {
      topDialog.remove();
    }
  });

  it("preserves the existing Quiz and graded Review when New question set fails with 429 or is cancelled", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    const { user, queryClient } = await renderStep(PATH_ID, QUIZ_STEP);

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const dialog = await screen.findByRole("dialog", { name: "Step Quiz" });
    await completeRunnerWithClicks(user, dialog, [[0], [0], [0], [0], [1], [1]]);
    await settled(queryClient);

    expect(await within(dialog).findByText("Not passed")).toBeInTheDocument();

    // Fail New question set with 429 quota error -> quota alert shows alongside preserved review
    quiz.failNextGenerationWithQuota();
    await user.click(within(dialog).getByRole("button", { name: "New question set" }));

    expect(await within(dialog).findByText(/Quiz generation limit reached/i)).toBeInTheDocument();
    expect(within(dialog).getByText("Not passed")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review last results" })).toBeInTheDocument();
    expect(screen.getByText("Question set 1")).toBeInTheDocument();

    // Reopen review, start New question set, and Cancel mid-load -> review still preserved
    await user.click(screen.getByRole("button", { name: "Review last results" }));
    const reopened = await screen.findByRole("dialog", { name: "Step Quiz" });
    const releaseFresh = quiz.holdNextQuizLoad();
    try {
      await user.click(within(reopened).getByRole("button", { name: "New question set" }));
      expect(
        await within(reopened).findByText("Preparing your Quiz questions…"),
      ).toBeInTheDocument();
      await user.click(within(reopened).getByRole("button", { name: "Cancel" }));
    } finally {
      releaseFresh();
    }

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review last results" })).toBeInTheDocument();
    expect(screen.getByText("Question set 1")).toBeInTheDocument();
  });

  it("shows Choose next Branch on fork and View Path recap on Path complete inside StepQuizSheet", async () => {
    // 1. Fork Quiz Step
    const forkQuizPath = {
      ...branchingProgressFixture,
      chapters: branchingProgressFixture.chapters.map((ch) =>
        ch.id !== "ch-http-basics"
          ? {
              ...ch,
              done: 0,
              isCurrent: false,
              steps: ch.steps.map((s) => ({ ...s, completedAt: null, completionMethod: null })),
            }
          : {
              ...ch,
              done: 1,
              isCurrent: true,
              steps: ch.steps.map((s) =>
                s.id === "step-cookie-flags"
                  ? {
                      ...s,
                      completionMode: "quiz" as const,
                      completedAt: null,
                      completionMethod: null,
                    }
                  : s,
              ),
            },
      ),
    };
    const forkProgress = installFakeProgressServer([forkQuizPath]);
    installFakeQuizServer(forkProgress);
    const forkView = await renderStep(forkQuizPath.path.id, "step-cookie-flags");

    await forkView.user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const forkDialog = await screen.findByRole("dialog", { name: "Step Quiz" });
    await completeRunnerWithClicks(forkView.user, forkDialog, FAKE_CORRECT_ANSWERS);
    await settled(forkView.queryClient);

    expect(
      await within(forkDialog).findByText(
        "Step complete. Newly unlocked: Frontend XSS Defense & Backend API Hardening.",
      ),
    ).toBeInTheDocument();
    await forkView.user.click(
      within(forkDialog).getByRole("button", { name: "Choose next Branch" }),
    );
    await waitFor(() => {
      expect(forkView.router.state.location.pathname).toBe(`/paths/${forkQuizPath.path.id}/plan`);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // 2. Final Quiz Step of branching Path -> View Path recap
    const pathCompleteFixture = {
      ...branchingProgressFixture,
      chapters: branchingProgressFixture.chapters.map((ch) => ({
        ...ch,
        done: ch.steps.length,
        isCurrent: ch.id === "ch-security-capstone",
        steps: ch.steps.map((s) =>
          s.id === "step-capstone-quiz"
            ? { ...s, completedAt: null, completionMethod: null }
            : {
                ...s,
                completedAt: s.completedAt ?? "2026-11-20T12:00:00.000Z",
                completionMethod: s.completionMethod ?? ("manual" as const),
              },
        ),
      })),
    };
    const finalProgress = installFakeProgressServer([pathCompleteFixture]);
    installFakeQuizServer(finalProgress);
    const finalView = await renderStep(pathCompleteFixture.path.id, "step-capstone-quiz");

    await finalView.user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    const finalDialog = await screen.findByRole("dialog", { name: "Step Quiz" });
    await completeRunnerWithClicks(finalView.user, finalDialog, FAKE_CORRECT_ANSWERS);
    await settled(finalView.queryClient);

    expect(
      await within(finalDialog).findByText("Path complete. Every Chapter and Step is finished."),
    ).toBeInTheDocument();
    await finalView.user.click(
      within(finalDialog).getByRole("button", { name: "View Path recap" }),
    );
    await waitFor(() => {
      expect(finalView.router.state.location.pathname).toBe(
        `/paths/${pathCompleteFixture.path.id}`,
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
