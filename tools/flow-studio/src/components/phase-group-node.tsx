import type { NodeProps } from "@xyflow/react";
import type { PhaseTone } from "../../shared/snapshot.ts";
import type { PhaseGroupNodeData } from "../lib/elk-layout.ts";
import { RegistrationMark } from "./registration-mark.tsx";

const GROUP_TONE_STYLES: Record<
  PhaseTone,
  { frame: string; header: string; dot: string; mark: string }
> = {
  neutral: {
    frame: "border-rule bg-paper-2/40",
    header: "text-graphite border-rule",
    dot: "bg-rule-strong",
    mark: "text-rule-strong",
  },
  accent: {
    frame: "border-accent-border bg-accent-wash/35",
    header: "text-accent border-accent-border/60",
    dot: "bg-accent",
    mark: "text-accent-border",
  },
  alarm: {
    frame: "border-alarm bg-alarm-wash/40",
    header: "text-alarm border-alarm/60",
    dot: "bg-alarm",
    mark: "text-alarm",
  },
  muted: {
    frame: "border-rule-strong/70 bg-paper-2/60",
    header: "text-pencil border-rule",
    dot: "bg-pencil",
    mark: "text-rule-strong",
  },
};

const CORNER_POSITIONS = [
  "absolute -top-[6px] -left-[6px]",
  "absolute -top-[6px] -right-[6px]",
  "absolute -bottom-[6px] -left-[6px]",
  "absolute -right-[6px] -bottom-[6px]",
] as const;

export function PhaseGroupNode({ data }: NodeProps) {
  const { group, nodeCount, tone } = data as PhaseGroupNodeData;
  const styles = GROUP_TONE_STYLES[tone] ?? GROUP_TONE_STYLES.neutral;

  return (
    <div
      data-slot="phase-group-node"
      data-group-id={group.id}
      data-tone={tone}
      className={`relative h-full w-full rounded-md border ${styles.frame}`}
    >
      {CORNER_POSITIONS.map((pos) => (
        <RegistrationMark key={pos} className={`${pos} ${styles.mark}`} />
      ))}

      <div
        className={`flex items-center justify-between border-b px-3 py-1.5 text-xs ${styles.header}`}
      >
        <span className="flex items-center gap-2 font-medium tracking-[-0.01em]">
          <span aria-hidden="true" className={`size-1.5 rounded-[1px] ${styles.dot}`} />
          <span>{group.label}</span>
        </span>
        <span className="font-mono text-pencil tabular-nums">
          {nodeCount} {nodeCount === 1 ? "stage" : "stages"}
        </span>
      </div>
    </div>
  );
}
