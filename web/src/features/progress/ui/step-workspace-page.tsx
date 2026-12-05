import { Link, useNavigate } from "@tanstack/react-router";
import { m } from "motion/react";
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
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { MarkdownContent } from "@/shared/ui/markdown-content";
import {
  DEFAULT_SKELETON_DELAY_MS,
  SkeletonBar,
  SkeletonRegion,
  useDelayedPending,
} from "@/shared/ui/skeleton";

export type StepWorkspaceTab = "study" | "notes" | "quiz";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

const STEP_TABS: ReadonlyArray<{ id: StepWorkspaceTab; label: string }> = [
  { id: "study", label: "Study" },
  { id: "notes", label: "Notes" },
  { id: "quiz", label: "Quiz" },
];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return Boolean(
    target.closest('[contenteditable="true"], [contenteditable=""], [role="textbox"]'),
  );
}

export interface StepWorkspacePageProps {
  pathId: string;
  stepId: string;
  activeTab?: StepWorkspaceTab;
  onTabChange?: (tab: StepWorkspaceTab) => void;
}

export function StepWorkspacePage({
  pathId,
  stepId,
  activeTab = "study",
  onTabChange,
}: StepWorkspacePageProps) {
  const navigate = useNavigate();
  const briefHeadingId = React.useId();
  const completionHeadingId = React.useId();
  const tablistId = React.useId();
  const tabRefs = React.useRef<Partial<Record<StepWorkspaceTab, HTMLButtonElement | null>>>({});
  const flushNoteRef = React.useRef<(() => void) | null>(null);
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? DEFAULT_TIME_ZONE;
  const {
    data: detail,
    isError,
    isPending,
    refetch,
  } = useGetApiV1PathsPathIdStepsStepId(pathId, stepId);
  const { tick, untick, retry } = useCompletionActions(pathId);
  const { failure, notify } = useSessionFeedback();
  const isSaving = useIsStepSaving(stepId);
  const showSkeleton = useDelayedPending(isPending, DEFAULT_SKELETON_DELAY_MS);
  const previousStepId = detail?.previousStep?.id ?? null;
  const nextStepId = detail?.nextStep?.id ?? null;

  React.useEffect(() => {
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
      if (event.key !== "[" && event.key !== "]") {
        return;
      }
      if (isEditableElement(event.target) || isEditableElement(document.activeElement)) {
        return;
      }
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
        return;
      }

      const targetStepId = event.key === "[" ? previousStepId : nextStepId;
      if (!targetStepId) {
        return;
      }
      event.preventDefault();
      flushNoteRef.current?.();
      void navigate({
        to: "/paths/$pathId/steps/$stepId",
        params: { pathId, stepId: targetStepId },
      });
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [navigate, nextStepId, pathId, previousStepId]);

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
      <main className="min-w-0 flex-1">{showSkeleton ? <StepWorkspaceSkeleton /> : null}</main>
    );
  }

  const { path, chapter, step, previousStep, nextStep } = detail;
  const isCompleted = step.completedAt !== null;
  const isLocked = step.lockState === "locked";
  const isStickyQuiz = isCompleted && step.completionMethod === "quiz";
  const stepFailure = failure?.stepId === step.id ? failure : null;
  const breadcrumbStatus = isCompleted ? "Done" : isLocked ? "Locked" : null;

  return (
    <main className="min-w-0 flex-1">
      <div className="border-rule bg-paper sticky top-[52px] z-10 -mx-4 -mt-5 mb-5 flex items-center justify-between gap-3 border-b px-4 py-2 md:top-0 md:-mx-8 md:-mt-10 md:mb-6 md:px-8">
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
          <ol className="m-0 flex min-w-0 list-none items-center gap-1.5 p-0 text-sm">
            <li className="min-w-0 shrink">
              <Link
                className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] max-w-full items-center gap-1 font-medium no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[32px]"
                onClick={() => {
                  flushNoteRef.current?.();
                }}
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
                <span className="sr-only">Back to Path: </span>
                <span className="truncate">{path.title}</span>
              </Link>
            </li>
            <li aria-hidden="true" className="text-rule-strong shrink-0 select-none">
              /
            </li>
            <li aria-current="page" className="text-pencil min-w-0 truncate">
              Chapter {chapter.number} of {chapter.totalChapters}, Step {step.number} of{" "}
              {chapter.total}
            </li>
          </ol>
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          {breadcrumbStatus ? (
            <span
              className={
                isCompleted
                  ? "text-accent hidden text-xs font-medium sm:inline"
                  : "text-pencil hidden text-xs font-medium sm:inline"
              }
            >
              {breadcrumbStatus}
            </span>
          ) : null}
          <span className="text-ink font-mono text-xs font-medium tracking-normal tabular-nums">
            {step.xp} XP
          </span>
          <div className="border-rule flex items-center gap-1 border-l pl-2">
            {previousStep ? (
              <Link
                aria-label={`Previous Step: ${previousStep.title}`}
                className="text-graphite hover:bg-paper-2 hover:text-ink inline-flex min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center gap-1 rounded-md px-1.5 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[32px] md:min-w-[32px]"
                onClick={() => {
                  flushNoteRef.current?.();
                }}
                params={{ pathId, stepId: previousStep.id }}
                title={`Previous Step: ${previousStep.title} ([)`}
                to="/paths/$pathId/steps/$stepId"
              >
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
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <span
                  aria-hidden="true"
                  className="text-pencil wide:inline hidden font-mono text-xs font-medium"
                >
                  [
                </span>
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className="text-pencil inline-flex min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center px-1.5 opacity-45 md:min-h-[32px] md:min-w-[32px]"
              >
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
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </span>
            )}
            {nextStep ? (
              <Link
                aria-label={`Next Step: ${nextStep.title}`}
                className="text-graphite hover:bg-paper-2 hover:text-ink inline-flex min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center gap-1 rounded-md px-1.5 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[32px] md:min-w-[32px]"
                onClick={() => {
                  flushNoteRef.current?.();
                }}
                params={{ pathId, stepId: nextStep.id }}
                title={`Next Step: ${nextStep.title} (])`}
                to="/paths/$pathId/steps/$stepId"
              >
                <span
                  aria-hidden="true"
                  className="text-pencil wide:inline hidden font-mono text-xs font-medium"
                >
                  ]
                </span>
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
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className="text-pencil inline-flex min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center px-1.5 opacity-45 md:min-h-[32px] md:min-w-[32px]"
              >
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
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </span>
            )}
          </div>
        </div>
      </div>

      <header className="max-w-[var(--column)]">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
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

      <div
        aria-label="Step sections"
        className="border-rule wide:hidden mt-5 flex items-center gap-6 overflow-x-auto border-b"
        role="tablist"
      >
        {STEP_TABS.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[tab.id] = node;
              }}
              aria-selected={isSelected}
              className={cn(
                "relative flex min-h-[var(--hit)] shrink-0 cursor-pointer items-center border-0 bg-transparent pb-2.5 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[36px]",
                isSelected ? "text-ink" : "text-graphite hover:text-ink",
              )}
              id={`${tablistId}-tab-${tab.id}`}
              onClick={() => {
                onTabChange?.(tab.id);
              }}
              onKeyDown={(event) => {
                let nextIndex: number | null = null;
                if (event.key === "ArrowRight") {
                  nextIndex = (index + 1) % STEP_TABS.length;
                } else if (event.key === "ArrowLeft") {
                  nextIndex = (index - 1 + STEP_TABS.length) % STEP_TABS.length;
                } else if (event.key === "Home") {
                  nextIndex = 0;
                } else if (event.key === "End") {
                  nextIndex = STEP_TABS.length - 1;
                }
                if (nextIndex === null) {
                  return;
                }
                const targetTab = STEP_TABS[nextIndex];
                if (!targetTab) {
                  return;
                }
                event.preventDefault();
                tabRefs.current[targetTab.id]?.focus();
                onTabChange?.(targetTab.id);
              }}
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              type="button"
            >
              <span>{tab.label}</span>
              {isSelected ? (
                <m.span
                  aria-hidden="true"
                  className="border-accent pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2"
                  layoutId={`step-subtab-${tablistId}`}
                  transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="wide:grid-cols-[minmax(0,var(--column))_minmax(300px,360px)] wide:items-start mt-6 grid grid-cols-1 gap-8 xl:gap-12">
        <div className="min-w-0">
          <div
            className={cn(activeTab !== "study" && "max-wide:hidden")}
            data-state={activeTab === "study" ? "active" : "inactive"}
            data-tab-panel="study"
          >
            <section aria-labelledby={briefHeadingId} className="border-ink border-t pt-5">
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
              onNotify={notify}
              pathId={pathId}
              resources={step.resources}
              stepId={step.id}
            />
          </div>

          <div
            className={cn(
              "max-wide:[&>section:first-child]:mt-0 max-wide:[&>section:first-child]:border-t-0 max-wide:[&>section:first-child]:pt-0",
              activeTab !== "quiz" && "max-wide:hidden",
            )}
            data-state={activeTab === "quiz" ? "active" : "inactive"}
            data-tab-panel="quiz"
          >
            {isLocked ? null : (
              <StepQuizSection
                key={`quiz-${step.id}`}
                nextStep={nextStep}
                onBeforeNavigate={() => {
                  flushNoteRef.current?.();
                }}
                pathId={pathId}
                step={step}
              />
            )}

            <section
              aria-labelledby={completionHeadingId}
              className="border-rule mt-8 border-t pt-5"
            >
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
                  Completed by passing the Step Quiz. Quiz Completions stay saved and cannot be
                  unticked.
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
                    Knowledge Steps unlock the next Step by passing a short active-recall Quiz, or
                    you can skip the quiz if you already know this topic.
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
          </div>
        </div>

        <aside
          aria-label="Step Notes"
          className={cn(
            "wide:border-rule wide:sticky wide:top-16 wide:border-l wide:pl-6 min-w-0",
            activeTab !== "notes" && "max-wide:hidden",
          )}
          data-state={activeTab === "notes" ? "active" : "inactive"}
          data-tab-panel="notes"
        >
          <StepNoteSection
            flushRef={flushNoteRef}
            pathId={pathId}
            stepId={step.id}
            variant="rail"
          />
        </aside>
      </div>
    </main>
  );
}

function StepWorkspaceSkeleton() {
  return (
    <SkeletonRegion className="min-w-0" label="Loading Step…">
      <div className="border-rule -mx-4 -mt-5 mb-5 flex items-center justify-between gap-4 border-b px-4 py-3 md:-mx-8 md:-mt-10 md:mb-6 md:px-8">
        <SkeletonBar className="h-4 w-48" />
        <div className="flex items-center gap-3">
          <SkeletonBar className="h-4 w-12" />
          <SkeletonBar className="h-6 w-14" />
        </div>
      </div>

      <div className="max-w-[var(--column)] space-y-2.5">
        <SkeletonBar className="h-7 w-3/4" />
        <SkeletonBar className="h-4 w-44" />
      </div>

      <div className="wide:grid-cols-[minmax(0,var(--column))_minmax(300px,360px)] wide:items-start mt-6 grid grid-cols-1 gap-8 xl:gap-12">
        <div className="border-rule space-y-4 border-t pt-5">
          <SkeletonBar className="h-5 w-28" />
          <div className="space-y-2.5">
            <SkeletonBar className="h-4 w-full" />
            <SkeletonBar className="h-4 w-11/12" />
            <SkeletonBar className="h-4 w-4/5" />
          </div>
          <div className="border-rule mt-8 space-y-3 border-t pt-5">
            <SkeletonBar className="h-5 w-24" />
            <SkeletonBar className="h-11 w-full" />
            <SkeletonBar className="h-11 w-full" />
          </div>
        </div>

        <div className="border-rule wide:block hidden space-y-3 border-l pl-6">
          <SkeletonBar className="h-5 w-16" />
          <div className="flex gap-4">
            <SkeletonBar className="h-4 w-12" />
            <SkeletonBar className="h-4 w-14" />
          </div>
          <SkeletonBar className="h-56 w-full" />
        </div>
      </div>
    </SkeletonRegion>
  );
}
