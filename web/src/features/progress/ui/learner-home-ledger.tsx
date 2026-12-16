import { Link } from "@tanstack/react-router";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import type { HomeClosestBadgeData, HomeData } from "@/features/progress/api/home";
import { WeekStrip } from "@/features/streak/ui/week-strip";
import { DEFAULT_TIME_ZONE, formatWeekClose, formatWeekUnit } from "@/shared/lib/format";

export interface LearnerHomeLedgerProps {
  home: HomeData;
  timeZone?: string;
}

function ClosestBadgeRow({ closestBadge }: { closestBadge: HomeClosestBadgeData }) {
  const { badge, chapterNumber, pathId, pathTitle } = closestBadge;

  return (
    <div className="border-rule mt-6 border-t pt-5">
      <h2 className="text-ink mb-2 text-sm font-semibold">Closest Badge</h2>
      <Link
        className="hover:bg-paper-2 -mx-2 flex items-center gap-3 rounded-md px-2 py-2 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
        params={{ pathId }}
        to="/paths/$pathId/badges"
      >
        <BadgeRing
          glyph={badge.glyph}
          numeral={chapterNumber ?? undefined}
          progress={badge.progress}
          size={40}
        />
        <span className="min-w-0 flex-1">
          <span className="text-ink block truncate text-sm font-medium">{badge.name}</span>
          <span className="text-pencil block truncate text-xs">{pathTitle}</span>
          <span className="text-graphite mt-0.5 block text-xs">
            {badge.progress ? (
              <>
                <span className="font-mono font-medium tracking-normal tabular-nums">
                  {badge.progress.done}/{badge.progress.total}
                </span>{" "}
                Steps
              </>
            ) : (
              "Complete 1 Step"
            )}
          </span>
        </span>
      </Link>
    </div>
  );
}

function HomeLedgerBody({ home, timeZone = DEFAULT_TIME_ZONE }: LearnerHomeLedgerProps) {
  const { totals, streak, closestBadge } = home;
  const { weekday, time } = formatWeekClose(streak.weekClosesAt, timeZone);

  return (
    <>
      <dl className="grid grid-cols-[1fr_auto]">
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Total XP</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.xp}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Steps completed</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.activeStepsDone}/{totals.activeStepsTotal}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Active Paths</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.activePathCount}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Badges earned</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.activeBadgesEarned}/{totals.activeBadgesTotal}
        </dd>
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
      </dl>

      <div className="mt-6">
        <h2 className="text-ink mb-2 text-sm font-semibold">Last 12 weeks</h2>
        <WeekStrip streak={streak} />
        <p className="text-graphite mt-2 text-sm text-pretty">
          {streak.thisWeekCounted
            ? "This week counts."
            : `Nothing ticked this week yet. Closes ${weekday} ${time}.`}
        </p>
      </div>

      {closestBadge ? <ClosestBadgeRow closestBadge={closestBadge} /> : null}
    </>
  );
}

/** Sticky 240px right Ledger rail on Home at 1120px+. */
export function LearnerHomeLedger({ home, timeZone }: LearnerHomeLedgerProps) {
  return (
    <aside
      aria-label="Ledger"
      className="wide:block sticky top-10 hidden w-[var(--ledger)] flex-none self-start"
    >
      <HomeLedgerBody home={home} timeZone={timeZone} />
    </aside>
  );
}

/** Compact inline Ledger summary flowing in the main column below 1120px. */
export function LearnerHomeInlineLedger({ home, timeZone }: LearnerHomeLedgerProps) {
  return (
    <section aria-label="Progress summary" className="border-rule wide:hidden mt-8 border-t pt-6">
      <HomeLedgerBody home={home} timeZone={timeZone} />
    </section>
  );
}
