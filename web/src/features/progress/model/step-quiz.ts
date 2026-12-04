import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { FetchError } from "@/shared/api/fetch";
import {
  getApiV1PathsPathIdStepsStepIdQuiz,
  getGetApiV1AiQuotasQueryKey,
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
  isLoading: boolean;
  isSubmitting: boolean;
  canSubmit: boolean;
  start: () => void;
  select: (questionIndex: number, optionIndex: number) => void;
  submit: () => void;
  retake: () => void;
  newQuestionSet: () => void;
}

/** Lazy Quiz flow for one Step: load, answer, grade on the server, and surface pass feedback. */
export function useStepQuiz(pathId: string, step: StepView): StepQuizState {
  const queryClient = useQueryClient();
  const feedback = useSessionFeedback();
  const [quiz, setQuiz] = React.useState<QuizView | null>(null);
  const [answers, setAnswers] = React.useState<number[][]>([]);
  const [result, setResult] = React.useState<QuizAttemptResult | null>(null);
  const [error, setError] = React.useState<QuizError | null>(null);
  const stepIdRef = React.useRef(step.id);

  React.useEffect(() => {
    if (stepIdRef.current !== step.id) {
      stepIdRef.current = step.id;
      setQuiz(null);
      setAnswers([]);
      setResult(null);
      setError(null);
    }
  }, [step.id]);

  const loadMutation = useMutation({
    mutationFn: (fresh: boolean) =>
      fresh
        ? postApiV1PathsPathIdStepsStepIdQuiz(pathId, step.id, { fresh: true })
        : getApiV1PathsPathIdStepsStepIdQuiz(pathId, step.id),
    onSuccess: (loaded) => {
      setQuiz(loaded);
      setAnswers(loaded.questions.map(() => []));
      setResult(null);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
    },
    onError: (failure) => {
      setError(toQuizError(failure, "load"));
    },
  });

  const submitMutation = useMutation({
    mutationFn: (input: { quizId: string; answers: number[][] }) =>
      postApiV1PathsPathIdStepsStepIdQuizAttempts(pathId, step.id, input),
    onSuccess: (graded) => {
      setResult(graded);
      setError(null);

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
      setError(toQuizError(failure, "submit"));
    },
  });

  const canSubmit =
    quiz !== null &&
    result === null &&
    answers.length === quiz.questions.length &&
    answers.every((selected) => selected.length > 0);

  return {
    quiz,
    answers,
    result,
    error,
    isLoading: loadMutation.isPending,
    isSubmitting: submitMutation.isPending,
    canSubmit,
    start: () => {
      setError(null);
      loadMutation.mutate(false);
    },
    select: (questionIndex, optionIndex) => {
      const question = quiz?.questions[questionIndex];
      if (!question || result !== null) {
        return;
      }
      setAnswers((current) =>
        current.map((selected, index) => {
          if (index !== questionIndex) {
            return selected;
          }
          return question.selectionMode === "single"
            ? [optionIndex]
            : toggleIndex(selected, optionIndex);
        }),
      );
    },
    submit: () => {
      if (!quiz || !canSubmit) {
        return;
      }
      setError(null);
      submitMutation.mutate({ quizId: quiz.id, answers });
    },
    retake: () => {
      if (!quiz) {
        return;
      }
      setAnswers(quiz.questions.map(() => []));
      setResult(null);
      setError(null);
    },
    newQuestionSet: () => {
      setError(null);
      loadMutation.mutate(true);
    },
  };
}
