import { Link } from "@tanstack/react-router";
import * as React from "react";
import {
  useCompletionActions,
  useIsAnyCompletionSaving,
  useIsStepSaving,
} from "@/features/progress/model/progress-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { CompletionError } from "@/features/progress/ui/completion-error";
import { ResourceLine } from "@/features/progress/ui/resource-line";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { Button } from "@/shared/ui/button";

const DOUBLE_CLICK_GUARD_MS = 500;

export interface NextStepProps {
  pathId: string;
  step: StepView;
  chapterTotal: number;
}

export function NextStep({ pathId, step, chapterTotal }: NextStepProps) {
  const headingId = React.useId();
  const { tick, retry } = useCompletionActions(pathId);
  const { failure } = useSessionFeedback();
  const isSaving = useIsStepSaving(step.id);
  const isAnySaving = useIsAnyCompletionSaving();
  const [coolingDown, setCoolingDown] = React.useState(false);
  const lastTickAtRef = React.useRef<number | null>(null);
  const cooldownTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepFailure = failure?.stepId === step.id ? failure : null;
  const isGuarded = isAnySaving || coolingDown;
  const isQuizStep = step.completionMode === "quiz";

  React.useEffect(() => {
    return () => {
      if (cooldownTimerRef.current !== null) {
        clearTimeout(cooldownTimerRef.current);
      }
    };
  }, []);

  const handleComplete = () => {
    const now = Date.now();
    if (
      isAnySaving ||
      (lastTickAtRef.current !== null && now - lastTickAtRef.current < DOUBLE_CLICK_GUARD_MS)
    ) {
      return;
    }
    lastTickAtRef.current = now;
    setCoolingDown(true);
    if (cooldownTimerRef.current !== null) {
      clearTimeout(cooldownTimerRef.current);
    }
    cooldownTimerRef.current = setTimeout(() => {
      cooldownTimerRef.current = null;
      setCoolingDown(false);
    }, DOUBLE_CLICK_GUARD_MS);
    tick(step.id, { fromHome: true, ...(isQuizStep ? { override: true } : {}) });
  };

  return (
    <section aria-labelledby={headingId} className="border-ink mt-6 border-t pt-5">
      <h2 className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance" id={headingId}>
        <Link
          className="text-ink decoration-rule-strong no-underline underline-offset-[3px] hover:underline"
          params={{ pathId, stepId: step.id }}
          to="/paths/$pathId/steps/$stepId"
        >
          {step.title}
        </Link>
      </h2>
      <p className="text-graphite mt-1 flex justify-between text-sm">
        <span>
          Step {step.number} of {chapterTotal}
        </span>
        <span className="font-mono font-medium tracking-normal tabular-nums">{step.xp} XP</span>
      </p>
      {step.studyBriefMarkdown ? (
        <p className="text-graphite mt-3 text-sm text-pretty">{step.studyBriefMarkdown}</p>
      ) : null}
      {step.resources.length > 0 ? (
        <ul className="mt-3 list-none p-0">
          {step.resources.map((resource) => (
            <ResourceLine key={resource.id} resource={resource} />
          ))}
        </ul>
      ) : (
        <p className="text-pencil mt-2 text-sm">No Resources for this Step.</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {isQuizStep ? (
          <>
            <Button asChild className="max-md:w-full" variant="go">
              <Link params={{ pathId, stepId: step.id }} to="/paths/$pathId/steps/$stepId">
                Open Step
              </Link>
            </Button>
            <Button
              aria-busy={isSaving || undefined}
              aria-disabled={isGuarded || undefined}
              className="max-md:w-full"
              onClick={handleComplete}
              type="button"
              variant="line"
            >
              Skip quiz &amp; mark complete
            </Button>
          </>
        ) : (
          <>
            <Button
              aria-busy={isSaving || undefined}
              aria-disabled={isGuarded || undefined}
              className="max-md:w-full"
              onClick={handleComplete}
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
            <Button asChild className="max-md:w-full" variant="line">
              <Link params={{ pathId, stepId: step.id }} to="/paths/$pathId/steps/$stepId">
                Open Step
              </Link>
            </Button>
          </>
        )}
      </div>
      {stepFailure ? (
        <CompletionError action={stepFailure.action} className="mt-3" onRetry={retry} />
      ) : null}
    </section>
  );
}
