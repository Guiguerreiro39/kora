import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import {
  canSubmitStepQuiz,
  createInitialStepQuizState,
  type StepQuizEvent,
  type StepQuizMachineState,
  transitionStepQuiz,
} from "@/features/progress/model/step-quiz.machine";
import { FetchError } from "@/shared/api/fetch";
import {
  getApiV1PathsPathIdStepsStepIdQuiz,
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdQueryKey,
  getGetApiV1PathsPathIdStepsStepIdQueryKey,
  getGetApiV1PathsQueryKey,
  postApiV1PathsPathIdStepsStepIdQuiz,
  postApiV1PathsPathIdStepsStepIdQuizAttempts,
} from "@/shared/api/generated/endpoints";
import type { QuizAttemptResult } from "@/shared/api/generated/models/quizAttemptResult";
import type { QuizView } from "@/shared/api/generated/models/quizView";
import type { StepView } from "@/shared/api/generated/models/stepView";

export type QuizErrorKind = "quota" | "locked" | "load" | "submit";

export interface QuizError {
  kind: QuizErrorKind;
  /** ISO timestamp from the canonical AI quota error, when the server reports one. */
  resetAt?: string;
}

export type QuizTransitionDirection = 1 | -1;

function readResetAt(error: FetchError): string | undefined {
  const details = error.details;
  if (details && typeof details === "object" && "resetAt" in details) {
    const { resetAt } = details as { resetAt?: unknown };
    return typeof resetAt === "string" ? resetAt : undefined;
  }
  return undefined;
}

function toQuizError(error: unknown, fallback: "load" | "submit"): QuizError {
  if (error instanceof FetchError) {
    if (error.status === 429) {
      const resetAt = readResetAt(error);
      return { kind: "quota", ...(resetAt ? { resetAt } : {}) };
    }
    if (error.status === 409) {
      return { kind: "locked" };
    }
  }
  return { kind: fallback };
}

function toggleIndex(selected: readonly number[], index: number): number[] {
  return selected.includes(index)
    ? selected.filter((entry) => entry !== index)
    : [...selected, index].sort((a, b) => a - b);
}

export interface StepQuizState {
  quiz: QuizView | null;
  answers: number[][];
  result: QuizAttemptResult | null;
  error: QuizError | null;
  isOpen: boolean;
  isLoading: boolean;
  isSubmitting: boolean;
  currentIndex: number;
  direction: QuizTransitionDirection;
  answeredCount: number;
  totalQuestions: number;
  hasCurrentAnswer: boolean;
  isLastQuestion: boolean;
  canSubmit: boolean;
  getOpenerElement: () => HTMLElement | null;
  open: () => void;
  openReview: () => void;
  close: () => void;
  cancelLoad: () => void;
  retryLoad: () => void;
  select: (questionIndex: number, optionIndex: number) => void;
  goNext: () => void;
  goBack: () => void;
  submit: () => void;
  retake: () => void;
  newQuestionSet: () => void;
}

interface LoadVariables {
  fresh: boolean;
  token: number;
}

/** Lazy Quiz flow for one Step: sheet lifecycle, stepped navigation, server grading, and pass feedback. */
export function useStepQuiz(pathId: string, step: StepView): StepQuizState {
  const queryClient = useQueryClient();
  const feedback = useSessionFeedback();
  const [quiz, setQuiz] = React.useState<QuizView | null>(null);
  const [answers, setAnswers] = React.useState<number[][]>([]);
  const [result, setResult] = React.useState<QuizAttemptResult | null>(null);
  const [error, setError] = React.useState<QuizError | null>(null);
  const [isOpen, setIsOpen] = React.useState(false);
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [direction, setDirection] = React.useState<QuizTransitionDirection>(1);
  const [activeLoadToken, setActiveLoadToken] = React.useState<number | null>(null);
  const quizMachineRef = React.useRef<StepQuizMachineState>(createInitialStepQuizState());

  const dispatchQuizMachine = React.useCallback((event: StepQuizEvent) => {
    const result = transitionStepQuiz(quizMachineRef.current, event);
    quizMachineRef.current = result.state;
    return result;
  }, []);

  const stepIdRef = React.useRef(step.id);
  const loadTokenRef = React.useRef(0);
  const lastLoadFreshRef = React.useRef(false);
  const openerElementRef = React.useRef<HTMLElement | null>(null);

  const captureOpenerElement = React.useCallback(() => {
    openerElementRef.current =
      typeof document !== "undefined" && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }, []);

  React.useEffect(() => {
    if (stepIdRef.current !== step.id) {
      stepIdRef.current = step.id;
      loadTokenRef.current += 1;
      lastLoadFreshRef.current = false;
      dispatchQuizMachine({ type: "switchStep" });
      setQuiz(null);
      setAnswers([]);
      setResult(null);
      setError(null);
      setIsOpen(false);
      setCurrentIndex(0);
      setDirection(1);
      setActiveLoadToken(null);
    }
  }, [dispatchQuizMachine, step.id]);

  const loadMutation = useMutation({
    mutationFn: ({ fresh }: LoadVariables) =>
      fresh
        ? postApiV1PathsPathIdStepsStepIdQuiz(pathId, step.id, { fresh: true })
        : getApiV1PathsPathIdStepsStepIdQuiz(pathId, step.id),
    onSuccess: (loaded, variables) => {
      if (variables.token !== loadTokenRef.current) {
        dispatchQuizMachine({ type: "staleLoadArrive" });
        return;
      }
      dispatchQuizMachine({ type: "loadSuccess" });
      setActiveLoadToken(null);
      setQuiz(loaded);
      setAnswers(loaded.questions.map(() => []));
      setResult(null);
      setError(null);
      setCurrentIndex(0);
      setDirection(1);
      void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
    },
    onError: (failure, variables) => {
      if (variables.token !== loadTokenRef.current) {
        dispatchQuizMachine({ type: "staleLoadArrive" });
        return;
      }
      const nextError = toQuizError(failure, "load");
      dispatchQuizMachine({
        type: nextError.kind === "quota" ? "loadQuotaError" : "loadLockedError",
      });
      setActiveLoadToken(null);
      setError(nextError);
    },
  });

  const submitMutation = useMutation({
    mutationFn: (input: { quizId: string; answers: number[][] }) =>
      postApiV1PathsPathIdStepsStepIdQuizAttempts(pathId, step.id, input),
    onSuccess: (graded) => {
      dispatchQuizMachine({ type: graded.passed ? "gradePass" : "gradeFail" });
      setResult(graded);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() });

      const { completion } = graded;
      if (!completion) {
        return;
      }

      const currentPathKey = `/api/v1/paths/${pathId}`;
      queryClient.setQueryData(getGetApiV1PathsPathIdQueryKey(pathId), completion.view);
      void queryClient.invalidateQueries({ queryKey: getGetApiV1PathsQueryKey() });
      void queryClient.invalidateQueries({
        queryKey: getGetApiV1PathsPathIdStepsStepIdQueryKey(pathId, step.id),
      });
      void queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return (
            typeof key === "string" && key.startsWith("/api/v1/paths/") && key !== currentPathKey
          );
        },
      });

      feedback.ticked({
        pathId,
        stepId: step.id,
        stepNumber: step.number,
        xp: completion.xpDelta,
        sticky: true,
        ...(completion.streakChanged ? { streakCurrent: completion.view.streak.current } : {}),
      });
    },
    onError: (failure) => {
      dispatchQuizMachine({ type: "gradeFail" });
      setError(toQuizError(failure, "submit"));
    },
  });

  const startLoad = React.useCallback(
    (fresh: boolean) => {
      const token = loadTokenRef.current + 1;
      loadTokenRef.current = token;
      lastLoadFreshRef.current = fresh;
      setError(null);
      setActiveLoadToken(token);
      loadMutation.mutate({ fresh, token });
    },
    [loadMutation],
  );

  const totalQuestions = quiz?.questions.length ?? 0;
  const answeredCount = answers.filter((selected) => selected.length > 0).length;
  const hasCurrentAnswer = (answers[currentIndex]?.length ?? 0) > 0;
  const isLastQuestion = totalQuestions > 0 && currentIndex === totalQuestions - 1;
  const isLoading = activeLoadToken !== null;

  const allQuestionsAnswered =
    quiz !== null &&
    answers.length === quiz.questions.length &&
    answers.every((selected) => selected.length > 0);
  const canSubmit =
    quiz !== null &&
    result === null &&
    !isLoading &&
    allQuestionsAnswered &&
    (quizMachineRef.current.phase !== "answering" ||
      !quizMachineRef.current.answeredAll ||
      canSubmitStepQuiz(quizMachineRef.current));

  return {
    quiz,
    answers,
    result,
    error,
    isOpen,
    isLoading,
    isSubmitting: submitMutation.isPending,
    currentIndex,
    direction,
    answeredCount,
    totalQuestions,
    hasCurrentAnswer,
    isLastQuestion,
    canSubmit,
    getOpenerElement: () => openerElementRef.current,
    open: () => {
      captureOpenerElement();
      setIsOpen(true);
      setError(null);
      if (isLoading) {
        return;
      }
      if (!quiz) {
        dispatchQuizMachine({
          type: step.completedAt ? "openPractice" : "openGraded",
        });
        startLoad(false);
        return;
      }
      if (result !== null) {
        dispatchQuizMachine({ type: "retakeQuiz" });
        setAnswers(quiz.questions.map(() => []));
        setResult(null);
        setCurrentIndex(0);
        setDirection(1);
      } else {
        dispatchQuizMachine({
          type: step.completedAt ? "openPractice" : "openGraded",
        });
      }
    },
    openReview: () => {
      if (!quiz || !result) {
        return;
      }
      captureOpenerElement();
      setError(null);
      setIsOpen(true);
    },
    close: () => {
      if (activeLoadToken !== null) {
        loadTokenRef.current += 1;
        setActiveLoadToken(null);
        dispatchQuizMachine({ type: "cancelLoad" });
      } else {
        dispatchQuizMachine({ type: "closeSheet" });
      }
      setIsOpen(false);
    },
    cancelLoad: () => {
      dispatchQuizMachine({ type: "cancelLoad" });
      loadTokenRef.current += 1;
      setActiveLoadToken(null);
      setError(null);
      setIsOpen(false);
    },
    retryLoad: () => {
      startLoad(lastLoadFreshRef.current);
    },
    select: (questionIndex, optionIndex) => {
      const question = quiz?.questions[questionIndex];
      if (!question || result !== null || isLoading || submitMutation.isPending) {
        return;
      }
      setAnswers((current) => {
        const next = current.map((selected, index) => {
          if (index !== questionIndex) {
            return selected;
          }
          return question.selectionMode === "single"
            ? [optionIndex]
            : toggleIndex(selected, optionIndex);
        });
        if (next.length === quiz.questions.length && next.every((s) => s.length > 0)) {
          dispatchQuizMachine({ type: "answerAll" });
        }
        return next;
      });
    },
    goNext: () => {
      if (!quiz || result !== null || isLoading || submitMutation.isPending) {
        return;
      }
      if (currentIndex >= quiz.questions.length - 1) {
        return;
      }
      setDirection(1);
      setCurrentIndex((index) => Math.min(quiz.questions.length - 1, index + 1));
    },
    goBack: () => {
      if (!quiz || result !== null || isLoading || submitMutation.isPending) {
        return;
      }
      if (currentIndex <= 0) {
        return;
      }
      setDirection(-1);
      setCurrentIndex((index) => Math.max(0, index - 1));
    },
    submit: () => {
      if (!quiz || !canSubmit || submitMutation.isPending) {
        return;
      }
      dispatchQuizMachine({ type: "answerAll" });
      dispatchQuizMachine({ type: "submitQuiz" });
      setError(null);
      submitMutation.mutate({ quizId: quiz.id, answers });
    },
    retake: () => {
      if (!quiz) {
        return;
      }
      dispatchQuizMachine({ type: "retakeQuiz" });
      setAnswers(quiz.questions.map(() => []));
      setResult(null);
      setError(null);
      setDirection(-1);
      setCurrentIndex(0);
    },
    newQuestionSet: () => {
      startLoad(true);
    },
  };
}
