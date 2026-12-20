import type { GradedQuestionResult } from "./domain/grading";
import type { QuizAttemptRecord, QuizRepository, StepQuizRecord } from "./quizzes.repository";
import type { AiQuotaService } from "@/core/ai-quota";
import type { AiPort, GeneratedQuizQuestion, IntakeBrief } from "@/core/ports/ai.port";
import type { IntakeRepository } from "@/modules/intakes/intakes.repository";
import type { PathProgressView, PathRecord, StepCompletionMode } from "@/modules/paths/domain/types";
import type { PathRepository } from "@/modules/paths/paths.repository";
import type { CompletionResult } from "@/modules/paths/paths.service";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { derivePathProgress, deriveProgressDelta } from "@/modules/paths/domain/derive";
import { gradeQuizAttempt, validateSubmittedAnswers } from "./domain/grading";

export interface QuizQuestionPublic {
  prompt: string;
  selectionMode: GeneratedQuizQuestion["selectionMode"];
  options: string[];
}

export interface QuizAttemptSummary {
  id: string;
  scorePercent: number;
  passed: boolean;
  createdAt: string;
}

export interface QuizView {
  id: string;
  stepId: string;
  version: number;
  createdAt: string;
  questions: QuizQuestionPublic[];
  latestAttempt: QuizAttemptSummary | null;
}

export interface QuizAttemptResult {
  attemptId: string;
  quizId: string;
  version: number;
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  passed: boolean;
  practice: boolean;
  results: GradedQuestionResult[];
  completion: CompletionResult | null;
}

export interface QuizzesServiceDeps {
  pathRepository: PathRepository;
  quizRepository: QuizRepository;
  intakeRepository?: IntakeRepository;
  ai: AiPort;
  aiQuota: AiQuotaService;
}

export interface QuizzesService {
  getOrGenerateQuiz: (
    learnerId: string,
    pathId: string,
    stepId: string,
    options?: { fresh?: boolean },
  ) => Promise<QuizView>;
  submitAttempt: (
    learnerId: string,
    pathId: string,
    stepId: string,
    input: { quizId: string; answers: readonly (readonly number[])[] },
    now: Date,
    timeZone?: string,
  ) => Promise<QuizAttemptResult>;
}

function toAttemptSummary(attempt: QuizAttemptRecord): QuizAttemptSummary {
  return {
    id: attempt.id,
    scorePercent: attempt.scorePercent,
    passed: attempt.passed,
    createdAt: attempt.createdAt.toISOString(),
  };
}

function toQuizView(quiz: StepQuizRecord, latestAttempt: QuizAttemptRecord | null): QuizView {
  return {
    id: quiz.id,
    stepId: quiz.stepId,
    version: quiz.version,
    createdAt: quiz.createdAt.toISOString(),
    questions: quiz.questions.map(question => ({
      prompt: question.prompt,
      selectionMode: question.selectionMode,
      options: [...question.options],
    })),
    latestAttempt: latestAttempt ? toAttemptSummary(latestAttempt) : null,
  };
}

interface StepContext {
  path: PathRecord;
  pathTitle: string;
  chapterTitle: string;
  stepTitle: string;
  stepXp: number;
  studyBriefMarkdown: string;
  studyGuideMarkdown: string | null;
  locked: boolean;
  completionMode: StepCompletionMode;
}

export function createQuizzesService(deps: QuizzesServiceDeps): QuizzesService {
  const { pathRepository, quizRepository, intakeRepository, ai, aiQuota } = deps;

  async function loadIntakeBrief(
    learnerId: string,
    intakeId: string | null | undefined,
  ): Promise<IntakeBrief | null> {
    if (!intakeId || !intakeRepository) {
      return null;
    }
    const intake = await intakeRepository.findByIdForLearner(learnerId, intakeId);
    return intake?.brief ?? null;
  }

  async function resolveStep(
    learnerId: string,
    pathId: string,
    stepId: string,
    now: Date,
    timeZone: string,
  ): Promise<{
    context: StepContext;
    allPaths: PathRecord[];
    view: PathProgressView;
    alreadyCompleted: boolean;
  }> {
    const [allPaths, completions] = await Promise.all([
      pathRepository.listByLearner(learnerId),
      pathRepository.listCompletionsByLearner(learnerId),
    ]);

    const path = allPaths.find(entry => entry.id === pathId);
    if (!path) {
      throw new NotFoundError(`Unknown path "${pathId}"`);
    }

    const chapter = path.chapters.find(entry => entry.steps.some(step => step.id === stepId));
    const step = chapter?.steps.find(entry => entry.id === stepId);
    if (!chapter || !step) {
      throw new NotFoundError(`Unknown step "${stepId}"`);
    }

    const view = derivePathProgress(path, allPaths, completions, now, timeZone);
    const stepView = view.chapters.flatMap(entry => entry.steps).find(entry => entry.id === stepId);

    return {
      context: {
        path,
        pathTitle: path.title,
        chapterTitle: chapter.title,
        stepTitle: step.title,
        stepXp: step.xp,
        studyBriefMarkdown: step.studyBriefMarkdown,
        studyGuideMarkdown: step.studyGuideMarkdown ?? null,
        locked: stepView?.lockState === "locked",
        completionMode: step.completionMode,
      },
      allPaths,
      view,
      alreadyCompleted: completions.some(entry => entry.stepId === stepId),
    };
  }

  function assertUnlocked(context: StepContext): void {
    if (context.locked) {
      throw new ConflictError(
        "Step is locked. Complete earlier Steps in order before taking this Step's Quiz.",
        { code: "STEP_LOCKED" },
      );
    }
  }

  async function generateAndStore(
    learnerId: string,
    stepId: string,
    context: StepContext,
    version: number,
  ): Promise<StepQuizRecord> {
    const reservation = await aiQuota.reserveSlot(learnerId, "quiz_generate");
    let questions: GeneratedQuizQuestion[];
    try {
      const intakeBrief = await loadIntakeBrief(learnerId, context.path.intakeId);
      questions = await ai.generateQuiz({
        pathTitle: context.pathTitle,
        chapterTitle: context.chapterTitle,
        stepTitle: context.stepTitle,
        studyBriefMarkdown: context.studyBriefMarkdown,
        studyGuideMarkdown: context.studyGuideMarkdown,
        intakeBrief,
        stepXp: context.stepXp,
        version,
      });
    }
    catch (err) {
      await aiQuota.releaseSlot(reservation.eventId).catch(() => {});
      throw err;
    }

    try {
      return await quizRepository.createQuiz({ learnerId, stepId, version, questions });
    }
    catch (err) {
      // A concurrent request may have cached this version first; serve the stored one.
      const stored = await quizRepository.findLatestQuizForStep(learnerId, stepId).catch(() => null);
      if (stored && stored.version >= version) {
        return stored;
      }
      await aiQuota.releaseSlot(reservation.eventId).catch(() => {});
      throw err;
    }
  }

  return {
    async getOrGenerateQuiz(learnerId, pathId, stepId, options = {}) {
      const { context } = await resolveStep(learnerId, pathId, stepId, new Date(), DEFAULT_TIME_ZONE);
      assertUnlocked(context);

      const latest = await quizRepository.findLatestQuizForStep(learnerId, stepId);
      if (latest && options.fresh !== true) {
        const attempt = await quizRepository.findLatestAttemptForQuiz(learnerId, latest.id);
        return toQuizView(latest, attempt);
      }

      const created = await generateAndStore(learnerId, stepId, context, (latest?.version ?? 0) + 1);
      return toQuizView(created, null);
    },

    async submitAttempt(learnerId, pathId, stepId, input, now, timeZone = DEFAULT_TIME_ZONE) {
      const { context, allPaths, view: before, alreadyCompleted } = await resolveStep(
        learnerId,
        pathId,
        stepId,
        now,
        timeZone,
      );
      assertUnlocked(context);

      const quiz = await quizRepository.findQuizByIdForLearner(learnerId, stepId, input.quizId);
      if (!quiz) {
        throw new NotFoundError(`Unknown quiz "${input.quizId}"`);
      }

      const problem = validateSubmittedAnswers(quiz.questions, input.answers);
      if (problem) {
        throw new ValidationError(problem, { code: "INVALID_QUIZ_ANSWERS" });
      }

      const graded = gradeQuizAttempt(quiz.questions, input.answers);
      // Manual Steps only offer an optional practice Quiz; it never completes them.
      const practice = alreadyCompleted || context.completionMode === "manual";
      const recordStickyCompletion = graded.passed && !practice;

      const { attempt, completionRecorded } = await quizRepository.recordAttemptAndOptionalCompletion({
        learnerId,
        stepId,
        quizId: quiz.id,
        answers: input.answers,
        scorePercent: graded.scorePercent,
        passed: graded.passed,
        createdAt: now,
        recordStickyCompletion,
      });

      let completion: CompletionResult | null = null;
      if (completionRecorded) {
        const afterCompletions = await pathRepository.listCompletionsByLearner(learnerId);
        const after = derivePathProgress(context.path, allPaths, afterCompletions, now, timeZone);
        completion = { view: after, ...deriveProgressDelta(before, after) };
      }

      return {
        attemptId: attempt.id,
        quizId: quiz.id,
        version: quiz.version,
        scorePercent: graded.scorePercent,
        correctCount: graded.correctCount,
        totalQuestions: graded.totalQuestions,
        passed: graded.passed,
        practice,
        results: graded.results,
        completion,
      };
    },
  };
}
