// THROWAWAY PROTOTYPE (#98): Shared primitives for Skill-Tree Path variants.
// Strictly uses DESIGN.md tokens, hairline rules, and GLOSSARY.md vocabulary.

import * as React from "react";
import { OverallProgress } from "@/features/progress/ui/overall-progress";
import type {
  ChapterStatus,
  DerivedChapter,
  DerivedSkillTreeState,
} from "@/features/progress/ui/prototype/skill-tree-prototype-data";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { cn } from "@/shared/lib/utils";
import { Disclosure } from "@/shared/ui/disclosure";

export function getChapterStatusLabel(status: ChapterStatus): string {
  switch (status) {
    case "completed":
      return "Completed";
    case "in-progress":
      return "In progress";
    case "available":
      return "Available";
    case "locked":
      return "Locked";
  }
}

export function ChapterStatusIcon({
  status,
  className,
}: {
  status: ChapterStatus;
  className?: string;
}) {
  if (status === "completed") {
    return (
      <svg
        aria-hidden="true"
        className={cn("text-accent size-4 shrink-0", className)}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m8.5 12.2 2.4 2.4 4.8-5" />
      </svg>
    );
  }

  if (status === "in-progress") {
    return (
      <svg
        aria-hidden="true"
        className={cn("text-accent size-4 shrink-0", className)}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" fill="currentColor" r="3.5" stroke="none" />
      </svg>
    );
  }

  if (status === "available") {
    return (
      <svg
        aria-hidden="true"
        className={cn("text-ink size-4 shrink-0", className)}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="9" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      className={cn("text-pencil size-4 shrink-0", className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <rect height="10" rx="2" width="14" x="5" y="11" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </svg>
  );
}

export function groupChaptersByTier(
  chapters: readonly DerivedChapter[],
): Array<{ depth: number; chapters: DerivedChapter[] }> {
  const byId = new Map<string, DerivedChapter>();
  for (const ch of chapters) {
    byId.set(ch.id, ch);
  }

  const depthMemo = new Map<string, number>();
  const visiting = new Set<string>();
  const getDepth = (id: string): number => {
    const cached = depthMemo.get(id);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(id)) {
      return 0;
    }
    visiting.add(id);
    const ch = byId.get(id);
    let maxParent = -1;
    if (ch) {
      for (const prereqId of ch.prerequisiteChapterIds) {
        if (byId.has(prereqId)) {
          maxParent = Math.max(maxParent, getDepth(prereqId));
        }
      }
    }
    visiting.delete(id);
    const d = maxParent + 1;
    depthMemo.set(id, d);
    return d;
  };

  const buckets = new Map<number, DerivedChapter[]>();
  for (const ch of chapters) {
    const d = getDepth(ch.id);
    const list = buckets.get(d) ?? [];
    list.push(ch);
    buckets.set(d, list);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([depth, items]) => ({
      depth,
      chapters: [...items].sort((a, b) => a.orderIndex - b.orderIndex),
    }));
}

export function getTierHeadingLabel(depth: number, count: number, totalTiers: number): string {
  if (totalTiers <= 1) {
    return "Path";
  }
  if (depth === 0) {
    return count > 1 ? "Entry tracks" : "Foundation";
  }
  if (depth === totalTiers - 1) {
    return "Capstone";
  }
  if (count > 1) {
    return `Tier ${depth + 1} (${count} parallel Branches)`;
  }
  return `Tier ${depth + 1}`;
}

export function PathPlanHeader({ state }: { state: DerivedSkillTreeState }) {
  const chapterWord = state.chapters.length === 1 ? "Chapter" : "Chapters";
  const stepWord = state.totals.total === 1 ? "Step" : "Steps";

  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          {state.preset.pathTitle}
        </h1>
        <p className="text-graphite mt-1 max-w-[65ch] text-pretty">
          {state.preset.pathDescription}{" "}
          <span className="text-pencil">
            <span className="font-mono font-medium tracking-normal tabular-nums">
              {state.chapters.length}
            </span>{" "}
            {chapterWord},{" "}
            <span className="font-mono font-medium tracking-normal tabular-nums">
              {state.totals.total}
            </span>{" "}
            {stepWord}.
          </span>
        </p>
        <div className="text-pencil mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span>
            <span className="text-ink font-mono font-medium tabular-nums">
              {state.totals.completedChapters}
            </span>{" "}
            completed
          </span>
          <span>
            <span className="text-accent font-mono font-medium tabular-nums">
              {state.totals.unlockedChapters - state.totals.completedChapters}
            </span>{" "}
            available
          </span>
          <span>
            <span className="font-mono font-medium tabular-nums">
              {state.totals.lockedChapters}
            </span>{" "}
            locked
          </span>
          <span>
            <span className="text-ink font-mono font-medium tabular-nums">
              {state.totals.xpEarned}/{state.totals.xpTotal}
            </span>{" "}
            XP
          </span>
        </div>
      </div>

      <OverallProgress
        className="w-full sm:w-[200px]"
        totals={{
          done: state.totals.done,
          total: state.totals.total,
          xp: state.totals.xpEarned,
          xpTotal: state.totals.xpTotal,
        }}
      />
    </div>
  );
}

export function PrerequisiteStrip({
  chapter,
  chapterById,
  onSelectChapter,
  showUnlocks = true,
}: {
  chapter: DerivedChapter;
  chapterById: Record<string, DerivedChapter>;
  onSelectChapter: (chapterId: string) => void;
  showUnlocks?: boolean;
}) {
  const prereqs = chapter.prerequisiteChapterIds
    .map((id) => chapterById[id])
    .filter((item): item is DerivedChapter => Boolean(item));
  const unlocks = chapter.unlocksChapterIds
    .map((id) => chapterById[id])
    .filter((item): item is DerivedChapter => Boolean(item));

  if (prereqs.length === 0 && (!showUnlocks || unlocks.length === 0)) {
    return null;
  }

  return (
    <div className="border-rule divide-rule flex flex-col divide-y border-y text-sm">
      {prereqs.length > 0 ? (
        <div className="flex items-start gap-3 py-1">
          <span className="text-pencil flex min-h-[var(--hit)] w-20 shrink-0 items-center text-xs md:min-h-7">
            {prereqs.length > 1 ? "Requires all" : "Requires"}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {prereqs.map((prereq) => (
              <button
                key={prereq.id}
                className="text-ink decoration-rule-strong hover:decoration-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs font-medium underline underline-offset-[3px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-7"
                onClick={() => {
                  onSelectChapter(prereq.id);
                }}
                type="button"
              >
                <ChapterStatusIcon className="size-3.5" status={prereq.status} />
                <span className="text-pretty">{prereq.title}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {showUnlocks && unlocks.length > 0 ? (
        <div className="flex items-start gap-3 py-1">
          <span className="text-pencil flex min-h-[var(--hit)] w-20 shrink-0 items-center text-xs md:min-h-7">
            Unlocks
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {unlocks.map((target) => (
              <button
                key={target.id}
                className="text-graphite hover:text-ink decoration-rule-strong hover:decoration-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs font-medium underline underline-offset-[3px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-7"
                onClick={() => {
                  onSelectChapter(target.id);
                }}
                type="button"
              >
                <ChapterStatusIcon className="size-3.5" status={target.status} />
                <span className="text-pretty">{target.title}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function PrototypeChapterDetail({
  chapter,
  chapterById,
  onSelectChapter,
  onToggleStep,
  showPrerequisites = true,
  compactHeader = false,
  hideHeader = false,
}: {
  chapter: DerivedChapter;
  chapterById: Record<string, DerivedChapter>;
  onSelectChapter: (chapterId: string) => void;
  onToggleStep: (stepId: string) => void;
  showPrerequisites?: boolean;
  compactHeader?: boolean;
  hideHeader?: boolean;
}) {
  const [summaryOpen, setSummaryOpen] = React.useState(false);

  const statusLabel = getChapterStatusLabel(chapter.status);
  const missingNames = chapter.missingPrereqIds
    .map((id) => chapterById[id]?.title)
    .filter((name): name is string => Boolean(name));

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {hideHeader ? (
        <p className="text-graphite text-sm text-pretty">
          {chapter.description}{" "}
          <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
            {chapter.xpEarned}/{chapter.xpTotal} XP
          </span>
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <ChapterStatusIcon status={chapter.status} />
                <span
                  className={cn(
                    "text-xs font-medium",
                    chapter.status === "in-progress" || chapter.status === "completed"
                      ? "text-accent"
                      : chapter.status === "available"
                        ? "text-ink"
                        : "text-pencil",
                  )}
                >
                  {statusLabel}
                </span>
                {chapter.branchLabel ? (
                  <span className="text-pencil text-xs">{chapter.branchLabel}</span>
                ) : null}
              </div>
              <h2
                className={cn(
                  "text-ink mt-1.5 font-semibold tracking-[-0.01em] text-balance",
                  compactHeader ? "text-base" : "text-lg",
                )}
              >
                {chapter.title}
              </h2>
            </div>

            <div className="shrink-0 text-right">
              <div className="text-ink font-mono text-sm font-medium tabular-nums">
                {chapter.done}/{chapter.total}
              </div>
              <div className="text-pencil font-mono text-xs tabular-nums">
                {chapter.xpEarned}/{chapter.xpTotal} XP
              </div>
            </div>
          </div>

          <p className="text-graphite text-sm text-pretty">{chapter.description}</p>

          <SegmentedProgress
            className="mt-1"
            done={chapter.done}
            label={`${chapter.title} progress`}
            showCount={false}
            total={chapter.total}
          />
        </div>
      )}

      {chapter.status === "locked" && !hideHeader ? (
        <div className="border-rule bg-paper-2 rounded-md border px-3.5 py-2.5 text-sm">
          <p className="text-ink font-medium">
            Locked ({chapter.satisfiedPrereqCount}/{chapter.totalPrereqCount} Prerequisites
            complete)
          </p>
          {missingNames.length > 0 ? (
            <p className="text-graphite mt-0.5 text-xs">
              Complete {missingNames.join(" and ")} to unlock new Steps in this Chapter.
            </p>
          ) : null}
        </div>
      ) : null}

      {showPrerequisites ? (
        <PrerequisiteStrip
          chapter={chapter}
          chapterById={chapterById}
          onSelectChapter={onSelectChapter}
        />
      ) : null}

      {chapter.summaryAvailable ? (
        <Disclosure
          key={chapter.id}
          className="border-rule border-b pb-1"
          onOpenChange={setSummaryOpen}
          open={summaryOpen}
          trigger={(open) => (
            <span className="flex items-center gap-2 text-sm font-medium">
              <svg
                aria-hidden="true"
                className={cn(
                  "size-3.5 shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                  open && "rotate-180",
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
              <span>Chapter Summary</span>
            </span>
          )}
        >
          <p className="text-graphite pb-3 text-sm text-pretty">{chapter.summaryPreview}</p>
        </Disclosure>
      ) : null}

      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h3 className="text-ink text-sm font-semibold">Steps</h3>
          <span className="text-pencil text-xs">Tap to toggle</span>
        </div>

        <ul className="border-rule list-none border-t p-0">
          {chapter.steps.map((step) => {
            const isCurrent = step.id === chapter.activeStepId;
            const isLocked = step.lockState === "locked";
            const canToggle = !isLocked;

            return (
              <li
                key={step.id}
                className={cn(
                  "grid min-h-12 grid-cols-[var(--hit)_28px_1fr_auto] items-start border-b transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                  isCurrent
                    ? "bg-accent-wash -mx-2 rounded-md border-transparent px-2"
                    : "border-rule",
                  isLocked && "opacity-60",
                )}
              >
                <span className="grid size-[var(--hit)] place-items-center">
                  {isLocked ? (
                    <span
                      aria-label={`"${step.title}" is locked`}
                      className="text-pencil grid size-[18px] place-items-center"
                      role="img"
                    >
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
                        <rect height="10" rx="2" width="14" x="5" y="11" />
                        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                      </svg>
                    </span>
                  ) : step.kind === "manual" ? (
                    <button
                      aria-label={
                        step.completed ? `Untick "${step.title}"` : `Tick off "${step.title}"`
                      }
                      aria-pressed={step.completed}
                      className="grid size-[var(--hit)] cursor-pointer place-items-center border-0 bg-transparent p-0"
                      onClick={() => {
                        onToggleStep(step.id);
                      }}
                      type="button"
                    >
                      <span
                        className={cn(
                          "grid size-[18px] place-items-center rounded-[4px] border-[1.5px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                          step.completed
                            ? "border-accent bg-accent text-on-accent"
                            : isCurrent
                              ? "border-accent bg-paper"
                              : "border-rule-strong bg-paper hover:border-ink",
                        )}
                      >
                        {step.completed ? (
                          <svg
                            aria-hidden="true"
                            className="size-3"
                            fill="none"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2.4}
                            viewBox="0 0 24 24"
                          >
                            <path d="m5 12.5 4.5 4.5L19 7.5" />
                          </svg>
                        ) : null}
                      </span>
                    </button>
                  ) : (
                    <button
                      aria-label={
                        step.completed ? `Reset Quiz "${step.title}"` : `Pass Quiz "${step.title}"`
                      }
                      aria-pressed={step.completed}
                      className="grid size-[var(--hit)] cursor-pointer place-items-center border-0 bg-transparent p-0"
                      onClick={() => {
                        onToggleStep(step.id);
                      }}
                      type="button"
                    >
                      <span
                        className={cn(
                          "grid size-[18px] place-items-center rounded-[4px] border-[1.5px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                          step.completed
                            ? "border-accent bg-accent text-on-accent"
                            : isCurrent
                              ? "border-accent bg-paper text-accent"
                              : "border-rule-strong bg-paper text-pencil hover:border-ink",
                        )}
                      >
                        {step.completed ? (
                          <svg
                            aria-hidden="true"
                            className="size-3"
                            fill="none"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2.4}
                            viewBox="0 0 24 24"
                          >
                            <path d="m5 12.5 4.5 4.5L19 7.5" />
                          </svg>
                        ) : (
                          <span className="size-1.5 rounded-full bg-current" />
                        )}
                      </span>
                    </button>
                  )}
                </span>

                <span
                  className={cn(
                    "pt-[13px] font-mono text-xs font-medium tracking-normal tabular-nums",
                    isCurrent ? "text-accent" : "text-pencil",
                  )}
                >
                  {step.number}
                </span>

                <div className="min-w-0 py-3">
                  <div
                    className={cn(
                      "text-base text-pretty",
                      step.completed
                        ? "text-graphite font-normal"
                        : isLocked
                          ? "text-graphite font-medium"
                          : "text-ink font-medium",
                    )}
                  >
                    {step.title}
                  </div>
                  <div className="text-pencil mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                    <span>
                      {step.kind === "quiz" ? "Quiz" : "Hands-on"},{" "}
                      <span className="font-mono tabular-nums">{step.estimatedMinutes}m</span>
                    </span>
                    {step.preservedWhileLocked ? (
                      <span className="text-accent font-medium">
                        Preserved while Chapter re-locked
                      </span>
                    ) : isLocked ? (
                      <span>Locked</span>
                    ) : step.kind === "quiz" && canToggle ? (
                      <button
                        className={cn(
                          "cursor-pointer border-0 bg-transparent p-0 text-xs font-medium underline-offset-4 hover:underline",
                          step.completed ? "text-graphite hover:text-ink" : "text-accent",
                        )}
                        onClick={() => {
                          onToggleStep(step.id);
                        }}
                        type="button"
                      >
                        {step.completed ? "Reset Quiz" : "Pass Quiz"}
                      </button>
                    ) : null}
                  </div>
                </div>

                <span
                  className={cn(
                    "pt-[13px] pl-3 text-right font-mono text-xs font-medium whitespace-nowrap tabular-nums",
                    isCurrent ? "text-accent" : "text-pencil",
                  )}
                >
                  {step.xp} XP
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
