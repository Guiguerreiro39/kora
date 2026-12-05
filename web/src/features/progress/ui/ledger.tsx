import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { WeekStrip } from "@/features/streak/ui/week-strip";
import type { BadgeView } from "@/shared/api/generated/models/badgeView";
import type { LearnerTotals } from "@/shared/api/generated/models/learnerTotals";
import type { PathTotals } from "@/shared/api/generated/models/pathTotals";
import type { StreakView } from "@/shared/api/generated/models/streakView";
import {
  DEFAULT_TIME_ZONE,
  formatBadgeCount,
  formatWeekClose,
  formatWeekUnit,
} from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export interface LedgerProps {
  totals: PathTotals;
  learnerTotals?: LearnerTotals;
  streak: StreakView;
  badges: readonly BadgeView[];
  timeZone?: string;
}

export function Ledger({
  totals,
  learnerTotals,
  streak,
  badges,
  timeZone = DEFAULT_TIME_ZONE,
}: LedgerProps) {
  const { gain, hud } = useSessionFeedback();
  const { weekday, time } = formatWeekClose(streak.weekClosesAt, timeZone);
  const growThisWeek = typeof hud?.streakCurrent === "number";

  return (
    <aside
      aria-label="Totals"
      className="wide:block sticky top-10 hidden w-[var(--ledger)] flex-none self-start"
    >
      <dl className="grid grid-cols-[1fr_auto]">
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Path XP</dt>
        <dd
          className={cn(
            "border-rule border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums",
            gain !== null ? "text-accent" : "text-ink",
          )}
        >
          {totals.xp}
          {gain !== null ? <span className="ml-1.5">+{gain}</span> : null}
        </dd>
        {learnerTotals ? (
          <>
            <dt className="border-rule text-graphite border-b py-[9px] text-sm">Total XP</dt>
            <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
              {learnerTotals.xp}
            </dd>
          </>
        ) : null}
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Streak</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right text-sm">
          <span className="font-mono font-medium tracking-normal tabular-nums">
            {streak.current}
          </span>{" "}
          {formatWeekUnit(streak.current)}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Longest Streak</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right text-sm">
          <span className="font-mono font-medium tracking-normal tabular-nums">
            {streak.longest}
          </span>{" "}
          {formatWeekUnit(streak.longest)}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Path</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.done}/{totals.total}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Badges</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {formatBadgeCount(badges)}
        </dd>
      </dl>
      <div className="mt-6">
        <h2 className="text-ink mb-2 text-sm font-semibold">Last 12 weeks</h2>
        <WeekStrip growThisWeek={growThisWeek} streak={streak} />
        <p className="text-graphite mt-2 text-sm text-pretty">
          {streak.thisWeekCounted
            ? "This week counts."
            : `Nothing ticked this week yet. Closes ${weekday} ${time}.`}
        </p>
      </div>
    </aside>
  );
}
