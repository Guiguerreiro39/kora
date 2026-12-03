import * as React from "react";
import { StepRow } from "@/features/progress/ui/step-row";
import type { StepView } from "@/shared/api/generated/models/stepView";

export interface ThenListProps {
  pathId: string;
  steps: StepView[];
  remainingLabel: string | null;
}

export function ThenList({ pathId, steps, remainingLabel }: ThenListProps) {
  const headingId = React.useId();

  if (steps.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <h2
        className="border-rule text-ink flex items-baseline gap-2 border-b pb-2 text-base font-semibold tracking-[-0.01em]"
        id={headingId}
      >
        Then
        {remainingLabel ? (
          <span className="text-pencil text-sm font-normal tracking-normal">{remainingLabel}</span>
        ) : null}
      </h2>
      <ul className="list-none p-0">
        {steps.map((step) => (
          <StepRow key={step.id} fromHome pathId={pathId} step={step} />
        ))}
      </ul>
    </section>
  );
}
