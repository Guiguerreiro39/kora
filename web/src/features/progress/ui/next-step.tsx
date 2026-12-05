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
  chapterNumber: number;
  chapterTotal: number;
  isFirstStep?: boolean;
}

function summarizeStudyBrief(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
}

export function NextStep({
  pathId,
  step,
  chapterNumber,
  chapterTotal,
  isFirstStep = false,
}: NextStepProps) {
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
  const briefPreview = step.studyBriefMarkdown ? summarizeStudyBrief(step.studyBriefMarkdown) : "";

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

  const resourceCountLabel = step.resources.length === 1 ? "Resource ready" : "Resources ready";

  return (
    <section aria-labelledby={headingId} className="mt-6">
      <div className="bg-accent-wash border-rule rounded-md border px-4 py-4 md:px-5 md:py-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <span className="text-accent font-medium">
              Chapter{" "}
              <span className="font-mono tracking-normal tabular-nums">{chapterNumber}</span>
            </span>
            <span aria-hidden="true" className="border-rule-strong inline-block h-3 border-l" />
            <span className="text-graphite">
              Step {step.number} of {chapterTotal}
            </span>
            <span aria-hidden="true" className="border-rule-strong inline-block h-3 border-l" />
            <span className="text-graphite">{isQuizStep ? "Quiz check" : "Hands-on"}</span>
          </div>
          <span className="text-accent font-medium whitespace-nowrap">
            <span className="font-mono tracking-normal tabular-nums">+{step.xp}</span> XP
          </span>
        </div>

        <h2
          className="text-ink mt-2.5 text-lg font-semibold tracking-[-0.01em] text-balance"
          id={headingId}
        >
          <Link
            className="text-ink decoration-rule-strong no-underline underline-offset-[3px] hover:underline"
            params={{ pathId, stepId: step.id }}
            to="/paths/$pathId/steps/$stepId"
          >
            {step.title}
          </Link>
        </h2>

        {briefPreview ? (
          <p className="text-graphite mt-2 line-clamp-3 text-sm leading-[20px] text-pretty">
            {briefPreview}
          </p>
        ) : null}

        {isFirstStep ? (
          <p className="text-graphite mt-2.5 text-sm text-pretty">
            Your first Completion earns{" "}
            <span className="text-ink font-mono font-medium tracking-normal tabular-nums">
              {step.xp}
            </span>{" "}
            XP and the First Step Badge, and starts your Streak.
          </p>
        ) : null}

        <div className="mt-4 flex flex-col gap-2 md:flex-row md:flex-nowrap md:items-center md:justify-between">
          <div className="flex flex-col gap-2 md:flex-row md:flex-nowrap md:items-center md:gap-3">
            {isQuizStep ? (
              <>
                <Button asChild className="shrink-0 max-md:w-full" variant="go">
                  <Link params={{ pathId, stepId: step.id }} to="/paths/$pathId/steps/$stepId">
                    {isFirstStep ? "Start Step 1" : "Study Step"}
                  </Link>
                </Button>
                <Button
                  aria-busy={isSaving || undefined}
                  aria-disabled={isGuarded || undefined}
                  aria-label="Skip quiz & mark complete"
                  className="shrink-0 max-md:w-full"
                  onClick={handleComplete}
                  type="button"
                  variant="text"
                >
                  Skip quiz
                </Button>
              </>
            ) : (
              <>
                <Button
                  aria-busy={isSaving || undefined}
                  aria-disabled={isGuarded || undefined}
                  className="shrink-0 max-md:w-full"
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
                <Button asChild className="shrink-0 max-md:w-full" variant="line">
                  <Link params={{ pathId, stepId: step.id }} to="/paths/$pathId/steps/$stepId">
                    Study Step
                  </Link>
                </Button>
              </>
            )}
          </div>
          {step.resources.length > 0 ? (
            <span className="text-graphite hidden text-xs whitespace-nowrap md:inline">
              <span className="font-mono font-medium tracking-normal tabular-nums">
                {step.resources.length}
              </span>{" "}
              {resourceCountLabel}
            </span>
          ) : null}
        </div>
      </div>

      {stepFailure ? (
        <CompletionError action={stepFailure.action} className="mt-3" onRetry={retry} />
      ) : null}

      {step.resources.length > 0 ? (
        <div className="mt-4">
          <div className="border-rule flex items-baseline justify-between gap-2 border-b pb-1.5">
            <h3 className="text-ink text-sm font-medium">Resources</h3>
            <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
              {step.resources.length}
            </span>
          </div>
          <ul className="list-none p-0">
            {step.resources.map((resource) => (
              <ResourceLine key={resource.id} resource={resource} />
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-pencil mt-3 text-sm">No Resources for this Step.</p>
      )}
    </section>
  );
}
