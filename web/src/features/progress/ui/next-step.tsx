import * as React from "react";
import {
  useCompletionActions,
  useIsStepSaving,
} from "@/features/progress/model/progress-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { CompletionError } from "@/features/progress/ui/completion-error";
import { ResourceLine } from "@/features/progress/ui/resource-line";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { Button } from "@/shared/ui/button";

export interface NextStepProps {
  step: StepView;
  phaseTotal: number;
}

export function NextStep({ step, phaseTotal }: NextStepProps) {
  const headingId = React.useId();
  const { tick, retry } = useCompletionActions();
  const { failure } = useSessionFeedback();
  const isSaving = useIsStepSaving(step.id);
  const stepFailure = failure?.stepId === step.id ? failure : null;

  return (
    <section aria-labelledby={headingId} className="border-ink mt-6 border-t pt-5">
      <h2 className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance" id={headingId}>
        {step.title}
      </h2>
      <p className="text-graphite mt-1 flex justify-between text-sm">
        <span>
          Step {step.number} of {phaseTotal}
        </span>
        <span className="font-mono font-medium tracking-normal tabular-nums">{step.xp} XP</span>
      </p>
      {step.resources.length > 0 ? (
        <ul className="mt-3 list-none p-0">
          {step.resources.map((resource) => (
            <ResourceLine key={resource.url} resource={resource} />
          ))}
        </ul>
      ) : (
        <p className="text-pencil mt-2 text-sm">No Resources for this Step.</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          aria-busy={isSaving || undefined}
          className="max-md:w-full"
          onClick={() => {
            tick(step.id);
          }}
          type="button"
          variant="go"
        >
          <svg
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.6}
            viewBox="0 0 24 24"
          >
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
          Mark complete
        </Button>
      </div>
      {stepFailure ? (
        <CompletionError action={stepFailure.action} className="mt-3" onRetry={retry} />
      ) : null}
    </section>
  );
}
