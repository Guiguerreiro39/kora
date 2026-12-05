import * as React from "react";
import { isChapterReached } from "@/features/progress/model/selectors";
import { ChapterSummaryPanel } from "@/features/progress/ui/chapter-summary-panel";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { StepRow, type StepRowState } from "@/features/progress/ui/step-row";
import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { cn } from "@/shared/lib/utils";
import { DisclosurePanel } from "@/shared/ui/disclosure";

export interface PhaseSectionProps {
  pathId: string;
  chapter: ChapterView;
  currentStepId: string | null;
  forceOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  timeZone?: string;
}

function getStepRowState(step: StepView, currentStepId: string | null): StepRowState {
  if (step.completedAt !== null) {
    return "done";
  }
  if (step.id === currentStepId) {
    return "cur";
  }
  return "todo";
}

export function PhaseSection({
  pathId,
  chapter,
  currentStepId,
  forceOpen = false,
  open: controlledOpen,
  onOpenChange,
  timeZone,
}: PhaseSectionProps) {
  const headingId = React.useId();
  const stepsPanelId = React.useId();
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(chapter.isCurrent);
  const isControlled = controlledOpen !== undefined;
  const expanded = isControlled ? controlledOpen : uncontrolledOpen;
  const isOpen = chapter.isCurrent || forceOpen || expanded;
  const reached = isChapterReached(chapter);
  const stepCountLabel = `${chapter.steps.length} ${chapter.steps.length === 1 ? "Step" : "Steps"}`;

  const toggleExpanded = () => {
    const next = !expanded;
    if (!isControlled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <section
      aria-labelledby={headingId}
      className={cn("mt-8 border-t first-of-type:mt-6", isOpen ? "border-ink" : "border-rule")}
    >
      <div
        className={cn(
          "grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1",
          isOpen ? "py-3" : reached ? "pt-3 pb-0" : "pt-3 pb-2",
        )}
      >
        <h2
          className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance"
          id={headingId}
        >
          <span className="text-pencil mr-2 font-mono text-sm font-medium tracking-normal tabular-nums">
            {chapter.number}
          </span>
          {chapter.title}
        </h2>
        <span className="text-graphite text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {chapter.done}/{chapter.total}
        </span>
        <p className="text-graphite col-span-full text-sm">
          {chapter.description ? (
            <>
              {chapter.description}{" "}
              <span className="text-pencil font-mono font-medium tracking-normal tabular-nums">
                {chapter.xpTotal} XP
              </span>
            </>
          ) : (
            <span className="font-mono font-medium tracking-normal tabular-nums">
              {chapter.xpTotal} XP
            </span>
          )}
        </p>
        <SegmentedProgress
          className="col-span-full mt-1"
          compact={!isOpen}
          done={chapter.done}
          label={`Chapter ${chapter.number} progress`}
          showCount={false}
          total={chapter.total}
        />
      </div>
      <ChapterSummaryPanel chapter={chapter} pathId={pathId} timeZone={timeZone} />
      {!chapter.isCurrent && !forceOpen ? (
        <button
          aria-controls={stepsPanelId}
          aria-expanded={expanded}
          className="border-rule text-graphite hover:text-ink flex min-h-[var(--hit)] w-full cursor-pointer items-center gap-2 border-x-0 border-t-0 border-b bg-transparent p-0 text-left text-sm transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
          onClick={toggleExpanded}
          type="button"
        >
          <svg
            aria-hidden="true"
            className={cn(
              "size-[14px] shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.6}
            viewBox="0 0 24 24"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
          {expanded ? `Hide ${stepCountLabel}` : `Show ${stepCountLabel}`}
        </button>
      ) : null}
      <DisclosurePanel id={stepsPanelId} open={isOpen}>
        <ul className="list-none p-0">
          {chapter.steps.map((step) => (
            <StepRow
              key={step.id}
              pathId={pathId}
              state={getStepRowState(step, currentStepId)}
              step={step}
              timeZone={timeZone}
            />
          ))}
        </ul>
      </DisclosurePanel>
    </section>
  );
}
