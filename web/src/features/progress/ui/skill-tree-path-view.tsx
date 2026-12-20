import * as React from "react";
import { isChapterReached } from "@/features/progress/model/selectors";
import { ChapterSummaryPanel } from "@/features/progress/ui/chapter-summary-panel";
import { OverallProgress } from "@/features/progress/ui/overall-progress";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { StepRow, type StepRowState } from "@/features/progress/ui/step-row";
import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import { hasNavigationModifier } from "@/shared/lib/keyboard";
import {
  computeDependencyLineage,
  computeSugiyamaLayout,
  groupChaptersByTier,
  SKILL_TREE_LAYER_GAP,
  SKILL_TREE_NODE_HEIGHT,
  SKILL_TREE_NODE_WIDTH,
  SKILL_TREE_PADDING,
  SKILL_TREE_SIBLING_GAP,
} from "@/shared/lib/skill-tree-layout";
import { cn } from "@/shared/lib/utils";
import { DisclosurePanel } from "@/shared/ui/disclosure";
import { DraftingFrame } from "@/shared/ui/drafting-frame";

export type DerivedChapterStatus = "completed" | "in-progress" | "available" | "locked";

interface DerivedChapterNode {
  chapter: ChapterView;
  status: DerivedChapterStatus;
  frontierStepId: string | null;
  xpEarned: number;
  satisfiedPrereqCount: number;
  totalPrereqCount: number;
  missingPrereqIds: string[];
  unlocksChapterIds: string[];
}

export interface SkillTreePathViewProps {
  progress: PathProgressView;
  requestedChapterId?: string | null;
  onSelectChapter?: (chapterId: string) => void;
  timeZone?: string;
}

function getChapterStatusLabel(status: DerivedChapterStatus): string {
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

function ChapterStatusIcon({
  status,
  className,
}: {
  status: DerivedChapterStatus;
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

function buildDerivedNodes(progress: PathProgressView): {
  nodes: DerivedChapterNode[];
  byId: Record<string, DerivedChapterNode>;
  completedCount: number;
  availableCount: number;
  lockedCount: number;
} {
  const ordered = [...progress.chapters].sort((a, b) => a.orderIndex - b.orderIndex);
  const completedSet = new Set(
    ordered.filter((ch) => ch.total > 0 && ch.done >= ch.total).map((ch) => ch.id),
  );
  const frontierStepByChapter = new Map<string, string>();
  const frontiers =
    progress.activeFrontiers && progress.activeFrontiers.length > 0
      ? progress.activeFrontiers
      : progress.current
        ? [progress.current]
        : [];
  for (const frontier of frontiers) {
    frontierStepByChapter.set(frontier.chapterId, frontier.stepId);
  }

  const unlocksByChapter = new Map<string, string[]>();
  for (const ch of ordered) {
    unlocksByChapter.set(ch.id, []);
  }
  for (const ch of ordered) {
    for (const prereqId of ch.prerequisiteChapterIds) {
      unlocksByChapter.get(prereqId)?.push(ch.id);
    }
  }

  const byId: Record<string, DerivedChapterNode> = {};
  const nodes: DerivedChapterNode[] = [];
  let completedCount = 0;
  let availableCount = 0;
  let lockedCount = 0;

  for (const chapter of ordered) {
    const isCompleted = completedSet.has(chapter.id);
    const isLocked = chapter.lockState === "locked";
    const status: DerivedChapterStatus = isLocked
      ? "locked"
      : isCompleted
        ? "completed"
        : chapter.done > 0 || chapter.isCurrent
          ? "in-progress"
          : "available";

    if (status === "completed") {
      completedCount += 1;
    } else if (status === "locked") {
      lockedCount += 1;
    } else {
      availableCount += 1;
    }

    const satisfiedPrereqCount = chapter.prerequisiteChapterIds.filter((pid) =>
      completedSet.has(pid),
    ).length;
    const missingPrereqIds = chapter.prerequisiteChapterIds.filter((pid) => !completedSet.has(pid));
    const xpEarned = chapter.steps.reduce(
      (sum, step) => (step.completedAt !== null ? sum + step.xp : sum),
      0,
    );

    const node: DerivedChapterNode = {
      chapter,
      status,
      frontierStepId: frontierStepByChapter.get(chapter.id) ?? null,
      xpEarned,
      satisfiedPrereqCount,
      totalPrereqCount: chapter.prerequisiteChapterIds.length,
      missingPrereqIds,
      unlocksChapterIds: unlocksByChapter.get(chapter.id) ?? [],
    };
    byId[chapter.id] = node;
    nodes.push(node);
  }

  return { nodes, byId, completedCount, availableCount, lockedCount };
}

function PrerequisiteStrip({
  node,
  byId,
  onSelectChapter,
}: {
  node: DerivedChapterNode;
  byId: Record<string, DerivedChapterNode>;
  onSelectChapter: (chapterId: string) => void;
}) {
  const prereqs = node.chapter.prerequisiteChapterIds
    .map((id) => byId[id])
    .filter((item): item is DerivedChapterNode => Boolean(item));
  const unlocks = node.unlocksChapterIds
    .map((id) => byId[id])
    .filter((item): item is DerivedChapterNode => Boolean(item));

  if (prereqs.length === 0 && unlocks.length === 0) {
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
                key={prereq.chapter.id}
                className="text-ink decoration-rule-strong hover:decoration-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs font-medium underline underline-offset-[3px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-7"
                onClick={() => {
                  onSelectChapter(prereq.chapter.id);
                }}
                type="button"
              >
                <ChapterStatusIcon className="size-3.5" status={prereq.status} />
                <span className="text-pretty">{prereq.chapter.title}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {unlocks.length > 0 ? (
        <div className="flex items-start gap-3 py-1">
          <span className="text-pencil flex min-h-[var(--hit)] w-20 shrink-0 items-center text-xs md:min-h-7">
            Unlocks
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {unlocks.map((target) => (
              <button
                key={target.chapter.id}
                className="text-graphite hover:text-ink decoration-rule-strong hover:decoration-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs font-medium underline underline-offset-[3px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-7"
                onClick={() => {
                  onSelectChapter(target.chapter.id);
                }}
                type="button"
              >
                <ChapterStatusIcon className="size-3.5" status={target.status} />
                <span className="text-pretty">{target.chapter.title}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ChapterInspector({
  pathId,
  node,
  byId,
  onSelectChapter,
  compactHeader = false,
  hideHeader = false,
  timeZone,
}: {
  pathId: string;
  node: DerivedChapterNode;
  byId: Record<string, DerivedChapterNode>;
  onSelectChapter: (chapterId: string) => void;
  compactHeader?: boolean;
  hideHeader?: boolean;
  timeZone?: string;
}) {
  const { chapter, status } = node;
  const statusLabel = getChapterStatusLabel(status);
  const missingNames = node.missingPrereqIds
    .map((id) => byId[id]?.chapter.title)
    .filter((name): name is string => Boolean(name));
  const chapterIsLocked = status === "locked";
  const hasPreservedCompletions = chapterIsLocked && chapter.done > 0;
  const reached = isChapterReached(chapter);

  const orderedSteps = React.useMemo(
    () => [...chapter.steps].sort((a, b) => a.orderIndex - b.orderIndex),
    [chapter.steps],
  );

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {hideHeader ? (
        <p className="text-graphite text-sm text-pretty">
          {chapter.description}{" "}
          <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
            {node.xpEarned}/{chapter.xpTotal} XP
          </span>
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <ChapterStatusIcon status={status} />
                <span
                  className={cn(
                    "text-xs font-medium",
                    status === "in-progress" || status === "completed"
                      ? "text-accent"
                      : status === "available"
                        ? "text-ink"
                        : "text-pencil",
                  )}
                >
                  {statusLabel}
                </span>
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
                {node.xpEarned}/{chapter.xpTotal} XP
              </div>
            </div>
          </div>

          {chapter.description ? (
            <p className="text-graphite text-sm text-pretty">{chapter.description}</p>
          ) : null}

          <SegmentedProgress
            className="mt-1"
            done={chapter.done}
            label={`${chapter.title} progress`}
            showCount={false}
            total={chapter.total}
          />
        </div>
      )}

      {chapterIsLocked && !hideHeader ? (
        <div className="border-rule bg-paper-2 rounded-md border px-3.5 py-2.5 text-sm">
          <p className="text-ink font-medium">
            Locked ({node.satisfiedPrereqCount}/{node.totalPrereqCount} Prerequisites complete)
          </p>
          {missingNames.length > 0 ? (
            <p className="text-graphite mt-0.5 text-xs text-pretty">
              Complete {missingNames.join(" & ")} to unlock remaining Steps in {chapter.title}.
            </p>
          ) : null}
          {hasPreservedCompletions ? (
            <p className="text-accent mt-1.5 text-xs font-medium text-pretty">
              {chapter.done} prior {chapter.done === 1 ? "Completion" : "Completions"} preserved
              until Prerequisites are restored.
            </p>
          ) : null}
        </div>
      ) : null}

      {chapterIsLocked && hideHeader && hasPreservedCompletions ? (
        <div className="border-rule bg-paper-2 rounded-md border px-3 py-2 text-xs">
          <p className="text-accent font-medium text-pretty">
            {chapter.done} prior {chapter.done === 1 ? "Completion" : "Completions"} preserved while
            Chapter Prerequisites are incomplete.
          </p>
        </div>
      ) : null}

      <PrerequisiteStrip byId={byId} node={node} onSelectChapter={onSelectChapter} />

      {reached ? (
        <ChapterSummaryPanel chapter={chapter} pathId={pathId} timeZone={timeZone} />
      ) : null}

      <ul className="divide-rule divide-y">
        {orderedSteps.map((step) => {
          const rowState: StepRowState =
            step.completedAt !== null
              ? "done"
              : step.id === node.frontierStepId && !chapterIsLocked
                ? "cur"
                : "todo";
          return (
            <StepRow
              key={step.id}
              chapterLocked={chapterIsLocked}
              contained
              pathId={pathId}
              state={rowState}
              step={step}
              timeZone={timeZone}
            />
          );
        })}
      </ul>
    </div>
  );
}

function TreeNodeButton({
  node,
  x,
  y,
  width,
  height,
  isSelected,
  isFocusedByLineage,
  isDimmed,
  tabIndex,
  buttonRef,
  onSelect,
  onHover,
  onKeyDown,
}: {
  node: DerivedChapterNode;
  x: number;
  y: number;
  width: number;
  height: number;
  isSelected: boolean;
  isFocusedByLineage: boolean;
  isDimmed: boolean;
  tabIndex: number;
  buttonRef: (el: HTMLButtonElement | null) => void;
  onSelect: () => void;
  onHover: (hovering: boolean) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const statusId = React.useId();
  const { chapter, status } = node;
  const statusLabel = getChapterStatusLabel(status);

  return (
    <button
      ref={buttonRef}
      aria-describedby={statusId}
      aria-pressed={isSelected}
      className={cn(
        "absolute flex cursor-pointer flex-col justify-between rounded-md border px-3 py-2.5 text-left transition-[background-color,border-color,opacity,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100",
        isSelected
          ? "border-accent bg-accent-wash text-ink"
          : status === "locked"
            ? "border-rule bg-paper-2 text-graphite hover:border-rule-strong"
            : status === "completed"
              ? "border-rule-strong bg-paper text-ink hover:bg-paper-2"
              : "border-ink/40 bg-paper text-ink hover:border-ink hover:bg-paper-2",
        isFocusedByLineage && !isSelected && "border-accent-border",
        isDimmed && "opacity-45",
      )}
      data-slot="skill-tree-node"
      onClick={onSelect}
      onKeyDown={onKeyDown}
      onMouseEnter={() => {
        onHover(true);
      }}
      onMouseLeave={() => {
        onHover(false);
      }}
      style={{
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${height}px`,
      }}
      tabIndex={tabIndex}
      type="button"
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <ChapterStatusIcon className="size-3.5" status={status} />
          <span
            className={cn(
              "text-xs font-medium",
              status === "in-progress" || status === "completed"
                ? "text-accent"
                : status === "available"
                  ? "text-ink"
                  : "text-pencil",
            )}
          >
            {statusLabel}
          </span>
        </span>
        <span className="text-pencil font-mono text-xs font-medium tabular-nums">
          {chapter.done}/{chapter.total}
        </span>
      </div>

      <span className="text-ink line-clamp-2 text-sm leading-[18px] font-medium">
        {chapter.title}
      </span>

      <div className="w-full">
        {status === "locked" ? (
          <div className="text-pencil flex items-center justify-between text-xs">
            <span>{chapter.done > 0 ? "Preserved" : "Prerequisites"}</span>
            <span className="font-mono tabular-nums">
              {node.satisfiedPrereqCount}/{node.totalPrereqCount}
            </span>
          </div>
        ) : (
          <SegmentedProgress
            className="mt-0"
            compact
            done={chapter.done}
            label={`${chapter.title} progress`}
            showCount={false}
            total={chapter.total}
          />
        )}
      </div>

      <span className="sr-only" id={statusId}>
        {statusLabel}, {chapter.done} of {chapter.total} Steps complete.
      </span>
    </button>
  );
}

export function SkillTreePathView({
  progress,
  requestedChapterId,
  onSelectChapter,
  timeZone,
}: SkillTreePathViewProps) {
  const { nodes, byId, completedCount, availableCount, lockedCount } = React.useMemo(
    () => buildDerivedNodes(progress),
    [progress],
  );

  const validRequestedId =
    requestedChapterId && byId[requestedChapterId] ? requestedChapterId : null;
  const fallbackDesktopId = progress.current?.chapterId ?? nodes[0]?.chapter.id ?? "";

  const [selectedId, setSelectedId] = React.useState<string>(
    () => validRequestedId ?? fallbackDesktopId,
  );
  const [hoveredChapterId, setHoveredChapterId] = React.useState<string | null>(null);
  const [mobileExpandedId, setMobileExpandedId] = React.useState<string | null>(
    () => validRequestedId,
  );
  const nodeRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});

  React.useEffect(() => {
    if (validRequestedId) {
      setSelectedId(validRequestedId);
      setMobileExpandedId(validRequestedId);
    }
  }, [validRequestedId]);

  const resolvedSelectedId = byId[selectedId] ? selectedId : fallbackDesktopId;
  const selectedNode = byId[resolvedSelectedId] ?? nodes[0];

  const handleSelectChapter = React.useCallback(
    (chapterId: string) => {
      setSelectedId(chapterId);
      onSelectChapter?.(chapterId);
    },
    [onSelectChapter],
  );

  const layout = React.useMemo(
    () =>
      computeSugiyamaLayout({
        nodes: progress.chapters.map((ch) => ({
          id: ch.id,
          orderIndex: ch.orderIndex,
          prerequisiteIds: ch.prerequisiteChapterIds,
        })),
        direction: "TB",
        nodeWidth: SKILL_TREE_NODE_WIDTH,
        nodeHeight: SKILL_TREE_NODE_HEIGHT,
        layerGap: SKILL_TREE_LAYER_GAP,
        siblingGap: SKILL_TREE_SIBLING_GAP,
        padding: SKILL_TREE_PADDING,
      }),
    [progress.chapters],
  );

  const focusId = hoveredChapterId ?? selectedNode?.chapter.id ?? null;
  const lineage = React.useMemo(
    () =>
      computeDependencyLineage(
        progress.chapters.map((ch) => ({
          id: ch.id,
          orderIndex: ch.orderIndex,
          prerequisiteIds: ch.prerequisiteChapterIds,
        })),
        focusId,
      ),
    [progress.chapters, focusId],
  );

  const tiers = React.useMemo(
    () =>
      groupChaptersByTier(
        nodes.map((node) => ({
          id: node.chapter.id,
          orderIndex: node.chapter.orderIndex,
          prerequisiteChapterIds: node.chapter.prerequisiteChapterIds,
          node,
        })),
      ),
    [nodes],
  );

  const handleNodeKeyDown = React.useCallback(
    (chapterId: string, event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.defaultPrevented || hasNavigationModifier(event)) {
        return;
      }
      const pos = layout.nodes[chapterId];
      if (!pos) {
        return;
      }
      const currentLayer = layout.layers[pos.depth];
      if (!currentLayer) {
        return;
      }

      let targetId: string | undefined;
      if (event.key === "ArrowRight") {
        const nextIdx = Math.min(currentLayer.nodeIds.length - 1, pos.indexInLayer + 1);
        targetId = currentLayer.nodeIds[nextIdx];
      } else if (event.key === "ArrowLeft") {
        const prevIdx = Math.max(0, pos.indexInLayer - 1);
        targetId = currentLayer.nodeIds[prevIdx];
      } else if (event.key === "ArrowDown") {
        const nextLayer = layout.layers[pos.depth + 1];
        if (nextLayer && nextLayer.nodeIds.length > 0) {
          const mappedIdx = Math.min(nextLayer.nodeIds.length - 1, pos.indexInLayer);
          targetId = nextLayer.nodeIds[mappedIdx];
        }
      } else if (event.key === "ArrowUp") {
        const prevLayer = layout.layers[pos.depth - 1];
        if (prevLayer && prevLayer.nodeIds.length > 0) {
          const mappedIdx = Math.min(prevLayer.nodeIds.length - 1, pos.indexInLayer);
          targetId = prevLayer.nodeIds[mappedIdx];
        }
      } else if (event.key === "Home") {
        targetId = layout.layers[0]?.nodeIds[0];
      } else if (event.key === "End") {
        const lastLayer = layout.layers[layout.layers.length - 1];
        targetId = lastLayer?.nodeIds[lastLayer.nodeIds.length - 1];
      }

      if (targetId && targetId !== chapterId) {
        event.preventDefault();
        handleSelectChapter(targetId);
        nodeRefs.current[targetId]?.focus();
      }
    },
    [handleSelectChapter, layout],
  );

  if (!selectedNode) {
    return null;
  }

  const chapterWord = progress.chapters.length === 1 ? "Chapter" : "Chapters";
  const stepWord = progress.totals.total === 1 ? "Step" : "Steps";

  return (
    <div
      className="content-reveal wide:min-h-0 wide:flex-1 wide:pb-0 flex flex-col gap-6 pb-8"
      data-viewport-lock="wide"
    >
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
            {progress.path.title}
          </h1>
          <p className="text-graphite mt-1 max-w-[65ch] text-pretty">
            {progress.path.description}{" "}
            <span className="text-pencil">
              <span className="font-mono font-medium tracking-normal tabular-nums">
                {progress.chapters.length}
              </span>{" "}
              {chapterWord},{" "}
              <span className="font-mono font-medium tracking-normal tabular-nums">
                {progress.totals.total}
              </span>{" "}
              {stepWord}.
            </span>
          </p>
          <div className="text-pencil mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span>
              <span className="text-ink font-mono font-medium tabular-nums">{completedCount}</span>{" "}
              completed
            </span>
            <span>
              <span className="text-accent font-mono font-medium tabular-nums">
                {availableCount}
              </span>{" "}
              available
            </span>
            <span>
              <span className="font-mono font-medium tabular-nums">{lockedCount}</span> locked
            </span>
            <span>
              <span className="text-ink font-mono font-medium tabular-nums">
                {progress.totals.xp}/{progress.totals.xpTotal}
              </span>{" "}
              XP
            </span>
          </div>
        </div>

        <OverallProgress className="w-full sm:w-[200px]" totals={progress.totals} />
      </div>

      {/* Desktop >= 768px: Top-Down Sugiyama DAG + Independent Scroll Split (wide) / Inline Inspector below (768-1119px) */}
      <div className="border-rule wide:min-h-0 wide:flex-1 wide:flex-row wide:items-stretch wide:gap-8 hidden border-t pt-6 md:flex md:flex-col md:gap-6">
        <div className="wide:flex wide:min-h-0 wide:flex-col min-w-0 flex-1">
          <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-graphite">
              Select any Chapter to inspect Steps. Parallel Branches can be taken in any order.
            </span>
            <div className="text-pencil flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="bg-accent inline-block h-[2px] w-4" />
                <span>Satisfied</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="border-rule-strong inline-block h-0 w-4 border-t border-dashed"
                />
                <span>Prerequisite pending</span>
              </span>
            </div>
          </div>

          <DraftingFrame
            className="wide:flex wide:min-h-0 wide:flex-1 wide:flex-col"
            draftingGrid
            tone="paper"
          >
            <div className="scroll-fade-x wide:min-h-0 wide:flex-1 wide:overflow-auto wide:overscroll-contain overflow-x-auto pb-2">
              <section
                aria-label="Path skill tree"
                className="relative mx-auto"
                style={{
                  width: `${layout.width}px`,
                  height: `${layout.height}px`,
                }}
              >
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  height={layout.height}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  width={layout.width}
                >
                  {layout.edges.map((edge) => {
                    const fromNode = byId[edge.fromId];
                    const satisfied = fromNode?.status === "completed";
                    const inLineage =
                      edge.fromId === focusId ||
                      edge.toId === focusId ||
                      (lineage.ancestorIds.has(edge.fromId) &&
                        (lineage.ancestorIds.has(edge.toId) || edge.toId === focusId));
                    const strokeColor = satisfied ? "var(--accent)" : "var(--rule-strong)";

                    return (
                      <g key={edge.id} style={{ opacity: inLineage ? 1 : 0.28 }}>
                        <path
                          d={edge.path}
                          fill="none"
                          stroke={strokeColor}
                          strokeDasharray={satisfied ? undefined : "4 4"}
                          strokeWidth={inLineage ? 1.8 : 1.3}
                        />
                        <circle
                          cx={edge.toPoint.x}
                          cy={edge.toPoint.y - 1}
                          fill={strokeColor}
                          r={2.5}
                        />
                      </g>
                    );
                  })}
                </svg>

                {nodes.map((node) => {
                  const pos = layout.nodes[node.chapter.id];
                  if (!pos) {
                    return null;
                  }
                  const isSelected = node.chapter.id === selectedNode.chapter.id;
                  const isFocusedByLineage =
                    lineage.directPrereqIds.has(node.chapter.id) ||
                    lineage.directUnlockIds.has(node.chapter.id);
                  const isDimmed =
                    Boolean(hoveredChapterId) &&
                    node.chapter.id !== hoveredChapterId &&
                    !lineage.ancestorIds.has(node.chapter.id) &&
                    !lineage.directUnlockIds.has(node.chapter.id);

                  return (
                    <TreeNodeButton
                      key={node.chapter.id}
                      buttonRef={(el) => {
                        nodeRefs.current[node.chapter.id] = el;
                      }}
                      height={pos.height}
                      isDimmed={isDimmed}
                      isFocusedByLineage={isFocusedByLineage}
                      isSelected={isSelected}
                      node={node}
                      onHover={(hovering) => {
                        setHoveredChapterId(hovering ? node.chapter.id : null);
                      }}
                      onKeyDown={(event) => {
                        handleNodeKeyDown(node.chapter.id, event);
                      }}
                      onSelect={() => {
                        handleSelectChapter(node.chapter.id);
                      }}
                      tabIndex={isSelected ? 0 : -1}
                      width={pos.width}
                      x={pos.x}
                      y={pos.y}
                    />
                  );
                })}
              </section>
            </div>
          </DraftingFrame>
        </div>

        <aside
          aria-label="Chapter inspector"
          className="border-ink wide:border-rule wide:h-full wide:min-h-0 wide:w-[340px] wide:shrink-0 wide:overflow-x-hidden wide:overflow-y-auto wide:overscroll-contain wide:border-t-0 wide:border-l wide:pt-0 wide:pb-4 wide:pl-6 w-full border-t pt-6"
        >
          <ChapterInspector
            byId={byId}
            compactHeader
            node={selectedNode}
            onSelectChapter={handleSelectChapter}
            pathId={progress.path.id}
            timeZone={timeZone}
          />
        </aside>
      </div>

      {/* Mobile < 768px: Collapsed topological-depth hairline branch-list with DisclosurePanel */}
      <div className="flex flex-col gap-6 md:hidden">
        {tiers.map((tier) => (
          <section key={tier.depth}>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-graphite text-xs font-medium">{tier.label}</h2>
              {tier.isParallel ? (
                <span className="text-pencil text-xs">Choose any order</span>
              ) : null}
            </div>

            <div className={cn(tier.isParallel && "border-rule border-l pl-3")}>
              {tier.chapters.map(({ node }) => {
                const { chapter, status } = node;
                const isOpen = mobileExpandedId === chapter.id;
                const missingNames = node.missingPrereqIds
                  .map((id) => byId[id]?.chapter.title)
                  .filter((name): name is string => Boolean(name));
                const statusSummary =
                  status === "locked" && missingNames.length > 0
                    ? `Locked, needs ${missingNames.join(" & ")}`
                    : getChapterStatusLabel(status);

                return (
                  <div
                    key={chapter.id}
                    className={cn(
                      "border-t",
                      isOpen ? "border-ink" : "border-rule",
                      "last:border-rule last:border-b",
                    )}
                  >
                    <button
                      aria-expanded={isOpen}
                      className="hover:bg-paper-2 flex min-h-[var(--hit)] w-full cursor-pointer flex-col gap-1.5 border-0 bg-transparent py-3 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                      onClick={() => {
                        handleSelectChapter(chapter.id);
                        setMobileExpandedId((prev) => (prev === chapter.id ? null : chapter.id));
                      }}
                      type="button"
                    >
                      <div className="flex w-full items-start justify-between gap-3">
                        <span className="flex min-w-0 items-start gap-2 pt-0.5">
                          <ChapterStatusIcon className="mt-0.5" status={status} />
                          <span className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                            {chapter.title}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2 pt-0.5">
                          <span className="text-graphite font-mono text-xs font-medium tabular-nums">
                            {chapter.done}/{chapter.total}
                          </span>
                          <svg
                            aria-hidden="true"
                            className={cn(
                              "text-pencil size-3.5 shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                              isOpen && "rotate-180",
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
                        </span>
                      </div>

                      <div className="pl-6 text-xs">
                        <span
                          className={cn(
                            "block truncate",
                            status === "in-progress" || status === "completed"
                              ? "text-accent font-medium"
                              : status === "available"
                                ? "text-ink font-medium"
                                : "text-pencil",
                          )}
                        >
                          {statusSummary}
                        </span>
                      </div>

                      <div className="pl-6">
                        <SegmentedProgress
                          className="mt-0.5"
                          compact={!isOpen}
                          done={chapter.done}
                          label={`${chapter.title} progress`}
                          showCount={false}
                          total={chapter.total}
                        />
                      </div>
                    </button>

                    <DisclosurePanel open={isOpen}>
                      <div className="pt-1 pb-4">
                        <ChapterInspector
                          byId={byId}
                          compactHeader
                          hideHeader
                          node={node}
                          onSelectChapter={(targetId) => {
                            handleSelectChapter(targetId);
                            setMobileExpandedId(targetId);
                          }}
                          pathId={progress.path.id}
                          timeZone={timeZone}
                        />
                      </div>
                    </DisclosurePanel>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
