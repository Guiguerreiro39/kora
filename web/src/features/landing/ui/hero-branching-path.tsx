import { m, useReducedMotion } from "motion/react";
import * as React from "react";
import { cn } from "@/shared/lib/utils";

type SimulationChapterId = "ch-1" | "ch-2a" | "ch-2b" | "ch-3";
type DerivedChapterStatus = "completed" | "in-progress" | "available" | "locked";

interface SimulationChapterSpec {
  id: SimulationChapterId;
  code: string;
  title: string;
  total: number;
  prerequisiteIds: ReadonlyArray<SimulationChapterId>;
  targetStageIndex: number;
  desktopRect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

interface SimulationStageSpec {
  id: string;
  label: string;
  caption: string;
  doneByChapter: Record<SimulationChapterId, number>;
}

interface DerivedSimulationNode {
  spec: SimulationChapterSpec;
  status: DerivedChapterStatus;
  done: number;
  satisfiedPrereqCount: number;
  totalPrereqCount: number;
}

interface DesktopEdgeSpec {
  id: string;
  fromId: SimulationChapterId;
  toId: SimulationChapterId;
  d: string;
}

interface DesktopPortSpec {
  id: string;
  x: number;
  y: number;
  activeFromIds: ReadonlyArray<SimulationChapterId>;
}

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

const DESKTOP_WIDTH = 920;
const DESKTOP_HEIGHT = 272;
const NODE_WIDTH = 240;
const NODE_HEIGHT = 120;

const STAGE_DURATION_MS = 2600;
const FINAL_STAGE_DURATION_MS = 3200;
const REDUCED_MOTION_DEFAULT_STAGE = 2;

const SIMULATION_CHAPTERS: ReadonlyArray<SimulationChapterSpec> = [
  {
    id: "ch-1",
    code: "Ch. 1",
    title: "Foundations",
    total: 3,
    prerequisiteIds: [],
    targetStageIndex: 1,
    desktopRect: { x: 0, y: 76, width: NODE_WIDTH, height: NODE_HEIGHT },
  },
  {
    id: "ch-2a",
    code: "Ch. 2a",
    title: "Core Theory",
    total: 3,
    prerequisiteIds: ["ch-1"],
    targetStageIndex: 2,
    desktopRect: { x: 340, y: 2, width: NODE_WIDTH, height: NODE_HEIGHT },
  },
  {
    id: "ch-2b",
    code: "Ch. 2b",
    title: "Applied Practice",
    total: 3,
    prerequisiteIds: ["ch-1"],
    targetStageIndex: 3,
    desktopRect: { x: 340, y: 150, width: NODE_WIDTH, height: NODE_HEIGHT },
  },
  {
    id: "ch-3",
    code: "Ch. 3",
    title: "Capstone Project",
    total: 3,
    prerequisiteIds: ["ch-2a", "ch-2b"],
    targetStageIndex: 4,
    desktopRect: { x: 680, y: 76, width: NODE_WIDTH, height: NODE_HEIGHT },
  },
];

const SIMULATION_STAGES: ReadonlyArray<SimulationStageSpec> = [
  {
    id: "start",
    label: "Start",
    caption: "Complete Chapter 1 to unlock the branching Path.",
    doneByChapter: { "ch-1": 2, "ch-2a": 0, "ch-2b": 0, "ch-3": 0 },
  },
  {
    id: "fork",
    label: "Fork",
    caption: "Chapter 1 complete. Two parallel Branches unlock at once.",
    doneByChapter: { "ch-1": 3, "ch-2a": 0, "ch-2b": 0, "ch-3": 0 },
  },
  {
    id: "branch-a",
    label: "Branch A",
    caption: "Branch A done. Capstone waits until both Prerequisites finish (1/2).",
    doneByChapter: { "ch-1": 3, "ch-2a": 3, "ch-2b": 1, "ch-3": 0 },
  },
  {
    id: "merge",
    label: "Merge",
    caption: "Both Branches finished (2/2). Capstone Chapter unlocks.",
    doneByChapter: { "ch-1": 3, "ch-2a": 3, "ch-2b": 3, "ch-3": 1 },
  },
  {
    id: "complete",
    label: "Complete",
    caption: "Path complete. Every Chapter and Prerequisite verified.",
    doneByChapter: { "ch-1": 3, "ch-2a": 3, "ch-2b": 3, "ch-3": 3 },
  },
];

const DESKTOP_EDGES: ReadonlyArray<DesktopEdgeSpec> = [
  {
    id: "ch-1-to-ch-2a",
    fromId: "ch-1",
    toId: "ch-2a",
    d: "M 240 136 C 292 136, 288 62, 340 62",
  },
  {
    id: "ch-1-to-ch-2b",
    fromId: "ch-1",
    toId: "ch-2b",
    d: "M 240 136 C 292 136, 288 210, 340 210",
  },
  {
    id: "ch-2a-to-ch-3",
    fromId: "ch-2a",
    toId: "ch-3",
    d: "M 580 62 C 632 62, 628 136, 680 136",
  },
  {
    id: "ch-2b-to-ch-3",
    fromId: "ch-2b",
    toId: "ch-3",
    d: "M 580 210 C 632 210, 628 136, 680 136",
  },
];

const DESKTOP_PORTS: ReadonlyArray<DesktopPortSpec> = [
  { id: "ch-1-out", x: 240, y: 136, activeFromIds: ["ch-1"] },
  { id: "ch-2a-in", x: 340, y: 62, activeFromIds: ["ch-1"] },
  { id: "ch-2b-in", x: 340, y: 210, activeFromIds: ["ch-1"] },
  { id: "ch-2a-out", x: 580, y: 62, activeFromIds: ["ch-2a"] },
  { id: "ch-2b-out", x: 580, y: 210, activeFromIds: ["ch-2b"] },
  { id: "ch-3-in", x: 680, y: 136, activeFromIds: ["ch-2a", "ch-2b"] },
];

function deriveSimulationNodes(
  stage: SimulationStageSpec,
): Record<SimulationChapterId, DerivedSimulationNode> {
  const completedIds = new Set<SimulationChapterId>();
  for (const chapter of SIMULATION_CHAPTERS) {
    const done = stage.doneByChapter[chapter.id];
    if (done >= chapter.total) {
      completedIds.add(chapter.id);
    }
  }

  const derived = {} as Record<SimulationChapterId, DerivedSimulationNode>;
  for (const spec of SIMULATION_CHAPTERS) {
    const done = stage.doneByChapter[spec.id];
    const totalPrereqCount = spec.prerequisiteIds.length;
    const satisfiedPrereqCount = spec.prerequisiteIds.filter((pid) => completedIds.has(pid)).length;
    const isLocked = totalPrereqCount > 0 && satisfiedPrereqCount < totalPrereqCount;
    const isCompleted = !isLocked && done >= spec.total;
    const status: DerivedChapterStatus = isLocked
      ? "locked"
      : isCompleted
        ? "completed"
        : done > 0
          ? "in-progress"
          : "available";

    derived[spec.id] = {
      spec,
      status,
      done,
      satisfiedPrereqCount,
      totalPrereqCount,
    };
  }

  return derived;
}

function getStatusLabel(status: DerivedChapterStatus): string {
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

function PlayPauseIcon({ isAutoPlaying }: { isAutoPlaying: boolean }) {
  if (isAutoPlaying) {
    return (
      <svg
        aria-hidden="true"
        className="size-3.5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.7}
        viewBox="0 0 16 16"
      >
        <path d="M5.5 3.5v9M10.5 3.5v9" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      className="size-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.7}
      viewBox="0 0 16 16"
    >
      <path d="M4.5 3.25 12.25 8 4.5 12.75V3.25Z" />
    </svg>
  );
}

function SimulationNodeCard({
  node,
  isPathComplete,
  onSelect,
  className,
  style,
}: {
  node: DerivedSimulationNode;
  isPathComplete: boolean;
  onSelect: () => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { spec, status, done, satisfiedPrereqCount, totalPrereqCount } = node;
  const statusLabel = getStatusLabel(status);
  const segments = Array.from({ length: spec.total }, (_, index) => index + 1);
  const isHighlighted = status === "in-progress" || isPathComplete;
  const prereqSummary =
    totalPrereqCount > 0
      ? `, ${satisfiedPrereqCount} of ${totalPrereqCount} Prerequisites satisfied`
      : "";

  return (
    <button
      aria-label={`${spec.code} ${spec.title}: ${statusLabel}, ${done} of ${spec.total} Steps${prereqSummary}`}
      className={cn(
        "flex cursor-pointer flex-col justify-between rounded-md border px-3 py-2.5 text-left transition-[background-color,border-color,color,transform] duration-[var(--t-ui)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 md:px-3.5 md:py-3",
        isHighlighted
          ? "border-accent bg-accent-wash text-ink"
          : status === "completed"
            ? "border-accent-border bg-paper text-ink hover:border-accent hover:bg-paper-2"
            : status === "available"
              ? "border-rule-strong bg-paper text-ink hover:border-ink hover:bg-paper-2"
              : "border-rule bg-paper-2 text-graphite hover:border-rule-strong",
        className,
      )}
      data-chapter-id={spec.id}
      data-chapter-status={status}
      data-slot="hero-branch-node"
      onClick={onSelect}
      style={style}
      type="button"
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <ChapterStatusIcon className="size-3.5" status={status} />
          <span
            className={cn(
              "truncate text-sm font-medium transition-colors duration-[var(--t-ui)] ease-out motion-reduce:transition-none",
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
        <span className="text-pencil shrink-0 font-mono text-sm font-medium tabular-nums">
          {done}/{spec.total}
        </span>
      </div>

      <div className="min-w-0">
        <span className="text-pencil block font-mono text-sm leading-[18px]">{spec.code}</span>
        <span className="text-ink block truncate text-base leading-[20px] font-semibold tracking-[-0.01em] md:text-[16px] md:leading-[22px]">
          {spec.title}
        </span>
      </div>

      <div className="flex min-h-[18px] w-full items-center">
        {status === "locked" ? (
          <div className="text-pencil flex w-full items-center justify-between gap-2 text-sm">
            <span className="truncate">Prerequisites</span>
            <span className="shrink-0 font-mono tabular-nums">
              {satisfiedPrereqCount}/{totalPrereqCount}
            </span>
          </div>
        ) : (
          <div aria-hidden="true" className="grid h-1.5 w-full grid-cols-3 gap-[3px]">
            {segments.map((segment) => {
              const isFilled = segment <= done;
              return (
                <span
                  key={segment}
                  className={cn(
                    "h-full origin-bottom rounded-[1px] transition-[background-color,transform] duration-[var(--t-fill)] ease-out motion-reduce:transition-none",
                    isFilled ? "bg-accent scale-y-100" : "bg-rule scale-y-[0.85]",
                  )}
                />
              );
            })}
          </div>
        )}
      </div>
    </button>
  );
}

function MobileBranchConnector({
  kind,
  leftActive,
  rightActive,
  shouldReduceMotion,
}: {
  kind: "fork" | "merge";
  leftActive: boolean;
  rightActive: boolean;
  shouldReduceMotion: boolean;
}) {
  const leftPath =
    kind === "fork" ? "M 160 0 C 160 22, 77.5 18, 77.5 40" : "M 77.5 0 C 77.5 22, 160 18, 160 40";
  const rightPath =
    kind === "fork"
      ? "M 160 0 C 160 22, 242.5 18, 242.5 40"
      : "M 242.5 0 C 242.5 22, 160 18, 160 40";
  const centerActive = leftActive || rightActive;

  return (
    <div aria-hidden="true" className="relative mx-auto h-10 w-full">
      <svg
        aria-hidden="true"
        className="pointer-events-none block h-full w-full"
        fill="none"
        preserveAspectRatio="none"
        viewBox="0 0 320 40"
      >
        <path
          d={leftPath}
          stroke="var(--rule)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={rightPath}
          stroke="var(--rule)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        <m.path
          animate={{
            pathLength: leftActive ? 1 : 0,
            opacity: leftActive ? 1 : 0,
          }}
          d={leftPath}
          initial={{
            pathLength: leftActive ? 1 : 0,
            opacity: leftActive ? 1 : 0,
          }}
          stroke="var(--accent)"
          strokeLinecap="round"
          strokeWidth={1.75}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : leftActive
                ? {
                    pathLength: { duration: 0.55, ease: KORA_EASE_OUT },
                    opacity: { duration: 0.15, ease: "easeOut" },
                  }
                : {
                    pathLength: { duration: 0.25, ease: KORA_EASE_OUT },
                    opacity: { duration: 0.2, ease: "easeOut" },
                  }
          }
          vectorEffect="non-scaling-stroke"
        />
        <m.path
          animate={{
            pathLength: rightActive ? 1 : 0,
            opacity: rightActive ? 1 : 0,
          }}
          d={rightPath}
          initial={{
            pathLength: rightActive ? 1 : 0,
            opacity: rightActive ? 1 : 0,
          }}
          stroke="var(--accent)"
          strokeLinecap="round"
          strokeWidth={1.75}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : rightActive
                ? {
                    pathLength: { duration: 0.55, ease: KORA_EASE_OUT },
                    opacity: { duration: 0.15, ease: "easeOut" },
                  }
                : {
                    pathLength: { duration: 0.25, ease: KORA_EASE_OUT },
                    opacity: { duration: 0.2, ease: "easeOut" },
                  }
          }
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <span
        className={cn(
          "pointer-events-none absolute left-1/2 size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-[var(--t-ui)] ease-out motion-reduce:transition-none",
          kind === "fork" ? "top-0" : "top-full",
          centerActive ? "bg-accent" : "bg-rule-strong",
        )}
      />
      <span
        className={cn(
          "pointer-events-none absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-[var(--t-ui)] ease-out motion-reduce:transition-none",
          kind === "fork" ? "top-full" : "top-0",
          leftActive ? "bg-accent" : "bg-rule-strong",
        )}
        style={{ left: "24.21875%" }}
      />
      <span
        className={cn(
          "pointer-events-none absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-[var(--t-ui)] ease-out motion-reduce:transition-none",
          kind === "fork" ? "top-full" : "top-0",
          rightActive ? "bg-accent" : "bg-rule-strong",
        )}
        style={{ left: "75.78125%" }}
      />
    </div>
  );
}

export function HeroBranchingPath() {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [stageIndex, setStageIndex] = React.useState<number>(() =>
    shouldReduceMotion ? REDUCED_MOTION_DEFAULT_STAGE : 0,
  );
  const [isAutoPlaying, setIsAutoPlaying] = React.useState<boolean>(() => !shouldReduceMotion);
  const hasUserInteractedRef = React.useRef(false);

  React.useEffect(() => {
    if (shouldReduceMotion) {
      setIsAutoPlaying(false);
      if (!hasUserInteractedRef.current) {
        setStageIndex(REDUCED_MOTION_DEFAULT_STAGE);
      }
    }
  }, [shouldReduceMotion]);

  React.useEffect(() => {
    if (!isAutoPlaying) {
      return;
    }
    const delayMs =
      stageIndex === SIMULATION_STAGES.length - 1 ? FINAL_STAGE_DURATION_MS : STAGE_DURATION_MS;
    const timerId = window.setTimeout(() => {
      setStageIndex((current) => (current + 1) % SIMULATION_STAGES.length);
    }, delayMs);
    return () => {
      window.clearTimeout(timerId);
    };
  }, [isAutoPlaying, stageIndex]);

  const currentStage = SIMULATION_STAGES[stageIndex] ?? SIMULATION_STAGES[0];
  const nodesById = React.useMemo(() => deriveSimulationNodes(currentStage), [currentStage]);
  const isPathComplete = stageIndex === SIMULATION_STAGES.length - 1;

  const handleSelectStage = React.useCallback((index: number) => {
    hasUserInteractedRef.current = true;
    setIsAutoPlaying(false);
    setStageIndex(index);
  }, []);

  const handleToggleAutoPlay = React.useCallback(() => {
    hasUserInteractedRef.current = true;
    setIsAutoPlaying((playing) => !playing);
  }, []);

  const ch1Complete = nodesById["ch-1"].status === "completed";
  const ch2aComplete = nodesById["ch-2a"].status === "completed";
  const ch2bComplete = nodesById["ch-2b"].status === "completed";

  return (
    <section
      aria-label="Interactive branching Path simulation"
      data-slot="hero-branching-path"
      data-stage={currentStage.id}
    >
      {/* Desktop Horizontal Diamond Canvas */}
      <div
        className="relative mx-auto hidden h-[272px] w-full max-w-[920px] md:block"
        data-slot="hero-branching-desktop"
      >
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
          fill="none"
          preserveAspectRatio="none"
          viewBox={`0 0 ${DESKTOP_WIDTH} ${DESKTOP_HEIGHT}`}
        >
          {DESKTOP_EDGES.map((edge) => {
            const isActive = nodesById[edge.fromId].status === "completed";
            return (
              <g key={edge.id}>
                <path
                  d={edge.d}
                  stroke="var(--rule)"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
                <m.path
                  animate={{
                    pathLength: isActive ? 1 : 0,
                    opacity: isActive ? 1 : 0,
                  }}
                  d={edge.d}
                  data-edge-active={isActive ? "true" : "false"}
                  initial={{
                    pathLength: isActive ? 1 : 0,
                    opacity: isActive ? 1 : 0,
                  }}
                  stroke="var(--accent)"
                  strokeLinecap="round"
                  strokeWidth={1.75}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : isActive
                        ? {
                            pathLength: { duration: 0.55, ease: KORA_EASE_OUT },
                            opacity: { duration: 0.15, ease: "easeOut" },
                          }
                        : {
                            pathLength: { duration: 0.25, ease: KORA_EASE_OUT },
                            opacity: { duration: 0.2, ease: "easeOut" },
                          }
                  }
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
        </svg>

        {SIMULATION_CHAPTERS.map((chapter) => {
          const node = nodesById[chapter.id];
          const { x, y, width, height } = chapter.desktopRect;
          return (
            <SimulationNodeCard
              key={chapter.id}
              className="absolute"
              isPathComplete={isPathComplete}
              node={node}
              onSelect={() => {
                handleSelectStage(chapter.targetStageIndex);
              }}
              style={{
                left: `${(x / DESKTOP_WIDTH) * 100}%`,
                top: `${y}px`,
                width: `${(width / DESKTOP_WIDTH) * 100}%`,
                height: `${height}px`,
              }}
            />
          );
        })}

        {DESKTOP_PORTS.map((port) => {
          const isActive = port.activeFromIds.some(
            (fromId) => nodesById[fromId].status === "completed",
          );
          return (
            <span
              key={port.id}
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-[var(--t-ui)] ease-out motion-reduce:transition-none",
                isActive ? "bg-accent" : "bg-rule-strong",
              )}
              style={{
                left: `${(port.x / DESKTOP_WIDTH) * 100}%`,
                top: `${port.y}px`,
              }}
            />
          );
        })}
      </div>

      {/* Mobile Vertical Diamond Tier Layout */}
      <div
        className="mx-auto flex w-full max-w-[360px] flex-col md:hidden"
        data-slot="hero-branching-mobile"
      >
        <SimulationNodeCard
          className="mx-auto min-h-[112px] w-full max-w-[260px]"
          isPathComplete={isPathComplete}
          node={nodesById["ch-1"]}
          onSelect={() => {
            handleSelectStage(nodesById["ch-1"].spec.targetStageIndex);
          }}
        />

        <MobileBranchConnector
          kind="fork"
          leftActive={ch1Complete}
          rightActive={ch1Complete}
          shouldReduceMotion={shouldReduceMotion}
        />

        <div className="grid grid-cols-2 gap-3">
          <SimulationNodeCard
            className="min-h-[116px] w-full"
            isPathComplete={isPathComplete}
            node={nodesById["ch-2a"]}
            onSelect={() => {
              handleSelectStage(nodesById["ch-2a"].spec.targetStageIndex);
            }}
          />
          <SimulationNodeCard
            className="min-h-[116px] w-full"
            isPathComplete={isPathComplete}
            node={nodesById["ch-2b"]}
            onSelect={() => {
              handleSelectStage(nodesById["ch-2b"].spec.targetStageIndex);
            }}
          />
        </div>

        <MobileBranchConnector
          kind="merge"
          leftActive={ch2aComplete}
          rightActive={ch2bComplete}
          shouldReduceMotion={shouldReduceMotion}
        />

        <SimulationNodeCard
          className="mx-auto min-h-[112px] w-full max-w-[260px]"
          isPathComplete={isPathComplete}
          node={nodesById["ch-3"]}
          onSelect={() => {
            handleSelectStage(nodesById["ch-3"].spec.targetStageIndex);
          }}
        />
      </div>

      {/* Calm Simulation Controls & Live Caption Bar */}
      <div className="border-rule mt-5 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p
          aria-atomic="true"
          aria-live={isAutoPlaying ? "off" : "polite"}
          className="text-graphite text-sm text-pretty"
        >
          {currentStage.caption}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <fieldset
            aria-label="Simulation steps"
            className="border-rule divide-rule m-0 inline-flex min-w-0 divide-x overflow-hidden rounded-md border p-0"
          >
            {SIMULATION_STAGES.map((stage, index) => {
              const isSelected = index === stageIndex;
              return (
                <button
                  key={stage.id}
                  aria-pressed={isSelected}
                  className={cn(
                    "relative inline-flex min-h-[var(--hit)] cursor-pointer items-center justify-center px-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[34px] md:px-3",
                    isSelected
                      ? "bg-accent-wash text-accent"
                      : "bg-paper text-graphite hover:bg-paper-2 hover:text-ink",
                  )}
                  onClick={() => {
                    handleSelectStage(index);
                  }}
                  type="button"
                >
                  <span>{stage.label}</span>
                  {isSelected ? (
                    <m.span
                      aria-hidden="true"
                      className="bg-accent pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                      layoutId="hero-stage-indicator"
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
          </fieldset>

          <button
            aria-label={isAutoPlaying ? "Pause branching simulation" : "Play branching simulation"}
            className="border-rule-strong bg-paper text-graphite hover:bg-paper-2 hover:text-ink inline-flex min-h-[var(--hit)] cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-[background-color,border-color,color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[34px]"
            onClick={handleToggleAutoPlay}
            type="button"
          >
            <PlayPauseIcon isAutoPlaying={isAutoPlaying} />
            <span>{isAutoPlaying ? "Pause" : "Play"}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
