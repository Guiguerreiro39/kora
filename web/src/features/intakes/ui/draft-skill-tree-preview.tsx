import * as React from "react";
import type { DraftPathData } from "@/features/intakes/api/intakes";
import type {
  DraftChapterDiffMarker,
  DraftPathDiff,
} from "@/features/intakes/model/draft-path-diff";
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
import { Button } from "@/shared/ui/button";
import { DisclosurePanel } from "@/shared/ui/disclosure";
import { DraftingFrame } from "@/shared/ui/drafting-frame";
import { MarkdownContent } from "@/shared/ui/markdown-content";

type DraftChapterData = DraftPathData["chapters"][number];

export interface DraftSkillTreePreviewProps {
  draftPath: DraftPathData;
  selectedChapterKey: string | null;
  onSelectChapterKey: (key: string) => void;
  diff?: DraftPathDiff | null;
  onRefineChapter?: (chapter: DraftChapterData) => void;
  isBusy?: boolean;
}

interface DerivedDraftChapterNode {
  chapter: DraftChapterData;
  orderIndex: number;
  prerequisiteKeys: string[];
  unlocksKeys: string[];
  xpTotal: number;
  statusLabel: string;
  marker?: DraftChapterDiffMarker;
  changeNote?: string;
}

function extractHostDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function formatResourceKindLabel(kind: string): string {
  switch (kind) {
    case "video":
      return "Video";
    case "article":
      return "Article";
    case "lab":
      return "Lab";
    case "docs":
      return "Docs";
    default:
      return "Resource";
  }
}

function ChevronIcon({ open, className }: { open: boolean; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        "text-pencil size-3.5 shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
        open && "rotate-90",
        className,
      )}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function DiffMarkerBadge({ marker }: { marker: DraftChapterDiffMarker }) {
  return (
    <span className="border-accent bg-accent-wash text-accent shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] leading-tight font-medium">
      {marker}
    </span>
  );
}

function DraftNodeStatusIcon({ isRoot }: { isRoot: boolean }) {
  return isRoot ? (
    <svg
      aria-hidden="true"
      className="text-ink size-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <circle cx="12" cy="12" r="9" />
    </svg>
  ) : (
    <svg
      aria-hidden="true"
      className="text-pencil size-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4l2.5 2.5" />
    </svg>
  );
}

function buildDerivedDraftNodes(
  draftPath: DraftPathData,
  diff?: DraftPathDiff | null,
): {
  nodes: DerivedDraftChapterNode[];
  byKey: Record<string, DerivedDraftChapterNode>;
} {
  const validKeys = new Set(draftPath.chapters.map((ch) => ch.key));
  const unlocksByKey = new Map<string, string[]>();
  for (const ch of draftPath.chapters) {
    unlocksByKey.set(ch.key, []);
  }
  for (const ch of draftPath.chapters) {
    for (const prereqKey of ch.prerequisiteKeys ?? []) {
      if (prereqKey !== ch.key && validKeys.has(prereqKey)) {
        unlocksByKey.get(prereqKey)?.push(ch.key);
      }
    }
  }

  const byKey: Record<string, DerivedDraftChapterNode> = {};
  const nodes: DerivedDraftChapterNode[] = draftPath.chapters.map((chapter, orderIndex) => {
    const prerequisiteKeys = (chapter.prerequisiteKeys ?? []).filter(
      (key) => key !== chapter.key && validKeys.has(key),
    );
    const xpTotal = chapter.steps.reduce((sum, step) => sum + step.xp, 0);
    const statusLabel =
      prerequisiteKeys.length === 0 ? "Starts unlocked" : `Requires ${prerequisiteKeys.length}`;
    const node: DerivedDraftChapterNode = {
      chapter,
      orderIndex,
      prerequisiteKeys,
      unlocksKeys: unlocksByKey.get(chapter.key) ?? [],
      xpTotal,
      statusLabel,
      marker: diff?.markersByKey[chapter.key],
      changeNote: diff?.notesByKey[chapter.key],
    };
    byKey[chapter.key] = node;
    return node;
  });

  return { nodes, byKey };
}

function DraftPrerequisiteStrip({
  node,
  byKey,
  onSelectChapterKey,
}: {
  node: DerivedDraftChapterNode;
  byKey: Record<string, DerivedDraftChapterNode>;
  onSelectChapterKey: (key: string) => void;
}) {
  const prereqs = node.prerequisiteKeys
    .map((key) => byKey[key])
    .filter((item): item is DerivedDraftChapterNode => Boolean(item));
  const unlocks = node.unlocksKeys
    .map((key) => byKey[key])
    .filter((item): item is DerivedDraftChapterNode => Boolean(item));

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
                key={prereq.chapter.key}
                className="text-ink decoration-rule-strong hover:decoration-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs font-medium underline underline-offset-[3px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-7"
                onClick={() => {
                  onSelectChapterKey(prereq.chapter.key);
                }}
                type="button"
              >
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
                key={target.chapter.key}
                className="text-graphite hover:text-ink decoration-rule-strong hover:decoration-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs font-medium underline underline-offset-[3px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-7"
                onClick={() => {
                  onSelectChapterKey(target.chapter.key);
                }}
                type="button"
              >
                <span className="text-pretty">{target.chapter.title}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DraftChapterInspector({
  node,
  byKey,
  onSelectChapterKey,
  onRefineChapter,
  compactHeader = false,
  hideHeader = false,
  isBusy = false,
}: {
  node: DerivedDraftChapterNode;
  byKey: Record<string, DerivedDraftChapterNode>;
  onSelectChapterKey: (key: string) => void;
  onRefineChapter?: (chapter: DraftChapterData) => void;
  compactHeader?: boolean;
  hideHeader?: boolean;
  isBusy?: boolean;
}) {
  const baseId = React.useId();
  const [openSteps, setOpenSteps] = React.useState<ReadonlySet<string>>(() => new Set());
  const { chapter } = node;
  const countXpSummary = `${chapter.steps.length} ${
    chapter.steps.length === 1 ? "Step" : "Steps"
  }, ${node.xpTotal} XP`;

  const toggleStep = (stepIdx: number) => {
    const id = `${chapter.key}:${stepIdx}`;
    setOpenSteps((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {hideHeader ? (
        <div className="min-w-0 space-y-1">
          {node.changeNote ? (
            <p className="text-accent text-xs font-medium text-pretty">{node.changeNote}</p>
          ) : null}
          {chapter.description ? (
            <p className="text-graphite text-sm text-pretty">{chapter.description}</p>
          ) : null}
          <p className="text-pencil font-mono text-xs font-medium tabular-nums">{countXpSummary}</p>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DraftNodeStatusIcon isRoot={node.prerequisiteKeys.length === 0} />
                <span className="text-graphite text-xs font-medium">{node.statusLabel}</span>
                {node.marker ? <DiffMarkerBadge marker={node.marker} /> : null}
              </div>
              <h3
                className={cn(
                  "text-ink mt-1.5 font-semibold tracking-[-0.01em] text-balance",
                  compactHeader ? "text-base" : "text-lg",
                )}
              >
                {chapter.title}
              </h3>
            </div>
            <span className="text-pencil shrink-0 font-mono text-xs font-medium whitespace-nowrap tabular-nums">
              {countXpSummary}
            </span>
          </div>

          {chapter.description ? (
            <p className="text-graphite text-sm text-pretty">{chapter.description}</p>
          ) : null}
          {node.changeNote ? (
            <p className="text-accent text-xs font-medium text-pretty">{node.changeNote}</p>
          ) : null}
        </div>
      )}

      <DraftPrerequisiteStrip byKey={byKey} node={node} onSelectChapterKey={onSelectChapterKey} />

      <ol className="border-rule min-w-0 divide-y divide-[var(--rule)] border-t">
        {chapter.steps.map((step, stepIdx) => {
          const stepId = `${chapter.key}:${stepIdx}`;
          const isStepOpen = openSteps.has(stepId);
          const panelId = `${baseId}-step-${stepIdx}`;
          const resourceCount = step.resources?.length ?? 0;

          return (
            <li
              key={`${chapter.key}-${step.title}-${step.completionMode}-${step.xp}`}
              className="min-w-0"
            >
              <button
                aria-controls={panelId}
                aria-expanded={isStepOpen}
                className="hover:bg-paper-2 grid min-h-[var(--hit)] w-full min-w-0 cursor-pointer grid-cols-[18px_28px_1fr_auto] items-baseline gap-2 rounded-md px-1 py-2.5 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                onClick={() => {
                  toggleStep(stepIdx);
                }}
                type="button"
              >
                <span className="flex items-center self-center">
                  <ChevronIcon className="size-3" open={isStepOpen} />
                </span>
                <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                  {String(stepIdx + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0">
                  <span className="text-ink block text-sm font-medium text-pretty">
                    {step.title}
                  </span>
                  <span className="text-pencil mt-0.5 block text-xs">
                    {step.completionMode === "quiz" ? "Quiz check" : "Hands-on"} · {resourceCount}{" "}
                    {resourceCount === 1 ? "Resource" : "Resources"}
                  </span>
                </span>
                <span className="text-pencil font-mono text-xs font-medium whitespace-nowrap tabular-nums">
                  {step.xp} XP
                </span>
              </button>

              <DisclosurePanel id={panelId} open={isStepOpen}>
                <div className="border-rule ml-[54px] min-w-0 space-y-2.5 border-l pt-1 pb-3 pl-3">
                  {step.studyBriefMarkdown ? (
                    <MarkdownContent
                      className="text-graphite text-sm"
                      content={step.studyBriefMarkdown}
                    />
                  ) : null}
                  {resourceCount > 0 ? (
                    <ul className="min-w-0 space-y-1">
                      {step.resources.map((res) => {
                        const safeHref = isSafeExternalUrl(res.url) ? res.url.trim() : null;
                        return (
                          <li key={`${res.url}-${res.title}`} className="min-w-0 text-xs">
                            {safeHref ? (
                              <a
                                className="text-ink decoration-rule-strong hover:decoration-ink inline-flex max-w-full flex-wrap items-baseline gap-1.5 break-words underline underline-offset-[3px]"
                                href={safeHref}
                                rel="noreferrer noopener"
                                target="_blank"
                              >
                                <span className="text-pencil">
                                  {formatResourceKindLabel(res.kind)}
                                </span>
                                <span>{res.title}</span>
                                <span className="text-pencil">({extractHostDomain(safeHref)})</span>
                              </a>
                            ) : (
                              <span className="text-ink inline-flex flex-wrap items-baseline gap-1.5">
                                <span className="text-pencil">
                                  {formatResourceKindLabel(res.kind)}
                                </span>
                                <span>{res.title}</span>
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              </DisclosurePanel>
            </li>
          );
        })}
      </ol>

      {onRefineChapter ? (
        <div className="border-rule border-t pt-3">
          <Button
            className="w-full sm:w-auto"
            disabled={isBusy}
            onClick={() => {
              onRefineChapter(chapter);
            }}
            type="button"
            variant="line"
          >
            Refine this Chapter
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function DraftTreeNodeButton({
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
  node: DerivedDraftChapterNode;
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
  const { chapter } = node;
  const countXpSummary = `${chapter.steps.length} ${
    chapter.steps.length === 1 ? "Step" : "Steps"
  }, ${node.xpTotal} XP`;

  return (
    <button
      ref={buttonRef}
      aria-pressed={isSelected}
      className={cn(
        "absolute flex cursor-pointer flex-col justify-between rounded-md border px-3 py-2.5 text-left transition-[background-color,border-color,opacity,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100",
        isSelected
          ? "border-accent bg-accent-wash text-ink"
          : "border-rule-strong bg-paper text-ink hover:border-ink hover:bg-paper-2",
        isFocusedByLineage && !isSelected && "border-accent-border",
        isDimmed && "opacity-45",
      )}
      data-slot="draft-skill-tree-node"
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
      <div className="flex w-full items-center justify-between gap-1.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <DraftNodeStatusIcon isRoot={node.prerequisiteKeys.length === 0} />
          <span className="text-graphite truncate text-xs font-medium">{node.statusLabel}</span>
        </span>
        {node.marker ? <DiffMarkerBadge marker={node.marker} /> : null}
      </div>

      <span className="text-ink line-clamp-2 text-sm leading-[18px] font-medium">
        {chapter.title}
      </span>

      <span className="text-pencil font-mono text-xs font-medium tabular-nums">
        {countXpSummary}
      </span>
    </button>
  );
}

export function DraftSkillTreePreview({
  draftPath,
  selectedChapterKey,
  onSelectChapterKey,
  diff,
  onRefineChapter,
  isBusy = false,
}: DraftSkillTreePreviewProps) {
  const { nodes, byKey } = React.useMemo(
    () => buildDerivedDraftNodes(draftPath, diff),
    [diff, draftPath],
  );
  const [hoveredKey, setHoveredKey] = React.useState<string | null>(null);
  const [mobileExpandedKey, setMobileExpandedKey] = React.useState<string | null>(null);
  const nodeRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});

  const fallbackKey =
    nodes.find((n) => n.prerequisiteKeys.length === 0)?.chapter.key ?? nodes[0]?.chapter.key ?? "";
  const resolvedSelectedKey =
    selectedChapterKey && byKey[selectedChapterKey] ? selectedChapterKey : fallbackKey;
  const selectedNode = byKey[resolvedSelectedKey] ?? nodes[0];

  const layout = React.useMemo(
    () =>
      computeSugiyamaLayout({
        nodes: nodes.map((item) => ({
          id: item.chapter.key,
          orderIndex: item.orderIndex,
          prerequisiteIds: item.prerequisiteKeys,
        })),
        direction: "TB",
        nodeWidth: SKILL_TREE_NODE_WIDTH,
        nodeHeight: SKILL_TREE_NODE_HEIGHT,
        layerGap: SKILL_TREE_LAYER_GAP,
        siblingGap: SKILL_TREE_SIBLING_GAP,
        padding: SKILL_TREE_PADDING,
      }),
    [nodes],
  );

  const focusKey = hoveredKey ?? selectedNode?.chapter.key ?? null;
  const lineage = React.useMemo(
    () =>
      computeDependencyLineage(
        nodes.map((item) => ({
          id: item.chapter.key,
          orderIndex: item.orderIndex,
          prerequisiteIds: item.prerequisiteKeys,
        })),
        focusKey,
      ),
    [focusKey, nodes],
  );

  const tiers = React.useMemo(
    () =>
      groupChaptersByTier(
        nodes.map((node) => ({
          id: node.chapter.key,
          orderIndex: node.orderIndex,
          prerequisiteIds: node.prerequisiteKeys,
          node,
        })),
      ),
    [nodes],
  );

  const handleNodeKeyDown = React.useCallback(
    (key: string, event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.defaultPrevented || hasNavigationModifier(event)) {
        return;
      }
      const pos = layout.nodes[key];
      if (!pos) {
        return;
      }
      const currentLayer = layout.layers[pos.depth];
      if (!currentLayer) {
        return;
      }

      let targetKey: string | undefined;
      if (event.key === "ArrowRight") {
        const nextIdx = Math.min(currentLayer.nodeIds.length - 1, pos.indexInLayer + 1);
        targetKey = currentLayer.nodeIds[nextIdx];
      } else if (event.key === "ArrowLeft") {
        const prevIdx = Math.max(0, pos.indexInLayer - 1);
        targetKey = currentLayer.nodeIds[prevIdx];
      } else if (event.key === "ArrowDown") {
        const nextLayer = layout.layers[pos.depth + 1];
        if (nextLayer && nextLayer.nodeIds.length > 0) {
          const mappedIdx = Math.min(nextLayer.nodeIds.length - 1, pos.indexInLayer);
          targetKey = nextLayer.nodeIds[mappedIdx];
        }
      } else if (event.key === "ArrowUp") {
        const prevLayer = layout.layers[pos.depth - 1];
        if (prevLayer && prevLayer.nodeIds.length > 0) {
          const mappedIdx = Math.min(prevLayer.nodeIds.length - 1, pos.indexInLayer);
          targetKey = prevLayer.nodeIds[mappedIdx];
        }
      } else if (event.key === "Home") {
        targetKey = layout.layers[0]?.nodeIds[0];
      } else if (event.key === "End") {
        const lastLayer = layout.layers[layout.layers.length - 1];
        targetKey = lastLayer?.nodeIds[lastLayer.nodeIds.length - 1];
      }

      if (targetKey && targetKey !== key) {
        event.preventDefault();
        onSelectChapterKey(targetKey);
        nodeRefs.current[targetKey]?.focus();
      }
    },
    [layout, onSelectChapterKey],
  );

  if (!selectedNode) {
    return null;
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Desktop >= 768px: Top-Down Sugiyama Preview Tree + Responsive Sticky/Inline Inspector */}
      <div className="border-rule wide:flex-row wide:items-start wide:gap-8 hidden border-t pt-5 md:flex md:flex-col md:gap-6">
        <div className="min-w-0 flex-1">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-graphite">
              Select any Chapter to inspect Steps, Prerequisites, or request changes.
            </span>
          </div>

          <DraftingFrame
            className="p-2"
            data-slot="draft-skill-tree-frame"
            draftingGrid
            tone="paper"
          >
            <div className="scroll-fade-x overflow-x-auto pb-2">
              <section
                aria-label="Draft Path skill tree"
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
                    const inLineage =
                      edge.fromId === focusKey ||
                      edge.toId === focusKey ||
                      (lineage.ancestorIds.has(edge.fromId) &&
                        (lineage.ancestorIds.has(edge.toId) || edge.toId === focusKey));
                    return (
                      <g key={edge.id} style={{ opacity: inLineage ? 1 : 0.28 }}>
                        <path
                          d={edge.path}
                          fill="none"
                          stroke={inLineage ? "var(--ink)" : "var(--rule-strong)"}
                          strokeDasharray="4 4"
                          strokeWidth={inLineage ? 1.8 : 1.3}
                        />
                        <circle
                          cx={edge.toPoint.x}
                          cy={edge.toPoint.y - 1}
                          fill={inLineage ? "var(--ink)" : "var(--rule-strong)"}
                          r={2.5}
                        />
                      </g>
                    );
                  })}
                </svg>

                {nodes.map((node) => {
                  const pos = layout.nodes[node.chapter.key];
                  if (!pos) {
                    return null;
                  }
                  const isSelected = node.chapter.key === selectedNode.chapter.key;
                  const isFocusedByLineage =
                    lineage.directPrereqIds.has(node.chapter.key) ||
                    lineage.directUnlockIds.has(node.chapter.key);
                  const isDimmed =
                    Boolean(hoveredKey) &&
                    node.chapter.key !== hoveredKey &&
                    !lineage.ancestorIds.has(node.chapter.key) &&
                    !lineage.directUnlockIds.has(node.chapter.key);

                  return (
                    <DraftTreeNodeButton
                      key={node.chapter.key}
                      buttonRef={(el) => {
                        nodeRefs.current[node.chapter.key] = el;
                      }}
                      height={pos.height}
                      isDimmed={isDimmed}
                      isFocusedByLineage={isFocusedByLineage}
                      isSelected={isSelected}
                      node={node}
                      onHover={(hovering) => {
                        setHoveredKey(hovering ? node.chapter.key : null);
                      }}
                      onKeyDown={(event) => {
                        handleNodeKeyDown(node.chapter.key, event);
                      }}
                      onSelect={() => {
                        onSelectChapterKey(node.chapter.key);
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
          aria-label="Draft Chapter inspector"
          className="border-ink wide:border-rule wide:sticky wide:top-8 wide:max-h-[calc(100dvh-5rem)] wide:w-[340px] wide:shrink-0 wide:self-start wide:overflow-x-hidden wide:overflow-y-auto wide:overscroll-contain wide:border-t-0 wide:border-l wide:pt-0 wide:pl-6 w-full border-t pt-6"
        >
          <DraftChapterInspector
            byKey={byKey}
            compactHeader
            isBusy={isBusy}
            node={selectedNode}
            onRefineChapter={onRefineChapter}
            onSelectChapterKey={onSelectChapterKey}
          />
        </aside>
      </div>

      {/* Mobile < 768px: Collapsed tier branch-list */}
      <div className="flex flex-col gap-5 md:hidden">
        {tiers.map((tier) => (
          <section key={tier.depth}>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 className="text-graphite text-xs font-medium">{tier.label}</h3>
              {tier.isParallel ? (
                <span className="text-pencil text-xs">Choose any order</span>
              ) : null}
            </div>

            <div className={cn(tier.isParallel && "border-rule border-l pl-3")}>
              {tier.chapters.map(({ node }) => {
                const { chapter } = node;
                const isOpen = mobileExpandedKey === chapter.key;
                const countXpSummary = `${chapter.steps.length} ${
                  chapter.steps.length === 1 ? "Step" : "Steps"
                }, ${node.xpTotal} XP`;

                return (
                  <div
                    key={chapter.key}
                    className={cn(
                      "border-t",
                      isOpen ? "border-ink" : "border-rule",
                      "last:border-rule last:border-b",
                    )}
                  >
                    <button
                      aria-expanded={isOpen}
                      className="hover:bg-paper-2 flex min-h-[var(--hit)] w-full cursor-pointer flex-col gap-1 border-0 bg-transparent py-3 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                      onClick={() => {
                        onSelectChapterKey(chapter.key);
                        setMobileExpandedKey((prev) => (prev === chapter.key ? null : chapter.key));
                      }}
                      type="button"
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <DraftNodeStatusIcon isRoot={node.prerequisiteKeys.length === 0} />
                          <span className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                            {chapter.title}
                          </span>
                          {node.marker ? <DiffMarkerBadge marker={node.marker} /> : null}
                        </span>
                        <ChevronIcon className="mt-1 shrink-0" open={isOpen} />
                      </div>
                      <div className="flex items-center justify-between gap-2 pl-5 text-xs">
                        <span className="text-graphite">{node.statusLabel}</span>
                        <span className="text-pencil font-mono font-medium tabular-nums">
                          {countXpSummary}
                        </span>
                      </div>
                    </button>

                    <DisclosurePanel open={isOpen}>
                      <div className="pt-1 pb-4">
                        <DraftChapterInspector
                          byKey={byKey}
                          compactHeader
                          hideHeader
                          isBusy={isBusy}
                          node={node}
                          onRefineChapter={onRefineChapter}
                          onSelectChapterKey={(targetKey) => {
                            onSelectChapterKey(targetKey);
                            setMobileExpandedKey(targetKey);
                          }}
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
