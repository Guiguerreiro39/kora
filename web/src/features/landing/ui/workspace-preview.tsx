import { m, useReducedMotion } from "motion/react";
import * as React from "react";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import {
  type PreviewToolTab,
  WORKSPACE_PREVIEW_DEMO,
} from "@/features/landing/model/preview-fixtures";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { WeekStrip } from "@/features/streak/ui/week-strip";
import type { StreakView } from "@/shared/api/generated/models/streakView";
import { cn } from "@/shared/lib/utils";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

const TOOL_TABS: ReadonlyArray<{ id: PreviewToolTab; label: string }> = [
  { id: "study-guide", label: "Study Guide" },
  { id: "tutor", label: "Tutor" },
  { id: "quiz", label: "Quiz" },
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

export function WorkspacePreview() {
  const baseId = React.useId();
  const headingId = `${baseId}-heading`;
  const topicInputId = `${baseId}-topic-input`;
  const quizStemId = `${baseId}-quiz-stem`;
  const shouldReduceMotion = Boolean(useReducedMotion());

  const [customTopic, setCustomTopic] = React.useState("");
  const [selectedToolIndex, setSelectedToolIndex] = React.useState(0);
  const [askedAnalogy, setAskedAnalogy] = React.useState(false);
  const [selectedQuizOptionId, setSelectedQuizOptionId] = React.useState<string | undefined>(
    undefined,
  );
  const [justCompleted, setJustCompleted] = React.useState(false);

  const toolTabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const activeTool = TOOL_TABS[selectedToolIndex] ?? TOOL_TABS[0];
  if (!activeTool) return null;

  const activeToolTabId = `${baseId}-tool-tab-${activeTool.id}`;
  const toolPanelId = `${baseId}-tool-panel`;

  const displayTopic = customTopic.trim() || WORKSPACE_PREVIEW_DEMO.defaultTopicTitle;
  const selectedQuizOption = WORKSPACE_PREVIEW_DEMO.quiz.options.find(
    (option) => option.id === selectedQuizOptionId,
  );
  const isCompleted = Boolean(selectedQuizOption?.correct);
  const currentStepsDone = isCompleted
    ? WORKSPACE_PREVIEW_DEMO.totalSteps
    : WORKSPACE_PREVIEW_DEMO.initialStepsDone;
  const liveStreak = buildLiveStreak(WORKSPACE_PREVIEW_DEMO.streak, isCompleted);
  const livePathXp =
    WORKSPACE_PREVIEW_DEMO.initialPathXp + (isCompleted ? WORKSPACE_PREVIEW_DEMO.stepXp : 0);
  const liveChaptersDone = WORKSPACE_PREVIEW_DEMO.initialChaptersDone + (isCompleted ? 1 : 0);

  const handleToolKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = nextIndexForKey(event.key, index, TOOL_TABS.length);
    if (nextIndex === null) return;
    event.preventDefault();
    setSelectedToolIndex(nextIndex);
    toolTabRefs.current[nextIndex]?.focus();
  };

  const handleSelectQuizOption = (optionId: string, correct: boolean) => {
    setSelectedQuizOptionId(optionId);
    setJustCompleted(correct);
  };

  const handleReplayDemo = () => {
    setSelectedQuizOptionId(undefined);
    setJustCompleted(false);
  };

  const handleJumpToQuiz = () => {
    const quizIndex = TOOL_TABS.findIndex((tab) => tab.id === "quiz");
    if (quizIndex >= 0) {
      setSelectedToolIndex(quizIndex);
      toolTabRefs.current[quizIndex]?.focus();
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule scroll-mt-20 border-t"
      data-slot="workspace-preview"
      id="try-it"
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 py-16 md:px-8 md:py-24">
        <div className="max-w-[58ch]">
          <h2
            className="text-ink text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance"
            id={headingId}
          >
            See how a Step feels
          </h2>
          <p className="text-graphite mt-3 max-w-[58ch] text-[16px] leading-[26px] text-pretty">
            Type any subject you want to learn, switch between the three core study tools, and
            answer the quick check to see your progress update.
          </p>
        </div>

        {/* Optional Live Subject Personalizer */}
        <div className="mt-8 max-w-[420px]">
          <label className="text-graphite mb-2 block text-sm font-medium" htmlFor={topicInputId}>
            Try with any subject (optional)
          </label>
          <div className="relative flex items-center">
            <input
              aria-label="Personalize preview topic"
              className={cn(
                "border-rule-strong bg-paper text-ink placeholder:text-pencil min-h-[var(--hit)] w-full rounded-md border py-2 pl-3.5 text-[16px] leading-[24px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                customTopic.length > 0 ? "pr-16" : "pr-3.5",
              )}
              id={topicInputId}
              maxLength={48}
              onChange={(event) => {
                setCustomTopic(event.target.value);
              }}
              placeholder="Personalize with any topic…"
              type="text"
              value={customTopic}
            />
            {customTopic.length > 0 ? (
              <button
                className="text-graphite hover:text-ink absolute right-2 inline-flex min-h-8 cursor-pointer items-center px-2 text-sm font-medium underline-offset-4 hover:underline"
                onClick={() => {
                  setCustomTopic("");
                }}
                type="button"
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>

        {/* Uncluttered 2-Column Hairline Frame */}
        <div className="border-rule bg-paper mt-5 rounded-md border">
          <div className="divide-rule grid grid-cols-1 divide-y wide:grid-cols-[minmax(0,1fr)_280px] wide:divide-x wide:divide-y-0">
            {/* Left Column: ONE Clear Step */}
            <div className="min-w-0 p-6 md:p-8">
              {/* A. Simple 3-Chapter Progress Bar */}
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <h3 className="text-ink truncate text-[16px] leading-[24px] font-semibold tracking-[-0.01em]">
                    {displayTopic}
                  </h3>
                  <p className="text-graphite mt-0.5 text-sm">
                    {WORKSPACE_PREVIEW_DEMO.activeChapterSubtitle}
                  </p>
                </div>
                <span
                  aria-live="polite"
                  className={cn(
                    "text-sm font-medium whitespace-nowrap",
                    isCompleted ? "text-accent" : "text-graphite",
                  )}
                >
                  <span className="font-mono tabular-nums">
                    {currentStepsDone}/{WORKSPACE_PREVIEW_DEMO.totalSteps}
                  </span>{" "}
                  Steps
                </span>
              </div>

              <ol aria-label="Path Chapters" className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {WORKSPACE_PREVIEW_DEMO.chapters.map((chapter) => {
                  const status =
                    chapter.initialState === "complete"
                      ? "complete"
                      : chapter.initialState === "active"
                        ? isCompleted
                          ? "complete"
                          : "active"
                        : isCompleted
                          ? "unlocked"
                          : "locked";

                  const isHighlighted = status === "active" || status === "unlocked";

                  return (
                    <li
                      key={chapter.id}
                      className={cn(
                        "rounded-md border px-3 py-2.5 transition-[background-color,border-color,color] duration-[var(--t-ui)] ease-out motion-reduce:transition-none",
                        isHighlighted ? "border-accent bg-accent-wash" : "border-rule bg-paper",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="text-pencil font-mono font-medium tabular-nums">
                          {chapter.label}
                        </span>
                        {status === "complete" ? (
                          <span className="text-accent inline-flex items-center gap-1 font-medium">
                            <CheckIcon />
                            Complete
                          </span>
                        ) : status === "active" ? (
                          <span className="text-accent font-medium">Active</span>
                        ) : status === "unlocked" ? (
                          <span className="text-accent font-medium">Unlocked</span>
                        ) : (
                          <span className="text-pencil">Locked</span>
                        )}
                      </div>
                      <p
                        className={cn(
                          "mt-1 text-sm font-medium",
                          status === "locked" ? "text-graphite" : "text-ink",
                        )}
                      >
                        {chapter.title}
                      </p>
                    </li>
                  );
                })}
              </ol>

              <SegmentedProgress
                className="mt-4"
                done={currentStepsDone}
                growIndex={justCompleted ? 3 : undefined}
                label="Chapter 2 progress"
                total={WORKSPACE_PREVIEW_DEMO.totalSteps}
              />

              {/* B. Clean 3-Tab Step Switcher (Study Guide | Tutor | Quiz) */}
              <div className="mt-6">
                <div
                  aria-label="Step workspace tools"
                  className="border-rule flex items-center gap-1 border-b"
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
                            layoutId={shouldReduceMotion ? undefined : "demo-tool-underline"}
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
                      {WORKSPACE_PREVIEW_DEMO.studyGuideItems.map((item, index) => (
                        <div key={item.id} className={cn(index > 0 && "border-rule border-t pt-4")}>
                          <p className="text-ink text-[16px] leading-[24px] font-semibold">
                            {item.label}
                          </p>
                          <p className="text-graphite mt-1 text-[16px] leading-[26px] text-pretty">
                            {item.description}
                          </p>
                        </div>
                      ))}

                      <div className="border-rule flex min-h-[var(--hit)] flex-wrap items-center justify-between gap-2 border-t border-b py-3.5">
                        <div className="min-w-0">
                          <p className="text-ink text-[16px] leading-[24px] font-semibold">
                            {WORKSPACE_PREVIEW_DEMO.verifiedResource.title}
                          </p>
                          <p className="text-graphite mt-0.5 text-sm text-pretty">
                            {WORKSPACE_PREVIEW_DEMO.verifiedResource.detail}
                          </p>
                        </div>
                        <span className="text-pencil inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap">
                          <span>{WORKSPACE_PREVIEW_DEMO.verifiedResource.statusLabel}</span>
                          <ExternalArrowIcon />
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
                        <p className="text-graphite text-pretty">
                          Ready to test it? Try the Tutor or switch to Quiz.
                        </p>
                        <button
                          className="text-accent hover:text-accent-hover inline-flex min-h-[var(--hit)] cursor-pointer items-center text-sm font-medium underline underline-offset-4 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-8"
                          onClick={handleJumpToQuiz}
                          type="button"
                        >
                          Try the Quiz
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {activeTool.id === "tutor" ? (
                    <div className="space-y-4">
                      <div className="border-rule rounded-md border px-4 py-3">
                        <p className="text-pencil text-sm font-medium">You</p>
                        <p className="text-ink mt-1 text-[16px] leading-[26px] text-pretty">
                          {WORKSPACE_PREVIEW_DEMO.tutor.learnerQuestion}
                        </p>
                      </div>

                      <div className="border-rule bg-paper-2 rounded-md border px-4 py-3">
                        <p className="text-accent text-sm font-medium">Tutor</p>
                        <p className="text-ink mt-1 text-[16px] leading-[26px] text-pretty">
                          {WORKSPACE_PREVIEW_DEMO.tutor.tutorReply}
                        </p>
                      </div>

                      {askedAnalogy ? (
                        <m.div
                          animate={{ opacity: 1, y: 0 }}
                          className="border-rule bg-paper-2 rounded-md border px-4 py-3"
                          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                          transition={{
                            duration: shouldReduceMotion ? 0.12 : 0.2,
                            ease: KORA_EASE_OUT,
                          }}
                        >
                          <p className="text-accent text-sm font-medium">Tutor</p>
                          <p className="text-ink mt-1 text-[16px] leading-[26px] text-pretty">
                            {WORKSPACE_PREVIEW_DEMO.tutor.followUpReply}
                          </p>
                        </m.div>
                      ) : (
                        <div>
                          <button
                            className="border-rule-strong bg-paper text-ink hover:bg-paper-2 inline-flex min-h-[var(--hit)] cursor-pointer items-center rounded-md border px-3.5 py-2 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-9"
                            onClick={() => {
                              setAskedAnalogy(true);
                            }}
                            type="button"
                          >
                            {WORKSPACE_PREVIEW_DEMO.tutor.followUpPrompt}
                          </button>
                        </div>
                      )}

                      <div className="border-rule flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
                        <p className="text-pencil text-pretty">
                          {WORKSPACE_PREVIEW_DEMO.tutor.isolationNote}
                        </p>
                        {askedAnalogy ? (
                          <button
                            className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center text-sm font-medium underline underline-offset-4 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-8"
                            onClick={() => {
                              setAskedAnalogy(false);
                            }}
                            type="button"
                          >
                            Reset
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {activeTool.id === "quiz" ? (
                    <div className="space-y-4">
                      <p
                        className="text-ink text-[16px] leading-[24px] font-semibold text-pretty"
                        id={quizStemId}
                      >
                        {WORKSPACE_PREVIEW_DEMO.quiz.stem}
                      </p>

                      <fieldset aria-labelledby={quizStemId} className="m-0 border-0 p-0">
                        <legend className="sr-only">Quiz answer options</legend>

                        <div className="space-y-2">
                          {WORKSPACE_PREVIEW_DEMO.quiz.options.map((option) => {
                            const isSelected = selectedQuizOptionId === option.id;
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
                                  name={`${baseId}-quiz`}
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
                        {selectedQuizOption ? (
                          selectedQuizOption.correct ? (
                            <div className="bg-accent-wash flex flex-wrap items-center justify-between gap-3 rounded-md px-4 py-3.5">
                              <p className="text-ink text-[16px] leading-[24px] text-pretty">
                                {WORKSPACE_PREVIEW_DEMO.quiz.completionSummary}
                              </p>
                              <button
                                className="text-accent hover:text-accent-hover inline-flex min-h-[var(--hit)] shrink-0 cursor-pointer items-center text-sm font-medium underline underline-offset-4 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-8"
                                onClick={handleReplayDemo}
                                type="button"
                              >
                                Replay demo
                              </button>
                            </div>
                          ) : (
                            <div className="bg-alarm-wash rounded-md px-4 py-3.5">
                              <p className="text-alarm text-[16px] leading-[24px] text-pretty">
                                {selectedQuizOption.feedback}
                              </p>
                            </div>
                          )
                        ) : (
                          <p className="text-pencil text-sm">
                            {WORKSPACE_PREVIEW_DEMO.quiz.promptHint}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Right Column: Simple Progress Ledger */}
            <aside
              aria-label="Sample Path ledger"
              className="bg-paper flex flex-col gap-6 p-6 md:p-8"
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

                <WeekStrip className="mt-3" growThisWeek={justCompleted} streak={liveStreak} />

                <p aria-live="polite" className="mt-3 text-sm text-pretty">
                  {isCompleted ? (
                    <span className="text-accent font-medium">
                      This week counted in your Streak.
                    </span>
                  ) : (
                    <span className="text-pencil">Pass the Quiz to count this week.</span>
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
                        +{WORKSPACE_PREVIEW_DEMO.stepXp}
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2 py-3">
                  <dt className="text-graphite">Chapters</dt>
                  <dd className="text-ink font-mono font-medium tabular-nums">
                    {liveChaptersDone}/{WORKSPACE_PREVIEW_DEMO.totalChapters}
                  </dd>
                </div>
              </dl>

              <div className="flex items-start gap-3.5">
                <BadgeRing
                  key={isCompleted ? "earned" : "locked"}
                  closing={justCompleted}
                  earned={isCompleted}
                  glyph="numeral"
                  numeral={WORKSPACE_PREVIEW_DEMO.badge.numeral}
                  progress={{
                    done: currentStepsDone,
                    total: WORKSPACE_PREVIEW_DEMO.totalSteps,
                  }}
                  size={40}
                />
                <div className="min-w-0">
                  <p
                    className={cn(
                      "text-sm font-semibold",
                      isCompleted ? "text-accent" : "text-ink",
                    )}
                  >
                    {isCompleted
                      ? WORKSPACE_PREVIEW_DEMO.badge.earnedTitle
                      : WORKSPACE_PREVIEW_DEMO.badge.title}
                  </p>
                  <p className="text-graphite mt-0.5 text-sm text-pretty">
                    {isCompleted
                      ? WORKSPACE_PREVIEW_DEMO.badge.earnedDescription
                      : WORKSPACE_PREVIEW_DEMO.badge.lockedDescription}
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
