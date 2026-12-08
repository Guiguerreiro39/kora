// THROWAWAY PROTOTYPE (#98): Variant C — Architectural Tier Ledger + Inline Expansion.
// Rejects a separate boxed graph: renders Chapters in hairline horizontal Tier Bands
// connected by compact 44px SVG dependency conduits, with inline DisclosurePanel Step lists below each Tier.

import * as React from "react";
import { computeDependencyLineage } from "@/features/progress/ui/prototype/skill-tree-layout";
import type { DerivedChapter } from "@/features/progress/ui/prototype/skill-tree-prototype-data";
import {
  ChapterStatusIcon,
  getChapterStatusLabel,
  getTierHeadingLabel,
  groupChaptersByTier,
  PathPlanHeader,
  PrototypeChapterDetail,
} from "@/features/progress/ui/prototype/skill-tree-prototype-shared";
import type { SkillTreeVariantProps } from "@/features/progress/ui/prototype/variant-a-tree-inspector";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { cn } from "@/shared/lib/utils";
import { DisclosurePanel } from "@/shared/ui/disclosure";

const CONDUIT_WIDTH = 1000;
const CONDUIT_HEIGHT = 44;

function getTierAnnotation(
  tierChapters: readonly DerivedChapter[],
  tierIndex: number,
  totalTiers: number,
  chapterById: Record<string, DerivedChapter>,
): string {
  if (totalTiers <= 1) {
    return "Single-tier Path";
  }
  if (tierIndex === 0) {
    return tierChapters.length > 1
      ? `${tierChapters.length} parallel entry tracks — start with either`
      : "Starting Chapter";
  }
  if (tierChapters.length > 1) {
    return `${tierChapters.length} parallel Branches — study in any order`;
  }
  const sole = tierChapters[0];
  if (sole && sole.prerequisiteChapterIds.length > 1) {
    const names = sole.prerequisiteChapterIds
      .map((id) => chapterById[id]?.title)
      .filter((n): n is string => Boolean(n));
    return `Converges from ${names.join(" and ")}`;
  }
  return "Next in sequence";
}

function TierDependencyConduit({
  upperTier,
  lowerTier,
  chapterById,
  focusId,
  lineageAncestors,
}: {
  upperTier: readonly DerivedChapter[];
  lowerTier: readonly DerivedChapter[];
  chapterById: Record<string, DerivedChapter>;
  focusId: string | null;
  lineageAncestors: ReadonlySet<string>;
}) {
  const upperIndexMap = new Map<string, number>();
  upperTier.forEach((ch, idx) => {
    upperIndexMap.set(ch.id, idx);
  });

  const threads: Array<{
    id: string;
    fromId: string;
    toId: string;
    x1: number;
    x2: number;
    satisfied: boolean;
  }> = [];

  lowerTier.forEach((child, childIdx) => {
    const x2 = ((childIdx + 0.5) / lowerTier.length) * CONDUIT_WIDTH;
    for (const prereqId of child.prerequisiteChapterIds) {
      const parentIdx = upperIndexMap.get(prereqId);
      if (parentIdx === undefined) {
        continue;
      }
      const x1 = ((parentIdx + 0.5) / upperTier.length) * CONDUIT_WIDTH;
      const parentChapter = chapterById[prereqId];
      threads.push({
        id: `${prereqId}->${child.id}`,
        fromId: prereqId,
        toId: child.id,
        x1,
        x2,
        satisfied: parentChapter?.status === "completed",
      });
    }
  });

  if (threads.length === 0) {
    return <div aria-hidden="true" className="h-6" />;
  }

  return (
    <div aria-hidden="true" className="mb-3 h-10 w-full">
      <svg
        aria-hidden="true"
        className="block h-full w-full"
        preserveAspectRatio="none"
        viewBox={`0 0 ${CONDUIT_WIDTH} ${CONDUIT_HEIGHT}`}
      >
        {threads.map((thread) => {
          const inLineage =
            !focusId ||
            thread.fromId === focusId ||
            thread.toId === focusId ||
            (lineageAncestors.has(thread.fromId) &&
              (lineageAncestors.has(thread.toId) || thread.toId === focusId));
          const stroke = thread.satisfied ? "var(--accent)" : "var(--rule-strong)";
          const midY = CONDUIT_HEIGHT / 2;
          const d =
            Math.abs(thread.x1 - thread.x2) < 1
              ? `M ${thread.x1} 0 L ${thread.x2} ${CONDUIT_HEIGHT}`
              : `M ${thread.x1} 0 C ${thread.x1} ${midY}, ${thread.x2} ${midY}, ${thread.x2} ${CONDUIT_HEIGHT}`;

          return (
            <g key={thread.id} style={{ opacity: inLineage ? 1 : 0.25 }}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeDasharray={thread.satisfied ? undefined : "5 5"}
                strokeWidth={inLineage ? 2 : 1.4}
                vectorEffect="non-scaling-stroke"
              />
              <circle cx={thread.x2} cy={CONDUIT_HEIGHT - 2.5} fill={stroke} r={2.8} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function VariantCTierLedger({
  state,
  selectedChapterId,
  onSelectChapter,
  onToggleStep,
}: SkillTreeVariantProps) {
  const tiers = React.useMemo(() => groupChaptersByTier(state.chapters), [state.chapters]);
  const [openChapterId, setOpenChapterId] = React.useState<string | null>(selectedChapterId);
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setOpenChapterId(selectedChapterId);
  }, [selectedChapterId]);

  const focusId = hoveredId ?? openChapterId;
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

  const handleToggleTierChapter = React.useCallback(
    (chapterId: string) => {
      onSelectChapter(chapterId);
      setOpenChapterId((prev) => (prev === chapterId ? null : chapterId));
    },
    [onSelectChapter],
  );

  return (
    <div className="content-reveal flex flex-col gap-6 pb-8">
      <PathPlanHeader state={state} />

      <div className="border-rule border-t pt-5">
        {tiers.map((tier, tierIdx) => {
          const nextTier = tiers[tierIdx + 1];
          const openInThisTier = tier.chapters.find((ch) => ch.id === openChapterId) ?? null;
          const colCountClass =
            tier.chapters.length === 1
              ? "md:grid-cols-1"
              : tier.chapters.length === 2
                ? "md:grid-cols-2"
                : "md:grid-cols-3";

          return (
            <React.Fragment key={tier.depth}>
              <section
                aria-label={getTierHeadingLabel(tier.depth, tier.chapters.length, tiers.length)}
              >
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-ink text-sm font-semibold">
                    {getTierHeadingLabel(tier.depth, tier.chapters.length, tiers.length)}
                  </h2>
                  <span className="text-graphite text-xs">
                    {getTierAnnotation(tier.chapters, tierIdx, tiers.length, state.chapterById)}
                  </span>
                </div>

                {/* Hairline Tier Band */}
                <div
                  className={cn(
                    "border-rule grid grid-cols-1 border-y md:divide-x md:divide-rule",
                    colCountClass,
                  )}
                >
                  {tier.chapters.map((chapter) => {
                    const isOpen = openChapterId === chapter.id;
                    const isLineageHighlight =
                      lineage.directPrereqIds.has(chapter.id) ||
                      lineage.directUnlockIds.has(chapter.id);
                    const prereqNames = chapter.prerequisiteChapterIds
                      .map((id) => state.chapterById[id]?.title)
                      .filter((n): n is string => Boolean(n));

                    return (
                      <button
                        key={chapter.id}
                        aria-expanded={isOpen}
                        className={cn(
                          "border-rule flex min-h-[var(--hit)] w-full cursor-pointer flex-col justify-between gap-2.5 border-0 border-b px-3.5 py-3.5 text-left transition-colors duration-[var(--t-press)] ease-out last:border-b-0 md:border-b-0",
                          isOpen
                            ? "bg-accent-wash"
                            : chapter.status === "locked"
                              ? "bg-paper-2/60 hover:bg-paper-2"
                              : "bg-paper hover:bg-paper-2",
                          isLineageHighlight && !isOpen && "bg-paper-2",
                        )}
                        onClick={() => {
                          handleToggleTierChapter(chapter.id);
                        }}
                        onMouseEnter={() => {
                          setHoveredId(chapter.id);
                        }}
                        onMouseLeave={() => {
                          setHoveredId(null);
                        }}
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

                        <div>
                          <div className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                            {chapter.title}
                          </div>
                          <p className="text-graphite mt-0.5 line-clamp-2 text-xs text-pretty">
                            {chapter.description}
                          </p>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <SegmentedProgress
                            className="mt-0"
                            compact
                            done={chapter.done}
                            label={`${chapter.title} progress`}
                            showCount={false}
                            total={chapter.total}
                          />
                          <div className="text-pencil flex items-center justify-between gap-2 text-xs">
                            <span className="truncate">
                              {chapter.status === "locked" && prereqNames.length > 0
                                ? `Needs ${prereqNames.join(" + ")}`
                                : (chapter.branchLabel ?? `${chapter.xpTotal} XP`)}
                            </span>
                            <span className="text-ink shrink-0 font-medium">
                              {isOpen ? "Hide Steps" : "Inspect"}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Inline Expansion directly below this Tier Band */}
                <DisclosurePanel open={Boolean(openInThisTier)}>
                  {openInThisTier ? (
                    <div className="border-ink bg-paper border-b border-t py-5">
                      <div className="mx-auto max-w-[var(--column)]">
                        <PrototypeChapterDetail
                          chapter={openInThisTier}
                          chapterById={state.chapterById}
                          onSelectChapter={(targetId) => {
                            onSelectChapter(targetId);
                            setOpenChapterId(targetId);
                          }}
                          onToggleStep={onToggleStep}
                        />
                      </div>
                    </div>
                  ) : null}
                </DisclosurePanel>
              </section>

              {nextTier ? (
                <div className="hidden md:block">
                  <TierDependencyConduit
                    chapterById={state.chapterById}
                    focusId={focusId}
                    lineageAncestors={lineage.ancestorIds}
                    lowerTier={nextTier.chapters}
                    upperTier={tier.chapters}
                  />
                </div>
              ) : null}

              {nextTier ? <div aria-hidden="true" className="h-5 md:hidden" /> : null}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
