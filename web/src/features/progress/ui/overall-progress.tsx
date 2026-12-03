import { Progress } from "radix-ui";
import type { ProgressTotals } from "@/shared/api/generated/models/progressTotals";
import { cn } from "@/shared/lib/utils";

export interface OverallProgressProps {
  totals: ProgressTotals;
  className?: string;
}

export function OverallProgress({ totals, className }: OverallProgressProps) {
  const max = Math.max(1, totals.total);
  const value = Math.max(0, Math.min(totals.done, max));
  const widthPercent = totals.total > 0 ? (value / totals.total) * 100 : 0;

  return (
    <Progress.Root
      aria-label="Roadmap progress"
      className={cn("w-[200px]", className)}
      getValueLabel={(current, limit) => `${current}/${limit} Steps`}
      max={max}
      value={value}
    >
      <div aria-hidden="true" className="bg-rule h-1 overflow-hidden rounded-[2px]">
        <Progress.Indicator
          className="bg-accent block h-full"
          style={{ width: `${widthPercent}%` }}
        />
      </div>
      <p className="text-graphite mt-1.5 text-right font-mono text-sm font-medium tracking-normal tabular-nums">
        {totals.done}/{totals.total} Steps
      </p>
    </Progress.Root>
  );
}
