import { Handle, type NodeProps, Position } from "@xyflow/react";
import type { InvariantBucketStatus } from "../../shared/snapshot.ts";
import type { QuotientNodeData } from "../lib/elk-layout.ts";

const STATUS_FRAME: Record<InvariantBucketStatus, string> = {
  holds: "bg-paper border-rule-strong",
  mayBreak: "bg-accent-wash border-accent-border",
  breaks: "bg-alarm-wash border-alarm",
};

const STATUS_BADGE: Record<InvariantBucketStatus, { label: string; className: string }> = {
  holds: {
    label: "holds",
    className: "border-rule text-graphite bg-paper-2",
  },
  mayBreak: {
    label: "mayBreak",
    className: "border-accent-border text-accent bg-accent-wash",
  },
  breaks: {
    label: "breaks",
    className: "border-alarm text-alarm bg-alarm-wash",
  },
};

export function QuotientNodeCard({ data, selected }: NodeProps) {
  const {
    node,
    traceHighlight,
    traceTone = "counterexample",
    traceStepIndex,
  } = data as QuotientNodeData;
  const badge = STATUS_BADGE[node.invariantStatus];
  const isAccentTrace = traceTone === "interactive" || traceTone === "witness";

  let frameClass: string;
  if (traceHighlight === "active") {
    frameClass = isAccentTrace
      ? "bg-accent-wash border-accent ring-1 ring-accent"
      : "bg-alarm-wash border-alarm ring-1 ring-alarm";
  } else if (selected) {
    frameClass =
      node.invariantStatus === "breaks"
        ? "bg-alarm-wash border-alarm ring-1 ring-alarm"
        : "bg-accent-wash border-accent ring-1 ring-accent";
  } else if (traceHighlight === "path") {
    frameClass = isAccentTrace
      ? node.invariantStatus === "breaks"
        ? "bg-alarm-wash border-alarm"
        : "bg-paper border-accent-border"
      : node.invariantStatus === "breaks"
        ? "bg-alarm-wash border-alarm"
        : "bg-paper border-alarm/75";
  } else {
    frameClass = STATUS_FRAME[node.invariantStatus];
  }

  const dimClass = traceHighlight === "dimmed" ? "opacity-40" : "";

  const visibleLoops = node.selfLoopActions.slice(0, 2);
  const hiddenLoopCount = Math.max(0, node.selfLoopActions.length - visibleLoops.length);
  const totalSelfLoopTransitions = node.selfLoopActions.reduce(
    (sum, item) => sum + item.transitionCount,
    0,
  );
  const selfLoopTooltip = node.selfLoopActions
    .map((loop) => `${loop.action} (${loop.transitionCount})`)
    .join(", ");

  return (
    <div
      data-slot="quotient-node"
      data-node-id={node.id}
      data-invariant-status={node.invariantStatus}
      data-trace-highlight={traceHighlight ?? "none"}
      title={node.description || undefined}
      className={`flex h-full w-full cursor-pointer flex-col justify-between rounded-md border px-3 py-2.5 transition-[border-color,background-color,opacity] duration-150 ${frameClass} ${dimClass}`}
    >
      <Handle type="target" position={Position.Left} className="!border-rule-strong !bg-paper" />

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            {traceHighlight === "active" && traceStepIndex !== undefined ? (
              <span
                data-slot="trace-step-badge"
                className={`${isAccentTrace ? "bg-accent text-on-accent" : "bg-alarm text-paper"} rounded-[3px] px-1.5 py-0.5 font-mono text-xs leading-none font-semibold tabular-nums`}
              >
                Step {traceStepIndex}
              </span>
            ) : null}
            {node.isInitial ? (
              <span
                data-slot="initial-badge"
                className="bg-accent text-on-accent rounded-[3px] px-1.5 py-0.5 font-mono text-xs leading-none font-medium"
              >
                INIT
              </span>
            ) : null}
            {node.isTerminal ? (
              <span
                data-slot="terminal-badge"
                className="border-rule-strong text-graphite rounded-[3px] border px-1.5 py-0.5 font-mono text-xs leading-none"
              >
                END
              </span>
            ) : null}
          </div>

          <span
            data-slot="soundness-badge"
            className={`rounded-[3px] border px-1.5 py-0.5 font-mono text-xs leading-none ${badge.className}`}
            title={
              node.brokenInvariantNames.length > 0
                ? `Violated: ${node.brokenInvariantNames.join(", ")} (${node.brokenConcreteStateCount}/${node.concreteStateCount} states)`
                : "All invariants hold for every concrete state in this bucket"
            }
          >
            {badge.label}
          </span>
        </div>

        <div className="text-ink text-sm leading-snug font-semibold tracking-[-0.01em]">
          {node.label}
        </div>
        {node.description ? (
          <p
            data-slot="quotient-node-description"
            className="text-graphite mt-1 line-clamp-2 text-xs leading-4"
          >
            {node.description}
          </p>
        ) : null}
      </div>

      <div className="mt-2 flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-pencil font-mono tabular-nums">
            {node.concreteStateCount.toLocaleString()}{" "}
            <span className="font-sans">{node.concreteStateCount === 1 ? "state" : "states"}</span>
          </span>
          {node.brokenConcreteStateCount > 0 ? (
            <span className="text-alarm font-mono tabular-nums">
              {node.brokenConcreteStateCount}/{node.concreteStateCount} broken
            </span>
          ) : null}
        </div>

        {node.selfLoopActions.length > 0 ? (
          <div
            data-slot="self-loop-pills"
            className="border-rule flex flex-wrap items-center gap-1 border-t pt-1.5"
            title={`Internal self-loops (${totalSelfLoopTransitions} transitions): ${selfLoopTooltip}`}
          >
            {visibleLoops.map((loop) => (
              <span
                key={`${loop.action}-${loop.label}`}
                className="border-rule bg-paper-2 text-graphite inline-flex max-w-[104px] items-center gap-1 truncate rounded-[3px] border px-1.5 py-0.5 font-mono text-xs leading-none"
              >
                <span aria-hidden="true">↻</span>
                <span className="truncate">{loop.action}</span>
              </span>
            ))}
            {hiddenLoopCount > 0 ? (
              <span className="text-pencil font-mono text-xs tabular-nums">+{hiddenLoopCount}</span>
            ) : null}
          </div>
        ) : null}
      </div>

      <Handle type="source" position={Position.Right} className="!border-rule-strong !bg-paper" />
    </div>
  );
}
