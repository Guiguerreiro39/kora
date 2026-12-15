import { AnimatePresence, m, useReducedMotion } from "motion/react";
import * as React from "react";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import {
  type PreviewToolTab,
  WORKSPACE_PREVIEW_TOPICS,
} from "@/features/landing/model/preview-fixtures";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { WeekStrip } from "@/features/streak/ui/week-strip";
import type { StreakView } from "@/shared/api/generated/models/streakView";
import { cn } from "@/shared/lib/utils";
import { MarkdownContent } from "@/shared/ui/markdown-content";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

type NoteMode = "write" | "preview";

const TOOL_TABS: ReadonlyArray<{ id: PreviewToolTab; label: string }> = [
  { id: "study-guide", label: "Study Guide" },
  { id: "tutor", label: "Tutor" },
  { id: "quiz", label: "Quiz" },
  { id: "notes", label: "Notes" },
];

function nextIndexForKey(key: string, currentIndex: number, length: number): number | null {
  switch (key) {
    case "ArrowRight":
      return (currentIndex + 1) % length;
    case "ArrowLeft":
      return (currentIndex - 1 + length) % length;
    case "Home":
      return 0;
    case "End":
      return length - 1;
    default:
      return null;
  }
}

function buildLiveStreak(streak: StreakView, completed: boolean): StreakView {
  if (!completed) {
    return streak;
  }
  const nextCurrent = streak.thisWeekCounted ? streak.current : streak.current + 1;
  const lastIndex = streak.weeks.length - 1;
  return {
    ...streak,
    current: nextCurrent,
    longest: Math.max(streak.longest, nextCurrent),
    thisWeekCounted: true,
    weeks: streak.weeks.map((week, index) =>
      index === lastIndex ? { ...week, counted: true } : week,
    ),
  };
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("size-3.5 shrink-0", className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

function ExternalArrowIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("size-[14px] shrink-0", className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M9 5h10v10M19 5 6 18" />
    </svg>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function WorkspacePreview() {
  const baseId = React.useId();
  const headingId = `${baseId}-heading`;
  const shouldReduceMotion = Boolean(useReducedMotion());

  const [selectedTopicIndex, setSelectedTopicIndex] = React.useState(0);
  const [selectedToolIndex, setSelectedToolIndex] = React.useState(0);
  const [selectedBranchByTopic, setSelectedBranchByTopic] = React.useState<Record<string, number>>(
    {},
  );
  const [askedFollowUpsByTopic, setAskedFollowUpsByTopic] = React.useState<
    Record<string, ReadonlyArray<string>>
  >({});
  const [selectedQuizOptionByTopic, setSelectedQuizOptionByTopic] = React.useState<
    Record<string, string | undefined>
  >({});
  const [completedByTopic, setCompletedByTopic] = React.useState<Record<string, boolean>>({});
  const [freshlyCompletedTopicId, setFreshlyCompletedTopicId] = React.useState<string | null>(null);
  const [notesByTopic, setNotesByTopic] = React.useState<Record<string, string>>({});
  const [noteMode, setNoteMode] = React.useState<NoteMode>("write");

  const topicTabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const toolTabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const activeTopic = WORKSPACE_PREVIEW_TOPICS[selectedTopicIndex] ?? WORKSPACE_PREVIEW_TOPICS[0];
  const activeTool = TOOL_TABS[selectedToolIndex] ?? TOOL_TABS[0];
  if (!activeTopic || !activeTool) return null;

  const activeTopicTabId = `${baseId}-topic-tab-${activeTopic.id}`;
  const topicPanelId = `${baseId}-topic-panel`;
  const activeToolTabId = `${baseId}-tool-tab-${activeTool.id}`;
  const toolPanelId = `${baseId}-tool-panel`;

  const isCompleted = Boolean(completedByTopic[activeTopic.id]);
  const justCompleted = freshlyCompletedTopicId === activeTopic.id && isCompleted;
  const currentDone = Math.min(
    activeTopic.chapterTotal,
    activeTopic.chapterDone + (isCompleted ? 1 : 0),
  );
  const chapterComplete = currentDone >= activeTopic.chapterTotal;
  const badgeEarned = chapterComplete;
  const liveStreak = buildLiveStreak(activeTopic.ledger.streak, isCompleted);
  const livePathXp = activeTopic.ledger.pathXp + (isCompleted ? activeTopic.nextStep.xp : 0);
  const liveChaptersDone =
    activeTopic.ledger.chaptersDone +
    (chapterComplete && activeTopic.chapterDone < activeTopic.chapterTotal ? 1 : 0);

  const selectedBranchIndex = selectedBranchByTopic[activeTopic.id] ?? 0;
  const selectedBranch = activeTopic.branches[selectedBranchIndex] ?? activeTopic.branches[0];
  const selectedBranchNote =
    selectedBranchIndex === 0 && chapterComplete
      ? "Complete. All Steps verified and Chapter 3 Prerequisites ready."
      : (selectedBranch?.summary ?? "");

  const askedFollowUpIds = askedFollowUpsByTopic[activeTopic.id] ?? [];
  const askedFollowUps = activeTopic.tools.tutor.followUps.filter((item) =>
    askedFollowUpIds.includes(item.id),
  );
  const remainingFollowUps = activeTopic.tools.tutor.followUps.filter(
    (item) => !askedFollowUpIds.includes(item.id),
  );

  const selectedOptionId = selectedQuizOptionByTopic[activeTopic.id];
  const selectedOption = activeTopic.tools.quiz.options.find(
    (option) => option.id === selectedOptionId,
  );

  const currentNote = notesByTopic[activeTopic.id] ?? activeTopic.tools.initialNote;
  const noteModified =
    notesByTopic[activeTopic.id] !== undefined &&
    notesByTopic[activeTopic.id] !== activeTopic.tools.initialNote;

  const selectTopic = (nextIndex: number) => {
    setSelectedTopicIndex(nextIndex);
    setFreshlyCompletedTopicId(null);
  };

  const handleTopicKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = nextIndexForKey(event.key, index, WORKSPACE_PREVIEW_TOPICS.length);
    if (nextIndex === null) return;
    event.preventDefault();
    selectTopic(nextIndex);
    topicTabRefs.current[nextIndex]?.focus();
  };

  const handleToolKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = nextIndexForKey(event.key, index, TOOL_TABS.length);
    if (nextIndex === null) return;
    event.preventDefault();
    setSelectedToolIndex(nextIndex);
    toolTabRefs.current[nextIndex]?.focus();
  };

  const handleSelectQuizOption = (optionId: string, correct: boolean) => {
    setSelectedQuizOptionByTopic((prev) => ({ ...prev, [activeTopic.id]: optionId }));
    if (correct) {
      setCompletedByTopic((prev) => ({ ...prev, [activeTopic.id]: true }));
      setFreshlyCompletedTopicId(activeTopic.id);
    }
  };

  const handleResetDemo = () => {
    setCompletedByTopic((prev) => ({ ...prev, [activeTopic.id]: false }));
    setSelectedQuizOptionByTopic((prev) => ({ ...prev, [activeTopic.id]: undefined }));
    setFreshlyCompletedTopicId((prev) => (prev === activeTopic.id ? null : prev));
  };

  const handleAskFollowUp = (followUpId: string) => {
    setAskedFollowUpsByTopic((prev) => {
      const existing = prev[activeTopic.id] ?? [];
      if (existing.includes(followUpId)) {
        return prev;
      }
      return { ...prev, [activeTopic.id]: [...existing, followUpId] };
    });
  };

  const handleResetTutorThread = () => {
    setAskedFollowUpsByTopic((prev) => ({ ...prev, [activeTopic.id]: [] }));
  };

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule scroll-mt-20 border-t"
      data-slot="workspace-preview"
      id="workspace"
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 py-16 md:px-8 md:py-24">
        <div className="max-w-[60ch]">
          <h2
            className="text-ink text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance"
            id={headingId}
          >
            Try the workspace before you sign up
          </h2>
          <p className="text-graphite mt-3 text-[16px] leading-[26px] text-pretty">
            Switch subjects, explore parallel Branches, ask the Tutor a follow-up, or answer the
            Step Quiz to watch the ledger update.
          </p>
        </div>

        {/* Connected Segmented Topic Switcher */}
        <div
          aria-label="Sample Path topics"
          className="bg-rule mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-md p-px md:mt-10 md:grid-cols-4"
          role="tablist"
        >
          {WORKSPACE_PREVIEW_TOPICS.map((topic, index) => {
            const isSelected = index === selectedTopicIndex;
            const topicDone = Boolean(completedByTopic[topic.id]);
            return (
              <button
                key={topic.id}
                ref={(element) => {
                  topicTabRefs.current[index] = element;
                }}
                aria-controls={topicPanelId}
                aria-selected={isSelected}
                className={cn(
                  "relative flex min-h-[var(--hit)] cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-medium transition-[background-color,color] duration-[var(--t-press)] ease-out focus-visible:outline-offset-[-2px] motion-reduce:transition-none md:min-h-[46px]",
                  isSelected
                    ? "bg-accent-wash text-ink"
                    : "bg-paper text-graphite hover:bg-paper-2 hover:text-ink",
                )}
                id={`${baseId}-topic-tab-${topic.id}`}
                onClick={() => {
                  selectTopic(index);
                }}
                onKeyDown={(event) => handleTopicKeyDown(event, index)}
                role="tab"
                tabIndex={isSelected ? 0 : -1}
                type="button"
              >
                <span className="min-w-0 leading-[18px]">{topic.title}</span>
                {topicDone ? <CheckIcon className="text-accent" /> : null}
                {isSelected ? (
                  <m.span
                    aria-hidden="true"
                    className="bg-accent pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                    layoutId={shouldReduceMotion ? undefined : "workspace-topic-active"}
                    transition={
                      shouldReduceMotion ? { duration: 0 } : { duration: 0.2, ease: KORA_EASE_OUT }
                    }
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Clean Hairline Workspace Surface */}
        <div
          aria-labelledby={activeTopicTabId}
          className="border-rule bg-paper mt-4 rounded-md border"
          id={topicPanelId}
          role="tabpanel"
        >
          <div className="divide-rule grid grid-cols-1 divide-y wide:grid-cols-[minmax(0,1fr)_272px] wide:divide-x wide:divide-y-0">
            {/* Main Column */}
            <div className="min-w-0 p-5 md:p-8">
              {/* A. Chapter Progress & Interactive Branching Path Map */}
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-ink text-[16px] leading-[24px] font-semibold tracking-[-0.01em] text-balance">
                  {activeTopic.chapterTitle}
                </h3>
                <span
                  aria-live="polite"
                  className={cn(
                    "text-sm font-medium whitespace-nowrap",
                    chapterComplete ? "text-accent" : "text-graphite",
                  )}
                >
                  {chapterComplete ? "Chapter complete" : "Active Chapter"}
                </span>
              </div>

              <SegmentedProgress
                key={activeTopic.id}
                className="mt-3"
                done={currentDone}
                growIndex={justCompleted ? activeTopic.chapterDone : undefined}
                label={`${activeTopic.chapterTitle} progress`}
                total={activeTopic.chapterTotal}
              />

              {/* Interactive 3-Node Horizontal Prerequisite Flow */}
              <section
                aria-label="Branching Prerequisite unlock state"
                className="border-rule mt-5 border-t pt-5"
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_28px_minmax(0,1.45fr)_28px_minmax(0,1fr)] md:items-center md:gap-0">
                  {/* Node 1: Completed Prerequisite */}
                  <div className="min-w-0 md:pr-2">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-pencil">Prerequisite</span>
                      <span className="text-accent inline-flex items-center gap-1 font-medium">
                        <CheckIcon />
                        Complete
                      </span>
                    </div>
                    <p className="text-ink mt-1.5 text-sm font-medium text-pretty">
                      <span className="font-mono tabular-nums">
                        {activeTopic.prerequisiteLabel}
                      </span>{" "}
                      {activeTopic.prerequisiteTitle}
                    </p>
                  </div>

                  {/* Fork Connector */}
                  <svg
                    aria-hidden="true"
                    className="text-accent hidden h-20 w-7 shrink-0 md:block"
                    fill="none"
                    viewBox="0 0 28 80"
                  >
                    <path
                      d="M0 40h12V20h16M12 40v20h16"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.25}
                    />
                  </svg>

                  {/* Node 2: Two Parallel Clickable Branches */}
                  <div className="min-w-0">
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                      <span className="text-pencil">Branches</span>
                      <span className="text-ink font-medium">Unlocked</span>
                    </div>
                    <div className="border-rule divide-rule divide-y overflow-hidden rounded-md border">
                      {activeTopic.branches.map((branch, branchIndex) => {
                        const isBranchSelected = branchIndex === selectedBranchIndex;
                        const isBranchComplete =
                          branch.status === "complete" || (branchIndex === 0 && chapterComplete);
                        return (
                          <button
                            key={branch.id}
                            aria-pressed={isBranchSelected}
                            className={cn(
                              "flex min-h-[var(--hit)] w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors duration-[var(--t-press)] ease-out focus-visible:outline-offset-[-2px] motion-reduce:transition-none",
                              isBranchSelected
                                ? "bg-accent-wash text-ink"
                                : "bg-paper text-graphite hover:bg-paper-2 hover:text-ink",
                            )}
                            onClick={() => {
                              setSelectedBranchByTopic((prev) => ({
                                ...prev,
                                [activeTopic.id]: branchIndex,
                              }));
                            }}
                            type="button"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  isBranchSelected || isBranchComplete
                                    ? "bg-accent"
                                    : "bg-rule-strong",
                                )}
                              />
                              <span
                                className={cn(
                                  "shrink-0 font-mono font-medium tabular-nums",
                                  isBranchSelected ? "text-accent" : "text-graphite",
                                )}
                              >
                                {branch.label}
                              </span>
                              <span className="truncate font-medium">{branch.title}</span>
                            </span>
                            {isBranchComplete ? <CheckIcon className="text-accent" /> : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Join Connector */}
                  <svg
                    aria-hidden="true"
                    className={cn(
                      "hidden h-20 w-7 shrink-0 transition-colors duration-[var(--t-ui)] ease-out motion-reduce:transition-none md:block",
                      chapterComplete ? "text-accent" : "text-rule-strong",
                    )}
                    fill="none"
                    viewBox="0 0 28 80"
                  >
                    <path
                      d="M0 20h16v20h12M0 60h16V40"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.25}
                    />
                  </svg>

                  {/* Node 3: Dependent Chapter */}
                  <div className="min-w-0 md:pl-2">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-pencil">Dependent</span>
                      <span
                        className={cn(
                          "font-medium",
                          chapterComplete ? "text-accent" : "text-pencil",
                        )}
                      >
                        {chapterComplete ? "Unlocked" : "Locked"}
                      </span>
                    </div>
                    <p
                      className={cn(
                        "mt-1.5 text-sm font-medium text-pretty",
                        chapterComplete ? "text-ink" : "text-graphite",
                      )}
                    >
                      <span className="font-mono tabular-nums">
                        {activeTopic.dependentChapter.label}
                      </span>{" "}
                      {activeTopic.dependentChapter.title}
                    </p>
                    <p
                      aria-live="polite"
                      className={cn(
                        "mt-1 text-sm",
                        chapterComplete ? "text-accent font-medium" : "text-pencil",
                      )}
                    >
                      {chapterComplete ? (
                        <>
                          <span className="font-mono tabular-nums">2/2</span> Prerequisites ready
                        </>
                      ) : (
                        <>
                          <span className="font-mono tabular-nums">1/2</span> Prerequisites complete
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {selectedBranch ? (
                  <p className="text-graphite mt-3 text-sm text-pretty">
                    <span className="text-ink font-mono font-medium tabular-nums">
                      {selectedBranch.label}
                    </span>{" "}
                    {selectedBranchNote}
                  </p>
                ) : null}
              </section>

              {/* B. Focal --accent-wash Current Step Band */}
              <div
                className="bg-accent-wash mt-6 rounded-md p-4 md:p-5"
                data-slot="preview-next-step"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="text-accent inline-flex items-center gap-1 font-medium">
                      {isCompleted ? <CheckIcon /> : null}
                      {isCompleted ? "Step complete" : "Next Step"}
                    </span>
                    <span
                      aria-hidden="true"
                      className="border-rule-strong inline-block h-3.5 border-l"
                    />
                    <span className="text-ink">
                      Step{" "}
                      <span className="font-mono font-medium tabular-nums">
                        {activeTopic.nextStep.number}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="border-rule-strong inline-block h-3.5 border-l"
                    />
                    <span className="text-graphite">{activeTopic.nextStep.mode}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-accent font-medium whitespace-nowrap">
                      {isCompleted ? "Completed " : null}
                      <span className="font-mono tabular-nums">+{activeTopic.nextStep.xp}</span> XP
                    </span>
                    {isCompleted ? (
                      <button
                        className="text-graphite hover:text-ink cursor-pointer text-sm font-medium underline underline-offset-4 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                        onClick={handleResetDemo}
                        type="button"
                      >
                        Reset demo
                      </button>
                    ) : null}
                  </div>
                </div>

                <h4 className="text-ink mt-2.5 text-[16px] leading-[24px] font-semibold tracking-[-0.01em] text-balance">
                  {activeTopic.nextStep.title}
                </h4>

                <p className="text-graphite mt-2 text-[16px] leading-[26px] text-pretty">
                  {activeTopic.nextStep.studyBrief}
                </p>

                <div className="border-rule mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
                  <span className="text-ink font-medium">{activeTopic.nextStep.resourceTitle}</span>
                  <span className="text-pencil inline-flex items-center gap-1.5">
                    <span>{activeTopic.nextStep.resourceDomain}</span>
                    <ExternalArrowIcon />
                  </span>
                </div>
              </div>

              {/* C. Interactive Step Tools (Study Guide | Tutor | Quiz | Notes) */}
              <div className="mt-6">
                <div
                  aria-label="Step workspace tools"
                  className="border-rule flex items-center gap-1 overflow-x-auto border-b"
                  role="tablist"
                >
                  {TOOL_TABS.map((tool, index) => {
                    const isSelected = index === selectedToolIndex;
                    return (
                      <button
                        key={tool.id}
                        ref={(element) => {
                          toolTabRefs.current[index] = element;
                        }}
                        aria-controls={toolPanelId}
                        aria-selected={isSelected}
                        className={cn(
                          "relative inline-flex min-h-[var(--hit)] shrink-0 cursor-pointer items-center gap-1.5 px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-10",
                          isSelected ? "text-ink" : "text-graphite hover:text-ink",
                        )}
                        id={`${baseId}-tool-tab-${tool.id}`}
                        onClick={() => {
                          setSelectedToolIndex(index);
                        }}
                        onKeyDown={(event) => handleToolKeyDown(event, index)}
                        role="tab"
                        tabIndex={isSelected ? 0 : -1}
                        type="button"
                      >
                        <span>{tool.label}</span>
                        {tool.id === "quiz" && isCompleted ? (
                          <CheckIcon className="text-accent" />
                        ) : null}
                        {isSelected ? (
                          <m.span
                            aria-hidden="true"
                            className="bg-accent pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                            layoutId={shouldReduceMotion ? undefined : "workspace-tool-underline"}
                            transition={
                              shouldReduceMotion
                                ? { duration: 0 }
                                : { duration: 0.2, ease: KORA_EASE_OUT }
                            }
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div
                  aria-labelledby={activeToolTabId}
                  className="pt-5"
                  id={toolPanelId}
                  role="tabpanel"
                >
                  {activeTool.id === "study-guide" ? (
                    <div className="space-y-4">
                      <div>
                        <p className="text-ink text-[16px] leading-[24px] font-semibold text-pretty">
                          {activeTopic.tools.studyGuide.heading}
                        </p>
                        <p className="text-graphite mt-2 text-[16px] leading-[26px] text-pretty">
                          {activeTopic.tools.studyGuide.concept}
                        </p>
                      </div>
                      <div className="border-rule border-t pt-4">
                        <p className="text-ink text-sm font-semibold">Worked practice</p>
                        <p className="text-graphite mt-1 text-[16px] leading-[26px] text-pretty">
                          {activeTopic.tools.studyGuide.workedExample}
                        </p>
                      </div>
                      <div className="border-rule border-t pt-4">
                        <p className="text-ink text-sm font-semibold">Common pitfall</p>
                        <p className="text-graphite mt-1 text-[16px] leading-[26px] text-pretty">
                          {activeTopic.tools.studyGuide.pitfall}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {activeTool.id === "tutor" ? (
                    <div className="space-y-4">
                      <div>
                        <p className="text-pencil text-sm font-medium">Learner</p>
                        <p className="text-ink mt-1 text-[16px] leading-[26px] text-pretty">
                          {activeTopic.tools.tutor.learnerQuestion}
                        </p>
                      </div>

                      <div className="border-rule border-t pt-4">
                        <p className="text-accent text-sm font-medium">Step Tutor</p>
                        <p className="text-graphite mt-1 text-[16px] leading-[26px] text-pretty">
                          {activeTopic.tools.tutor.tutorReply}
                        </p>
                      </div>

                      <AnimatePresence initial={false}>
                        {askedFollowUps.map((followUp) => (
                          <m.div
                            key={followUp.id}
                            animate={{ opacity: 1, y: 0 }}
                            className="border-rule space-y-4 border-t pt-4"
                            exit={{ opacity: 0 }}
                            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                            transition={{
                              duration: shouldReduceMotion ? 0.12 : 0.2,
                              ease: KORA_EASE_OUT,
                            }}
                          >
                            <div>
                              <p className="text-pencil text-sm font-medium">Learner</p>
                              <p className="text-ink mt-1 text-[16px] leading-[26px] text-pretty">
                                {followUp.prompt}
                              </p>
                            </div>
                            <div className="border-rule border-t pt-4">
                              <p className="text-accent text-sm font-medium">Step Tutor</p>
                              <p className="text-graphite mt-1 text-[16px] leading-[26px] text-pretty">
                                {followUp.reply}
                              </p>
                            </div>
                          </m.div>
                        ))}
                      </AnimatePresence>

                      <div className="border-rule flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
                        <p className="text-pencil">{activeTopic.tools.tutor.groundingNote}</p>
                        {askedFollowUps.length > 0 ? (
                          <button
                            className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center text-sm font-medium underline-offset-4 hover:underline md:min-h-8"
                            onClick={handleResetTutorThread}
                            type="button"
                          >
                            Reset thread
                          </button>
                        ) : null}
                      </div>

                      {remainingFollowUps.length > 0 ? (
                        <div>
                          <p className="text-pencil mb-2 text-sm font-medium">Ask a follow-up</p>
                          <div className="border-rule divide-rule divide-y border-t border-b">
                            {remainingFollowUps.map((followUp) => (
                              <button
                                key={followUp.id}
                                className="text-ink hover:bg-paper-2 flex min-h-[var(--hit)] w-full cursor-pointer items-center justify-between gap-3 px-2 py-2.5 text-left text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                                onClick={() => {
                                  handleAskFollowUp(followUp.id);
                                }}
                                type="button"
                              >
                                <span className="text-pretty">{followUp.prompt}</span>
                                <PlusIcon className="text-pencil" />
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {activeTool.id === "quiz" ? (
                    <div className="space-y-4">
                      <fieldset className="m-0 border-0 p-0">
                        <legend className="text-ink text-[16px] leading-[24px] font-semibold text-pretty">
                          {activeTopic.tools.quiz.stem}
                        </legend>

                        <div className="mt-4 space-y-2">
                          {activeTopic.tools.quiz.options.map((option) => {
                            const isSelected = selectedOptionId === option.id;
                            const isCorrectChoice = isSelected && option.correct;
                            const isWrongChoice = isSelected && !option.correct;

                            return (
                              <label
                                key={option.id}
                                className={cn(
                                  "has-[:focus-visible]:outline-accent flex min-h-[var(--hit)] w-full cursor-pointer items-start gap-3 rounded-md border px-3.5 py-3 text-left transition-[background-color,border-color,color] duration-[var(--t-press)] ease-out has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 motion-reduce:transition-none",
                                  isCorrectChoice
                                    ? "border-accent bg-accent-wash text-ink"
                                    : isWrongChoice
                                      ? "border-alarm bg-alarm-wash text-ink"
                                      : "border-rule bg-paper text-graphite hover:border-rule-strong hover:bg-paper-2 hover:text-ink",
                                )}
                              >
                                <input
                                  checked={isSelected}
                                  className="sr-only"
                                  name={`${baseId}-quiz-${activeTopic.id}`}
                                  onChange={() => {
                                    handleSelectQuizOption(option.id, option.correct);
                                  }}
                                  type="radio"
                                  value={option.id}
                                />
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border",
                                    isCorrectChoice
                                      ? "border-accent bg-accent"
                                      : isWrongChoice
                                        ? "border-alarm bg-alarm"
                                        : "border-rule-strong bg-paper",
                                  )}
                                >
                                  {isSelected ? (
                                    <span className="bg-on-accent size-1.5 rounded-full" />
                                  ) : null}
                                </span>
                                <span className="text-[16px] leading-[24px] text-pretty">
                                  {option.label}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      <div aria-live="polite">
                        {selectedOption ? (
                          selectedOption.correct ? (
                            <div className="bg-accent-wash rounded-md px-4 py-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <span className="text-accent inline-flex items-center gap-1.5 font-semibold">
                                  <CheckIcon />
                                  Step verified
                                </span>
                                <span className="text-accent font-mono font-medium tabular-nums">
                                  +{activeTopic.nextStep.xp} XP
                                </span>
                              </div>
                              <p className="text-ink mt-1.5 text-[16px] leading-[26px] text-pretty">
                                {selectedOption.feedback}
                              </p>
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                                <span className="text-graphite">
                                  Ledger, Chapter progress, and Weekly Streak updated.
                                </span>
                                <button
                                  className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center text-sm font-medium underline underline-offset-4 md:min-h-8"
                                  onClick={handleResetDemo}
                                  type="button"
                                >
                                  Reset demo
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="bg-alarm-wash rounded-md px-4 py-3.5 text-sm">
                              <p className="text-alarm font-semibold">Not quite</p>
                              <p className="text-ink mt-1 text-[16px] leading-[26px] text-pretty">
                                {selectedOption.feedback} Pick another answer to verify this Step.
                              </p>
                            </div>
                          )
                        ) : (
                          <p className="text-pencil text-sm">
                            {activeTopic.tools.quiz.passCriteria}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {activeTool.id === "notes" ? (
                    <div className="space-y-3">
                      <div className="border-rule flex flex-wrap items-center justify-between gap-3 border-b">
                        <div className="-mb-px flex items-center gap-4">
                          {(["write", "preview"] as const).map((modeOption) => {
                            const isActive = noteMode === modeOption;
                            return (
                              <button
                                key={modeOption}
                                aria-pressed={isActive}
                                className={cn(
                                  "relative inline-flex min-h-[var(--hit)] cursor-pointer items-center border-0 bg-transparent pb-2 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-9",
                                  isActive ? "text-ink" : "text-graphite hover:text-ink",
                                )}
                                onClick={() => {
                                  setNoteMode(modeOption);
                                }}
                                type="button"
                              >
                                <span>{modeOption === "write" ? "Write" : "Preview"}</span>
                                {isActive ? (
                                  <m.span
                                    aria-hidden="true"
                                    className="bg-accent pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                                    layoutId={
                                      shouldReduceMotion ? undefined : "workspace-note-mode"
                                    }
                                    transition={
                                      shouldReduceMotion
                                        ? { duration: 0 }
                                        : { duration: 0.2, ease: KORA_EASE_OUT }
                                    }
                                  />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-3 pb-2 text-sm">
                          <span className="text-pencil">Markdown supported</span>
                          {noteModified ? (
                            <button
                              className="text-graphite hover:text-ink cursor-pointer font-medium underline-offset-4 hover:underline"
                              onClick={() => {
                                setNotesByTopic((prev) => ({
                                  ...prev,
                                  [activeTopic.id]: activeTopic.tools.initialNote,
                                }));
                              }}
                              type="button"
                            >
                              Reset note
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {noteMode === "write" ? (
                        <textarea
                          aria-label="Step Note"
                          className="border-rule-strong bg-paper text-ink placeholder:text-pencil min-h-[164px] w-full resize-y rounded-md border px-3.5 py-3 text-[16px] leading-[26px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                          onChange={(event) => {
                            setNotesByTopic((prev) => ({
                              ...prev,
                              [activeTopic.id]: event.target.value,
                            }));
                          }}
                          placeholder="Write your own notes for this Step. Markdown is supported."
                          value={currentNote}
                        />
                      ) : (
                        <div className="border-rule bg-paper-2 [&_code]:bg-paper [&_pre]:bg-paper min-h-[164px] rounded-md border px-4 py-3 text-[16px] leading-[26px]">
                          {currentNote.trim().length > 0 ? (
                            <MarkdownContent content={currentNote} />
                          ) : (
                            <p className="text-pencil text-sm">Nothing to preview yet.</p>
                          )}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Right Ledger Rail */}
            <aside
              aria-label="Sample Path ledger"
              className="bg-paper flex flex-col gap-6 p-5 md:p-8"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-ink text-[16px] leading-[24px] font-semibold tracking-[-0.01em]">
                    Weekly Streak
                  </h3>
                  <span className="text-ink text-sm whitespace-nowrap">
                    <span className="font-mono font-medium tabular-nums">{liveStreak.current}</span>{" "}
                    weeks
                  </span>
                </div>

                <WeekStrip
                  key={activeTopic.id}
                  className="mt-3"
                  growThisWeek={justCompleted}
                  streak={liveStreak}
                />

                <p aria-live="polite" className="mt-3 text-sm text-pretty">
                  {isCompleted ? (
                    <span className="text-accent font-medium">
                      This week counted in your Streak.
                    </span>
                  ) : (
                    <span className="text-pencil">Answer the Step Quiz to count this week.</span>
                  )}
                </p>
              </div>

              <dl className="border-rule divide-rule divide-y border-t border-b text-sm">
                <div className="flex items-baseline justify-between gap-2 py-3">
                  <dt className="text-graphite">Path XP</dt>
                  <dd className="text-ink font-medium whitespace-nowrap">
                    <span className="font-mono tabular-nums">{livePathXp}</span> XP
                    {isCompleted ? (
                      <span className="text-accent ml-1.5 font-mono font-medium tabular-nums">
                        +{activeTopic.nextStep.xp}
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2 py-3">
                  <dt className="text-graphite">Chapters</dt>
                  <dd className="text-ink font-mono font-medium tabular-nums">
                    {liveChaptersDone}/{activeTopic.ledger.chaptersTotal}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2 py-3">
                  <dt className="text-graphite">Verified Resources</dt>
                  <dd className="text-ink font-medium whitespace-nowrap">
                    <span className="font-mono tabular-nums">
                      {activeTopic.ledger.verifiedResources}
                    </span>{" "}
                    links
                  </dd>
                </div>
              </dl>

              <div className="flex items-start gap-3.5">
                <BadgeRing
                  key={`${activeTopic.id}-${badgeEarned ? "earned" : "locked"}`}
                  closing={justCompleted && badgeEarned}
                  earned={badgeEarned}
                  glyph={activeTopic.ledger.milestone.glyph}
                  numeral={activeTopic.ledger.milestone.chapterNumeral}
                  progress={{ done: currentDone, total: activeTopic.chapterTotal }}
                  size={40}
                />
                <div className="min-w-0">
                  <p
                    className={cn(
                      "text-sm font-semibold",
                      badgeEarned ? "text-accent" : "text-ink",
                    )}
                  >
                    {badgeEarned
                      ? `${activeTopic.ledger.milestone.badgeName} earned`
                      : activeTopic.ledger.milestone.badgeName}
                  </p>
                  <p className="text-graphite mt-0.5 text-sm text-pretty">
                    {badgeEarned
                      ? activeTopic.ledger.milestone.earnedDescription
                      : activeTopic.ledger.milestone.lockedDescription}
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
