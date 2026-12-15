import * as React from "react";
import {
  type PreviewToolTab,
  WORKSPACE_PREVIEW_TOPICS,
} from "@/features/landing/model/preview-fixtures";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { WeekStrip } from "@/features/streak/ui/week-strip";
import { cn } from "@/shared/lib/utils";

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

export function WorkspacePreview() {
  const baseId = React.useId();
  const [selectedTopicIndex, setSelectedTopicIndex] = React.useState(0);
  const [selectedToolIndex, setSelectedToolIndex] = React.useState(0);
  const topicTabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const toolTabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const activeTopic = WORKSPACE_PREVIEW_TOPICS[selectedTopicIndex] ?? WORKSPACE_PREVIEW_TOPICS[0];
  const activeTool = TOOL_TABS[selectedToolIndex] ?? TOOL_TABS[0];
  if (!activeTopic || !activeTool) return null;

  const activeTopicTabId = `${baseId}-topic-tab-${activeTopic.id}`;
  const topicPanelId = `${baseId}-topic-panel`;
  const activeToolTabId = `${baseId}-tool-tab-${activeTool.id}`;
  const toolPanelId = `${baseId}-tool-panel`;

  const handleTopicKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = nextIndexForKey(event.key, index, WORKSPACE_PREVIEW_TOPICS.length);
    if (nextIndex === null) return;
    event.preventDefault();
    setSelectedTopicIndex(nextIndex);
    topicTabRefs.current[nextIndex]?.focus();
  };

  const handleToolKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = nextIndexForKey(event.key, index, TOOL_TABS.length);
    if (nextIndex === null) return;
    event.preventDefault();
    setSelectedToolIndex(nextIndex);
    toolTabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="mt-10 md:mt-12" data-slot="workspace-preview">
      <div
        aria-label="Sample Path topics"
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap"
        role="tablist"
      >
        {WORKSPACE_PREVIEW_TOPICS.map((topic, index) => {
          const isSelected = index === selectedTopicIndex;
          return (
            <button
              key={topic.id}
              ref={(element) => {
                topicTabRefs.current[index] = element;
              }}
              aria-controls={topicPanelId}
              aria-selected={isSelected}
              className={cn(
                "min-h-[var(--hit)] cursor-pointer rounded-md border px-3.5 text-left text-sm font-medium transition-[background-color,border-color,color] duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-9",
                isSelected
                  ? "border-accent bg-accent-wash text-ink"
                  : "border-rule bg-paper text-graphite hover:border-rule-strong hover:bg-paper-2 hover:text-ink",
              )}
              id={`${baseId}-topic-tab-${topic.id}`}
              onClick={() => {
                setSelectedTopicIndex(index);
              }}
              onKeyDown={(event) => handleTopicKeyDown(event, index)}
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              type="button"
            >
              {topic.title}
            </button>
          );
        })}
      </div>

      <div
        aria-labelledby={activeTopicTabId}
        className="border-rule bg-paper mt-3 rounded-md border"
        id={topicPanelId}
        role="tabpanel"
      >
        <div
          key={activeTopic.id}
          className="content-reveal divide-rule grid grid-cols-1 divide-y md:grid-cols-[minmax(0,1fr)_264px] md:divide-x md:divide-y-0"
        >
          {/* Main Workspace Column */}
          <div className="min-w-0 p-4 md:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="min-w-0">
                <p className="text-pencil text-xs font-medium">{activeTopic.title}</p>
                <h2 className="text-ink mt-0.5 text-base font-semibold tracking-[-0.01em] text-balance md:text-lg">
                  {activeTopic.chapterTitle}
                </h2>
              </div>
              <span className="text-graphite text-xs whitespace-nowrap">
                <span className="text-ink font-mono font-medium tabular-nums">
                  {activeTopic.chapterDone}
                </span>{" "}
                of{" "}
                <span className="text-ink font-mono font-medium tabular-nums">
                  {activeTopic.chapterTotal}
                </span>{" "}
                Steps done
              </span>
            </div>

            <SegmentedProgress
              className="mt-3"
              done={activeTopic.chapterDone}
              label={`${activeTopic.chapterTitle} progress`}
              total={activeTopic.chapterTotal}
            />

            {/* Branching Prerequisite Unlock State */}
            <section
              aria-label="Branching Prerequisite unlock state"
              className="border-rule divide-rule mt-4 grid grid-cols-1 divide-y border-t border-b sm:grid-cols-3 sm:divide-x sm:divide-y-0"
            >
              <div className="py-3 sm:pr-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-pencil text-xs">Prerequisite</span>
                  <span className="text-accent inline-flex items-center gap-1 text-xs font-medium">
                    <svg
                      aria-hidden="true"
                      className="size-3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.6}
                      viewBox="0 0 24 24"
                    >
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                    Complete
                  </span>
                </div>
                <p className="text-ink mt-1 text-xs font-medium text-pretty">
                  {activeTopic.prerequisiteTitle}
                </p>
              </div>

              <div className="py-3 sm:px-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-pencil text-xs">Branches</span>
                  <span className="text-ink text-xs font-medium">Unlocked</span>
                </div>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {activeTopic.branches.map((branch, branchIndex) => (
                    <li key={branch.id} className="flex items-baseline gap-1.5">
                      <span
                        className={cn(
                          "font-mono text-xs font-medium tabular-nums",
                          branchIndex === 0 ? "text-accent" : "text-graphite",
                        )}
                      >
                        {branch.label}
                      </span>
                      <span className="text-ink truncate">{branch.title}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="py-3 sm:pl-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-pencil text-xs">Dependent</span>
                  <span className="text-pencil text-xs font-medium">Locked</span>
                </div>
                <p className="text-graphite mt-1 text-xs font-medium text-pretty">
                  <span className="font-mono tabular-nums">
                    {activeTopic.dependentChapter.label}
                  </span>{" "}
                  {activeTopic.dependentChapter.title}
                </p>
                <p className="text-pencil mt-0.5 text-xs">
                  {activeTopic.dependentChapter.prerequisiteNote}
                </p>
              </div>
            </section>

            {/* Focal --accent-wash Next Step */}
            <div
              className="bg-accent-wash border-rule mt-4 rounded-md border p-4"
              data-slot="preview-next-step"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="text-accent font-medium">Next Step</span>
                  <span
                    aria-hidden="true"
                    className="border-rule-strong inline-block h-3 border-l"
                  />
                  <span className="text-ink">
                    Step{" "}
                    <span className="font-mono font-medium tabular-nums">
                      {activeTopic.nextStep.number}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="border-rule-strong inline-block h-3 border-l"
                  />
                  <span className="text-graphite">{activeTopic.nextStep.mode}</span>
                </div>
                <span className="text-accent font-medium whitespace-nowrap">
                  <span className="font-mono tabular-nums">+{activeTopic.nextStep.xp}</span> XP
                </span>
              </div>

              <h3 className="text-ink mt-2 text-base font-semibold tracking-[-0.01em] text-balance">
                {activeTopic.nextStep.title}
              </h3>

              <p className="text-graphite mt-1.5 text-sm text-pretty">
                {activeTopic.nextStep.studyBrief}
              </p>

              <div className="border-rule mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs">
                <span className="text-ink font-medium">{activeTopic.nextStep.resourceTitle}</span>
                <span className="text-pencil">{activeTopic.nextStep.resourceDomain}</span>
              </div>
            </div>

            {/* Switchable Study Guide / Tutor / Quiz preview tabs */}
            <div className="mt-4">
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
                        "-mb-px min-h-[var(--hit)] cursor-pointer border-b-2 px-3 text-xs font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-9 md:text-sm",
                        isSelected
                          ? "border-accent text-ink"
                          : "border-transparent text-graphite hover:text-ink",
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
                      {tool.label}
                    </button>
                  );
                })}
              </div>

              <div
                aria-labelledby={activeToolTabId}
                className="pt-3.5"
                id={toolPanelId}
                role="tabpanel"
              >
                <div
                  key={`${activeTopic.id}-${activeTool.id}`}
                  className="content-reveal space-y-2.5 text-sm"
                >
                  {activeTool.id === "study-guide" ? (
                    <>
                      <p className="text-ink font-medium text-pretty">
                        {activeTopic.tools.studyGuide.heading}
                      </p>
                      <p className="text-graphite text-pretty">
                        {activeTopic.tools.studyGuide.concept}
                      </p>
                      <p className="border-rule border-t pt-2.5 text-xs text-pretty">
                        <span className="text-ink font-medium">Worked practice: </span>
                        <span className="text-graphite">
                          {activeTopic.tools.studyGuide.workedExample}
                        </span>
                      </p>
                      <p className="text-pencil text-xs text-pretty">
                        <span className="text-ink font-medium">Common pitfall: </span>
                        {activeTopic.tools.studyGuide.pitfall}
                      </p>
                    </>
                  ) : null}

                  {activeTool.id === "tutor" ? (
                    <>
                      <div className="border-rule border-b pb-2.5">
                        <p className="text-pencil text-xs font-medium">Learner</p>
                        <p className="text-ink mt-0.5 text-sm text-pretty">
                          {activeTopic.tools.tutor.learnerQuestion}
                        </p>
                      </div>
                      <div className="pt-0.5">
                        <p className="text-accent text-xs font-medium">Step Tutor</p>
                        <p className="text-graphite mt-0.5 text-sm text-pretty">
                          {activeTopic.tools.tutor.tutorReply}
                        </p>
                      </div>
                      <p className="text-pencil border-rule border-t pt-2 text-xs">
                        {activeTopic.tools.tutor.groundingNote}
                      </p>
                    </>
                  ) : null}

                  {activeTool.id === "quiz" ? (
                    <>
                      <p className="text-ink font-medium text-pretty">
                        {activeTopic.tools.quiz.stem}
                      </p>
                      <ul className="space-y-1.5">
                        {activeTopic.tools.quiz.options.map((option) => (
                          <li
                            key={option.label}
                            className={cn(
                              "flex items-start gap-2 rounded-md border px-3 py-2 text-xs",
                              option.selected
                                ? "border-accent bg-accent-wash text-ink"
                                : "border-rule bg-paper text-graphite",
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "mt-0.5 inline-block size-3 shrink-0 rounded-full border",
                                option.selected
                                  ? "border-accent bg-accent"
                                  : "border-rule-strong bg-paper",
                              )}
                            />
                            <span className="text-pretty">{option.label}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="text-pencil text-xs font-medium">
                        {activeTopic.tools.quiz.passCriteria}
                      </p>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* Right Ledger Rail */}
          <aside
            aria-label="Sample Path ledger"
            className="flex flex-col justify-between gap-6 p-4 md:p-6"
          >
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-ink text-sm font-semibold tracking-[-0.01em]">Weekly Streak</h3>
                <span className="text-ink text-xs">
                  <span className="font-mono font-medium tabular-nums">
                    {activeTopic.ledger.streak.current}
                  </span>{" "}
                  weeks
                </span>
              </div>
              <WeekStrip className="mt-3" streak={activeTopic.ledger.streak} />
            </div>

            <dl className="border-rule divide-rule divide-y border-t text-sm">
              <div className="flex items-baseline justify-between gap-2 py-2.5">
                <dt className="text-graphite">Path XP</dt>
                <dd className="text-ink font-medium">
                  <span className="font-mono tabular-nums">{activeTopic.ledger.pathXp}</span> XP
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2 py-2.5">
                <dt className="text-graphite">Chapters</dt>
                <dd className="text-ink font-mono font-medium tabular-nums">
                  {activeTopic.ledger.chaptersDone}/{activeTopic.ledger.chaptersTotal}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2 py-2.5">
                <dt className="text-graphite">Verified Resources</dt>
                <dd className="text-ink font-medium">
                  <span className="font-mono tabular-nums">
                    {activeTopic.ledger.verifiedResources}
                  </span>{" "}
                  links
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      </div>
    </div>
  );
}
