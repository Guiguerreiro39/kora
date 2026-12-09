import { Link } from "@tanstack/react-router";
import * as React from "react";
import { StepRow } from "@/features/progress/ui/step-row";
import type { StepView } from "@/shared/api/generated/models/stepView";

export interface ThenListProps {
  pathId: string;
  steps: StepView[];
  remainingLabel: string | null;
  transitionCue?: string | null;
}

export function ThenList({ pathId, steps, remainingLabel, transitionCue = null }: ThenListProps) {
  const headingId = React.useId();

  if (steps.length === 0 && !transitionCue) {
    return null;
  }

  const queuedXp = steps.reduce((sum, step) => sum + step.xp, 0);

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <div className="border-rule flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b pb-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
            Up next
          </h2>
          {remainingLabel ? (
            <span className="text-pencil text-sm font-normal tracking-normal">
              {remainingLabel}
            </span>
          ) : null}
        </div>
        {queuedXp > 0 ? (
          <span className="text-pencil text-xs whitespace-nowrap">
            <span className="font-mono font-medium tracking-normal tabular-nums">+{queuedXp}</span>{" "}
            XP ahead
          </span>
        ) : null}
      </div>
      {steps.length > 0 ? (
        <ul className="list-none p-0">
          {steps.map((step) => (
            <StepRow key={step.id} fromHome pathId={pathId} step={step} />
          ))}
        </ul>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {transitionCue ? (
          <p className="text-graphite min-w-0 flex-1 text-sm text-pretty">{transitionCue}</p>
        ) : (
          <span />
        )}
        <Link
          className="text-graphite hover:text-ink decoration-rule-strong inline-flex min-h-9 shrink-0 items-center text-sm font-medium no-underline underline-offset-4 transition-colors duration-[var(--t-press)] ease-out hover:underline motion-reduce:transition-none"
          params={{ pathId }}
          to="/paths/$pathId/plan"
        >
          View full Path
        </Link>
      </div>
    </section>
  );
}
