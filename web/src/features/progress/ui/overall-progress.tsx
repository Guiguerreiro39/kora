import { Progress } from "radix-ui";
import type { PathTotals } from "@/shared/api/generated/models/pathTotals";
import { cn } from "@/shared/lib/utils";

export interface OverallProgressProps {
  totals: PathTotals;
  className?: string;
}

export function OverallProgress({ totals, className }: OverallProgressProps) {
  const max = Math.max(1, totals.total);
  const value = Math.max(0, Math.min(totals.done, max));
  const widthPercent = totals.total > 0 ? (value / totals.total) * 100 : 0;

  return (
    <Progress.Root
      aria-label="Path progress"
      className={cn("w-[200px]", className)}
      getValueLabel={(current, limit) => `${current}/${limit} Steps`}
      max={max}
      value={value}
    >
      <div aria-hidden="true" className="bg-rule h-1 overflow-hidden rounded-[2px]">
        <Progress.Indicator
          className="bg-accent block h-full transition-[width] duration-[var(--t-fill)] ease-out motion-reduce:transition-none"
          style={{ width: `${widthPercent}%` }}
        />
      </div>
      <p className="text-graphite mt-1.5 text-right text-sm">
        <span className="font-mono font-medium tracking-normal tabular-nums">
          {totals.done}/{totals.total}
        </span>{" "}
        Steps
      </p>
    </Progress.Root>
  );
}
