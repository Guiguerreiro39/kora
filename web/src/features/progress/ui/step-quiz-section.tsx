import * as React from "react";
import { findChapterNumber } from "@/features/badges/ui/badge-list";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import {
  type QuizError,
  type StepQuizState,
  useStepQuiz,
} from "@/features/progress/model/step-quiz";
import type { QuizAttemptResult } from "@/shared/api/generated/models/quizAttemptResult";
import type { QuizView } from "@/shared/api/generated/models/quizView";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { Button } from "@/shared/ui/button";

export interface StepQuizSectionProps {
  pathId: string;
  step: StepView;
}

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
      return { title: "Could not load the Quiz.", body: "Check your connection and try again." };
  }
}

function QuizErrorNotice({ error }: { error: QuizError }) {
  const { title, body } = quizErrorMessage(error);
  return (
    <div className="bg-alarm-wash text-ink mt-3 rounded-md px-4 py-3 text-sm" role="alert">
      <b className="text-alarm font-semibold">{title}</b> {body}
    </div>
  );
}

interface QuestionFieldsProps {
  quiz: QuizView;
  answers: readonly (readonly number[])[];
  disabled: boolean;
  onSelect: (questionIndex: number, optionIndex: number) => void;
}

function QuestionFields({ quiz, answers, disabled, onSelect }: QuestionFieldsProps) {
  const groupId = React.useId();

  return (
    <div className="mt-4 space-y-6">
      {quiz.questions.map((question, questionIndex) => {
        const inputType = question.selectionMode === "single" ? "radio" : "checkbox";
        const selected = answers[questionIndex] ?? [];
        return (
          <fieldset
            className="border-rule min-w-0 border-0 border-t p-0 pt-4"
            key={`${quiz.id}-${question.prompt}`}
          >
            <legend className="text-ink float-left mb-2 w-full text-sm font-medium text-pretty">
              <span className="text-pencil mr-2 font-mono tabular-nums">{questionIndex + 1}.</span>
              {question.prompt}
            </legend>
            <p className="text-pencil clear-both mb-1 text-xs">
              {question.selectionMode === "single"
                ? "Choose one answer."
                : "Choose all that apply."}
            </p>
            <ul className="m-0 list-none p-0">
              {question.options.map((option, optionIndex) => {
                const inputId = `${groupId}-${questionIndex}-${optionIndex}`;
                return (
                  <li className="border-rule border-t first:border-t-0" key={option}>
                    <label
                      className="flex min-h-[var(--hit)] cursor-pointer items-start gap-3 py-2 text-sm md:min-h-0"
                      htmlFor={inputId}
                    >
                      <input
                        checked={selected.includes(optionIndex)}
                        className="accent-accent mt-0.5 size-4 shrink-0"
                        disabled={disabled}
                        id={inputId}
                        name={`${groupId}-${questionIndex}`}
                        onChange={() => {
                          onSelect(questionIndex, optionIndex);
                        }}
                        type={inputType}
                      />
                      <span className="text-ink min-w-0 text-pretty">{option}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
    </div>
  );
}

function optionNote(isCorrect: boolean, wasSelected: boolean): string | null {
  if (isCorrect) {
    return wasSelected ? "Correct answer, your pick" : "Correct answer";
  }
  return wasSelected ? "Your answer" : null;
}

function GradedReview({ quiz, result }: { quiz: QuizView; result: QuizAttemptResult }) {
  return (
    <ol className="mt-4 list-none space-y-6 p-0">
      {quiz.questions.map((question, questionIndex) => {
        const graded = result.results[questionIndex];
        if (!graded) {
          return null;
        }
        return (
          <li className="border-rule border-t pt-4" key={`${quiz.id}-${question.prompt}`}>
            <p className="text-ink text-sm font-medium text-pretty">
              <span className="text-pencil mr-2 font-mono tabular-nums">{questionIndex + 1}.</span>
              {question.prompt}
            </p>
            <p
              className={
                graded.isCorrect
                  ? "text-accent mt-1 text-xs font-medium"
                  : "text-alarm mt-1 text-xs font-medium"
              }
            >
              {graded.isCorrect ? "Correct" : "Missed"}
            </p>
            <ul className="mt-2 list-none p-0">
              {question.options.map((option, optionIndex) => {
                const note = optionNote(
                  graded.correctIndices.includes(optionIndex),
                  graded.selectedIndices.includes(optionIndex),
                );
                return (
                  <li
                    className="border-rule flex items-baseline justify-between gap-3 border-t py-2 text-sm first:border-t-0"
                    key={option}
                  >
                    <span
                      className={
                        graded.correctIndices.includes(optionIndex) ? "text-ink" : "text-graphite"
                      }
                    >
                      {option}
                    </span>
                    {note ? (
                      <span
                        className={
                          graded.correctIndices.includes(optionIndex)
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

function ResultSummary({ result }: { result: QuizAttemptResult }) {
  return (
    <div aria-live="polite" className="border-ink mt-4 border-t pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className={result.passed ? "text-accent font-semibold" : "text-ink font-semibold"}>
          {result.passed ? "Passed" : "Not passed"}
        </p>
        <p className="text-ink font-mono text-lg font-medium tracking-normal tabular-nums">
          {result.scorePercent}%
        </p>
      </div>
      <p className="text-graphite mt-1 text-sm text-pretty">
        {result.correctCount} of {result.totalQuestions} correct. 80% is the pass mark.
      </p>
      {result.practice ? (
        <p className="text-graphite mt-1 text-sm text-pretty">
          Practice attempt: your Completion and XP are unchanged.
        </p>
      ) : result.passed ? (
        <p className="text-graphite mt-1 text-sm text-pretty">
          Step complete. The next Step is unlocked.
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

function QuizActions({ state, startLabel }: { state: StepQuizState; startLabel: string }) {
  const { quiz, result, isLoading, isSubmitting, canSubmit } = state;

  if (!quiz) {
    return (
      <Button
        busy={isLoading}
        className="max-md:w-full"
        onClick={state.start}
        type="button"
        variant="go"
      >
        {startLabel}
      </Button>
    );
  }

  if (!result) {
    return (
      <Button
        busy={isSubmitting}
        className="max-md:w-full"
        disabled={!canSubmit || isSubmitting}
        onClick={state.submit}
        type="button"
        variant="go"
      >
        Submit answers
      </Button>
    );
  }

  return (
    <>
      <Button
        className="max-md:w-full"
        disabled={isLoading}
        onClick={state.retake}
        type="button"
        variant="line"
      >
        Retake
      </Button>
      <Button
        busy={isLoading}
        className="max-md:w-full"
        onClick={state.newQuestionSet}
        type="button"
        variant="line"
      >
        New question set
      </Button>
    </>
  );
}

export function StepQuizSection({ pathId, step }: StepQuizSectionProps) {
  const headingId = React.useId();
  const state = useStepQuiz(pathId, step);
  const { quiz, answers, result, error, isSubmitting } = state;

  const isPractice = step.completedAt !== null || step.completionMode === "manual";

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

      {quiz && !result ? (
        <QuestionFields
          answers={answers}
          disabled={isSubmitting}
          onSelect={state.select}
          quiz={quiz}
        />
      ) : null}

      {quiz && result ? (
        <>
          <ResultSummary result={result} />
          <GradedReview quiz={quiz} result={result} />
        </>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <QuizActions startLabel={isPractice ? "Practice Quiz" : "Take Quiz"} state={state} />
      </div>

      {error ? <QuizErrorNotice error={error} /> : null}
    </section>
  );
}
