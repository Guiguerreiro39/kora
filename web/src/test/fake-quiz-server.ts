import { HttpResponse, http } from "msw";
import type { QuizAttemptResult } from "@/shared/api/generated/models/quizAttemptResult";
import type { QuizView } from "@/shared/api/generated/models/quizView";
import type { installFakeProgressServer } from "@/test/fake-progress-server";
import { honoErrorResponse, server } from "@/test/msw-server";

const BASES = [
  "http://localhost:9999",
  "http://localhost:3000",
  "http://localhost:3001",
  "",
] as const;

type FakeProgressServer = ReturnType<typeof installFakeProgressServer>;

interface FakeQuestion {
  prompt: string;
  selectionMode: "single" | "multi";
  options: string[];
  correctIndices: number[];
  explanation: string;
}

interface FakeQuiz {
  id: string;
  version: number;
  questions: FakeQuestion[];
  latestAttempt: QuizView["latestAttempt"];
}

export interface FakeQuizCall {
  method: "GET" | "POST";
  kind: "quiz" | "attempt";
  stepId: string;
  body: Record<string, unknown> | null;
}

/** Six questions per version: single [1], multi [0, 2], single [2], multi [1, 3], single [0], multi [0, 3]. */
export const FAKE_CORRECT_ANSWERS: readonly (readonly number[])[] = [
  [1],
  [0, 2],
  [2],
  [1, 3],
  [0],
  [0, 3],
];

function buildQuestions(version: number): FakeQuestion[] {
  const tag = `v${version}`;
  const options = (label: string) => [`${label} A`, `${label} B`, `${label} C`, `${label} D`];
  return [
    {
      prompt: `Which option is correct for question one (${tag})?`,
      selectionMode: "single",
      options: options("Single one"),
      correctIndices: [1],
      explanation: `Option B holds for question one (${tag}).`,
    },
    {
      prompt: `Select every correct option for question two (${tag}).`,
      selectionMode: "multi",
      options: options("Multi two"),
      correctIndices: [0, 2],
      explanation: `Options A and C hold for question two (${tag}).`,
    },
    {
      prompt: `Which option is correct for question three (${tag})?`,
      selectionMode: "single",
      options: options("Single three"),
      correctIndices: [2],
      explanation: `Option C holds for question three (${tag}).`,
    },
    {
      prompt: `Select every correct option for question four (${tag}).`,
      selectionMode: "multi",
      options: options("Multi four"),
      correctIndices: [1, 3],
      explanation: `Options B and D hold for question four (${tag}).`,
    },
    {
      prompt: `Which option is correct for question five (${tag})?`,
      selectionMode: "single",
      options: options("Single five"),
      correctIndices: [0],
      explanation: `Option A holds for question five (${tag}).`,
    },
    {
      prompt: `Select every correct option for question six (${tag}).`,
      selectionMode: "multi",
      options: options("Multi six"),
      correctIndices: [0, 3],
      explanation: `Options A and D hold for question six (${tag}).`,
    },
  ];
}

function sameSet(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value) => b.includes(value));
}

/** Stateful MSW stand-in for the lazy Quiz endpoints, layered on the fake progress server. */
export function installFakeQuizServer(progress: FakeProgressServer) {
  const quizzesByStep = new Map<string, FakeQuiz[]>();
  const calls: FakeQuizCall[] = [];
  const pendingFailures: Array<{ status: 429; code: string; message: string }> = [];
  const pendingHolds: Array<Promise<void>> = [];
  let counter = 1;

  function publicView(stepId: string, quiz: FakeQuiz): QuizView {
    return {
      id: quiz.id,
      stepId,
      version: quiz.version,
      createdAt: "2026-12-04T10:00:00.000Z",
      questions: quiz.questions.map(({ prompt, selectionMode, options }) => ({
        prompt,
        selectionMode,
        options,
      })),
      latestAttempt: quiz.latestAttempt,
    };
  }

  function lockState(pathId: string, stepId: string) {
    const detail = progress.stepDetail(pathId, stepId);
    return detail ? detail.step : null;
  }

  function takeFailure() {
    const failure = pendingFailures.shift();
    return failure
      ? honoErrorResponse(failure.status, failure.code, failure.message, {
          resetAt: "2026-12-05T09:30:00.000Z",
        })
      : null;
  }

  async function handleGetOrGenerate(
    method: "GET" | "POST",
    pathId: string,
    stepId: string,
    fresh: boolean,
    body: Record<string, unknown> | null,
  ) {
    calls.push({ method, kind: "quiz", stepId, body });
    const hold = pendingHolds.shift();
    if (hold) {
      await hold;
    }
    const step = lockState(pathId, stepId);
    if (!step) return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
    if (step.lockState === "locked") {
      return honoErrorResponse(409, "STEP_LOCKED", "Step is locked");
    }
    const versions = quizzesByStep.get(stepId) ?? [];
    const latest = versions.at(-1);
    if (latest && !fresh) return HttpResponse.json(publicView(stepId, latest));

    const failure = takeFailure();
    if (failure) return failure;

    const created: FakeQuiz = {
      id: `quiz-${counter++}`,
      version: (latest?.version ?? 0) + 1,
      questions: buildQuestions((latest?.version ?? 0) + 1),
      latestAttempt: null,
    };
    versions.push(created);
    quizzesByStep.set(stepId, versions);
    return HttpResponse.json(publicView(stepId, created));
  }

  async function handleAttempt(request: Request, pathId: string, stepId: string) {
    const text = await request.text();
    const body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    calls.push({ method: "POST", kind: "attempt", stepId, body });

    const step = lockState(pathId, stepId);
    if (!step) return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
    if (step.lockState === "locked") {
      return honoErrorResponse(409, "STEP_LOCKED", "Step is locked");
    }
    const quiz = quizzesByStep.get(stepId)?.find((entry) => entry.id === body?.quizId);
    if (!quiz) return honoErrorResponse(404, "NOT_FOUND", "Unknown quiz");

    const answers = (body?.answers ?? []) as number[][];
    const results = quiz.questions.map((question, questionIndex) => {
      const selectedIndices = [...(answers[questionIndex] ?? [])].sort((a, b) => a - b);
      return {
        questionIndex,
        selectedIndices,
        correctIndices: question.correctIndices,
        isCorrect: sameSet(selectedIndices, question.correctIndices),
        explanation: question.explanation,
      };
    });
    const correctCount = results.filter((entry) => entry.isCorrect).length;
    const scorePercent = Math.round((correctCount / results.length) * 100);
    const passed = scorePercent >= 80;
    const practice = step.completedAt !== null || step.completionMode === "manual";
    const attemptedAt = "2026-12-04T10:05:00.000Z";
    progress.seedQuizAttempt(stepId, { scorePercent, passed, attemptedAt });
    const completion = passed && !practice ? progress.recordQuizCompletion(pathId, stepId) : null;

    quiz.latestAttempt = {
      id: `attempt-${counter++}`,
      scorePercent,
      passed,
      createdAt: attemptedAt,
    };
    const result: QuizAttemptResult = {
      attemptId: quiz.latestAttempt.id,
      quizId: quiz.id,
      version: quiz.version,
      scorePercent,
      correctCount,
      totalQuestions: results.length,
      passed,
      practice,
      results,
      completion,
    };
    return HttpResponse.json(result);
  }

  server.use(
    ...BASES.flatMap((base) => [
      http.get(`${base}/api/v1/paths/:pathId/steps/:stepId/quiz`, ({ params }) =>
        handleGetOrGenerate("GET", String(params.pathId), String(params.stepId), false, null),
      ),
      http.post(`${base}/api/v1/paths/:pathId/steps/:stepId/quiz`, async ({ request, params }) => {
        const text = await request.text();
        const body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
        return handleGetOrGenerate(
          "POST",
          String(params.pathId),
          String(params.stepId),
          body?.fresh === true,
          body,
        );
      }),
      http.post(`${base}/api/v1/paths/:pathId/steps/:stepId/quiz/attempts`, ({ request, params }) =>
        handleAttempt(request, String(params.pathId), String(params.stepId)),
      ),
    ]),
  );

  return {
    calls,
    /** The next quiz generation request fails with the canonical AI quota error. */
    failNextGenerationWithQuota() {
      pendingFailures.push({
        status: 429,
        code: "AI_QUOTA_EXCEEDED",
        message: "AI quota reached for Quiz generations (30/30 in the last 1440 minutes).",
      });
    },
    /** Holds the next quiz load/generation response until the returned release callback runs. */
    holdNextQuizLoad() {
      let release!: () => void;
      pendingHolds.push(
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );
      return () => {
        release();
      };
    },
  };
}
