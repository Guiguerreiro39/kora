import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { useStepQuiz } from "@/features/progress/model/step-quiz";
import { QuizErrorNotice, StepQuizSheet } from "@/features/progress/ui/step-quiz-sheet";
import type { StepNavigationLink } from "@/shared/api/generated/models/stepNavigationLink";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { Button } from "@/shared/ui/button";

export interface StepQuizSectionProps {
  pathId: string;
  step: StepView;
  nextStep?: StepNavigationLink | null;
  onBeforeNavigate?: () => void;
}

export function StepQuizSection({
  pathId,
  step,
  nextStep = null,
  onBeforeNavigate,
}: StepQuizSectionProps) {
  const headingId = React.useId();
  const navigate = useNavigate();
  const state = useStepQuiz(pathId, step);
  const { quiz, result, error, isOpen, answeredCount, totalQuestions } = state;

  const isPractice = step.completedAt !== null || step.completionMode === "manual";
  const hasMidAttempt = quiz !== null && result === null && answeredCount > 0;
  const triggerLabel = hasMidAttempt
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

  return (
    <section aria-labelledby={headingId} className="border-rule mt-8 border-t pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
          {isPractice ? "Practice Quiz" : "Quiz"}
        </h2>
        {quiz ? (
          <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
            Question set {quiz.version}
          </span>
        ) : null}
      </div>

      <p className="text-graphite mt-2 text-sm text-pretty">
        {step.completedAt !== null
          ? "Optional. Practice results never change your Completion or XP."
          : step.completionMode === "manual"
            ? "Optional. Test yourself on this deliverable; it never replaces ticking the Step off."
            : "Score 80% or higher to complete this Step and unlock the next one."}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button className="max-md:w-full" onClick={state.open} type="button" variant="go">
          {triggerLabel}
        </Button>
        {quiz && result && !isOpen ? (
          <Button className="max-md:w-full" onClick={state.openReview} type="button" variant="line">
            Review last results
          </Button>
        ) : null}
      </div>

      {error && !isOpen ? <QuizErrorNotice className="mt-3" error={error} /> : null}

      <StepQuizSheet
        isPractice={isPractice}
        nextStep={nextStep}
        onContinueToNextStep={handleContinueToNextStep}
        state={state}
        step={step}
      />
    </section>
  );
}
