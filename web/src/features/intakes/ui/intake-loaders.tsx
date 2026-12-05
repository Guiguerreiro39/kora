import * as React from "react";
import { cn } from "@/shared/lib/utils";

export interface IntakeSpinnerProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SPINNER_SIZES: Record<NonNullable<IntakeSpinnerProps["size"]>, string> = {
  sm: "size-3.5",
  md: "size-5",
  lg: "size-6",
};

export function IntakeSpinner({ size = "sm", className }: IntakeSpinnerProps) {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        "shrink-0 animate-spin motion-reduce:animate-none",
        SPINNER_SIZES[size],
        className,
      )}
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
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
    <div
      aria-live="polite"
      className={cn("inline-flex items-center gap-1.5 py-1.5", className)}
      data-slot="intake-thinking-indicator"
      role="status"
    >
      <span className="sr-only">{label}</span>
      {[0, 180, 360].map((delayMs) => (
        <span
          aria-hidden="true"
          className="bg-accent size-1.5 animate-pulse rounded-full motion-reduce:animate-none"
          key={delayMs}
          style={{ animationDelay: `${delayMs}ms`, animationDuration: "1.1s" }}
        />
      ))}
    </div>
  );
}

const GENERATING_STEPS = [
  "Structuring Chapters and Steps",
  "Drafting Study Briefs and Quizzes",
  "Verifying external Resource links",
] as const;

export interface DraftPathGeneratingViewProps {
  topic?: string;
}

export function DraftPathGeneratingView({ topic }: DraftPathGeneratingViewProps) {
  const [activeStepIndex, setActiveStepIndex] = React.useState(0);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveStepIndex((prev) => (prev < GENERATING_STEPS.length - 1 ? prev + 1 : prev));
    }, 1800);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  return (
    <section
      aria-busy="true"
      aria-label="Generating Draft Path"
      className="mt-6 space-y-6"
      data-slot="draft-path-generating"
    >
      <div
        aria-live="polite"
        className="border-rule bg-paper rounded-md border p-5 md:p-6"
        role="status"
      >
        <div className="flex items-start gap-3">
          <IntakeSpinner className="text-accent mt-0.5" size="md" />
          <div className="min-w-0">
            <h2 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
              Building your Draft Path…
            </h2>
            <p className="text-graphite mt-1 text-sm text-pretty">
              {topic
                ? `Turning your ${topic} conversation into ordered Chapters, Study Briefs, and verified Resources.`
                : "Turning your conversation into ordered Chapters, Study Briefs, and verified Resources."}
            </p>
          </div>
        </div>

        <ol className="border-rule mt-5 space-y-2.5 border-t pt-4">
          {GENERATING_STEPS.map((stepLabel, idx) => {
            const isComplete = idx < activeStepIndex;
            const isCurrent = idx === activeStepIndex;
            return (
              <li className="flex items-center gap-2.5 text-sm" key={stepLabel}>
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
                  <IntakeSpinner className="text-accent" size="sm" />
                ) : (
                  <span className="text-pencil inline-block w-3.5 text-center font-mono text-xs tabular-nums">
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
                  {stepLabel}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Pulsing Draft Path layout preview skeleton */}
      <div
        aria-hidden="true"
        className="border-rule space-y-5 border-t pt-5 motion-safe:animate-pulse"
      >
        <div className="space-y-2">
          <div className="bg-rule h-5 w-[44%] rounded-[2px]" />
          <div className="bg-rule h-3.5 w-[78%] rounded-[2px]" />
        </div>
        <div className="border-rule grid grid-cols-3 gap-4 border-y py-3">
          <div className="space-y-1.5">
            <div className="bg-rule h-3 w-14 rounded-[2px]" />
            <div className="bg-rule h-5 w-8 rounded-[2px]" />
          </div>
          <div className="space-y-1.5">
            <div className="bg-rule h-3 w-10 rounded-[2px]" />
            <div className="bg-rule h-5 w-10 rounded-[2px]" />
          </div>
          <div className="space-y-1.5">
            <div className="bg-rule h-3 w-14 rounded-[2px]" />
            <div className="bg-rule h-5 w-16 rounded-[2px]" />
          </div>
        </div>
        <div className="space-y-3">
          <div className="bg-rule h-9 w-full rounded-md" />
          <div className="space-y-2 pl-4">
            <div className="bg-rule h-10 w-full rounded-md" />
            <div className="bg-rule h-10 w-[94%] rounded-md" />
          </div>
          <div className="bg-rule h-9 w-full rounded-md" />
        </div>
      </div>
    </section>
  );
}
