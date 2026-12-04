import { Link } from "@tanstack/react-router";
import * as React from "react";
import { useAuthSession } from "@/features/auth/api/session";
import {
  useCompletionActions,
  useIsStepSaving,
} from "@/features/progress/model/progress-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { CompletionError } from "@/features/progress/ui/completion-error";
import { LoadError } from "@/features/progress/ui/load-error";
import { StepNoteSection } from "@/features/progress/ui/step-note-section";
import { StepQuizSection } from "@/features/progress/ui/step-quiz-section";
import { StepResourcesSection } from "@/features/progress/ui/step-resources-section";
import { useGetApiV1PathsPathIdStepsStepId } from "@/shared/api/generated/endpoints";
import { DEFAULT_TIME_ZONE, formatDoneDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { MarkdownContent } from "@/shared/ui/markdown-content";

export interface StepWorkspacePageProps {
  pathId: string;
  stepId: string;
}

export function StepWorkspacePage({ pathId, stepId }: StepWorkspacePageProps) {
  const briefHeadingId = React.useId();
  const completionHeadingId = React.useId();
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? DEFAULT_TIME_ZONE;
  const {
    data: detail,
    isError,
    isPending,
    refetch,
  } = useGetApiV1PathsPathIdStepsStepId(pathId, stepId);
  const { tick, untick, retry } = useCompletionActions(pathId);
  const { failure } = useSessionFeedback();
  const isSaving = useIsStepSaving(stepId);

  if (isError) {
    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <LoadError
          onReload={() => {
            void refetch();
          }}
        />
      </main>
    );
  }

  if (isPending || !detail) {
    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <div aria-busy="true" className="space-y-4 py-4">
          <span className="sr-only">Loading Step</span>
          <div className="bg-rule h-4 w-40 rounded-[2px]" />
          <div className="bg-rule h-8 w-3/4 rounded-[2px]" />
          <div className="bg-rule h-24 w-full rounded-[2px]" />
        </div>
      </main>
    );
  }

  const { chapter, step, previousStep, nextStep } = detail;
  const isCompleted = step.completedAt !== null;
  const isLocked = step.lockState === "locked";
  const isStickyQuiz = isCompleted && step.completionMethod === "quiz";
  const stepFailure = failure?.stepId === step.id ? failure : null;

  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <div className="mb-4">
        <Link
          className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] items-center gap-1.5 text-sm font-medium no-underline md:min-h-0"
          params={{ pathId }}
          to="/paths/$pathId/plan"
        >
          <svg
            aria-hidden="true"
            className="size-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.6}
            viewBox="0 0 24 24"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          <span>Back to Path</span>
        </Link>
      </div>

      <header>
        <div className="text-graphite flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
          <span>
            Chapter {chapter.number} of {chapter.totalChapters}, Step {step.number} of{" "}
            {chapter.total}
          </span>
          <span className="font-mono font-medium tracking-normal tabular-nums">{step.xp} XP</span>
        </div>

        <h1 className="text-ink mt-1 text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          {step.title}
        </h1>

        <p className="text-graphite mt-2 text-sm">
          {isCompleted && step.completedAt ? (
            <>
              <span className="text-accent font-medium">
                {step.completionMethod === "quiz"
                  ? "Completed via Quiz"
                  : step.completionMethod === "override"
                    ? "Completed (skipped quiz)"
                    : "Completed"}
              </span>{" "}
              <span className="text-pencil font-mono font-medium tracking-normal tabular-nums">
                {formatDoneDate(step.completedAt, timeZone)}
              </span>
            </>
          ) : isLocked ? (
            <span className="text-pencil">Locked Step</span>
          ) : step.completionMode === "quiz" ? (
            <span>Current unlocked Step, Quiz check</span>
          ) : (
            <span>Current unlocked Step, Hands-on deliverable</span>
          )}
        </p>

        {isLocked ? (
          <div className="border-rule mt-4 border-y py-3">
            <p className="text-graphite text-sm text-pretty">
              Locked until you complete earlier Steps in order. You can read the Study Brief and
              Resources ahead of time.
            </p>
          </div>
        ) : null}
      </header>

      <section aria-labelledby={briefHeadingId} className="border-ink mt-6 border-t pt-5">
        <h2
          className="text-ink mb-3 text-base font-semibold tracking-[-0.01em]"
          id={briefHeadingId}
        >
          Study Brief
        </h2>
        {step.studyBriefMarkdown.trim().length > 0 ? (
          <MarkdownContent content={step.studyBriefMarkdown} />
        ) : (
          <p className="text-pencil text-sm">No Study Brief for this Step yet.</p>
        )}
      </section>

      <StepResourcesSection
        key={`resources-${step.id}`}
        pathId={pathId}
        resources={step.resources}
        stepId={step.id}
      />

      <StepNoteSection pathId={pathId} stepId={step.id} />

      {isLocked ? null : <StepQuizSection key={`quiz-${step.id}`} pathId={pathId} step={step} />}

      <section aria-labelledby={completionHeadingId} className="border-rule mt-8 border-t pt-5">
        <h2
          className="text-ink text-base font-semibold tracking-[-0.01em]"
          id={completionHeadingId}
        >
          {step.completionMode === "quiz" ? "Quiz & Completion" : "Completion"}
        </h2>

        {isLocked ? (
          <p className="text-graphite mt-2 text-sm text-pretty">
            Complete earlier Steps in sequence to unlock completion for this Step.
          </p>
        ) : isStickyQuiz ? (
          <p className="text-graphite mt-2 text-sm text-pretty">
            Completed by passing the Step Quiz. Quiz Completions stay saved and cannot be unticked.
          </p>
        ) : isCompleted ? (
          <div className="mt-3 space-y-3">
            <p className="text-graphite text-sm text-pretty">
              {step.completionMethod === "override"
                ? "Marked complete by skipping the quiz. Unticking removes only this Completion without affecting later Steps."
                : "Marked complete. Unticking removes only this Completion without affecting later Steps."}
            </p>
            <Button
              aria-busy={isSaving || undefined}
              disabled={isSaving}
              onClick={() => {
                untick(step.id);
              }}
              type="button"
              variant="line"
            >
              Untick Step
            </Button>
          </div>
        ) : step.completionMode === "quiz" ? (
          <div className="mt-3 space-y-3">
            <p className="text-graphite text-sm text-pretty">
              Knowledge Steps unlock the next Step by passing a short active-recall Quiz, or you can
              skip the quiz if you already know this topic.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                aria-busy={isSaving || undefined}
                className="max-md:w-full"
                disabled={isSaving}
                onClick={() => {
                  tick(step.id, { override: true });
                }}
                type="button"
                variant="go"
              >
                Skip quiz &amp; mark complete
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <p className="text-graphite text-sm text-pretty">
              Hands-on deliverable. Mark this Step complete once you finish the work.
            </p>
            <Button
              aria-busy={isSaving || undefined}
              className="max-md:w-full"
              disabled={isSaving}
              onClick={() => {
                tick(step.id);
              }}
              type="button"
              variant="go"
            >
              Mark complete
            </Button>
          </div>
        )}

        {stepFailure ? (
          <CompletionError action={stepFailure.action} className="mt-3" onRetry={retry} />
        ) : null}
      </section>

      {previousStep || nextStep ? (
        <nav
          aria-label="Step navigation"
          className="border-rule mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-4 text-sm"
        >
          {previousStep ? (
            <Link
              className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] flex-col justify-center no-underline md:min-h-0"
              params={{ pathId, stepId: previousStep.id }}
              to="/paths/$pathId/steps/$stepId"
            >
              <span className="text-pencil text-xs">Previous Step</span>
              <span className="font-medium">{previousStep.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {nextStep ? (
            <Link
              className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] flex-col justify-center text-right no-underline md:min-h-0"
              params={{ pathId, stepId: nextStep.id }}
              to="/paths/$pathId/steps/$stepId"
            >
              <span className="text-pencil text-xs">Next Step</span>
              <span className="font-medium">{nextStep.title}</span>
            </Link>
          ) : null}
        </nav>
      ) : null}
    </main>
  );
}
