import { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1PathsPathIdQueryKey,
} from "@/shared/api/generated/endpoints";
import { installFakeProgressServer } from "@/test/fake-progress-server";
import { FAKE_CORRECT_ANSWERS, installFakeQuizServer } from "@/test/fake-quiz-server";
import {
  badgesForChapters,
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

async function answerAll(
  user: Awaited<ReturnType<typeof renderStep>>["user"],
  answers: readonly (readonly number[])[],
) {
  const groups = await screen.findAllByRole("group");
  for (const [questionIndex, selected] of answers.entries()) {
    const group = groups[questionIndex];
    if (!group) throw new Error(`Missing question group ${questionIndex}`);
    const inputs = [...group.querySelectorAll("input")];
    for (const optionIndex of selected) {
      await user.click(inputs[optionIndex] as HTMLElement);
    }
  }
}

describe("Step quiz section", () => {
  it("lazily loads a Quiz on demand, supports single and multi-select answering, grades server-side, and records a sticky pass with HUD and Badge feedback", async () => {
    const progress = installFakeProgressServer([freshRustPath]);
    const quiz = installFakeQuizServer(progress);
    const { user, queryClient } = await renderStep("path-rust", "rust-stack-heap");

    expect(quiz.calls).toEqual([]);
    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));

    const groups = await screen.findAllByRole("group");
    expect(groups).toHaveLength(4);
    expect(within(groups[0]).getAllByRole("radio")).toHaveLength(4);
    expect(within(groups[1]).getAllByRole("checkbox")).toHaveLength(4);
    expect(screen.queryByText(/holds for question/i)).not.toBeInTheDocument();

    const submit = screen.getByRole("button", { name: "Submit answers" });
    expect(submit).toBeDisabled();

    await answerAll(user, FAKE_CORRECT_ANSWERS);
    expect(submit).toBeEnabled();
    await user.click(submit);
    await settled(queryClient);

    expect(quiz.calls.at(-1)).toMatchObject({
      kind: "attempt",
      body: { quizId: "quiz-1", answers: FAKE_CORRECT_ANSWERS },
    });
    expect(await screen.findByText(/Passed/)).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.getByText(/Options A and C hold for question two \(v1\)/)).toBeInTheDocument();

    const hud = await screen.findByRole("status");
    expect(hud).toHaveTextContent("+50 XP");
    expect(within(hud).queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(await screen.findByText(/Badge earned: First Step/)).toBeInTheDocument();
    expect(await screen.findByText(/Completed via Quiz/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Untick Step" })).not.toBeInTheDocument();
  });

  it("shows graded review on a failed attempt and lets the Learner Retake the same set or request a New question set", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    const { user, queryClient } = await renderStep(PATH_ID, QUIZ_STEP);

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));
    // Three of four correct is 75%, below the 80% pass mark.
    await answerAll(user, [[1], [0, 2], [2], [0]]);
    await user.click(screen.getByRole("button", { name: "Submit answers" }));
    await settled(queryClient);

    expect(await screen.findByText(/Not passed/)).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText(/Options B and D hold for question four \(v1\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/Correct answer/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Completed via Quiz/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip quiz & mark complete" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retake" }));
    expect(screen.queryByText(/Not passed/)).not.toBeInTheDocument();
    expect(screen.getByText(/question one \(v1\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit answers" })).toBeDisabled();
    expect(quiz.calls.filter((call) => call.kind === "quiz")).toHaveLength(1);

    await answerAll(user, [[1], [0, 2], [2], [0]]);
    await user.click(screen.getByRole("button", { name: "Submit answers" }));
    await settled(queryClient);
    await user.click(await screen.findByRole("button", { name: "New question set" }));

    expect(await screen.findByText(/question one \(v2\)/)).toBeInTheDocument();
    expect(quiz.calls.at(-1)).toMatchObject({
      method: "POST",
      kind: "quiz",
      body: { fresh: true },
    });
  });

  it("explains the AI quota when generating a Quiz returns 429 and recovers on the next try", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    quiz.failNextGenerationWithQuota();
    const { user } = await renderStep(PATH_ID, QUIZ_STEP);

    await user.click(await screen.findByRole("button", { name: "Take Quiz" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/quiz generation limit/i);
    expect(alert).toHaveTextContent(/try again after/i);
    expect(screen.queryByRole("group")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Take Quiz" }));
    expect(await screen.findAllByRole("group")).toHaveLength(4);
  });

  it("treats a passed Quiz as practice that keeps the Completion and awards no new XP", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    const quiz = installFakeQuizServer(progress);
    const { user, queryClient } = await renderStep(PATH_ID, "apprentice-sql-injection");

    expect(screen.queryByRole("button", { name: "Take Quiz" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Practice Quiz" }));
    await answerAll(user, FAKE_CORRECT_ANSWERS);
    await user.click(screen.getByRole("button", { name: "Submit answers" }));
    await settled(queryClient);

    expect(await screen.findByText(/Passed/)).toBeInTheDocument();
    expect(screen.getByText(/Practice attempt/i)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText(/Completed via Quiz/i)).toBeInTheDocument();
    expect(quiz.calls.some((call) => call.kind === "attempt")).toBe(true);
    expect(screen.getByRole("button", { name: "Retake" })).toBeInTheDocument();
  });

  it("offers an optional practice Quiz on a manual Step without completing it", async () => {
    const progress = installFakeProgressServer([rustPathFixture]);
    installFakeQuizServer(progress);
    const { user, queryClient } = await renderStep("path-rust", "rust-echo-server");

    await user.click(await screen.findByRole("button", { name: "Practice Quiz" }));
    await answerAll(user, FAKE_CORRECT_ANSWERS);
    await user.click(screen.getByRole("button", { name: "Submit answers" }));
    await settled(queryClient);

    expect(await screen.findByText(/Passed/)).toBeInTheDocument();
    expect(screen.getByText(/Practice attempt/i)).toBeInTheDocument();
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

  it("resets StepQuizSection state when navigating between cached unlocked Steps", async () => {
    const progress = installFakeProgressServer([progressFixture]);
    installFakeQuizServer(progress);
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
    await user.click(screen.getByRole("link", { name: /Previous Step/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        `/paths/${PATH_ID}/steps/apprentice-authentication`,
      );
    });

    await user.click(await screen.findByRole("button", { name: "Practice Quiz" }));
    await answerAll(user, FAKE_CORRECT_ANSWERS);

    await user.click(screen.getByRole("link", { name: /Next Step/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/paths/${PATH_ID}/steps/${QUIZ_STEP}`);
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Apprentice labs: SSRF" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit answers" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Take Quiz" })).toBeInTheDocument();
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
    await answerAll(user, FAKE_CORRECT_ANSWERS);
    await user.click(screen.getByRole("button", { name: "Submit answers" }));
    expect(await screen.findByText("Passed")).toBeInTheDocument();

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
});
