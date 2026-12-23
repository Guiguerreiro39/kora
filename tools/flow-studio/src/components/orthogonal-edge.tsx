import { BaseEdge, EdgeLabelRenderer, type EdgeProps, getSmoothStepPath } from "@xyflow/react";
import type { ElkPoint } from "elkjs/lib/elk-api.js";
import type { OrthogonalEdgeData } from "../lib/elk-layout.ts";

function buildOrthogonalPath(points: ElkPoint[]): string {
  if (points.length < 2) {
    return "";
  }
  const [first, ...rest] = points;
  const commands = [`M ${first.x} ${first.y}`];
  for (const pt of rest) {
    commands.push(`L ${pt.x} ${pt.y}`);
  }
  return commands.join(" ");
}

export function OrthogonalEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps) {
  const edgeData = data as OrthogonalEdgeData | undefined;
  const qEdge = edgeData?.edge;
  const points = edgeData?.points ?? [];
  const traceHighlight = edgeData?.traceHighlight;
  const traceTone = edgeData?.traceTone ?? "counterexample";
  const isAccentTrace =
    (traceHighlight === "active" || traceHighlight === "path") &&
    (traceTone === "interactive" || traceTone === "witness");
  const isCounterexample =
    !isAccentTrace &&
    (traceHighlight === "active" ||
      traceHighlight === "path" ||
      (traceHighlight === undefined && (qEdge?.onCounterexampleOf.length ?? 0) > 0));
  const isDimmed = traceHighlight === "dimmed";

  let edgePath: string;
  let labelX: number;
  let labelY: number;

  if (points.length >= 2) {
    edgePath = buildOrthogonalPath(points);
    const mid = edgeData?.labelPosition ?? points[Math.floor(points.length / 2)];
    labelX = mid.x;
    labelY = mid.y;
  } else {
    const offsetStep =
      edgeData && edgeData.parallelTotal > 1
        ? (edgeData.parallelIndex - (edgeData.parallelTotal - 1) / 2) * 26
        : 0;
    const [fallbackPath, fx, fy] = getSmoothStepPath({
      sourceX,
      sourceY: sourceY + offsetStep,
      sourcePosition,
      targetX,
      targetY: targetY + offsetStep,
      targetPosition,
      borderRadius: 4,
    });
    edgePath = fallbackPath;
    labelX = fx;
    labelY = fy;
  }

  const strokeColor = isCounterexample
    ? "var(--alarm)"
    : isAccentTrace || selected
      ? "var(--accent)"
      : "var(--rule-strong)";

  const markerId = isCounterexample
    ? "url(#flow-arrow-alarm)"
    : isAccentTrace || selected
      ? "url(#flow-arrow-accent)"
      : "url(#flow-arrow-default)";

  const strokeWidth =
    traceHighlight === "active" ? 2.75 : isCounterexample || isAccentTrace || selected ? 2 : 1.25;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerId}
        style={{
          stroke: strokeColor,
          strokeWidth,
          opacity: isDimmed ? 0.25 : 1,
        }}
      />

      {qEdge ? (
        <EdgeLabelRenderer>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              edgeData?.onSelectEdge?.(qEdge);
            }}
            data-slot="edge-label"
            data-edge-id={qEdge.id}
            data-counterexample={isCounterexample ? "true" : "false"}
            data-trace-highlight={traceHighlight ?? "none"}
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
              opacity: isDimmed ? 0.35 : 1,
            }}
            className={`nodrag nopan inline-flex max-w-[240px] cursor-pointer items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs transition-[border-color,background-color,opacity] duration-150 ${
              isCounterexample
                ? "border-alarm bg-alarm-wash text-alarm"
                : isAccentTrace || selected
                  ? "border-accent-border bg-accent-wash text-ink"
                  : "border-rule bg-paper text-graphite hover:border-rule-strong hover:text-ink"
            }`}
            title={
              qEdge.description
                ? `${qEdge.label} — ${qEdge.description} (${qEdge.actions.join(", ")}, ${qEdge.transitionCount} transitions)`
                : `${qEdge.label} (${qEdge.actions.join(", ")}, ${qEdge.transitionCount} transitions)`
            }
          >
            <span className="truncate">{qEdge.label}</span>
            <span className="text-pencil shrink-0 font-mono tabular-nums">
              {qEdge.transitionCount}
            </span>
          </button>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}
