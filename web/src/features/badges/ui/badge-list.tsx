import * as React from "react";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import type { BadgeRule } from "@/shared/api/generated/models/badgeRule";
import type { BadgeView } from "@/shared/api/generated/models/badgeView";
import type { PhaseView } from "@/shared/api/generated/models/phaseView";
import { DEFAULT_TIME_ZONE, formatBadgeDate } from "@/shared/lib/format";

export interface BadgeListProps {
  title: "Earned" | "Locked";
  badges: readonly BadgeView[];
  phases: readonly PhaseView[];
  timeZone?: string;
}

export function findPhaseNumber(rule: BadgeRule, phases: readonly PhaseView[]): number | undefined {
  if (rule.kind === "phaseComplete") {
    return phases.find((phase) => phase.id === rule.phaseId)?.number;
  }
  if (rule.kind === "stepComplete") {
    return phases.find((phase) => phase.steps.some((step) => step.id === rule.stepId))?.number;
  }
  return undefined;
}

function BadgeMeta({
  badge,
  phaseNumber,
  timeZone,
}: {
  badge: BadgeView;
  phaseNumber: number | undefined;
  timeZone: string;
}) {
  if (badge.earnedAt !== null) {
    return (
      <span className="text-accent text-right font-mono text-xs font-medium tracking-normal whitespace-nowrap tabular-nums">
        {formatBadgeDate(badge.earnedAt, timeZone)}
      </span>
    );
  }
  if (badge.progress !== null) {
    return (
      <span className="text-pencil text-right font-mono text-xs font-medium tracking-normal whitespace-nowrap tabular-nums">
        {badge.progress.done}/{badge.progress.total}
      </span>
    );
  }
  if (badge.rule.kind === "stepComplete" && phaseNumber !== undefined) {
    return (
      <span className="text-pencil text-right text-xs whitespace-nowrap">Phase {phaseNumber}</span>
    );
  }
  return null;
}

export function BadgeList({ title, badges, phases, timeZone = DEFAULT_TIME_ZONE }: BadgeListProps) {
  const headingId = React.useId();

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <h2
        className="border-rule text-ink flex items-baseline gap-2 border-b pb-2 text-base font-semibold tracking-[-0.01em]"
        id={headingId}
      >
        {title}{" "}
        <span className="text-pencil font-mono text-sm font-normal tracking-normal tabular-nums">
          {badges.length}
        </span>
      </h2>
      <ul className="list-none p-0">
        {badges.map((badge) => {
          const earned = badge.earnedAt !== null;
          const phaseNumber = findPhaseNumber(badge.rule, phases);

          return (
            <li
              key={badge.id}
              className="border-rule grid grid-cols-[40px_1fr_auto] items-center gap-4 border-b py-4"
            >
              <BadgeRing
                earned={earned}
                glyph={badge.glyph}
                numeral={phaseNumber}
                progress={badge.progress}
              />
              <div className="min-w-0">
                <div className="font-semibold">{badge.name}</div>
                <p className="text-graphite mt-0.5 text-sm text-pretty">
                  {earned ? badge.description : badge.ruleLabel}
                </p>
              </div>
              <BadgeMeta badge={badge} phaseNumber={phaseNumber} timeZone={timeZone} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
