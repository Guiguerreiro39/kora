import { Fragment, type KeyboardEvent } from "react";
import type { PlayableTrace } from "../../shared/snapshot.ts";
import { ensureTraceActorLanes, resolveStepActors } from "../../shared/trace-narration.ts";

export interface ActorSequenceDiagramProps {
  trace: PlayableTrace;
  activeStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
}

const LANE_WIDTH = 168;
const MIN_CANVAS_WIDTH = 420;
const SIDE_PADDING = 52;
const HEADER_Y = 12;
const HEADER_HEIGHT = 30;
const LIFELINE_TOP = HEADER_Y + HEADER_HEIGHT + 4;
const FIRST_ROW_Y = LIFELINE_TOP + 26;
const ROW_HEIGHT = 44;
const BOTTOM_PADDING = 28;
const SELF_LOOP_WIDTH = 44;

function truncateLabel(text: string, maxLen: number): string {
  if (text.length <= maxLen) {
    return text;
  }
  return `${text.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function ActorSequenceDiagram({
  trace,
  activeStepIndex,
  onSelectStep,
}: ActorSequenceDiagramProps) {
  const lanes = ensureTraceActorLanes(trace);
  const laneIndexById = new Map<string, number>();
  for (let i = 0; i < lanes.length; i += 1) {
    laneIndexById.set(lanes[i].id, i);
  }

  const fallbackActorId = lanes[0]?.id ?? "System";
  const isAlarm = trace.tone === "counterexample";
  const toneColor = isAlarm ? "var(--alarm)" : "var(--accent)";
  const toneWash = isAlarm ? "var(--alarm-wash)" : "var(--accent-wash)";
  const toneBorder = isAlarm ? "var(--alarm)" : "var(--accent-border)";
  const activeMarkerId = isAlarm ? "seq-arrow-alarm" : "seq-arrow-accent";

  const stepCount = trace.steps.length;
  const innerWidth = Math.max(
    MIN_CANVAS_WIDTH,
    lanes.length <= 1 ? MIN_CANVAS_WIDTH : (lanes.length - 1) * LANE_WIDTH + SIDE_PADDING * 2,
  );
  const diagramHeight = FIRST_ROW_Y + Math.max(1, stepCount) * ROW_HEIGHT + BOTTOM_PADDING;

  const laneCenterX = (index: number): number => {
    if (lanes.length <= 1) {
      return innerWidth / 2;
    }
    const usable = innerWidth - SIDE_PADDING * 2;
    return SIDE_PADDING + (index / (lanes.length - 1)) * usable;
  };

  const handleKeyDown = (event: KeyboardEvent<SVGGElement>, index: number) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectStep(index);
    }
  };

  if (stepCount === 0) {
    return <div className="text-pencil py-4 text-center text-xs">No trace steps to display.</div>;
  }

  const loopStartStepIdx =
    trace.loopStartIndex !== undefined
      ? trace.steps.findIndex((s) => s.stepIndex === trace.loopStartIndex)
      : -1;

  return (
    <div
      data-slot="actor-sequence-diagram"
      data-trace-tone={trace.tone}
      className="border-rule bg-paper overflow-x-auto rounded-md border"
    >
      <svg
        role="img"
        aria-label={`Actor sequence diagram for ${trace.title}`}
        width={innerWidth}
        height={diagramHeight}
        viewBox={`0 0 ${innerWidth} ${diagramHeight}`}
        className="block min-w-full font-sans"
      >
        <defs>
          <marker
            id="seq-arrow-default"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--rule-strong)" />
          </marker>
          <marker
            id="seq-arrow-accent"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--accent)" />
          </marker>
          <marker
            id="seq-arrow-alarm"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--alarm)" />
          </marker>
        </defs>

        {lanes.map((lane, laneIdx) => {
          const cx = laneCenterX(laneIdx);
          const boxWidth = Math.min(138, Math.max(92, lane.label.length * 7.2 + 24));
          const headerStroke =
            lane.tone === "alarm"
              ? "var(--alarm)"
              : lane.tone === "accent"
                ? "var(--accent-border)"
                : "var(--rule-strong)";
          const headerFill =
            lane.tone === "alarm"
              ? "var(--alarm-wash)"
              : lane.tone === "accent"
                ? "var(--accent-wash)"
                : "var(--paper-2)";

          return (
            <g key={lane.id} data-slot="sequence-lane" data-actor-id={lane.id}>
              <line
                x1={cx}
                y1={LIFELINE_TOP}
                x2={cx}
                y2={diagramHeight - BOTTOM_PADDING / 2}
                stroke="var(--rule)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <rect
                x={cx - boxWidth / 2}
                y={HEADER_Y}
                width={boxWidth}
                height={HEADER_HEIGHT}
                rx={6}
                fill={headerFill}
                stroke={headerStroke}
                strokeWidth={1}
              />
              <text
                x={cx}
                y={HEADER_Y + HEADER_HEIGHT / 2 + 4}
                textAnchor="middle"
                fill="var(--ink)"
                fontSize={12}
                fontWeight={600}
              >
                {truncateLabel(lane.label, 18)}
              </text>
            </g>
          );
        })}

        {loopStartStepIdx >= 0 && stepCount > 1 ? (
          <path
            data-slot="sequence-lasso-path"
            d={`M 18 ${FIRST_ROW_Y + (stepCount - 1) * ROW_HEIGHT} L 8 ${FIRST_ROW_Y + (stepCount - 1) * ROW_HEIGHT} L 8 ${FIRST_ROW_Y + loopStartStepIdx * ROW_HEIGHT} L 18 ${FIRST_ROW_Y + loopStartStepIdx * ROW_HEIGHT}`}
            fill="none"
            stroke="var(--alarm)"
            strokeWidth={1.25}
            strokeDasharray="4 3"
            markerEnd="url(#seq-arrow-alarm)"
          />
        ) : null}

        {trace.steps.map((step, index) => {
          const isActive = index === activeStepIndex;
          const rowY = FIRST_ROW_Y + index * ROW_HEIGHT;
          const { fromActor, toActor } = resolveStepActors(step, fallbackActorId);
          const fromIdx = laneIndexById.get(fromActor) ?? 0;
          const toIdx = laneIndexById.get(toActor) ?? fromIdx;
          const fromX = laneCenterX(fromIdx);
          const toX = laneCenterX(toIdx);
          const isSelf = fromIdx === toIdx || index === 0;
          const displayLabel = `${step.stepIndex}. ${
            step.message ??
            (index === 0 ? "Initial state" : step.label || step.signature || step.action)
          }`;
          const stroke = isActive ? toneColor : "var(--rule-strong)";
          const strokeWidth = isActive ? 2 : 1.25;
          const markerEnd = `url(#${isActive ? activeMarkerId : "seq-arrow-default"})`;
          const textColor = isActive ? toneColor : "var(--ink)";

          const pillMaxLen = isSelf ? 38 : 42;
          const shownLabel = truncateLabel(displayLabel, pillMaxLen);
          const labelWidth = Math.min(280, Math.max(84, shownLabel.length * 6.3 + 16));

          if (isSelf) {
            const loopX = Math.min(innerWidth - 16, fromX + SELF_LOOP_WIDTH);
            const labelX = Math.min(innerWidth - labelWidth - 8, Math.max(8, fromX + 10));
            const pillY = rowY - 21;

            return (
              <Fragment key={`${step.stepIndex}-${step.concreteStateId}`}>
                {/* biome-ignore lint/a11y/useSemanticElements: SVG <g> arrows cannot use HTML <button> */}
                <g
                  role="button"
                  tabIndex={0}
                  aria-label={`Select step ${step.stepIndex}: ${displayLabel}`}
                  aria-pressed={isActive}
                  data-slot="sequence-step"
                  data-step-index={step.stepIndex}
                  data-active={isActive ? "true" : "false"}
                  onClick={() => onSelectStep(index)}
                  onKeyDown={(e) => handleKeyDown(e, index)}
                  className="cursor-pointer outline-none"
                >
                  <rect
                    x={0}
                    y={rowY - ROW_HEIGHT / 2}
                    width={innerWidth}
                    height={ROW_HEIGHT}
                    fill={isActive ? toneWash : "transparent"}
                    fillOpacity={isActive ? 0.55 : 0}
                  />
                  {index === 0 ? (
                    <>
                      <circle
                        cx={fromX}
                        cy={rowY}
                        r={5}
                        fill={isActive ? toneColor : "var(--paper)"}
                        stroke={stroke}
                        strokeWidth={1.5}
                      />
                      <rect
                        x={labelX}
                        y={rowY - 11}
                        width={labelWidth}
                        height={20}
                        rx={4}
                        fill={isActive ? toneWash : "var(--paper)"}
                        stroke={isActive ? toneBorder : "var(--rule)"}
                        strokeWidth={1}
                      />
                      <text
                        x={labelX + 8}
                        y={rowY + 3}
                        fill={textColor}
                        fontSize={12}
                        fontFamily="var(--font-num)"
                      >
                        {shownLabel}
                      </text>
                    </>
                  ) : (
                    <>
                      <path
                        d={`M ${fromX} ${rowY - 6} L ${loopX} ${rowY - 6} L ${loopX} ${rowY + 8} L ${fromX + 4} ${rowY + 8}`}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                        markerEnd={markerEnd}
                      />
                      <rect
                        x={labelX}
                        y={pillY}
                        width={labelWidth}
                        height={18}
                        rx={4}
                        fill={isActive ? toneWash : "var(--paper)"}
                        stroke={isActive ? toneBorder : "var(--rule)"}
                        strokeWidth={1}
                      />
                      <text
                        x={labelX + 8}
                        y={pillY + 13}
                        fill={textColor}
                        fontSize={12}
                        fontFamily="var(--font-num)"
                      >
                        {shownLabel}
                      </text>
                    </>
                  )}
                </g>
              </Fragment>
            );
          }

          const direction = toX > fromX ? 1 : -1;
          const endX = toX - direction * 4;
          const midX = (fromX + toX) / 2;
          const clampedLabelX = Math.max(
            8,
            Math.min(innerWidth - labelWidth - 8, midX - labelWidth / 2),
          );
          const pillY = rowY - 22;

          return (
            <Fragment key={`${step.stepIndex}-${step.concreteStateId}`}>
              {/* biome-ignore lint/a11y/useSemanticElements: SVG <g> arrows cannot use HTML <button> */}
              <g
                role="button"
                tabIndex={0}
                aria-label={`Select step ${step.stepIndex}: ${displayLabel}`}
                aria-pressed={isActive}
                data-slot="sequence-step"
                data-step-index={step.stepIndex}
                data-active={isActive ? "true" : "false"}
                onClick={() => onSelectStep(index)}
                onKeyDown={(e) => handleKeyDown(e, index)}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={0}
                  y={rowY - ROW_HEIGHT / 2}
                  width={innerWidth}
                  height={ROW_HEIGHT}
                  fill={isActive ? toneWash : "transparent"}
                  fillOpacity={isActive ? 0.55 : 0}
                />
                <circle cx={fromX} cy={rowY} r={2.5} fill={stroke} />
                <line
                  x1={fromX}
                  y1={rowY}
                  x2={endX}
                  y2={rowY}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  markerEnd={markerEnd}
                />
                <rect
                  x={clampedLabelX}
                  y={pillY}
                  width={labelWidth}
                  height={18}
                  rx={4}
                  fill={isActive ? toneWash : "var(--paper)"}
                  stroke={isActive ? toneBorder : "var(--rule)"}
                  strokeWidth={1}
                />
                <text
                  x={clampedLabelX + labelWidth / 2}
                  y={pillY + 13}
                  textAnchor="middle"
                  fill={textColor}
                  fontSize={12}
                  fontFamily="var(--font-num)"
                >
                  {shownLabel}
                </text>
              </g>
            </Fragment>
          );
        })}
      </svg>
    </div>
  );
}
