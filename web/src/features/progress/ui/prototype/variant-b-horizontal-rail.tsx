// THROWAWAY PROTOTYPE (#98): Variant B — Horizontal Progression + Full Ledger.
// Desktop (>= 768px): Left-to-Right (LR) Sugiyama progression map + focus filter + canonical 640px Chapter Ledger beneath.
// Mobile (< 768px): Filter strip over flat single-column hairline Chapter list with inline DisclosurePanel Steps.

import * as React from "react";
import {
  computeDependencyLineage,
  computeSugiyamaLayout,
} from "@/features/progress/ui/prototype/skill-tree-layout";
import type { DerivedChapter } from "@/features/progress/ui/prototype/skill-tree-prototype-data";
import {
  ChapterStatusIcon,
  getChapterStatusLabel,
  PathPlanHeader,
  PrototypeChapterDetail,
} from "@/features/progress/ui/prototype/skill-tree-prototype-shared";
import type { SkillTreeVariantProps } from "@/features/progress/ui/prototype/variant-a-tree-inspector";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { cn } from "@/shared/lib/utils";
import { DisclosurePanel } from "@/shared/ui/disclosure";

type FocusFilter = "all" | "active" | "completed";

const NODE_WIDTH = 212;
const NODE_HEIGHT = 86;
const LAYER_GAP = 54;
const SIBLING_GAP = 16;

function matchesFocusFilter(chapter: DerivedChapter, filter: FocusFilter): boolean {
  if (filter === "all") {
    return true;
  }
  if (filter === "active") {
    return chapter.status === "in-progress" || chapter.status === "available";
  }
  return chapter.status === "completed";
}

export function VariantBHorizontalRail({
  state,
  selectedChapterId,
  onSelectChapter,
  onToggleStep,
}: SkillTreeVariantProps) {
  const [filter, setFilter] = React.useState<FocusFilter>("all");
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);
  const [mobileExpandedId, setMobileExpandedId] = React.useState<string | null>(selectedChapterId);
  const nodeRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});

  React.useEffect(() => {
    setMobileExpandedId(selectedChapterId);
  }, [selectedChapterId]);

  const layout = React.useMemo(
    () =>
      computeSugiyamaLayout({
        nodes: state.chapters.map((ch) => ({
          id: ch.id,
          orderIndex: ch.orderIndex,
          prerequisiteIds: ch.prerequisiteChapterIds,
        })),
        direction: "LR",
        nodeWidth: NODE_WIDTH,
        nodeHeight: NODE_HEIGHT,
        layerGap: LAYER_GAP,
        siblingGap: SIBLING_GAP,
        padding: 12,
      }),
    [state.chapters],
  );

  const focusId = hoveredId ?? selectedChapterId;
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
      if (event.key === "ArrowDown") {
        const nextIdx = Math.min(currentLayer.nodeIds.length - 1, pos.indexInLayer + 1);
        targetId = currentLayer.nodeIds[nextIdx];
      } else if (event.key === "ArrowUp") {
        const prevIdx = Math.max(0, pos.indexInLayer - 1);
        targetId = currentLayer.nodeIds[prevIdx];
      } else if (event.key === "ArrowRight") {
        const nextLayer = layout.layers[pos.depth + 1];
        if (nextLayer && nextLayer.nodeIds.length > 0) {
          targetId = nextLayer.nodeIds[Math.min(nextLayer.nodeIds.length - 1, pos.indexInLayer)];
        }
      } else if (event.key === "ArrowLeft") {
        const prevLayer = layout.layers[pos.depth - 1];
        if (prevLayer && prevLayer.nodeIds.length > 0) {
          targetId = prevLayer.nodeIds[Math.min(prevLayer.nodeIds.length - 1, pos.indexInLayer)];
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

  const prereqChapters = selectedChapter.prerequisiteChapterIds
    .map((id) => state.chapterById[id])
    .filter((item): item is DerivedChapter => Boolean(item));
  const unlockChapters = selectedChapter.unlocksChapterIds
    .map((id) => state.chapterById[id])
    .filter((item): item is DerivedChapter => Boolean(item));

  const mobileChapters = state.chapters.filter((ch) => matchesFocusFilter(ch, filter));

  return (
    <div className="content-reveal flex flex-col gap-6 pb-8">
      <PathPlanHeader state={state} />

      {/* Focus Filter Strip */}
      <div className="border-rule flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <fieldset className="m-0 flex items-center gap-1 border-0 p-0">
          <legend className="sr-only">Filter Chapters</legend>
          {(
            [
              { key: "all", label: "All Chapters" },
              { key: "active", label: "Available & Active" },
              { key: "completed", label: "Completed" },
            ] as const
          ).map((item) => {
            const active = filter === item.key;
            return (
              <button
                key={item.key}
                aria-pressed={active}
                className={cn(
                  "min-h-[var(--hit)] cursor-pointer rounded-md border px-3 text-xs font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-8",
                  active
                    ? "border-accent bg-accent-wash text-ink"
                    : "border-rule text-graphite hover:border-rule-strong hover:text-ink bg-transparent",
                )}
                onClick={() => {
                  setFilter(item.key);
                }}
                type="button"
              >
                {item.label}
              </button>
            );
          })}
        </fieldset>

        <span className="text-pencil hidden text-xs md:inline">
          Left-to-right progression; parallel Branches stack vertically.
        </span>
      </div>

      {/* Desktop >= 768px: Horizontal LR Progression Rail + Full Ledger Below */}
      <div className="hidden md:flex md:flex-col md:gap-8">
        <div className="scroll-fade-x overflow-x-auto pb-2" data-prototype-arrow-capture="true">
          <section
            aria-label="Horizontal skill-tree progression"
            className="relative"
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
                  <g key={edge.id} style={{ opacity: inLineage ? 1 : 0.25 }}>
                    <path
                      d={edge.path}
                      fill="none"
                      stroke={strokeColor}
                      strokeDasharray={satisfied ? undefined : "4 4"}
                      strokeWidth={inLineage ? 1.8 : 1.3}
                    />
                    <circle
                      cx={edge.toPoint.x - 1}
                      cy={edge.toPoint.y}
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
              const filterMatch = matchesFocusFilter(chapter, filter);
              const isDimmed =
                !filterMatch ||
                (Boolean(hoveredId) &&
                  chapter.id !== hoveredId &&
                  !lineage.ancestorIds.has(chapter.id) &&
                  !lineage.directUnlockIds.has(chapter.id));

              return (
                <button
                  key={chapter.id}
                  ref={(el) => {
                    nodeRefs.current[chapter.id] = el;
                  }}
                  aria-pressed={isSelected}
                  className={cn(
                    "absolute flex cursor-pointer flex-col justify-between rounded-md border px-3 py-2 text-left transition-[background-color,border-color,opacity,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100",
                    isSelected
                      ? "border-accent bg-accent-wash text-ink"
                      : chapter.status === "locked"
                        ? "border-rule bg-paper-2 text-graphite hover:border-rule-strong"
                        : "border-rule-strong bg-paper text-ink hover:bg-paper-2",
                    isDimmed && "opacity-35",
                  )}
                  onClick={() => {
                    onSelectChapter(chapter.id);
                  }}
                  onKeyDown={(event) => {
                    handleNodeKeyDown(chapter.id, event);
                  }}
                  onMouseEnter={() => {
                    setHoveredId(chapter.id);
                  }}
                  onMouseLeave={() => {
                    setHoveredId(null);
                  }}
                  style={{
                    left: `${pos.x}px`,
                    top: `${pos.y}px`,
                    width: `${pos.width}px`,
                    height: `${pos.height}px`,
                  }}
                  tabIndex={isSelected ? 0 : -1}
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
                        {getChapterStatusLabel(chapter.status)}
                      </span>
                    </span>
                    <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                      {chapter.done}/{chapter.total}
                    </span>
                  </div>

                  <span className="text-ink line-clamp-2 text-sm font-medium leading-[18px]">
                    {chapter.title}
                  </span>

                  <SegmentedProgress
                    className="mt-0"
                    compact
                    done={chapter.done}
                    label={`${chapter.title} progress`}
                    showCount={false}
                    total={chapter.total}
                  />
                </button>
              );
            })}
          </section>
        </div>

        {/* Canonical 640px Ledger + 240px Prerequisite/Unlock Context Rail */}
        <div className="border-ink wide:flex wide:items-start wide:gap-12 border-t pt-6">
          <div className="max-w-[var(--column)] min-w-0 flex-1">
            <PrototypeChapterDetail
              chapter={selectedChapter}
              chapterById={state.chapterById}
              onSelectChapter={onSelectChapter}
              onToggleStep={onToggleStep}
              showPrerequisites
            />
          </div>

          <aside
            aria-label="Chapter dependencies"
            className="wide:sticky wide:top-8 wide:block hidden w-[var(--ledger)] shrink-0 self-start"
          >
            <div className="border-rule border-t pt-3">
              <h3 className="text-ink text-sm font-semibold">Requires</h3>
              {prereqChapters.length > 0 ? (
                <ul className="mt-2 flex list-none flex-col gap-1.5 p-0">
                  {prereqChapters.map((prereq) => (
                    <li key={prereq.id}>
                      <button
                        className="border-rule hover:border-rule-strong hover:bg-paper-2 flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border bg-transparent px-2.5 py-2 text-left text-xs transition-colors duration-[var(--t-press)] ease-out"
                        onClick={() => {
                          onSelectChapter(prereq.id);
                        }}
                        type="button"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <ChapterStatusIcon className="size-3.5" status={prereq.status} />
                          <span className="text-ink truncate font-medium">{prereq.title}</span>
                        </span>
                        <span className="text-pencil shrink-0 font-mono tabular-nums">
                          {prereq.done}/{prereq.total}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-graphite mt-1.5 text-xs">Entry Chapter (no Prerequisites).</p>
              )}
            </div>

            <div className="border-rule mt-6 border-t pt-3">
              <h3 className="text-ink text-sm font-semibold">Unlocks</h3>
              {unlockChapters.length > 0 ? (
                <ul className="mt-2 flex list-none flex-col gap-1.5 p-0">
                  {unlockChapters.map((target) => (
                    <li key={target.id}>
                      <button
                        className="border-rule hover:border-rule-strong hover:bg-paper-2 flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border bg-transparent px-2.5 py-2 text-left text-xs transition-colors duration-[var(--t-press)] ease-out"
                        onClick={() => {
                          onSelectChapter(target.id);
                        }}
                        type="button"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <ChapterStatusIcon className="size-3.5" status={target.status} />
                          <span className="text-ink truncate font-medium">{target.title}</span>
                        </span>
                        <span className="text-pencil shrink-0 font-mono tabular-nums">
                          {target.satisfiedPrereqCount}/{target.totalPrereqCount}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-graphite mt-1.5 text-xs">Final capstone Chapter.</p>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile < 768px: Flat Filtered Hairline List with Inline Disclosures */}
      <div className="flex flex-col md:hidden">
        {mobileChapters.length === 0 ? (
          <p className="text-graphite py-6 text-sm">
            No Chapters match this filter yet. Switch to All Chapters to inspect locked Branches.
          </p>
        ) : (
          <ul className="border-rule list-none border-t p-0">
            {mobileChapters.map((chapter) => {
              const isOpen = mobileExpandedId === chapter.id;
              const prereqNames = chapter.prerequisiteChapterIds
                .map((id) => state.chapterById[id]?.title)
                .filter((name): name is string => Boolean(name));

              return (
                <li key={chapter.id} className="border-rule border-b">
                  <button
                    aria-expanded={isOpen}
                    className={cn(
                      "flex min-h-[var(--hit)] w-full cursor-pointer flex-col gap-1.5 border-0 px-2 py-3 text-left transition-colors duration-[var(--t-press)] ease-out",
                      isOpen ? "bg-accent-wash" : "hover:bg-paper-2 bg-transparent",
                    )}
                    onClick={() => {
                      onSelectChapter(chapter.id);
                      setMobileExpandedId((prev) => (prev === chapter.id ? null : chapter.id));
                    }}
                    type="button"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <ChapterStatusIcon status={chapter.status} />
                        <span className="text-ink truncate text-sm font-medium">
                          {chapter.title}
                        </span>
                      </span>
                      <span className="text-pencil shrink-0 font-mono text-xs font-medium tabular-nums">
                        {chapter.done}/{chapter.total}
                      </span>
                    </div>
                    <div className="flex w-full items-center justify-between gap-2 pl-6 text-xs">
                      <span className="text-graphite truncate">
                        {prereqNames.length > 0
                          ? `Requires: ${prereqNames.join(", ")}`
                          : "Entry Chapter"}
                      </span>
                      <span className="text-pencil shrink-0">
                        {getChapterStatusLabel(chapter.status)}
                      </span>
                    </div>
                  </button>

                  <DisclosurePanel open={isOpen}>
                    <div className="border-rule border-t px-2 py-4">
                      <PrototypeChapterDetail
                        chapter={chapter}
                        chapterById={state.chapterById}
                        compactHeader
                        onSelectChapter={(targetId) => {
                          onSelectChapter(targetId);
                          setMobileExpandedId(targetId);
                        }}
                        onToggleStep={onToggleStep}
                      />
                    </div>
                  </DisclosurePanel>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
