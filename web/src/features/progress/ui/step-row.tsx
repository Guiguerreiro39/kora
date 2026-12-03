import { Checkbox } from "radix-ui";
import * as React from "react";
import {
  useCompletionActions,
  useIsStepSaving,
} from "@/features/progress/model/progress-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { CompletionError } from "@/features/progress/ui/completion-error";
import { ResourceLine } from "@/features/progress/ui/resource-line";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { DEFAULT_TIME_ZONE, formatDoneDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export type StepRowState = "todo" | "cur" | "done" | "just";

export interface StepRowProps {
  pathId: string;
  step: StepView;
  state?: StepRowState;
  fromHome?: boolean;
  timeZone?: string;
}

function formatCurrentMeta(resourceCount: number): string {
  if (resourceCount === 0) {
    return "Next Step";
  }
  return `Next Step, ${resourceCount} ${resourceCount === 1 ? "Resource" : "Resources"}`;
}

export function StepRow({
  pathId,
  step,
  state = "todo",
  fromHome = false,
  timeZone = DEFAULT_TIME_ZONE,
}: StepRowProps) {
  const { tick, untick, retry } = useCompletionActions(pathId);
  const { failure } = useSessionFeedback();
  const isSaving = useIsStepSaving(step.id);
  const checkboxRef = React.useRef<HTMLButtonElement>(null);

  const stepNumber = String(step.number).padStart(2, "0");
  const isChecked = step.completedAt !== null;
  const isDone = state === "done";
  const isJust = state === "just";
  const isCurrent = state === "cur";
  const stepFailure = failure?.stepId === step.id ? failure : null;

  React.useEffect(() => {
    if (isJust && document.activeElement === document.body) {
      checkboxRef.current?.focus();
    }
  }, [isJust]);

  return (
    <li
      className={cn(
        "grid min-h-12 grid-cols-[var(--hit)_28px_1fr_auto] items-start border-b",
        isCurrent ? "bg-accent-wash -mx-3 rounded-md border-transparent px-3" : "border-rule",
      )}
    >
      <span className="grid size-[var(--hit)] place-items-center">
        <Checkbox.Root
          ref={checkboxRef}
          aria-busy={isSaving || undefined}
          aria-label={isChecked ? `Untick “${step.title}”` : `Tick off “${step.title}”`}
          checked={isChecked}
          className="grid size-[var(--hit)] cursor-pointer place-items-center border-0 bg-transparent p-0 disabled:cursor-not-allowed"
          onCheckedChange={(checked) => {
            if (checked === true) {
              tick(step.id, fromHome ? { fromHome: true } : undefined);
            } else {
              untick(step.id);
            }
          }}
        >
          <span
            className={cn(
              "text-on-accent grid size-[18px] place-items-center rounded-[4px] border-[1.5px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
              isChecked && "border-accent bg-accent",
              !isChecked && isCurrent && "border-accent bg-paper",
              !isChecked && !isCurrent && "border-rule-strong bg-paper",
            )}
          >
            <svg
              aria-hidden="true"
              className={cn("size-3", isChecked ? "opacity-100" : "opacity-0")}
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.6}
              viewBox="0 0 24 24"
            >
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
        </Checkbox.Root>
      </span>
      <span
        className={cn(
          "pt-[13px] font-mono text-xs font-medium tracking-normal tabular-nums",
          isCurrent ? "text-accent" : "text-pencil",
        )}
      >
        {stepNumber}
      </span>
      <div className="min-w-0 py-3">
        <span className={isDone ? "text-graphite font-normal" : "text-ink font-medium"}>
          {step.title}
        </span>
        {isDone && step.completedAt ? (
          <span className="text-pencil mt-0.5 block font-mono text-sm font-medium tracking-normal tabular-nums">
            {formatDoneDate(step.completedAt, timeZone)}
          </span>
        ) : null}
        {isCurrent ? (
          <>
            <span className="text-pencil mt-0.5 block text-sm">
              {formatCurrentMeta(step.resources.length)}
            </span>
            {step.resources.length > 0 ? (
              <ul className="mt-2 mr-3 list-none p-0">
                {step.resources.map((resource) => (
                  <ResourceLine key={resource.id} resource={resource} />
                ))}
              </ul>
            ) : (
              <p className="text-pencil mt-2 text-sm">No Resources for this Step.</p>
            )}
          </>
        ) : null}
      </div>
      <span
        className={cn(
          "pt-[13px] pl-3 text-right font-mono text-xs font-medium tracking-normal whitespace-nowrap tabular-nums",
          isCurrent || isJust ? "text-accent" : "text-pencil",
        )}
      >
        <span>{isJust ? `+${step.xp}` : step.xp}</span> XP
      </span>
      {stepFailure ? (
        <CompletionError
          action={stepFailure.action}
          className="col-span-full my-3"
          onRetry={retry}
        />
      ) : null}
    </li>
  );
}
