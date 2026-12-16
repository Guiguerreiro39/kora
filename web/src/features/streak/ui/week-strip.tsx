import type { StreakView } from "@/shared/api/generated/models/streakView";
import type { StreakWeek } from "@/shared/api/generated/models/streakWeek";
import { cn } from "@/shared/lib/utils";

export interface WeekStripProps {
  streak: Pick<StreakView, "current" | "thisWeekCounted"> & {
    readonly weeks: readonly StreakWeek[];
  };
  growThisWeek?: boolean;
  className?: string;
}

function getWeekStatus(isCurrent: boolean, counted: boolean) {
  if (isCurrent) {
    return counted ? "current-counted" : "current";
  }
  return counted ? "counted" : "empty";
}

export function WeekStrip({ streak, growThisWeek = false, className }: WeekStripProps) {
  const label = streak.thisWeekCounted
    ? `Last 12 weeks; ${streak.current} in a row, this week counted`
    : `Last 12 weeks; ${streak.current} in a row, this week not yet`;
  const lastIndex = streak.weeks.length - 1;

  return (
    <div className={className}>
      <div aria-label={label} className="grid max-w-[264px] grid-cols-12 gap-[3px]" role="img">
        {streak.weeks.map((week, index) => {
          const isCurrent = index === lastIndex;
          const status = getWeekStatus(isCurrent, week.counted);

          return (
            <span
              key={week.weekStart}
              className={cn(
                "aspect-square rounded-[2px]",
                status === "empty" && "bg-rule",
                status === "counted" && "bg-accent",
                status === "current" && "bg-transparent shadow-[inset_0_0_0_1.5px_var(--accent)]",
                status === "current-counted" && "bg-accent",
                status === "current-counted" && growThisWeek && "week-fill",
              )}
              data-week={status}
              title={isCurrent ? "This week" : undefined}
            />
          );
        })}
      </div>
      <div className="text-pencil mt-1 flex max-w-[264px] justify-between text-xs">
        <span>12 weeks ago</span>
        <span>This week</span>
      </div>
    </div>
  );
}
