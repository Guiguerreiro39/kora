import { Link } from "@tanstack/react-router";
import { findPhaseNumber } from "@/features/badges/ui/badge-list";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import type { BadgeView } from "@/shared/api/generated/models/badgeView";
import type { PhaseView } from "@/shared/api/generated/models/phaseView";
import { Button } from "@/shared/ui/button";

export interface UnlockBandProps {
  badges: readonly BadgeView[];
  phases: readonly PhaseView[];
}

function reasonFor(badge: BadgeView, phases: readonly PhaseView[]): string {
  const { rule } = badge;
  if (rule.kind === "firstCompletion") {
    return "Your first Step is done.";
  }
  if (rule.kind === "phaseComplete") {
    const phase = phases.find((entry) => entry.id === rule.phaseId);
    if (!phase) {
      return badge.description;
    }
    const nextPhase = phase.number + 1;
    const hasNext = phases.some((entry) => entry.number === nextPhase);
    const done = `All ${phase.steps.length} Steps of phase ${phase.number} are done.`;
    return hasNext ? `${done} Phase ${nextPhase} is next.` : done;
  }
  for (const phase of phases) {
    const step = phase.steps.find((entry) => entry.id === rule.stepId);
    if (step) {
      return `“${step.title}” is done.`;
    }
  }
  return badge.description;
}

export function UnlockBand({ badges, phases }: UnlockBandProps) {
  return (
    <div aria-live="polite">
      {badges.length > 0 ? (
        <div className="band-open -mx-4 -mt-5 mb-6 md:mx-0 md:mt-0">
          <div className="min-h-0 overflow-hidden">
            <section
              aria-label="Badges earned"
              className="bg-accent-wash border-rule border-b px-4 py-5 md:flex md:items-center md:gap-4 md:rounded-md md:border-b-0 md:p-5"
            >
              <div className="flex flex-col gap-4 md:min-w-0 md:flex-1">
                {badges.map((badge) => (
                  <div key={badge.id} className="grid grid-cols-[64px_1fr] items-center gap-4">
                    <BadgeRing
                      closing
                      earned
                      glyph={badge.glyph}
                      numeral={findPhaseNumber(badge.rule, phases)}
                      size={64}
                    />
                    <div className="min-w-0">
                      <h2 className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance">
                        Badge earned: {badge.name}
                      </h2>
                      <p className="text-graphite mt-0.5 text-sm text-pretty">
                        {reasonFor(badge, phases)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 md:mt-0 md:shrink-0">
                <Button asChild variant="line">
                  <Link to="/badges">See Badges</Link>
                </Button>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
