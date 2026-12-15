import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, m, useIsPresent, useReducedMotion } from "motion/react";
import * as React from "react";
import { findChapterNumber } from "@/features/badges/ui/badge-list";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import type {
  QuizError,
  QuizTransitionDirection,
  StepQuizState,
} from "@/features/progress/model/step-quiz";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import type { QuizAttemptResult } from "@/shared/api/generated/models/quizAttemptResult";
import type { QuizQuestionView } from "@/shared/api/generated/models/quizQuestionView";
import type { QuizView } from "@/shared/api/generated/models/quizView";
import type { StepChapterTransition } from "@/shared/api/generated/models/stepChapterTransition";
import type { StepNavigationLink } from "@/shared/api/generated/models/stepNavigationLink";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { isEditableTarget, isTopmostModalDialog } from "@/shared/lib/keyboard";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Spinner } from "@/shared/ui/loader";
import { SkeletonBar, SkeletonRegion } from "@/shared/ui/skeleton";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

function formatResetAt(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function quizErrorMessage(error: QuizError): { title: string; body: string } {
  switch (error.kind) {
    case "quota":
      return {
        title: "Quiz generation limit reached.",
        body: error.resetAt
          ? `You can generate more Quizzes. Try again after ${formatResetAt(error.resetAt)}.`
          : "Try again later.",
      };
    case "locked":
      return {
        title: "This Step is locked.",
        body: "Complete earlier Steps in order to take its Quiz.",
      };
    case "submit":
      return {
        title: "Your answers were not graded.",
        body: "Your selections are still here. Submit again.",
      };
    default:
      return {
        title: "Could not load the Quiz.",
        body: "Check your connection and try again.",
      };
  }
}

export function QuizErrorNotice({ error, className }: { error: QuizError; className?: string }) {
  const { title, body } = quizErrorMessage(error);
  return (
    <div
      className={cn("bg-alarm-wash text-ink rounded-md px-4 py-3 text-sm", className)}
      role="alert"
    >
      <b className="text-alarm font-semibold">{title}</b> {body}
    </div>
  );
}

function QuizLoadingSkeleton({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="flex flex-1 flex-col justify-between pt-5">
      <SkeletonRegion className="space-y-6" label="Loading Quiz">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5">
            <Spinner data-slot="loading-spinner" size="sm" tone="accent" />
            <p className="text-ink text-sm font-medium">Preparing your Quiz questions…</p>
          </div>
          <p className="text-pencil text-xs">
            Building active-recall questions from this Step’s Study Brief…
          </p>
          <div className="grid grid-cols-4 gap-[3px]">
            <SkeletonBar className="h-2 w-full rounded-[1px]" />
            <SkeletonBar className="h-2 w-full rounded-[1px]" />
            <SkeletonBar className="h-2 w-full rounded-[1px]" />
            <SkeletonBar className="h-2 w-full rounded-[1px]" />
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <SkeletonBar className="h-5 w-11/12" />
          <SkeletonBar className="h-5 w-2/3" />
          <SkeletonBar className="h-3.5 w-36" />
        </div>

        <div className="space-y-2.5">
          {["a", "b", "c", "d"].map((key) => (
            <div
              className="border-rule flex min-h-[var(--hit)] items-center gap-3 rounded-md border px-4 py-3"
              key={key}
            >
              <SkeletonBar className="size-4 shrink-0 rounded-[2px]" />
              <SkeletonBar className="h-4 w-3/4" />
            </div>
          ))}
        </div>
      </SkeletonRegion>

      <div className="border-rule mt-6 flex items-center justify-end border-t pt-4">
        <Button className="max-md:w-full" onClick={onCancel} type="button" variant="line">
          Cancel
        </Button>
      </div>
    </div>
  );
}

interface QuestionSlideProps {
  quizId: string;
  question: QuizQuestionView;
  questionIndex: number;
  selected: readonly number[];
  direction: QuizTransitionDirection;
  disabled: boolean;
  onSelect: (optionIndex: number) => void;
}

const SLIDE_VARIANTS = {
  enter: (direction: QuizTransitionDirection) => ({
    opacity: 0,
    x: direction > 0 ? 20 : -20,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: (direction: QuizTransitionDirection) => ({
    opacity: 0,
    x: direction > 0 ? -20 : 20,
  }),
};

const REDUCED_VARIANTS = {
  enter: { opacity: 0 },
  center: { opacity: 1 },
  exit: { opacity: 0 },
};

function OptionIndicator({ mode, checked }: { mode: "single" | "multi"; checked: boolean }) {
  if (mode === "single") {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
          checked ? "border-accent bg-accent" : "border-rule-strong bg-paper",
        )}
      >
        {checked ? <span className="bg-on-accent size-1.5 rounded-full" /> : null}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-[4px] border transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
        checked ? "border-accent bg-accent text-on-accent" : "border-rule-strong bg-paper",
      )}
    >
      {checked ? (
        <svg
          aria-hidden="true"
          className="size-3"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
          viewBox="0 0 24 24"
        >
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      ) : null}
    </span>
  );
}

function QuestionSlide({
  quizId,
  question,
  questionIndex,
  selected,
  direction,
  disabled,
  onSelect,
}: QuestionSlideProps) {
  const isPresent = useIsPresent();
  const shouldReduceMotion = useReducedMotion();
  const groupId = React.useId();
  const inputType = question.selectionMode === "single" ? "radio" : "checkbox";

  const motionProps = {
    custom: direction,
    variants: shouldReduceMotion ? REDUCED_VARIANTS : SLIDE_VARIANTS,
    initial: "enter" as const,
    animate: "center" as const,
    exit: "exit" as const,
    transition: shouldReduceMotion
      ? { duration: 0.12, ease: "linear" as const }
      : { duration: 0.2, ease: KORA_EASE_OUT },
  };

  if (!isPresent) {
    return (
      <m.div
        aria-hidden="true"
        className="pointer-events-none w-full select-none"
        data-slot="quiz-question-slide"
        data-state="exiting"
        {...motionProps}
      >
        <p className="text-ink text-base font-medium text-pretty">{question.prompt}</p>
        <p className="text-pencil mt-1.5 text-xs">
          {question.selectionMode === "single" ? "Choose one answer." : "Choose all that apply."}
        </p>
        <div className="mt-4 space-y-2.5">
          {question.options.map((option, optionIndex) => {
            const isChecked = selected.includes(optionIndex);
            return (
              <div
                className={cn(
                  "flex min-h-[var(--hit)] items-start gap-3 rounded-md border px-4 py-3 text-base",
                  isChecked
                    ? "border-accent bg-accent-wash text-ink"
                    : "border-rule bg-paper text-ink",
                )}
                key={`${quizId}-${questionIndex}-exit-${option}`}
              >
                <OptionIndicator checked={isChecked} mode={question.selectionMode} />
                <span className="min-w-0 flex-1 text-pretty">{option}</span>
              </div>
            );
          })}
        </div>
      </m.div>
    );
  }

  return (
    <m.div className="w-full" data-slot="quiz-question-slide" data-state="active" {...motionProps}>
      <fieldset className="min-w-0 border-0 p-0">
        <legend className="text-ink float-left w-full text-base font-medium text-pretty">
          {question.prompt}
        </legend>
        <p className="text-pencil clear-both pt-1.5 text-xs">
          {question.selectionMode === "single" ? "Choose one answer." : "Choose all that apply."}
        </p>

        <div className="mt-4 space-y-2.5">
          {question.options.map((option, optionIndex) => {
            const inputId = `${groupId}-${questionIndex}-${optionIndex}`;
            const isChecked = selected.includes(optionIndex);
            return (
              <div className="relative" key={`${quizId}-${questionIndex}-${option}`}>
                <input
                  checked={isChecked}
                  className="peer sr-only"
                  disabled={disabled}
                  id={inputId}
                  name={`${groupId}-${questionIndex}`}
                  onChange={() => {
                    onSelect(optionIndex);
                  }}
                  type={inputType}
                />
                <label
                  className={cn(
                    "peer-focus-visible:outline-accent flex min-h-[var(--hit)] cursor-pointer items-start gap-3 rounded-md border px-4 py-3 text-base transition-[background-color,border-color] duration-[var(--t-press)] ease-out peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-45 motion-reduce:transition-none",
                    isChecked
                      ? "border-accent bg-accent-wash text-ink"
                      : "border-rule bg-paper text-ink hover:border-rule-strong hover:bg-paper-2",
                  )}
                  data-selected={isChecked ? "true" : "false"}
                  htmlFor={inputId}
                >
                  <OptionIndicator checked={isChecked} mode={question.selectionMode} />
                  <span className="min-w-0 flex-1 text-pretty">{option}</span>
                  {optionIndex < 4 ? (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 hidden shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-xs leading-none font-medium tabular-nums md:inline-flex",
                        isChecked ? "border-accent text-accent" : "border-rule text-pencil",
                      )}
                    >
                      {optionIndex + 1}
                    </span>
                  ) : null}
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>
    </m.div>
  );
}

function optionNote(isCorrect: boolean, wasSelected: boolean): string | null {
  if (isCorrect) {
    return wasSelected ? "Correct answer, your pick" : "Correct answer";
  }
  return wasSelected ? "Your answer" : null;
}

function BadgeEarned({ result }: { result: QuizAttemptResult }) {
  const completion = result.completion;
  if (!completion || completion.newlyEarnedBadgeIds.length === 0) {
    return null;
  }
  const earned = completion.view.badges.filter((badge) =>
    completion.newlyEarnedBadgeIds.includes(badge.id),
  );

  return (
    <div className="mt-4 space-y-3">
      {earned.map((badge) => (
        <div className="bg-accent-wash flex items-center gap-4 rounded-md px-4 py-3" key={badge.id}>
          <BadgeRing
            earned
            glyph={badge.glyph}
            numeral={findChapterNumber(badge.rule, completion.view.chapters)}
            size={40}
          />
          <div className="min-w-0">
            <p className="text-ink text-sm font-semibold">Badge earned: {badge.name}</p>
            <p className="text-graphite text-sm text-pretty">{badge.description}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function ResultSummary({
  result,
  hasNextStep,
  transitionMessage = null,
}: {
  result: QuizAttemptResult;
  hasNextStep: boolean;
  transitionMessage?: string | null;
}) {
  return (
    <div className="border-ink border-t pt-4" role="status">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p
            className={
              result.passed
                ? "text-accent text-base font-semibold"
                : "text-ink text-base font-semibold"
            }
          >
            {result.passed ? "Passed" : "Not passed"}
          </p>
          {result.completion ? (
            <span className="text-accent font-mono text-sm font-medium tracking-normal tabular-nums">
              +{result.completion.xpDelta} XP
            </span>
          ) : null}
        </div>
        <p className="text-ink font-mono text-lg font-medium tracking-normal tabular-nums">
          {result.scorePercent}%
        </p>
      </div>
      <p className="text-graphite mt-1.5 text-sm text-pretty">
        <span className="font-mono font-medium tabular-nums">{result.correctCount}</span> of{" "}
        <span className="font-mono font-medium tabular-nums">{result.totalQuestions}</span> correct.
        80% is the pass mark.
      </p>
      {result.practice ? (
        <p className="text-graphite mt-1 text-sm text-pretty">
          Practice attempt: your Completion and XP are unchanged.
        </p>
      ) : result.passed ? (
        <p className="text-graphite mt-1 text-sm text-pretty">
          {transitionMessage ??
            (hasNextStep ? "Step complete. The next Step is unlocked." : "Step complete.")}
        </p>
      ) : (
        <p className="text-graphite mt-1 text-sm text-pretty">
          Review the explanations, then retake or try a new question set.
        </p>
      )}
      <BadgeEarned result={result} />
    </div>
  );
}

function describeQuizTransition(transition: StepChapterTransition | null | undefined): {
  summary: string;
  actionLabel: string;
  target: "plan" | "recap";
} | null {
  if (!transition) {
    return null;
  }
  const names = transition.chapters.map((ch) => ch.title).join(" & ");
  if (transition.kind === "fork") {
    return {
      summary: `Step complete. Newly unlocked: ${names}.`,
      actionLabel: "Choose next Branch",
      target: "plan",
    };
  }
  if (transition.kind === "waiting_on_prerequisites") {
    const targetNames = (transition.targetChapters ?? []).map((ch) => ch.title).join(" & ");
    return {
      summary: targetNames
        ? `Step complete. Complete ${names} to unlock ${targetNames}.`
        : `Step complete. Waiting on ${names}.`,
      actionLabel: "Choose next Branch",
      target: "plan",
    };
  }
  if (transition.kind === "other_branches_open") {
    return {
      summary: `Step complete. Other Branches open: ${names}.`,
      actionLabel: "Choose next Branch",
      target: "plan",
    };
  }
  return {
    summary: "Path complete. Every Chapter and Step is finished.",
    actionLabel: "View Path recap",
    target: "recap",
  };
}

function GradedReview({ quiz, result }: { quiz: QuizView; result: QuizAttemptResult }) {
  return (
    <ol className="mt-6 list-none space-y-6 p-0">
      {quiz.questions.map((question, questionIndex) => {
        const graded = result.results[questionIndex];
        if (!graded) {
          return null;
        }
        return (
          <li className="border-rule border-t pt-4" key={`${quiz.id}-${question.prompt}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-ink min-w-0 flex-1 text-sm font-medium text-pretty">
                <span className="text-pencil mr-2 font-mono tabular-nums">
                  {questionIndex + 1}.
                </span>
                {question.prompt}
              </p>
              <span
                className={
                  graded.isCorrect
                    ? "text-accent shrink-0 text-xs font-medium"
                    : "text-alarm shrink-0 text-xs font-medium"
                }
              >
                {graded.isCorrect ? "Correct" : "Missed"}
              </span>
            </div>
            <ul className="mt-2 list-none p-0">
              {question.options.map((option, optionIndex) => {
                const isCorrect = graded.correctIndices.includes(optionIndex);
                const wasSelected = graded.selectedIndices.includes(optionIndex);
                const note = optionNote(isCorrect, wasSelected);
                return (
                  <li
                    className="border-rule flex items-baseline justify-between gap-3 border-t py-2 text-sm first:border-t-0"
                    key={option}
                  >
                    <span className={isCorrect ? "text-ink" : "text-graphite"}>{option}</span>
                    {note ? (
                      <span
                        className={
                          isCorrect
                            ? "text-accent shrink-0 text-xs font-medium"
                            : "text-alarm shrink-0 text-xs font-medium"
                        }
                      >
                        {note}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="text-graphite mt-2 text-sm text-pretty">{graded.explanation}</p>
          </li>
        );
      })}
    </ol>
  );
}

export interface StepQuizSheetProps {
  pathId?: string;
  step: StepView;
  isPractice: boolean;
  nextStep: StepNavigationLink | null;
  chapterTransition?: StepChapterTransition | null;
  state: StepQuizState;
  getFallbackFocusTarget?: () => HTMLElement | null;
  onContinueToNextStep: () => void;
  onBeforeNavigate?: () => void;
}

function isLiveFocusableElement(el: HTMLElement | null): el is HTMLElement {
  if (!el?.isConnected) {
    return false;
  }
  if (el === document.body || el === document.documentElement) {
    return false;
  }
  if ("disabled" in el && (el as HTMLButtonElement).disabled) {
    return false;
  }
  if (el.closest('[hidden], [aria-hidden="true"]')) {
    return false;
  }
  return true;
}

function isQuizChoiceInput(target: EventTarget | null, container: Element | null): boolean {
  if (!(target instanceof HTMLInputElement)) {
    return false;
  }
  if (target.type !== "radio" && target.type !== "checkbox") {
    return false;
  }
  return container?.contains(target) ?? false;
}

export function StepQuizSheet({
  pathId,
  step,
  isPractice,
  nextStep,
  chapterTransition = null,
  state,
  getFallbackFocusTarget,
  onContinueToNextStep,
  onBeforeNavigate,
}: StepQuizSheetProps) {
  const shouldReduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const contentRef = React.useRef<HTMLDivElement>(null);
  const navigatingAwayRef = React.useRef(false);
  const {
    quiz,
    answers,
    result,
    error,
    isOpen,
    isLoading,
    isSubmitting,
    currentIndex,
    direction,
    totalQuestions,
    hasCurrentAnswer,
    isLastQuestion,
    canSubmit,
  } = state;

  const activeQuestion = quiz && !result ? (quiz.questions[currentIndex] ?? null) : null;
  const showPracticeTitle = result ? result.practice : isPractice;
  const transitionInfo = React.useMemo(
    () => (!nextStep && !showPracticeTitle ? describeQuizTransition(chapterTransition) : null),
    [chapterTransition, nextStep, showPracticeTitle],
  );

  React.useEffect(() => {
    if (!isOpen || !activeQuestion || isLoading || isSubmitting) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }

      if (!isTopmostModalDialog(contentRef.current)) {
        return;
      }

      const targetIsEditable =
        isEditableTarget(event.target) && !isQuizChoiceInput(event.target, contentRef.current);
      const activeIsEditable =
        isEditableTarget(document.activeElement) &&
        !isQuizChoiceInput(document.activeElement, contentRef.current);
      if (targetIsEditable || activeIsEditable) {
        return;
      }

      if (/^[1-4]$/.test(event.key)) {
        const optionIndex = Number(event.key) - 1;
        if (optionIndex < activeQuestion.options.length) {
          event.preventDefault();
          state.select(currentIndex, optionIndex);
        }
        return;
      }

      if (event.key === "ArrowLeft") {
        if (currentIndex > 0) {
          event.preventDefault();
          state.goBack();
        }
        return;
      }

      if (event.key === "Enter") {
        const target = event.target instanceof HTMLElement ? event.target : null;
        if (target?.closest("button, a")) {
          return;
        }
        if (isLastQuestion) {
          if (canSubmit) {
            event.preventDefault();
            state.submit();
          }
        } else if (hasCurrentAnswer) {
          event.preventDefault();
          state.goNext();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    activeQuestion,
    canSubmit,
    currentIndex,
    hasCurrentAnswer,
    isLastQuestion,
    isLoading,
    isOpen,
    isSubmitting,
    state,
  ]);

  React.useEffect(() => {
    if (isOpen) {
      navigatingAwayRef.current = false;
    }
  }, [isOpen]);

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          state.close();
        }
      }}
      open={isOpen}
    >
      <DialogContent
        closeLabel="Close Quiz"
        onCloseAutoFocus={(event) => {
          if (navigatingAwayRef.current) {
            navigatingAwayRef.current = false;
            return;
          }
          const opener = state.getOpenerElement();
          if (isLiveFocusableElement(opener)) {
            event.preventDefault();
            opener.focus();
            return;
          }
          const fallback = getFallbackFocusTarget?.() ?? null;
          if (isLiveFocusableElement(fallback)) {
            event.preventDefault();
            fallback.focus();
          }
        }}
        ref={contentRef}
        variant="sheet"
      >
        <DialogHeader>
          <DialogTitle>{showPracticeTitle ? "Practice Quiz" : "Step Quiz"}</DialogTitle>
          <DialogDescription>{step.title}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <QuizLoadingSkeleton onCancel={state.cancelLoad} />
        ) : !quiz ? (
          <div className="flex flex-1 flex-col justify-between pt-5">
            <div>{error ? <QuizErrorNotice error={error} /> : null}</div>
            <div className="border-rule mt-6 flex flex-wrap items-center justify-end gap-3 border-t pt-4">
              <Button className="max-md:w-full" onClick={state.close} type="button" variant="line">
                Close
              </Button>
              <Button
                className="max-md:w-full"
                onClick={state.retryLoad}
                type="button"
                variant="go"
              >
                Try again
              </Button>
            </div>
          </div>
        ) : result ? (
          <m.div
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-1 flex-col pt-5"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            transition={
              shouldReduceMotion
                ? { duration: 0.12, ease: "linear" }
                : { duration: 0.2, ease: KORA_EASE_OUT }
            }
          >
            <div className="flex-1">
              <ResultSummary
                hasNextStep={nextStep !== null}
                result={result}
                transitionMessage={transitionInfo?.summary ?? null}
              />
              <GradedReview quiz={quiz} result={result} />
              {error ? <QuizErrorNotice className="mt-4" error={error} /> : null}
            </div>

            <div className="border-rule mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              {result.passed ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 max-md:w-full">
                    <Button
                      className="max-md:flex-1"
                      onClick={state.retake}
                      type="button"
                      variant="line"
                    >
                      Retake
                    </Button>
                    <Button
                      className="max-md:flex-1"
                      onClick={state.newQuestionSet}
                      type="button"
                      variant="line"
                    >
                      New question set
                    </Button>
                  </div>
                  {nextStep ? (
                    <Button
                      className="max-md:w-full"
                      onClick={() => {
                        navigatingAwayRef.current = true;
                        onContinueToNextStep();
                      }}
                      type="button"
                      variant="go"
                    >
                      Continue to Next Step
                    </Button>
                  ) : transitionInfo && pathId ? (
                    <Button
                      className="max-md:w-full"
                      onClick={() => {
                        navigatingAwayRef.current = true;
                        onBeforeNavigate?.();
                        state.close();
                        void navigate({
                          params: { pathId },
                          to:
                            transitionInfo.target === "recap"
                              ? "/paths/$pathId"
                              : "/paths/$pathId/plan",
                        });
                      }}
                      type="button"
                      variant="go"
                    >
                      {transitionInfo.actionLabel}
                    </Button>
                  ) : (
                    <Button
                      className="max-md:w-full"
                      onClick={state.close}
                      type="button"
                      variant="go"
                    >
                      Done
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button
                    className="max-md:w-full"
                    onClick={state.newQuestionSet}
                    type="button"
                    variant="line"
                  >
                    New question set
                  </Button>
                  <Button
                    className="max-md:w-full"
                    onClick={state.retake}
                    type="button"
                    variant="go"
                  >
                    Retake
                  </Button>
                </>
              )}
            </div>
          </m.div>
        ) : activeQuestion ? (
          <div className="flex flex-1 flex-col pt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-ink text-sm font-medium tabular-nums">
                Question {currentIndex + 1} of {totalQuestions}
              </p>
              <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                Question set {quiz.version}
              </span>
            </div>

            <SegmentedProgress
              className="mt-2"
              done={currentIndex + 1}
              label={`Question ${currentIndex + 1} of ${totalQuestions}`}
              total={totalQuestions}
            />

            <div className="relative mt-6 flex-1 overflow-x-clip">
              <AnimatePresence custom={direction} initial={false} mode="popLayout">
                <QuestionSlide
                  direction={direction}
                  disabled={isSubmitting}
                  key={`${quiz.id}-${currentIndex}`}
                  onSelect={(optionIndex) => {
                    state.select(currentIndex, optionIndex);
                  }}
                  question={activeQuestion}
                  questionIndex={currentIndex}
                  quizId={quiz.id}
                  selected={answers[currentIndex] ?? []}
                />
              </AnimatePresence>
            </div>

            {error ? <QuizErrorNotice className="mt-4" error={error} /> : null}

            <div className="border-rule mt-6 border-t pt-4">
              <div
                aria-hidden="true"
                className="text-pencil mb-3 hidden items-center gap-4 text-xs md:flex"
              >
                <span>
                  <kbd className="font-mono font-medium">1–4</kbd> Select
                </span>
                <span>
                  <kbd className="font-mono font-medium">Enter</kbd>{" "}
                  {isLastQuestion ? "Submit" : "Next"}
                </span>
                {currentIndex > 0 ? (
                  <span>
                    <kbd className="font-mono font-medium">←</kbd> Back
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  className="max-md:flex-1"
                  disabled={currentIndex === 0 || isSubmitting}
                  onClick={state.goBack}
                  type="button"
                  variant="line"
                >
                  Back
                </Button>

                {isLastQuestion ? (
                  <Button
                    busy={isSubmitting}
                    className="max-md:flex-1"
                    disabled={!canSubmit || isSubmitting}
                    onClick={state.submit}
                    type="button"
                    variant="go"
                  >
                    {isSubmitting ? (
                      <Spinner data-slot="submitting-spinner" size="sm" tone="current" />
                    ) : null}
                    Submit answers
                  </Button>
                ) : (
                  <Button
                    className="max-md:flex-1"
                    disabled={!hasCurrentAnswer || isSubmitting}
                    onClick={state.goNext}
                    type="button"
                    variant="go"
                  >
                    Next
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
