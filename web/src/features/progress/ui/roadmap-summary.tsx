import { Progress } from "radix-ui";
import * as React from "react";
import type { ProgressTotals } from "@/shared/api/generated/models/progressTotals";
import { cn } from "@/shared/lib/utils";

export interface RoadmapSummaryProps {
  totals: ProgressTotals;
  className?: string;
}

export function RoadmapSummary({ totals, className }: RoadmapSummaryProps) {
  const headingId = React.useId();
  const percent = totals.total > 0 ? Math.round((totals.done / totals.total) * 100) : 0;

  return (
    <section aria-labelledby={headingId} className={cn("wide:hidden mt-8", className)}>
      <div className="border-rule flex items-baseline gap-2 border-b pb-2">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
          Roadmap
        </h2>
        <span className="text-pencil text-sm font-normal tracking-normal">
          <span className="font-mono font-medium tracking-normal tabular-nums">
            {totals.done}/{totals.total}
          </span>{" "}
          Steps
        </span>
      </div>
      <Progress.Root
        aria-label="Roadmap progress"
        className="bg-rule mt-3 h-1 overflow-hidden rounded-[2px]"
        max={100}
        value={percent}
      >
        <Progress.Indicator className="bg-burp block h-full" style={{ width: `${percent}%` }} />
      </Progress.Root>
      <p className="text-graphite mt-2 text-sm text-pretty">
        <span aria-hidden="true">
          <span className="font-mono font-medium tracking-normal tabular-nums">{totals.xp}</span>
          {" XP so far."}
        </span>
        <span className="sr-only">{`${totals.xp} XP so far.`}</span>
      </p>
    </section>
  );
}
