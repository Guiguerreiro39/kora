import { Link, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import type { CompletionFailure } from "@/features/progress/model/session-feedback";
import { useStepQuiz } from "@/features/progress/model/step-quiz";
import { CompletionError } from "@/features/progress/ui/completion-error";
import { QuizErrorNotice, StepQuizSheet } from "@/features/progress/ui/step-quiz-sheet";
import type { ChapterLockState } from "@/shared/api/generated/models/chapterLockState";
import type { StepChapterTransition } from "@/shared/api/generated/models/stepChapterTransition";
import type { StepNavigationLink } from "@/shared/api/generated/models/stepNavigationLink";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { DEFAULT_TIME_ZONE, formatDoneDate } from "@/shared/lib/format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";

export interface StepQuizSectionProps {
  pathId: string;
  step: StepView;
  chapterTitle?: string;
  chapterLockState?: ChapterLockState;
  missingPrerequisiteTitles?: readonly string[];
  nextStep?: StepNavigationLink | null;
  chapterTransition?: StepChapterTransition | null;
  timeZone?: string;
  isSavingCompletion?: boolean;
  completionFailure?: CompletionFailure | null;
  onComplete?: (options?: { override?: boolean }) => void;
  onUntick?: () => void;
  onRetryCompletion?: () => void;
  onBeforeNavigate?: () => void;
  getFallbackFocusTarget?: () => HTMLElement | null;
  quizState?: ReturnType<typeof useStepQuiz>;
}

function describeChapterTransitionAction(
  transition: StepChapterTransition | null | undefined,
): { summary: string; label: string; target: "plan" | "recap" } | null {
  if (!transition) {
    return null;
  }
  const names = transition.chapters.map((ch) => ch.title).join(" & ");
  if (transition.kind === "fork") {
    return {
      summary: `Newly unlocked Branches: ${names}.`,
      label: "Choose next Branch",
      target: "plan",
    };
  }
  if (transition.kind === "waiting_on_prerequisites") {
    const targetNames = (transition.targetChapters ?? []).map((ch) => ch.title).join(" & ");
    return {
      summary: targetNames
        ? `Complete ${names} to unlock ${targetNames}.`
        : `Complete ${names} next.`,
      label: "Choose next Branch",
      target: "plan",
    };
  }
  if (transition.kind === "other_branches_open") {
    return {
      summary: `Other Branches open: ${names}.`,
      label: "Choose next Branch",
      target: "plan",
    };
  }
  return {
    summary: "Every Chapter and Step in this Path is complete.",
    label: "View Path recap",
    target: "recap",
  };
}

export function StepQuizSection(props: StepQuizSectionProps) {
  if (props.quizState) {
    return <StepQuizSectionBody {...props} state={props.quizState} />;
  }
  return <StepQuizSectionWithHook {...props} />;
}

function StepQuizSectionWithHook(props: StepQuizSectionProps) {
  const state = useStepQuiz(props.pathId, props.step);
  return <StepQuizSectionBody {...props} state={state} />;
}

interface StepQuizSectionBodyProps extends StepQuizSectionProps {
  state: ReturnType<typeof useStepQuiz>;
}

function StepQuizSectionBody({
  pathId,
  step,
  chapterTitle,
  chapterLockState = "unlocked",
  missingPrerequisiteTitles = [],
  nextStep = null,
  chapterTransition = null,
  timeZone = DEFAULT_TIME_ZONE,
  isSavingCompletion = false,
  completionFailure = null,
  onComplete,
  onUntick,
  onRetryCompletion,
  onBeforeNavigate,
  getFallbackFocusTarget,
  state,
}: StepQuizSectionBodyProps) {
  const headingId = React.useId();
  const navigate = useNavigate();
  const quizTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const [skipDialogOpen, setSkipDialogOpen] = React.useState(false);
  const { quiz, result, error, isOpen, answeredCount, totalQuestions } = state;

  const isLocked = step.lockState === "locked";
  const isCompleted = step.completedAt !== null;
  const isStickyQuiz = isCompleted && step.completionMethod === "quiz";
  const isManualMode = step.completionMode === "manual";
  const isPractice = isCompleted || isManualMode;
  const hasMidAttempt = quiz !== null && result === null && answeredCount > 0;
  const quizTriggerLabel = hasMidAttempt
    ? `Resume Quiz (${answeredCount}/${totalQuestions})`
    : isPractice
      ? "Practice Quiz"
      : "Take Quiz";

  const handleContinueToNextStep = React.useCallback(() => {
    if (!nextStep) {
      state.close();
      return;
    }
    onBeforeNavigate?.();
    state.close();
    void navigate({
      to: "/paths/$pathId/steps/$stepId",
      params: { pathId, stepId: nextStep.id },
    });
  }, [navigate, nextStep, onBeforeNavigate, pathId, state]);

  const completedStatusLabel =
    step.completionMethod === "quiz"
      ? "Quiz passed"
      : step.completionMethod === "override"
        ? "Quiz skipped"
        : "Step marked complete";

  const transitionAction =
    isCompleted && !nextStep ? describeChapterTransitionAction(chapterTransition) : null;

  return (
    <section aria-labelledby={headingId} className="border-rule mt-8 border-t pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
          {isManualMode ? "Completion" : "Quiz"}
        </h2>
        {!isLocked && quiz ? (
          <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
            Question set {quiz.version}
          </span>
        ) : null}
      </div>

      {isLocked ? (
        <p className="text-graphite mt-2 text-sm text-pretty">
          {chapterLockState === "locked" && missingPrerequisiteTitles.length > 0
            ? `Complete ${missingPrerequisiteTitles.join(" & ")} to unlock ${chapterTitle ?? "this Chapter"}.`
            : "Complete earlier Steps in this Chapter to unlock."}
        </p>
      ) : isCompleted ? (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
            <span className="text-accent inline-flex items-center gap-1.5 font-medium">
              <svg
                aria-hidden="true"
                className="size-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.6}
                viewBox="0 0 24 24"
              >
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
              {completedStatusLabel}
            </span>
            {step.completedAt ? (
              <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                {formatDoneDate(step.completedAt, timeZone)}
              </span>
            ) : null}
          </div>

          <p className="text-graphite text-sm text-pretty">
            {isStickyQuiz
              ? "Quiz Completions stay saved and cannot be unticked. Take a Practice Quiz anytime; practice attempts never change your Completion or XP."
              : step.completionMethod === "override"
                ? "Marked complete without taking the Quiz. You can still take a Practice Quiz or undo this completion without affecting later Steps."
                : "Marked complete. You can undo this completion without affecting later Steps, or take an optional Practice Quiz."}
          </p>

          {transitionAction ? (
            <div className="border-rule bg-accent-wash flex flex-wrap items-center justify-between gap-3 rounded-md border px-3.5 py-2.5">
              <p className="text-ink min-w-0 flex-1 text-sm text-pretty">
                {transitionAction.summary}
              </p>
              <Button asChild className="max-md:w-full shrink-0" variant="go">
                <Link
                  onClick={() => {
                    onBeforeNavigate?.();
                  }}
                  params={{ pathId }}
                  to={
                    transitionAction.target === "recap" ? "/paths/$pathId" : "/paths/$pathId/plan"
                  }
                >
                  {transitionAction.label}
                </Link>
              </Button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              className="max-md:w-full"
              onClick={state.open}
              ref={quizTriggerRef}
              type="button"
              variant={transitionAction ? "line" : "go"}
            >
              {quizTriggerLabel}
            </Button>
            {!isStickyQuiz && onUntick ? (
              <Button
                aria-busy={isSavingCompletion || undefined}
                className="max-md:w-full"
                disabled={isSavingCompletion}
                onClick={onUntick}
                type="button"
                variant="line"
              >
                Undo completion
              </Button>
            ) : null}
            {quiz && result && !isOpen ? (
              <Button
                className="max-md:w-full"
                onClick={state.openReview}
                type="button"
                variant="text"
              >
                Review last results
              </Button>
            ) : null}
          </div>
        </div>
      ) : isManualMode ? (
        <div className="mt-2 space-y-4">
          <p className="text-graphite text-sm text-pretty">
            Hands-on deliverable. Mark this Step complete once you finish the work, or test yourself
            with an optional Practice Quiz.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {onComplete ? (
              <Button
                aria-busy={isSavingCompletion || undefined}
                className="max-md:w-full"
                disabled={isSavingCompletion}
                onClick={() => {
                  onComplete();
                }}
                type="button"
                variant="go"
              >
                Mark complete
              </Button>
            ) : null}
            <Button
              className="max-md:w-full"
              onClick={state.open}
              ref={quizTriggerRef}
              type="button"
              variant="line"
            >
              {quizTriggerLabel}
            </Button>
            {quiz && result && !isOpen ? (
              <Button
                className="max-md:w-full"
                onClick={state.openReview}
                type="button"
                variant="text"
              >
                Review last results
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="mt-2 space-y-4">
          <p className="text-graphite text-sm text-pretty">
            Score 80% or higher to complete this Step and unlock the next one, or skip if you
            already know this topic.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              className="max-md:w-full"
              onClick={state.open}
              ref={quizTriggerRef}
              type="button"
              variant="go"
            >
              {quizTriggerLabel}
            </Button>
            {onComplete ? (
              <Button
                aria-busy={isSavingCompletion || undefined}
                className="max-md:w-full"
                disabled={isSavingCompletion}
                onClick={() => {
                  setSkipDialogOpen(true);
                }}
                type="button"
                variant="line"
              >
                Skip
              </Button>
            ) : null}
            {quiz && result && !isOpen ? (
              <Button
                className="max-md:w-full"
                onClick={state.openReview}
                type="button"
                variant="text"
              >
                Review last results
              </Button>
            ) : null}
          </div>
        </div>
      )}

      {error && !isOpen ? <QuizErrorNotice className="mt-3" error={error} /> : null}

      {completionFailure && onRetryCompletion ? (
        <CompletionError
          action={completionFailure.action}
          className="mt-3"
          onRetry={onRetryCompletion}
        />
      ) : null}

      {!isLocked ? (
        <StepQuizSheet
          chapterTransition={chapterTransition}
          getFallbackFocusTarget={() => getFallbackFocusTarget?.() ?? quizTriggerRef.current}
          isPractice={isPractice}
          nextStep={nextStep}
          onBeforeNavigate={onBeforeNavigate}
          onContinueToNextStep={handleContinueToNextStep}
          pathId={pathId}
          state={state}
          step={step}
        />
      ) : null}

      <AlertDialog onOpenChange={setSkipDialogOpen} open={skipDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Skip this Quiz?</AlertDialogTitle>
            <AlertDialogDescription>
              {`This marks “${step.title}” complete without taking the Quiz and unlocks the next Step. You can undo this completion or take a Practice Quiz anytime.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setSkipDialogOpen(false);
                onComplete?.({ override: true });
              }}
            >
              Skip &amp; complete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
