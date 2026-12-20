import type { GenerateQuizInput } from "@/core/ports/ai.port";
import type { QuizAttemptResultDto, QuizViewDto } from "@/modules/quizzes/quizzes.schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSeededIntakeBrief } from "@/core/ports/ai.port";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
import { stepQuiz as stepQuizTable } from "@/infra/db/schema";
import { createTestApp } from "../../../tests/helpers/test-app";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
type Learner = Awaited<ReturnType<TestApp["seedUser"]>>;

describe("step quizzes API", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  function countingAi() {
    const base = createFakeAiAdapter();
    const calls = { generateQuiz: 0 };
    const ai = {
      ...base,
      generateQuiz: async (input: Parameters<typeof base.generateQuiz>[0]) => {
        calls.generateQuiz += 1;
        return base.generateQuiz(input);
      },
    };
    return { ai, calls };
  }

  async function setup(envOverrides: Record<string, string> = {}) {
    const { ai, calls } = countingAi();
    const ctx = await createTestApp(envOverrides, { ai });
    cleanups.push(ctx.cleanup);
    return { ...ctx, calls };
  }

  async function seedPath(ctx: TestApp, learner: Learner) {
    const path = await ctx.container.pathRepository.create({
      learnerId: learner.user.id,
      title: "Application Security",
      description: "Web security mastery",
      status: "active",
      chapters: [
        {
          orderIndex: 0,
          title: "Learn the attacks",
          description: "Core attacks",
          steps: [
            {
              orderIndex: 0,
              title: "SQL injection",
              studyBriefMarkdown: "Learn how SQL injection works and how to prevent it.",
              xp: 50,
              completionMode: "quiz",
              resources: [],
            },
            {
              orderIndex: 1,
              title: "Cross-site scripting",
              studyBriefMarkdown: "Learn reflected, stored, and DOM XSS defenses.",
              xp: 75,
              completionMode: "quiz",
              resources: [],
            },
            {
              orderIndex: 2,
              title: "Run Juice Shop",
              studyBriefMarkdown: "Practice the attacks against a local Juice Shop.",
              xp: 100,
              completionMode: "manual",
              resources: [],
            },
          ],
        },
      ],
    });
    const [step1, step2, step3] = path.chapters[0].steps;
    return { pathId: path.id, step1, step2, step3 };
  }

  function quizUrl(pathId: string, stepId: string) {
    return `/api/v1/paths/${pathId}/steps/${stepId}/quiz`;
  }

  async function getQuiz(ctx: TestApp, learner: Learner, pathId: string, stepId: string) {
    return ctx.app.request(quizUrl(pathId, stepId), { headers: learner.cookieHeaders });
  }

  async function postQuiz(
    ctx: TestApp,
    learner: Learner,
    pathId: string,
    stepId: string,
    body?: { fresh?: boolean },
  ) {
    return ctx.app.request(quizUrl(pathId, stepId), {
      method: "POST",
      headers: { ...learner.cookieHeaders, "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
  }

  it("rejects unauthenticated quiz requests with 401", async () => {
    const ctx = await setup();

    expect((await ctx.app.request(quizUrl("p", "s"))).status).toBe(401);
    expect((await ctx.app.request(quizUrl("p", "s"), { method: "POST" })).status).toBe(401);
    expect((await ctx.app.request(`${quizUrl("p", "s")}/attempts`, { method: "POST" })).status).toBe(401);
  });

  it("lazily generates a 6-8 question Quiz on first request, caches it, and never leaks answers or explanations", async () => {
    const ctx = await setup();
    const learner = await ctx.seedUser();
    const { pathId, step1 } = await seedPath(ctx, learner);

    const first = await getQuiz(ctx, learner, pathId, step1.id);
    expect(first.status).toBe(200);
    const quiz = await first.json() as QuizViewDto;

    expect(quiz.version).toBe(1);
    expect(quiz.stepId).toBe(step1.id);
    expect(quiz.questions.length).toBeGreaterThanOrEqual(6);
    expect(quiz.questions.length).toBeLessThanOrEqual(8);
    expect(quiz.questions.map(q => q.selectionMode)).toContain("single");
    expect(quiz.questions.map(q => q.selectionMode)).toContain("multi");
    expect(quiz.latestAttempt).toBeNull();
    expect(JSON.stringify(quiz)).not.toContain("correctIndices");
    expect(JSON.stringify(quiz)).not.toContain("explanation");
    expect(ctx.calls.generateQuiz).toBe(1);

    const second = await getQuiz(ctx, learner, pathId, step1.id);
    const cached = await second.json() as QuizViewDto;
    expect(cached.id).toBe(quiz.id);
    expect(cached.questions).toEqual(quiz.questions);

    const viaPost = await postQuiz(ctx, learner, pathId, step1.id);
    expect(viaPost.status).toBe(200);
    expect((await viaPost.json() as QuizViewDto).id).toBe(quiz.id);

    expect(ctx.calls.generateQuiz).toBe(1);
    const quotas = await ctx.app.request("/api/v1/ai/quotas", { headers: learner.cookieHeaders });
    const overview = await quotas.json() as { quotas: Array<{ operation: string; used: number }> };
    expect(overview.quotas.find(q => q.operation === "quiz_generate")?.used).toBe(1);
  });

  it("returns 409 for a locked Step and 404 for another Learner's Step", async () => {
    const ctx = await setup();
    const alice = await ctx.seedUser();
    const bob = await ctx.seedUser();
    const { pathId, step2 } = await seedPath(ctx, alice);

    const locked = await getQuiz(ctx, alice, pathId, step2.id);
    expect(locked.status).toBe(409);
    expect((await locked.json() as { error: { code: string } }).error.code).toBe("STEP_LOCKED");
    expect((await postQuiz(ctx, alice, pathId, step2.id)).status).toBe(409);
    expect(ctx.calls.generateQuiz).toBe(0);

    expect((await getQuiz(ctx, bob, pathId, step2.id)).status).toBe(404);
    expect((await postQuiz(ctx, bob, pathId, step2.id)).status).toBe(404);
    expect((await getQuiz(ctx, alice, pathId, "missing-step")).status).toBe(404);
  });

  it("generates a fresh question set as version + 1 on request and returns 429 once quota is exhausted", async () => {
    const ctx = await setup({ AI_QUOTA_QUIZ_GENERATE_LIMIT: "2" });
    const learner = await ctx.seedUser();
    const { pathId, step1 } = await seedPath(ctx, learner);

    const v1 = await (await getQuiz(ctx, learner, pathId, step1.id)).json() as QuizViewDto;
    const freshRes = await postQuiz(ctx, learner, pathId, step1.id, { fresh: true });
    expect(freshRes.status).toBe(200);
    const v2 = await freshRes.json() as QuizViewDto;

    expect(v2.version).toBe(2);
    expect(v2.id).not.toBe(v1.id);
    expect(v2.questions[0].prompt).not.toBe(v1.questions[0].prompt);

    const latest = await (await getQuiz(ctx, learner, pathId, step1.id)).json() as QuizViewDto;
    expect(latest.id).toBe(v2.id);
    expect(ctx.calls.generateQuiz).toBe(2);

    const blocked = await postQuiz(ctx, learner, pathId, step1.id, { fresh: true });
    expect(blocked.status).toBe(429);
    expect((await blocked.json() as { error: { code: string } }).error.code).toBe("AI_QUOTA_EXCEEDED");
    expect(ctx.calls.generateQuiz).toBe(2);
    expect(((await (await getQuiz(ctx, learner, pathId, step1.id)).json()) as QuizViewDto).version).toBe(2);
  });

  it("returns 429 on the first Quiz request when the Learner's quota is already spent", async () => {
    const ctx = await setup({ AI_QUOTA_QUIZ_GENERATE_LIMIT: "1" });
    const learner = await ctx.seedUser();
    const { pathId, step1 } = await seedPath(ctx, learner);
    await ctx.container.aiQuotaRepository.recordEvent(learner.user.id, "quiz_generate");

    const res = await getQuiz(ctx, learner, pathId, step1.id);
    expect(res.status).toBe(429);
    expect(ctx.calls.generateQuiz).toBe(0);
  });

  describe("quiz attempts", () => {
    function submit(
      ctx: TestApp,
      learner: Learner,
      pathId: string,
      stepId: string,
      body: { quizId: string; answers: number[][] },
    ) {
      return ctx.app.request(`${quizUrl(pathId, stepId)}/attempts`, {
        method: "POST",
        headers: { ...learner.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    }

    // Fake AI: q1 single [0], q2 multi [0,2], q3 single [1], q4 multi [1,3], q5 single [0], q6 multi [1,2]
    const CORRECT = [[0], [0, 2], [1], [1, 3], [0], [1, 2]];
    const WRONG_ONE = [[0], [0, 2], [1], [1, 3], [0], [0]]; // 5/6 = 83% (>= 80% passes)
    const WRONG_TWO = [[0], [0, 2], [1], [0], [3], [1, 2]]; // 4/6 = 67% (< 80% fails)

    async function startQuiz(ctx: TestApp, learner: Learner, pathId: string, stepId: string) {
      return await (await getQuiz(ctx, learner, pathId, stepId)).json() as QuizViewDto;
    }

    it("grades at the 80% threshold (5/6 = 83% passes), reveals correct indices and explanations, and records a sticky quiz Completion with the progress delta", async () => {
      const ctx = await setup();
      const learner = await ctx.seedUser();
      const { pathId, step1, step2 } = await seedPath(ctx, learner);
      const quiz = await startQuiz(ctx, learner, pathId, step1.id);

      const res = await submit(ctx, learner, pathId, step1.id, { quizId: quiz.id, answers: WRONG_ONE });
      expect(res.status).toBe(200);
      const result = await res.json() as QuizAttemptResultDto;

      expect(result.scorePercent).toBe(83);
      expect(result.passed).toBe(true);
      expect(result.practice).toBe(false);
      expect(result.results).toHaveLength(6);
      expect(result.results[5]).toMatchObject({ isCorrect: false, correctIndices: [1, 2], selectedIndices: [0] });
      expect(result.results[1]).toMatchObject({ isCorrect: true, correctIndices: [0, 2] });
      expect(result.results[0].explanation.length).toBeGreaterThan(0);

      expect(result.completion).not.toBeNull();
      expect(result.completion?.xpDelta).toBe(50);
      expect(result.completion?.streakChanged).toBe(true);
      expect(result.completion?.newlyEarnedBadgeIds.length).toBeGreaterThan(0);
      const step1View = result.completion?.view.chapters[0].steps.find(s => s.id === step1.id);
      expect(step1View).toMatchObject({ completionMethod: "quiz" });
      expect(result.completion?.view.chapters[0].steps.find(s => s.id === step2.id)?.lockState).toBe("unlocked");

      const unlocked = await getQuiz(ctx, learner, pathId, step2.id);
      expect(unlocked.status).toBe(200);

      const latest = await startQuiz(ctx, learner, pathId, step1.id);
      expect(latest.latestAttempt).toMatchObject({ scorePercent: 83, passed: true });
    });

    it("fails below 80% (4/6 = 67%), keeps the Step locked, and lets the Learner retake without Completion", async () => {
      const ctx = await setup();
      const learner = await ctx.seedUser();
      const { pathId, step1, step2 } = await seedPath(ctx, learner);
      const quiz = await startQuiz(ctx, learner, pathId, step1.id);

      const failed = await (await submit(ctx, learner, pathId, step1.id, {
        quizId: quiz.id,
        answers: WRONG_TWO,
      })).json() as QuizAttemptResultDto;

      expect(failed.scorePercent).toBe(67);
      expect(failed.passed).toBe(false);
      expect(failed.completion).toBeNull();
      expect((await getQuiz(ctx, learner, pathId, step2.id)).status).toBe(409);

      const retake = await (await submit(ctx, learner, pathId, step1.id, {
        quizId: quiz.id,
        answers: CORRECT,
      })).json() as QuizAttemptResultDto;
      expect(retake.scorePercent).toBe(100);
      expect(retake.completion?.xpDelta).toBe(50);
    });

    it("treats retaking a passed Quiz as practice that never revokes Completion or re-awards XP", async () => {
      const ctx = await setup();
      const learner = await ctx.seedUser();
      const { pathId, step1 } = await seedPath(ctx, learner);
      const quiz = await startQuiz(ctx, learner, pathId, step1.id);

      await submit(ctx, learner, pathId, step1.id, { quizId: quiz.id, answers: CORRECT });

      const again = await (await submit(ctx, learner, pathId, step1.id, {
        quizId: quiz.id,
        answers: CORRECT,
      })).json() as QuizAttemptResultDto;
      expect(again.passed).toBe(true);
      expect(again.practice).toBe(true);
      expect(again.completion).toBeNull();

      const failedPractice = await (await submit(ctx, learner, pathId, step1.id, {
        quizId: quiz.id,
        answers: WRONG_TWO,
      })).json() as QuizAttemptResultDto;
      expect(failedPractice.passed).toBe(false);
      expect(failedPractice.practice).toBe(true);

      const stepRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}`, { headers: learner.cookieHeaders });
      const detail = await stepRes.json() as { step: { completionMethod: string | null } };
      expect(detail.step.completionMethod).toBe("quiz");

      const pathRes = await ctx.app.request(`/api/v1/paths/${pathId}`, { headers: learner.cookieHeaders });
      const progress = await pathRes.json() as { totals: { xp: number } };
      expect(progress.totals.xp).toBe(50);
    });

    it("rejects malformed answers with 422, unknown quizzes with 404, locked Steps with 409, and other Learners with 404", async () => {
      const ctx = await setup();
      const alice = await ctx.seedUser();
      const bob = await ctx.seedUser();
      const { pathId, step1, step2 } = await seedPath(ctx, alice);
      const quiz = await startQuiz(ctx, alice, pathId, step1.id);

      expect((await submit(ctx, alice, pathId, step1.id, { quizId: quiz.id, answers: [[0]] })).status).toBe(422);
      expect((await submit(ctx, alice, pathId, step1.id, {
        quizId: quiz.id,
        answers: [[9], [0], [0], [0], [0], [0]],
      })).status).toBe(422);
      expect((await submit(ctx, alice, pathId, step1.id, {
        quizId: quiz.id,
        answers: [[0, 1], [0], [0], [0], [0], [0]],
      })).status).toBe(422);
      expect((await submit(ctx, alice, pathId, step1.id, { quizId: "nope", answers: CORRECT })).status).toBe(404);
      expect((await submit(ctx, alice, pathId, step2.id, { quizId: quiz.id, answers: CORRECT })).status).toBe(409);
      expect((await submit(ctx, bob, pathId, step1.id, { quizId: quiz.id, answers: CORRECT })).status).toBe(404);
    });

    it("cascades Quizzes and Quiz Attempts away when the Path is deleted", async () => {
      const ctx = await setup();
      const learner = await ctx.seedUser();
      const { pathId, step1 } = await seedPath(ctx, learner);
      const quiz = await startQuiz(ctx, learner, pathId, step1.id);
      await submit(ctx, learner, pathId, step1.id, { quizId: quiz.id, answers: CORRECT });

      const deleted = await ctx.app.request(`/api/v1/paths/${pathId}`, {
        method: "DELETE",
        headers: learner.cookieHeaders,
      });
      expect(deleted.status).toBe(200);

      expect(await ctx.container.quizRepository.findQuizByIdForLearner(learner.user.id, step1.id, quiz.id)).toBeNull();
      expect(await ctx.container.quizRepository.countAttemptsForStep(learner.user.id, step1.id)).toBe(0);
    });

    it("allows an optional practice Quiz on a manual Step without completing it", async () => {
      const ctx = await setup();
      const learner = await ctx.seedUser();
      const { pathId, step1, step2, step3 } = await seedPath(ctx, learner);
      for (const stepId of [step1.id, step2.id]) {
        const res = await ctx.app.request(`/api/v1/completions/${stepId}`, {
          method: "PUT",
          headers: { ...learner.cookieHeaders, "content-type": "application/json" },
          body: JSON.stringify({ override: true }),
        });
        expect(res.status).toBe(200);
      }

      const quiz = await startQuiz(ctx, learner, pathId, step3.id);
      const result = await (await submit(ctx, learner, pathId, step3.id, {
        quizId: quiz.id,
        answers: CORRECT,
      })).json() as QuizAttemptResultDto;
      expect(result.passed).toBe(true);
      expect(result.practice).toBe(true);
      expect(result.completion).toBeNull();

      const stepRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step3.id}`, { headers: learner.cookieHeaders });
      expect((await stepRes.json() as { step: { completedAt: string | null } }).step.completedAt).toBeNull();
    });

    it("atomically reserves quiz_generate quota under concurrent requests and releases it on AI failure", async () => {
      let aiCalls = 0;
      const base = createFakeAiAdapter();
      const slowAi = {
        ...base,
        async generateQuiz(input: Parameters<typeof base.generateQuiz>[0]) {
          aiCalls += 1;
          await new Promise(resolve => setTimeout(resolve, 30));
          return base.generateQuiz(input);
        },
      };

      const ctx = await createTestApp({ AI_QUOTA_QUIZ_GENERATE_LIMIT: 1 }, { ai: slowAi });
      cleanups.push(ctx.cleanup);
      const learner = await ctx.seedUser();
      const { pathId, step1 } = await seedPath(ctx, learner);

      const responses = await Promise.all([
        ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/quiz`, {
          method: "POST",
          headers: { ...learner.cookieHeaders, "content-type": "application/json" },
          body: JSON.stringify({ fresh: true }),
        }),
        ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/quiz`, {
          method: "POST",
          headers: { ...learner.cookieHeaders, "content-type": "application/json" },
          body: JSON.stringify({ fresh: true }),
        }),
        ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/quiz`, {
          method: "POST",
          headers: { ...learner.cookieHeaders, "content-type": "application/json" },
          body: JSON.stringify({ fresh: true }),
        }),
      ]);

      expect(aiCalls).toBe(1);
      expect(responses.filter(r => r.status === 200)).toHaveLength(1);
      expect(responses.filter(r => r.status === 429)).toHaveLength(2);

      // Failed AI call should release its reserved quota slot
      let shouldFail = true;
      const flakyAi = {
        ...base,
        async generateQuiz(input: Parameters<typeof base.generateQuiz>[0]) {
          if (shouldFail) {
            throw new Error("Upstream Gemini 503");
          }
          return base.generateQuiz(input);
        },
      };

      const ctx2 = await createTestApp({ AI_QUOTA_QUIZ_GENERATE_LIMIT: 1 }, { ai: flakyAi });
      cleanups.push(ctx2.cleanup);
      const learner2 = await ctx2.seedUser();
      const seeded2 = await seedPath(ctx2, learner2);

      const failRes = await ctx2.app.request(`/api/v1/paths/${seeded2.pathId}/steps/${seeded2.step1.id}/quiz`, {
        method: "POST",
        headers: { ...learner2.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify({ fresh: true }),
      });
      expect(failRes.status).toBe(500);

      shouldFail = false;
      const retryRes = await ctx2.app.request(`/api/v1/paths/${seeded2.pathId}/steps/${seeded2.step1.id}/quiz`, {
        method: "POST",
        headers: { ...learner2.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify({ fresh: true }),
      });
      expect(retryRes.status).toBe(200);
    });

    it("grounds generated Quizzes on cached Study Guide content when present and falls back cleanly when uncached", async () => {
      const capturedStudyGuides: Array<string | null | undefined> = [];
      const base = createFakeAiAdapter();
      const spyingAi = {
        ...base,
        async generateQuiz(input: Parameters<typeof base.generateQuiz>[0]) {
          capturedStudyGuides.push(input.studyGuideMarkdown);
          return base.generateQuiz(input);
        },
      };

      const ctx = await createTestApp({}, { ai: spyingAi });
      cleanups.push(ctx.cleanup);
      const learner = await ctx.seedUser({ email: "quiz-guide-grounding@example.com" });
      const { pathId, step1 } = await seedPath(ctx, learner);

      // Without cached Study Guide -> studyGuideMarkdown is null
      const q1 = await startQuiz(ctx, learner, pathId, step1.id);
      expect(q1.questions).toHaveLength(6);
      expect(capturedStudyGuides[0]).toBeNull();

      // Generate Study Guide on step1 -> request fresh Quiz -> studyGuideMarkdown threaded in
      const guideRes = await ctx.app.request(`/api/v1/paths/${pathId}/steps/${step1.id}/study-guide`, {
        method: "POST",
        headers: learner.cookieHeaders,
      });
      expect(guideRes.status).toBe(200);
      await guideRes.text();

      const q2 = await (await postQuiz(ctx, learner, pathId, step1.id, { fresh: true })).json() as QuizViewDto;
      expect(q2.version).toBe(2);
      expect(capturedStudyGuides[1]).toContain("## How to approach this Step");
      expect(q2.questions[0]?.prompt).toContain("[Study Guide:");
    });

    it("loads the Path's IntakeBrief and passes it with stepXp to ai.generateQuiz, and accepts 6-8 question attempt payloads", async () => {
      const capturedInputs: GenerateQuizInput[] = [];
      const base = createFakeAiAdapter();
      const spyingAi = {
        ...base,
        async generateQuiz(input: GenerateQuizInput) {
          capturedInputs.push(input);
          return base.generateQuiz(input);
        },
      };

      const ctx = await createTestApp({}, { ai: spyingAi });
      cleanups.push(ctx.cleanup);
      const learner = await ctx.seedUser({ email: "quiz-intake-brief@example.com" });

      const intake = await ctx.container.intakeRepository.create({
        learnerId: learner.user.id,
        topic: "Distributed Consensus",
        brief: createSeededIntakeBrief(),
      });
      await ctx.container.intakeRepository.updateBrief(learner.user.id, intake.id, {
        ...createSeededIntakeBrief(),
        experience: "Intermediate",
        currentBaseline: "Knows HTTP and RPCs, weak on Raft safety proofs",
        goal: "Implement Raft leader election and log replication",
        horizon: "6 weeks",
        depth: "production-ready mastery",
        inScope: ["leader election", "split votes"],
        outOfScope: ["Byzantine fault tolerance"],
        readyToGenerate: true,
      });

      const linkedPath = await ctx.container.pathRepository.create({
        learnerId: learner.user.id,
        intakeId: intake.id,
        title: "Distributed Consensus",
        description: "Raft from first principles",
        status: "active",
        chapters: [
          {
            orderIndex: 0,
            title: "Election Safety",
            description: "Leader election",
            steps: [
              {
                orderIndex: 0,
                title: "Randomized Election Timeouts",
                studyBriefMarkdown: "Prevent split votes with randomized election timeouts.",
                xp: 150,
                completionMode: "quiz",
                resources: [],
              },
            ],
          },
        ],
      });
      const linkedStep = linkedPath.chapters[0].steps[0];

      const res = await getQuiz(ctx, learner, linkedPath.id, linkedStep.id);
      expect(res.status).toBe(200);
      const quiz = await res.json() as QuizViewDto;
      expect(quiz.questions).toHaveLength(6);

      expect(capturedInputs[0]?.stepXp).toBe(150);
      expect(capturedInputs[0]?.intakeBrief).toMatchObject({
        experience: "Intermediate",
        currentBaseline: "Knows HTTP and RPCs, weak on Raft safety proofs",
        goal: "Implement Raft leader election and log replication",
        horizon: "6 weeks",
        depth: "production-ready mastery",
        inScope: ["leader election", "split votes"],
        outOfScope: ["Byzantine fault tolerance"],
      });

      const attemptRes = await submit(ctx, learner, linkedPath.id, linkedStep.id, {
        quizId: quiz.id,
        answers: CORRECT,
      });
      expect(attemptRes.status).toBe(200);

      // Path without an Intake passes intakeBrief: null and stepXp
      const unlinked = await seedPath(ctx, learner);
      await getQuiz(ctx, learner, unlinked.pathId, unlinked.step1.id);
      expect(capturedInputs[1]?.intakeBrief).toBeNull();
      expect(capturedInputs[1]?.stepXp).toBe(50);
    });

    it("reads and grades legacy pre-Spec-139 5-question Quizzes stored in step_quiz and supports fresh regeneration", async () => {
      const ctx = await setup();
      const learner = await ctx.seedUser({ email: "legacy-quiz-compat@example.com" });
      const { pathId, step1 } = await seedPath(ctx, learner);

      const legacyFiveQuestions = Array.from({ length: 5 }, (_, idx) => ({
        prompt: `Legacy question ${idx + 1}?`,
        selectionMode: "single",
        options: ["A", "B", "C", "D"],
        correctIndices: [0],
        explanation: "A is correct.",
      }));
      const [insertedQuiz] = await ctx.container.db
        .insert(stepQuizTable)
        .values({
          learnerId: learner.user.id,
          stepId: step1.id,
          version: 1,
          questionsJson: JSON.stringify(legacyFiveQuestions),
        })
        .returning();

      const getRes = await getQuiz(ctx, learner, pathId, step1.id);
      expect(getRes.status).toBe(200);
      const loaded = await getRes.json() as QuizViewDto;
      expect(loaded.id).toBe(insertedQuiz!.id);
      expect(loaded.questions).toHaveLength(5);

      const attemptRes = await ctx.app.request(`${quizUrl(pathId, step1.id)}/attempts`, {
        method: "POST",
        headers: { ...learner.cookieHeaders, "content-type": "application/json" },
        body: JSON.stringify({
          quizId: insertedQuiz!.id,
          answers: [[0], [0], [0], [0], [0]],
        }),
      });
      expect(attemptRes.status).toBe(200);
      const attemptBody = await attemptRes.json() as QuizAttemptResultDto;
      expect(attemptBody.passed).toBe(true);
      expect(attemptBody.scorePercent).toBe(100);
      expect(attemptBody.totalQuestions).toBe(5);

      const freshRes = await postQuiz(ctx, learner, pathId, step1.id, { fresh: true });
      expect(freshRes.status).toBe(200);
      const freshBody = await freshRes.json() as QuizViewDto;
      expect(freshBody.version).toBe(2);
      expect(freshBody.questions).toHaveLength(6);
    });

    it("upgrades a concurrent override completion to sticky quiz when a non-practice quiz attempt passes", async () => {
      const ctx = await setup();
      const learner = await ctx.seedUser();
      const { pathId, step1 } = await seedPath(ctx, learner);

      const quiz = await startQuiz(ctx, learner, pathId, step1.id);
      const overrideAt = new Date("2026-11-20T10:00:00.000Z");
      await ctx.container.pathRepository.upsertCompletion(learner.user.id, step1.id, overrideAt, "override");

      const res = await ctx.container.quizRepository.recordAttemptAndOptionalCompletion({
        learnerId: learner.user.id,
        stepId: step1.id,
        quizId: quiz.id,
        answers: CORRECT,
        scorePercent: 100,
        passed: true,
        createdAt: new Date("2026-11-20T10:05:00.000Z"),
        recordStickyCompletion: true,
      });
      expect(res.completionRecorded).toBe(true);

      const completions = await ctx.container.pathRepository.listCompletionsByLearner(learner.user.id);
      expect(completions.find(c => c.stepId === step1.id)?.method).toBe("quiz");

      // Subsequent untick must now reject as sticky
      const untickRes = await ctx.app.request(`/api/v1/completions/${step1.id}`, {
        method: "DELETE",
        headers: learner.cookieHeaders,
      });
      expect(untickRes.status).toBe(409);
    });

    it("releases quiz_generate quota if quizRepository.createQuiz fails with a non-conflict DB error", async () => {
      const ctx = await createTestApp({ AI_QUOTA_QUIZ_GENERATE_LIMIT: 1 });
      cleanups.push(ctx.cleanup);
      const learner = await ctx.seedUser();
      const { pathId, step1 } = await seedPath(ctx, learner);

      const origCreateQuiz = ctx.container.quizRepository.createQuiz;
      ctx.container.quizRepository.createQuiz = async () => {
        throw new Error("Simulated DB insert failure");
      };

      try {
        const failRes = await postQuiz(ctx, learner, pathId, step1.id, { fresh: true });
        expect(failRes.status).toBe(500);
      }
      finally {
        ctx.container.quizRepository.createQuiz = origCreateQuiz;
      }

      // Quota slot was released so a retry succeeds immediately
      const retryRes = await postQuiz(ctx, learner, pathId, step1.id, { fresh: true });
      expect(retryRes.status).toBe(200);
    });
  });
});
