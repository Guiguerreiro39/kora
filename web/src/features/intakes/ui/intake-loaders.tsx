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

export interface DraftPathGeneratingViewProps {
  startedAt?: string | null;
  attempts?: number;
}

function parseStartedAtMs(startedAt: string | null | undefined, fallbackStartMs: number): number {
  if (startedAt) {
    const parsed = Date.parse(startedAt);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallbackStartMs;
}

function computeElapsedSeconds(startMs: number, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
}

function computeStepIndexForElapsedMs(elapsedMs: number): number {
  let idx = 0;
  for (let i = 1; i < DRAFT_GENERATING_STEPS.length; i += 1) {
    const step = DRAFT_GENERATING_STEPS[i];
    if (step && elapsedMs >= step.startAtMs) {
      idx = i;
    }
  }
  return idx;
}

function formatElapsedSeconds(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function useDraftElapsedSeconds(startedAt?: string | null): {
  elapsedMs: number;
  elapsedSeconds: number;
} {
  const mountMsRef = React.useRef<number>(Date.now());
  const startMs = parseStartedAtMs(startedAt, mountMsRef.current);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  React.useEffect(() => {
    const elapsedTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(elapsedTimer);
    };
  }, []);

  const elapsedMs = Math.max(0, nowMs - startMs);
  return {
    elapsedMs,
    elapsedSeconds: computeElapsedSeconds(startMs, nowMs),
  };
}

export function DraftPathGeneratingView({ startedAt, attempts = 1 }: DraftPathGeneratingViewProps) {
  const mountMsRef = React.useRef<number>(Date.now());
  const startMs = parseStartedAtMs(startedAt, mountMsRef.current);
  const { elapsedSeconds } = useDraftElapsedSeconds(startedAt);
  const [activeStepIndex, setActiveStepIndex] = React.useState<number>(() =>
    computeStepIndexForElapsedMs(Math.max(0, Date.now() - startMs)),
  );

  React.useEffect(() => {
    const currentNow = Date.now();
    const resolvedStartMs = parseStartedAtMs(startedAt, mountMsRef.current);
    const initialElapsedMs = Math.max(0, currentNow - resolvedStartMs);
    setActiveStepIndex(computeStepIndexForElapsedMs(initialElapsedMs));

    const stepTimers = DRAFT_GENERATING_STEPS.slice(1)
      .map((step, offset) => {
        const delayMs = step.startAtMs - initialElapsedMs;
        if (delayMs <= 0) {
          return null;
        }
        return window.setTimeout(() => {
          setActiveStepIndex(offset + 1);
        }, delayMs);
      })
      .filter((id): id is number => id !== null);

    return () => {
      for (const id of stepTimers) {
        window.clearTimeout(id);
      }
    };
  }, [startedAt]);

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
            {attempts > 1 ? (
              <p
                className="text-graphite mt-2 font-mono text-xs font-medium tabular-nums"
                data-slot="draft-path-attempt"
              >
                Attempt {attempts} of 3
              </p>
            ) : null}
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
          <span className="text-pencil text-pretty">
            This usually takes a few minutes — you can leave this page and check the sidebar
            anytime.
          </span>
          <span
            aria-hidden="true"
            className="text-pencil shrink-0 font-mono font-medium tabular-nums"
            data-slot="draft-path-elapsed"
          >
            {formatElapsedSeconds(elapsedSeconds)}
          </span>
        </div>
      </div>
    </section>
  );
}

export interface DraftPathRefiningBannerProps {
  startedAt?: string | null;
  attempts?: number;
  compact?: boolean;
  className?: string;
}

export function DraftPathRefiningBanner({
  startedAt,
  attempts = 1,
  compact = false,
  className,
}: DraftPathRefiningBannerProps) {
  const { elapsedSeconds } = useDraftElapsedSeconds(startedAt);

  return (
    <div
      aria-live="polite"
      className={cn(
        "border-rule bg-paper-2 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-sm",
        compact && "px-3 py-2 text-xs",
        className,
      )}
      data-slot="draft-path-refining-banner"
      role="status"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <IntakeSpinner className="text-accent shrink-0" size="sm" />
        <div className="min-w-0">
          <p className="text-ink font-medium">Updating Draft Path…</p>
          {!compact ? (
            <p className="text-graphite text-xs text-pretty">
              Your existing Draft Path stays inspectable below until the update is ready.
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3 font-mono text-xs font-medium tabular-nums">
        {attempts > 1 ? (
          <span className="text-graphite" data-slot="draft-path-attempt">
            Attempt {attempts} of 3
          </span>
        ) : null}
        <span aria-hidden="true" className="text-pencil" data-slot="draft-path-elapsed">
          {formatElapsedSeconds(elapsedSeconds)}
        </span>
      </div>
    </div>
  );
}
