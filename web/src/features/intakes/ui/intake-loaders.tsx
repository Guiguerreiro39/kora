import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { Spinner, ThinkingDots } from "@/shared/ui/loader";

export interface IntakeSpinnerProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function IntakeSpinner({ size = "sm", className }: IntakeSpinnerProps) {
  const tone = className?.includes("text-current")
    ? "current"
    : className?.includes("text-graphite")
      ? "graphite"
      : "accent";
  return <Spinner className={className} size={size} tone={tone} />;
}

export interface IntakeThinkingIndicatorProps {
  label?: string;
  className?: string;
}

export function IntakeThinkingIndicator({
  label = "Kora is thinking",
  className,
}: IntakeThinkingIndicatorProps) {
  return (
    <ThinkingDots
      aria-label={label}
      className={cn("py-1.5", className)}
      data-slot="intake-thinking-indicator"
    />
  );
}

export const DRAFT_GENERATING_STEPS = [
  { label: "Reviewing your Intake notes", startAtMs: 0 },
  { label: "Structuring Chapters & Study Briefs", startAtMs: 4500 },
  { label: "Verifying Resource links & finalizing Draft Path", startAtMs: 14500 },
] as const;

export function DraftPathGeneratingView() {
  const [activeStepIndex, setActiveStepIndex] = React.useState(0);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);

  React.useEffect(() => {
    const stepTimers = DRAFT_GENERATING_STEPS.slice(1).map((step, offset) =>
      window.setTimeout(() => {
        setActiveStepIndex(offset + 1);
      }, step.startAtMs),
    );

    const elapsedTimer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      for (const id of stepTimers) {
        window.clearTimeout(id);
      }
      window.clearInterval(elapsedTimer);
    };
  }, []);

  const currentStep = DRAFT_GENERATING_STEPS[activeStepIndex] ?? DRAFT_GENERATING_STEPS[0];

  return (
    <section
      aria-busy="true"
      aria-label="Generating Draft Path"
      className="flex min-h-0 flex-1 items-center justify-center py-6"
      data-slot="draft-path-generating"
    >
      <div
        className="border-rule bg-paper-2 relative w-full max-w-[520px] rounded-md border p-5 md:p-6"
        data-slot="draft-path-generating-card"
      >
        <div className="flex items-start gap-3">
          <IntakeSpinner className="text-accent mt-0.5 shrink-0" size="md" />
          <div className="min-w-0">
            <h2 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
              Building your Draft Path…
            </h2>
            <p className="text-graphite mt-1 text-sm text-pretty">
              Turning your Intake conversation into ordered Chapters, Study Briefs, and verified
              Resources.
            </p>
          </div>
        </div>

        <span aria-live="polite" className="sr-only" role="status">
          {currentStep.label}
        </span>

        <ol className="border-rule mt-5 space-y-2.5 border-t pt-4">
          {DRAFT_GENERATING_STEPS.map((step, idx) => {
            const isComplete = idx < activeStepIndex;
            const isCurrent = idx === activeStepIndex;
            const stepState = isComplete ? "complete" : isCurrent ? "current" : "pending";

            return (
              <li
                className="flex items-center gap-2.5 text-sm"
                data-step-state={stepState}
                key={step.label}
              >
                {isComplete ? (
                  <svg
                    aria-hidden="true"
                    className="text-accent size-3.5 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.8}
                    viewBox="0 0 24 24"
                  >
                    <path d="m5 12 5 5L20 7" />
                  </svg>
                ) : isCurrent ? (
                  <IntakeSpinner className="text-accent shrink-0" size="sm" />
                ) : (
                  <span className="text-pencil inline-block w-4 shrink-0 text-center font-mono text-xs tabular-nums">
                    {idx + 1}
                  </span>
                )}
                <span
                  className={cn(
                    isCurrent
                      ? "text-ink font-medium"
                      : isComplete
                        ? "text-graphite"
                        : "text-pencil",
                  )}
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="border-rule mt-5 flex items-center justify-between gap-3 border-t pt-3.5 text-xs">
          <span className="text-pencil">This usually takes 10–20 seconds</span>
          <span
            aria-hidden="true"
            className="text-pencil font-mono font-medium tabular-nums"
            data-slot="draft-path-elapsed"
          >
            {elapsedSeconds}s
          </span>
        </div>
      </div>
    </section>
  );
}
