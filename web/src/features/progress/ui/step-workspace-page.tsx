import { Link, useNavigate } from "@tanstack/react-router";
import { m } from "motion/react";
import * as React from "react";
import { useAuthSession } from "@/features/auth/api/session";
import {
  useCompletionActions,
  useIsStepSaving,
} from "@/features/progress/model/progress-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { useStepQuiz } from "@/features/progress/model/step-quiz";
import { LoadError } from "@/features/progress/ui/load-error";
import { StepNoteSection } from "@/features/progress/ui/step-note-section";
import { StepQuizSection } from "@/features/progress/ui/step-quiz-section";
import { StepResourcesSection } from "@/features/progress/ui/step-resources-section";
import { StepStudyGuideSection } from "@/features/progress/ui/step-study-guide-section";
import {
  StepTutorPanel,
  type TutorPendingPrompt,
  type TutorResetControlState,
} from "@/features/progress/ui/step-tutor-panel";
import { useGetApiV1PathsPathIdStepsStepId } from "@/shared/api/generated/endpoints";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import { DEFAULT_TIME_ZONE, formatDoneDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { KORA_EASE_OUT } from "@/shared/ui/drafting-frame";
import { Spinner } from "@/shared/ui/loader";
import { MarkdownContent } from "@/shared/ui/markdown-content";
import {
  DEFAULT_SKELETON_DELAY_MS,
  SkeletonBar,
  SkeletonRegion,
  useDelayedPending,
} from "@/shared/ui/skeleton";

export type StepWorkspaceTab = "study" | "tutor" | "notes" | "quiz";
export type CompanionRailTab = "tutor" | "notes";

const COMPANION_RAIL_TABS: readonly CompanionRailTab[] = ["tutor", "notes"];

function getMobileTabs(
  completionMode: StepDetailView["step"]["completionMode"],
): ReadonlyArray<{ id: StepWorkspaceTab; label: string }> {
  return [
    { id: "study", label: "Study" },
    { id: "tutor", label: "Tutor" },
    { id: "notes", label: "Notes" },
    { id: "quiz", label: completionMode === "manual" ? "Complete" : "Quiz" },
  ];
}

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

  if (isPending || !detail || detail.step.id !== stepId) {
    return (
      <main className="min-w-0 flex-1">{showSkeleton ? <StepWorkspaceSkeleton /> : null}</main>
    );
  }

  return (
    <StepWorkspaceContent
      activeTab={activeTab}
      detail={detail}
      flushNoteRef={flushNoteRef}
      isSaving={isSaving}
      key={detail.step.id}
      onComplete={(options) => {
        tick(detail.step.id, options);
      }}
      onNotify={notify}
      onRetryCompletion={retry}
      onTabChange={onTabChange}
      onUntick={() => {
        untick(detail.step.id);
      }}
      pathId={pathId}
      stepFailure={failure?.stepId === detail.step.id ? failure : null}
      timeZone={timeZone}
    />
  );
}

interface StepWorkspaceContentProps {
  pathId: string;
  detail: StepDetailView;
  activeTab: StepWorkspaceTab;
  onTabChange?: (tab: StepWorkspaceTab) => void;
  timeZone: string;
  isSaving: boolean;
  stepFailure: ReturnType<typeof useSessionFeedback>["failure"];
  onNotify: ReturnType<typeof useSessionFeedback>["notify"];
  onComplete: (options?: { override?: boolean }) => void;
  onUntick: () => void;
  onRetryCompletion: () => void;
  flushNoteRef: React.MutableRefObject<(() => void) | null>;
}

function StepWorkspaceContent({
  pathId,
  detail,
  activeTab,
  onTabChange,
  timeZone,
  isSaving,
  stepFailure,
  onNotify,
  onComplete,
  onUntick,
  onRetryCompletion,
  flushNoteRef,
}: StepWorkspaceContentProps) {
  const briefHeadingId = React.useId();
  const mobileTablistId = React.useId();
  const railTablistId = React.useId();
  const mobileTabRefs = React.useRef<Partial<Record<StepWorkspaceTab, HTMLButtonElement | null>>>(
    {},
  );
  const railTabRefs = React.useRef<Partial<Record<CompanionRailTab, HTMLButtonElement | null>>>({});
  const appendNoteRef = React.useRef<((markdown: string) => void) | null>(null);
  const promptCounterRef = React.useRef(0);
  const tutorPanelRef = React.useRef<HTMLDivElement | null>(null);
  const pendingTutorFocusRef = React.useRef(false);
  const studyGuideTriggerRef = React.useRef<HTMLButtonElement | null>(null);

  const [railTab, setRailTab] = React.useState<CompanionRailTab>(() =>
    activeTab === "notes" ? "notes" : "tutor",
  );
  const [tutorFocusNonce, setTutorFocusNonce] = React.useState(0);
  const [noteHasContent, setNoteHasContent] = React.useState(false);
  const [pendingTutorPrompt, setPendingTutorPrompt] = React.useState<TutorPendingPrompt | null>(
    null,
  );
  const [tutorResetState, setTutorResetState] = React.useState<TutorResetControlState>({
    canReset: false,
    isResetting: false,
    reset: () => {},
  });

  React.useEffect(() => {
    if (activeTab === "tutor") {
      setRailTab("tutor");
    } else if (activeTab === "notes") {
      setRailTab("notes");
    }
  }, [activeTab]);

  const { path, chapter, step, studyGuideMarkdown, studyGuideGeneratedAt, previousStep, nextStep } =
    detail;
  const quizState = useStepQuiz(pathId, step);
  const { quiz, result, answeredCount, totalQuestions } = quizState;

  const isCompleted = step.completedAt !== null;
  const isLocked = step.lockState === "locked";
  const hasStudyGuide = Boolean(studyGuideMarkdown && studyGuideMarkdown.trim().length > 0);
  const breadcrumbStatus = isCompleted ? "Done" : isLocked ? "Locked" : null;
  const mobileTabs = getMobileTabs(step.completionMode);
  const isCompanionTabActive = activeTab === "tutor" || activeTab === "notes";

  const hasMidAttempt = quiz !== null && result === null && answeredCount > 0;
  const quickActionLabel =
    step.completionMode === "manual"
      ? "Mark complete"
      : hasMidAttempt
        ? `Resume Quiz (${answeredCount}/${totalQuestions})`
        : "Take Quiz";

  const handlePrimaryAction = React.useCallback(() => {
    if (isLocked || isCompleted) {
      return;
    }
    if (step.completionMode === "manual") {
      onComplete();
    } else {
      quizState.open();
    }
  }, [isCompleted, isLocked, onComplete, quizState, step.completionMode]);

  const handleAskTutor = React.useCallback(
    (prompt: string) => {
      if (isLocked) {
        return;
      }
      promptCounterRef.current += 1;
      setRailTab("tutor");
      setPendingTutorPrompt({ id: promptCounterRef.current, text: prompt });
      pendingTutorFocusRef.current = true;
      setTutorFocusNonce((count) => count + 1);
      if (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(max-width: 1119px)").matches
      ) {
        onTabChange?.("tutor");
      }
    },
    [isLocked, onTabChange],
  );

  React.useEffect(() => {
    if (!pendingTutorFocusRef.current || tutorFocusNonce === 0) {
      return;
    }
    const isNarrow =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1119px)").matches;
    if (isNarrow && activeTab !== "tutor") {
      return;
    }
    if (!isNarrow && railTab !== "tutor") {
      return;
    }
    pendingTutorFocusRef.current = false;
    const panel = tutorPanelRef.current;
    if (!panel) {
      return;
    }
    const enabledInput = panel.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Ask Tutor"]:not(:disabled)',
    );
    if (enabledInput) {
      enabledInput.focus();
    } else {
      panel.focus();
    }
  }, [activeTab, railTab, tutorFocusNonce]);

  const handlePendingPromptConsumed = React.useCallback(() => {
    setPendingTutorPrompt(null);
  }, []);

  const handleAppendToNotes = React.useCallback((markdown: string) => {
    appendNoteRef.current?.(markdown);
  }, []);

  return (
    <main
      className={cn(
        "min-w-0 flex-1",
        isCompanionTabActive && "max-wide:flex max-wide:min-h-0 max-wide:flex-col",
      )}
      data-viewport-lock={isCompanionTabActive ? "compact" : undefined}
    >
      <div className="border-rule bg-paper sticky top-[52px] z-10 -mx-4 -mt-5 mb-5 flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 md:top-0 md:-mx-8 md:-mt-10 md:mb-6 md:px-8">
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
            <li aria-current="page" className="text-pencil min-w-0 truncate tabular-nums">
              {chapter.title} · Step {step.number} of {chapter.total}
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
          {!isLocked && !isCompleted ? (
            <Button
              aria-label={`Quick action: ${quickActionLabel}`}
              busy={step.completionMode === "manual" ? isSaving : false}
              className="wide:inline-flex hidden h-8 px-3 text-xs"
              disabled={step.completionMode === "manual" ? isSaving : false}
              onClick={handlePrimaryAction}
              type="button"
              variant="go"
            >
              {quickActionLabel}
            </Button>
          ) : null}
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

      <header className="max-w-[var(--column)] shrink-0">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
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
              {chapter.lockState === "locked" &&
              chapter.prerequisites.some((prereq) => !prereq.completed)
                ? `Complete ${chapter.prerequisites
                    .filter((prereq) => !prereq.completed)
                    .map((prereq) => prereq.title)
                    .join(" & ")} to unlock ${chapter.title}.`
                : "Complete earlier Steps in this Chapter to unlock."}{" "}
              You can read the Study Brief and Resources ahead of time.
            </p>
          </div>
        ) : null}
      </header>

      <div
        aria-label="Step sections"
        className="border-rule wide:hidden mt-5 flex shrink-0 items-center gap-6 overflow-x-auto border-b"
        role="tablist"
      >
        {mobileTabs.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                mobileTabRefs.current[tab.id] = node;
              }}
              aria-selected={isSelected}
              className={cn(
                "relative flex min-h-[var(--hit)] shrink-0 cursor-pointer items-center border-0 bg-transparent pb-2.5 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[36px]",
                isSelected ? "text-ink" : "text-graphite hover:text-ink",
              )}
              id={`${mobileTablistId}-tab-${tab.id}`}
              onClick={() => {
                onTabChange?.(tab.id);
              }}
              onKeyDown={(event) => {
                if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
                  return;
                }
                let nextIndex: number | null = null;
                if (event.key === "ArrowRight") {
                  nextIndex = (index + 1) % mobileTabs.length;
                } else if (event.key === "ArrowLeft") {
                  nextIndex = (index - 1 + mobileTabs.length) % mobileTabs.length;
                } else if (event.key === "Home") {
                  nextIndex = 0;
                } else if (event.key === "End") {
                  nextIndex = mobileTabs.length - 1;
                }
                if (nextIndex === null) {
                  return;
                }
                const targetTab = mobileTabs[nextIndex];
                if (!targetTab) {
                  return;
                }
                event.preventDefault();
                mobileTabRefs.current[targetTab.id]?.focus();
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
                  layoutId={`step-subtab-${mobileTablistId}`}
                  transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        className={cn(
          "wide:grid-cols-[minmax(0,var(--column))_minmax(300px,320px)] wide:items-start mt-6 grid grid-cols-1 gap-8 xl:gap-12",
          isCompanionTabActive &&
            "max-wide:flex max-wide:min-h-0 max-wide:flex-1 max-wide:flex-col",
        )}
      >
        <div className={cn("min-w-0", isCompanionTabActive && "max-wide:hidden")}>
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

            <StepStudyGuideSection
              isCompleted={isCompleted}
              isLocked={isLocked}
              isSavingCompletion={isSaving}
              onAskTutor={handleAskTutor}
              onPrimaryAction={handlePrimaryAction}
              pathId={pathId}
              step={step}
              studyGuideGeneratedAt={studyGuideGeneratedAt}
              studyGuideMarkdown={studyGuideMarkdown}
              timeZone={timeZone}
              triggerRef={studyGuideTriggerRef}
            />

            <StepResourcesSection
              collapsible
              defaultOpen
              key={`resources-${step.id}`}
              onNotify={onNotify}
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
            <StepQuizSection
              chapterLockState={chapter.lockState}
              chapterTitle={chapter.title}
              chapterTransition={detail.chapterTransition}
              completionFailure={stepFailure}
              getFallbackFocusTarget={() => studyGuideTriggerRef.current}
              isSavingCompletion={isSaving}
              key={`quiz-${step.id}`}
              missingPrerequisiteTitles={chapter.prerequisites
                .filter((prereq) => !prereq.completed)
                .map((prereq) => prereq.title)}
              nextStep={nextStep}
              onBeforeNavigate={() => {
                flushNoteRef.current?.();
              }}
              onComplete={onComplete}
              onRetryCompletion={onRetryCompletion}
              onUntick={onUntick}
              pathId={pathId}
              quizState={quizState}
              step={step}
              timeZone={timeZone}
            />
          </div>
        </div>

        <aside
          aria-label="Step companion"
          className={cn(
            "wide:border-rule wide:bg-paper wide:sticky wide:top-16 wide:flex wide:h-[calc(100dvh-5rem)] wide:flex-col wide:overflow-hidden wide:rounded-md wide:border min-w-0",
            isCompanionTabActive
              ? "max-wide:flex max-wide:min-h-0 max-wide:flex-1 max-wide:flex-col"
              : "max-wide:hidden",
          )}
          data-state={isCompanionTabActive ? "active" : "inactive"}
        >
          <div className="border-rule bg-paper-2 wide:flex hidden min-h-[44px] shrink-0 items-center justify-between gap-2 border-b px-4">
            <div
              aria-label="Companion rail"
              className="flex items-stretch gap-5 self-stretch"
              role="tablist"
            >
              {COMPANION_RAIL_TABS.map((tabId, index) => {
                const isSelected = railTab === tabId;
                return (
                  <button
                    key={tabId}
                    ref={(node) => {
                      railTabRefs.current[tabId] = node;
                    }}
                    aria-selected={isSelected}
                    className={cn(
                      "relative inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent py-2.5 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                      isSelected ? "text-ink" : "text-graphite hover:text-ink",
                    )}
                    onClick={() => {
                      setRailTab(tabId);
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.defaultPrevented ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.altKey
                      ) {
                        return;
                      }
                      let nextIndex: number | null = null;
                      if (event.key === "ArrowRight") {
                        nextIndex = (index + 1) % COMPANION_RAIL_TABS.length;
                      } else if (event.key === "ArrowLeft") {
                        nextIndex =
                          (index - 1 + COMPANION_RAIL_TABS.length) % COMPANION_RAIL_TABS.length;
                      } else if (event.key === "Home") {
                        nextIndex = 0;
                      } else if (event.key === "End") {
                        nextIndex = COMPANION_RAIL_TABS.length - 1;
                      }
                      if (nextIndex === null) {
                        return;
                      }
                      const targetTab = COMPANION_RAIL_TABS[nextIndex];
                      if (!targetTab) {
                        return;
                      }
                      event.preventDefault();
                      railTabRefs.current[targetTab]?.focus();
                      setRailTab(targetTab);
                    }}
                    role="tab"
                    tabIndex={isSelected ? 0 : -1}
                    type="button"
                  >
                    <span>{tabId === "tutor" ? "Tutor" : "Notes"}</span>
                    {tabId === "notes" && noteHasContent ? (
                      <span
                        aria-hidden="true"
                        className="bg-accent inline-block size-1.5 rounded-full"
                        data-slot="notes-indicator-dot"
                      />
                    ) : null}
                    {isSelected ? (
                      <m.span
                        aria-hidden="true"
                        className="bg-accent pointer-events-none absolute inset-x-0 -bottom-px h-[2px]"
                        layoutId={`companion-rail-${railTablistId}`}
                        transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {railTab === "tutor" && tutorResetState.canReset && !isLocked ? (
              <Button
                aria-label="Reset Tutor conversation"
                busy={tutorResetState.isResetting}
                className="h-7 px-2 text-xs"
                disabled={tutorResetState.isResetting}
                onClick={tutorResetState.reset}
                type="button"
                variant="line"
              >
                Reset
              </Button>
            ) : null}
          </div>

          <div
            className={cn(
              "wide:p-4 flex min-h-0 flex-1 flex-col focus:outline-none",
              railTab !== "tutor" && "wide:hidden",
              activeTab !== "tutor" && "max-wide:hidden",
            )}
            data-state={activeTab === "tutor" ? "active" : "inactive"}
            data-tab-panel="tutor"
            ref={tutorPanelRef}
            tabIndex={-1}
          >
            <StepTutorPanel
              completionMode={step.completionMode}
              hasStudyGuide={hasStudyGuide}
              isLocked={isLocked}
              onAppendToNotes={handleAppendToNotes}
              onPendingPromptConsumed={handlePendingPromptConsumed}
              onResetStateChange={setTutorResetState}
              pathId={pathId}
              pendingPrompt={pendingTutorPrompt}
              showMobileReset
              stepId={step.id}
              stepTitle={step.title}
            />
          </div>

          <div
            className={cn(
              "wide:px-4 wide:pt-3 wide:pb-4 flex min-h-0 flex-1 flex-col",
              railTab !== "notes" && "wide:hidden",
              activeTab !== "notes" && "max-wide:hidden",
            )}
            data-state={activeTab === "notes" ? "active" : "inactive"}
            data-tab-panel="notes"
          >
            <StepNoteSection
              appendRef={appendNoteRef}
              flushRef={flushNoteRef}
              hideHeading
              onHasContentChange={setNoteHasContent}
              pathId={pathId}
              stepId={step.id}
              variant="rail"
            />
          </div>
        </aside>
      </div>
    </main>
  );
}

function StepWorkspaceSkeleton() {
  return (
    <SkeletonRegion className="min-w-0" label="Loading Step…">
      <div className="border-rule -mx-4 -mt-5 mb-5 flex items-center justify-between gap-4 border-b px-4 py-3 md:-mx-8 md:-mt-10 md:mb-6 md:px-8">
        <div className="flex items-center gap-2.5">
          <Spinner data-slot="loading-spinner" size="sm" tone="graphite" />
          <SkeletonBar className="h-4 w-48" />
        </div>
        <div className="flex items-center gap-3">
          <SkeletonBar className="h-4 w-12" />
          <SkeletonBar className="h-6 w-14" />
        </div>
      </div>

      <div className="max-w-[var(--column)] space-y-2.5">
        <SkeletonBar className="h-7 w-3/4" />
        <SkeletonBar className="h-4 w-44" />
      </div>

      <div className="wide:grid-cols-[minmax(0,var(--column))_minmax(300px,320px)] wide:items-start mt-6 grid grid-cols-1 gap-8 xl:gap-12">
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

        <div className="border-rule bg-paper wide:flex hidden flex-col overflow-hidden rounded-md border">
          <div className="border-rule bg-paper-2 flex items-center gap-4 border-b px-4 py-3">
            <SkeletonBar className="h-4 w-12" />
            <SkeletonBar className="h-4 w-14" />
          </div>
          <div className="space-y-3 p-4">
            <SkeletonBar className="h-5 w-16" />
            <SkeletonBar className="h-56 w-full" />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}
