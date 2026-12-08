// THROWAWAY PROTOTYPE (#98): Variant A — Top-Down Tree + Inline/Docked Inspector.
// Wide Desktop (>= 1120px): Top-to-bottom Sugiyama DAG on left + sticky Inspector rail on right.
// Compact Desktop / Tablet (768-1119px): Top-to-bottom Sugiyama DAG on top + inline Chapter Inspector below.
// Mobile (< 768px): Hairline branch-list grouped by topological depth with inline DisclosurePanel Steps.

import * as React from "react";
import {
  computeDependencyLineage,
  computeSugiyamaLayout,
} from "@/features/progress/ui/prototype/skill-tree-layout";
import type {
  DerivedChapter,
  DerivedSkillTreeState,
} from "@/features/progress/ui/prototype/skill-tree-prototype-data";
import {
  ChapterStatusIcon,
  getChapterStatusLabel,
  getTierHeadingLabel,
  groupChaptersByTier,
  PathPlanHeader,
  PrototypeChapterDetail,
} from "@/features/progress/ui/prototype/skill-tree-prototype-shared";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { cn } from "@/shared/lib/utils";
import { DisclosurePanel } from "@/shared/ui/disclosure";

export interface SkillTreeVariantProps {
  state: DerivedSkillTreeState;
  selectedChapterId: string;
  onSelectChapter: (chapterId: string) => void;
  onToggleStep: (stepId: string) => void;
}

const NODE_WIDTH = 166;
const NODE_HEIGHT = 98;
const LAYER_GAP = 54;
const SIBLING_GAP = 16;

function TreeNodeButton({
  chapter,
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
  chapter: DerivedChapter;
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
  const statusLabel = getChapterStatusLabel(chapter.status);

  return (
    <button
      ref={buttonRef}
      aria-describedby={statusId}
      aria-pressed={isSelected}
      className={cn(
        "absolute flex cursor-pointer flex-col justify-between rounded-md border px-3 py-2.5 text-left transition-[background-color,border-color,opacity,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100",
        isSelected
          ? "border-accent bg-accent-wash text-ink"
          : chapter.status === "locked"
            ? "border-rule bg-paper-2 text-graphite hover:border-rule-strong"
            : chapter.status === "completed"
              ? "border-rule-strong bg-paper text-ink hover:bg-paper-2"
              : "border-ink/40 bg-paper text-ink hover:border-ink hover:bg-paper-2",
        isFocusedByLineage && !isSelected && "border-accent/60",
        isDimmed && "opacity-45",
      )}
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
          <ChapterStatusIcon className="size-3.5" status={chapter.status} />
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
        </span>
        <span className="text-pencil font-mono text-xs font-medium tabular-nums">
          {chapter.done}/{chapter.total}
        </span>
      </div>

      <span className="text-ink line-clamp-2 text-sm font-medium leading-[18px]">
        {chapter.title}
      </span>

      <div className="w-full">
        {chapter.status === "locked" ? (
          <div className="text-pencil flex items-center justify-between text-xs">
            <span>Prerequisites</span>
            <span className="font-mono tabular-nums">
              {chapter.satisfiedPrereqCount}/{chapter.totalPrereqCount}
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

export function VariantATreeInspector({
  state,
  selectedChapterId,
  onSelectChapter,
  onToggleStep,
}: SkillTreeVariantProps) {
  const [hoveredChapterId, setHoveredChapterId] = React.useState<string | null>(null);
  const [mobileExpandedId, setMobileExpandedId] = React.useState<string | null>(null);
  const nodeRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});

  const layout = React.useMemo(
    () =>
      computeSugiyamaLayout({
        nodes: state.chapters.map((ch) => ({
          id: ch.id,
          orderIndex: ch.orderIndex,
          prerequisiteIds: ch.prerequisiteChapterIds,
        })),
        direction: "TB",
        nodeWidth: NODE_WIDTH,
        nodeHeight: NODE_HEIGHT,
        layerGap: LAYER_GAP,
        siblingGap: SIBLING_GAP,
        padding: 12,
      }),
    [state.chapters],
  );

  const focusId = hoveredChapterId ?? selectedChapterId;
  const lineage = React.useMemo(
    () =>
      computeDependencyLineage(
        state.chapters.map((ch) => ({
          id: ch.id,
          orderIndex: ch.orderIndex,
          prerequisiteIds: ch.prerequisiteChapterIds,
        })),
        focusId,
      ),
    [state.chapters, focusId],
  );

  const selectedChapter = state.chapterById[selectedChapterId] ?? state.chapters[0];
  const tiers = React.useMemo(() => groupChaptersByTier(state.chapters), [state.chapters]);

  const handleNodeKeyDown = React.useCallback(
    (chapterId: string, event: React.KeyboardEvent<HTMLButtonElement>) => {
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
      }

      if (targetId && targetId !== chapterId) {
        event.preventDefault();
        onSelectChapter(targetId);
        nodeRefs.current[targetId]?.focus();
      }
    },
    [layout, onSelectChapter],
  );

  if (!selectedChapter) {
    return null;
  }

  return (
    <div className="content-reveal flex flex-col gap-6 pb-8">
      <PathPlanHeader state={state} />

      {/* Desktop >= 768px: Top-Down Sugiyama DAG + Sticky Inspector */}
      <div className="border-rule hidden border-t pt-6 md:flex md:items-start md:gap-8">
        <div className="min-w-0 flex-1">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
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

          <div className="scroll-fade-x overflow-x-auto pb-2" data-prototype-arrow-capture="true">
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
                  const fromChapter = state.chapterById[edge.fromId];
                  const satisfied = fromChapter?.status === "completed";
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

              {state.chapters.map((chapter) => {
                const pos = layout.nodes[chapter.id];
                if (!pos) {
                  return null;
                }
                const isSelected = chapter.id === selectedChapter.id;
                const isFocusedByLineage =
                  lineage.directPrereqIds.has(chapter.id) ||
                  lineage.directUnlockIds.has(chapter.id);
                const isDimmed =
                  Boolean(hoveredChapterId) &&
                  chapter.id !== hoveredChapterId &&
                  !lineage.ancestorIds.has(chapter.id) &&
                  !lineage.directUnlockIds.has(chapter.id);

                return (
                  <TreeNodeButton
                    key={chapter.id}
                    buttonRef={(el) => {
                      nodeRefs.current[chapter.id] = el;
                    }}
                    chapter={chapter}
                    height={pos.height}
                    isDimmed={isDimmed}
                    isFocusedByLineage={isFocusedByLineage}
                    isSelected={isSelected}
                    onHover={(hovering) => {
                      setHoveredChapterId(hovering ? chapter.id : null);
                    }}
                    onKeyDown={(event) => {
                      handleNodeKeyDown(chapter.id, event);
                    }}
                    onSelect={() => {
                      onSelectChapter(chapter.id);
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
        </div>

        {/* Sticky Inspector on >= 1120px (opens as Sheet on 768-1119px) */}
        <aside
          aria-label="Chapter inspector"
          className="border-rule wide:block sticky top-8 hidden max-h-[calc(100dvh-5rem)] w-[340px] shrink-0 self-start overflow-y-auto border-l pl-6"
        >
          <PrototypeChapterDetail
            chapter={selectedChapter}
            chapterById={state.chapterById}
            compactHeader
            onSelectChapter={onSelectChapter}
            onToggleStep={onToggleStep}
          />
        </aside>
      </div>

      {/* Compact Desktop / Tablet (768-1119px): Inline Chapter Inspector below tree */}
      <section
        aria-label="Chapter inspector"
        className="border-ink hidden border-t pt-6 md:block wide:hidden"
      >
        <div className="max-w-[var(--column)]">
          <PrototypeChapterDetail
            chapter={selectedChapter}
            chapterById={state.chapterById}
            onSelectChapter={onSelectChapter}
            onToggleStep={onToggleStep}
          />
        </div>
      </section>

      {/* Mobile < 768px: Hairline branch-list grouped by topological depth with inline DisclosurePanel */}
      <div className="flex flex-col gap-6 md:hidden">
        {tiers.map((tier) => {
          const isParallelTier = tier.chapters.length > 1;
          const hasConvergence = tier.chapters.some((ch) => ch.prerequisiteChapterIds.length > 1);
          const tierLabel = isParallelTier
            ? tier.depth === 0
              ? "Parallel Entry Tracks"
              : hasConvergence
                ? "Convergence & Specialization"
                : "Parallel Branches"
            : getTierHeadingLabel(tier.depth, tier.chapters.length, tiers.length);

          return (
            <section key={tier.depth}>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h2 className="text-graphite text-xs font-medium">{tierLabel}</h2>
                {isParallelTier ? (
                  <span className="text-pencil text-xs">Choose any order</span>
                ) : null}
              </div>

              <div className={cn(isParallelTier && "border-rule border-l pl-3")}>
                {tier.chapters.map((chapter) => {
                  const isOpen = mobileExpandedId === chapter.id;
                  const missingNames = chapter.missingPrereqIds
                    .map((id) => state.chapterById[id]?.title)
                    .filter((name): name is string => Boolean(name));
                  const statusSummary =
                    chapter.status === "locked" && missingNames.length > 0
                      ? `Locked, needs ${missingNames.join(" & ")}`
                      : getChapterStatusLabel(chapter.status);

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
                          onSelectChapter(chapter.id);
                          setMobileExpandedId((prev) => (prev === chapter.id ? null : chapter.id));
                        }}
                        type="button"
                      >
                        <div className="flex w-full items-start justify-between gap-3">
                          <span className="flex min-w-0 items-start gap-2 pt-0.5">
                            <ChapterStatusIcon className="mt-0.5" status={chapter.status} />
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
                              chapter.status === "in-progress" || chapter.status === "completed"
                                ? "text-accent font-medium"
                                : chapter.status === "available"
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
                          <PrototypeChapterDetail
                            chapter={chapter}
                            chapterById={state.chapterById}
                            compactHeader
                            hideHeader
                            onSelectChapter={(targetId) => {
                              onSelectChapter(targetId);
                              setMobileExpandedId(targetId);
                            }}
                            onToggleStep={onToggleStep}
                          />
                        </div>
                      </DisclosurePanel>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
