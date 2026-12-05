import { cn } from "@/shared/lib/utils";

export type IntakeStage = 1 | 2 | 3;

export interface IntakeStepperProps {
  stage: IntakeStage;
  className?: string;
}

const STAGES: ReadonlyArray<{ number: IntakeStage; label: string }> = [
  { number: 1, label: "Topic & goals" },
  { number: 2, label: "Clarify" },
  { number: 3, label: "Review Draft Path" },
];

export function IntakeStepper({ stage, className }: IntakeStepperProps) {
  return (
    <nav aria-label="Intake progress" className={cn("mb-5", className)}>
      <ol className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-xs">
        {STAGES.map((item, idx) => {
          const isCompleted = item.number < stage;
          const isActive = item.number === stage;
          const isLast = idx === STAGES.length - 1;

          return (
            <li
              aria-current={isActive ? "step" : undefined}
              className="flex items-center gap-2.5"
              key={item.number}
            >
              <span className="flex items-center gap-1.5">
                {isCompleted ? (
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
                ) : (
                  <span
                    className={cn(
                      "font-mono font-medium tabular-nums",
                      isActive ? "text-accent" : "text-pencil",
                    )}
                  >
                    {item.number}
                  </span>
                )}
                <span
                  className={cn(
                    isActive
                      ? "text-ink font-semibold"
                      : isCompleted
                        ? "text-graphite font-medium"
                        : "text-pencil",
                  )}
                >
                  {item.label}
                </span>
                {isCompleted ? <span className="sr-only"> (completed)</span> : null}
              </span>
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className={cn("h-px w-5 shrink-0", isCompleted ? "bg-accent" : "bg-rule")}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
