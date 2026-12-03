import * as React from "react";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { WeekStrip } from "@/features/streak/ui/week-strip";
import type { StreakView } from "@/shared/api/generated/models/streakView";
import { DEFAULT_TIME_ZONE, formatWeekClose, formatWeekUnit } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export interface StreakSectionProps {
  streak: StreakView;
  timeZone?: string;
  className?: string;
}

export function StreakSection({
  streak,
  timeZone = DEFAULT_TIME_ZONE,
  className,
}: StreakSectionProps) {
  const headingId = React.useId();
  const { hud } = useSessionFeedback();
  const { weekday, time } = formatWeekClose(streak.weekClosesAt, timeZone);
  const growThisWeek = typeof hud?.streakCurrent === "number";

  return (
    <section aria-labelledby={headingId} className={cn("wide:hidden mt-8", className)}>
      <h2
        className="border-rule text-ink flex items-baseline gap-2 border-b pb-2 text-base font-semibold tracking-[-0.01em]"
        id={headingId}
      >
        Streak{" "}
        <span className="text-pencil text-sm font-normal tracking-normal">
          <span className="font-mono font-medium tracking-normal tabular-nums">
            {streak.current}
          </span>{" "}
          {formatWeekUnit(streak.current)}
        </span>
      </h2>
      <WeekStrip className="mt-3" growThisWeek={growThisWeek} streak={streak} />
      <p className="text-graphite mt-2 text-sm text-pretty">
        {streak.thisWeekCounted ? (
          <>
            This week counts. The next one starts Monday. Longest Streak:{" "}
            <span className="font-mono font-medium tracking-normal tabular-nums">
              {streak.longest}
            </span>{" "}
            {formatWeekUnit(streak.longest)}.
          </>
        ) : (
          <>
            Nothing ticked this week yet. It closes {weekday} at {time} ({timeZone}). Longest
            Streak:{" "}
            <span className="font-mono font-medium tracking-normal tabular-nums">
              {streak.longest}
            </span>{" "}
            {formatWeekUnit(streak.longest)}.
          </>
        )}
      </p>
    </section>
  );
}
