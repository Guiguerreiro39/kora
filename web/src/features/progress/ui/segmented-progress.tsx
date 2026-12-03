import { Progress } from "radix-ui";
import { cn } from "@/shared/lib/utils";

export interface SegmentedProgressProps {
  done: number;
  total: number;
  label: string;
  showCount?: boolean;
  compact?: boolean;
  growIndex?: number;
  className?: string;
}

export function SegmentedProgress({
  done,
  total,
  label,
  showCount = true,
  compact = false,
  growIndex,
  className,
}: SegmentedProgressProps) {
  const max = Math.max(1, total);
  const value = Math.max(0, Math.min(done, max));
  const segments = Array.from({ length: total }, (_, index) => index + 1);

  return (
    <Progress.Root
      aria-label={label}
      className={cn("mt-4 flex items-center gap-3", className)}
      getValueLabel={(current, limit) => `${current}/${limit}`}
      max={max}
      value={value}
    >
      <div
        aria-hidden="true"
        className={cn(
          "grid flex-1 auto-cols-fr grid-flow-col",
          compact ? "h-1 gap-[2px]" : "h-2 gap-[3px]",
        )}
      >
        {segments.map((segment, index) => {
          const isFilled = segment <= done;
          return (
            <span
              key={segment}
              className={cn(
                "rounded-[1px]",
                isFilled ? "bg-accent" : "bg-rule",
                isFilled && index === growIndex && "seg-grow",
              )}
            />
          );
        })}
      </div>
      {showCount ? (
        <span className="text-graphite font-mono text-sm font-medium tracking-normal tabular-nums">
          {done}/{total}
        </span>
      ) : null}
    </Progress.Root>
  );
}
