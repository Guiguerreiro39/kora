import { Link } from "@tanstack/react-router";
import { Checkbox } from "radix-ui";
import * as React from "react";
import {
  useCompletionActions,
  useIsStepSaving,
} from "@/features/progress/model/progress-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { CompletionError } from "@/features/progress/ui/completion-error";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { DEFAULT_TIME_ZONE, formatDoneDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export type StepRowState = "todo" | "cur" | "done" | "just";

export interface StepRowProps {
  pathId: string;
  step: StepView;
  state?: StepRowState;
  fromHome?: boolean;
  chapterLocked?: boolean;
  contained?: boolean;
  timeZone?: string;
}

function formatCurrentMeta(step: StepView): string {
  const mode = step.completionMode === "quiz" ? "Quiz" : "Hands-on";
  if (step.resources.length === 0) {
    return `Next Step, ${mode}`;
  }
  const resourceLabel =
    step.resources.length === 1 ? "1 Resource" : `${step.resources.length} Resources`;
  return `Next Step, ${mode}, ${resourceLabel}`;
}

export function StepRow({
  pathId,
  step,
  state = "todo",
  fromHome = false,
  chapterLocked = false,
  contained = false,
  timeZone = DEFAULT_TIME_ZONE,
}: StepRowProps) {
  const { tick, untick, retry } = useCompletionActions(pathId);
  const { failure } = useSessionFeedback();
  const isSaving = useIsStepSaving(step.id);
  const checkboxRef = React.useRef<HTMLButtonElement>(null);

  const stepNumber = String(step.number).padStart(2, "0");
  const isChecked = step.completedAt !== null;
  const isLocked = step.lockState === "locked";
  const isStickyQuiz = isChecked && step.completionMethod === "quiz";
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
        "grid min-h-12 min-w-0 grid-cols-[var(--hit)_28px_1fr_auto] items-start border-b transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
        isCurrent
          ? contained
            ? "bg-accent-wash rounded-md border-transparent px-2"
            : "bg-accent-wash -mx-3 rounded-md border-transparent px-3"
          : "border-rule hover:bg-paper-2",
      )}
    >
      <span className="grid size-[var(--hit)] place-items-center">
        {isStickyQuiz ? (
          <span
            aria-label={`“${step.title}” completed via Quiz`}
            className="border-accent bg-accent text-on-accent grid size-[18px] place-items-center rounded-[4px] border-[1.5px]"
            role="img"
          >
            <svg
              aria-hidden="true"
              className="size-3"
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
        ) : isLocked ? (
          <span
            aria-label={`“${step.title}” is locked`}
            className="text-pencil grid size-[18px] place-items-center"
            role="img"
          >
            <svg
              aria-hidden="true"
              className="size-3.5"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.6}
              viewBox="0 0 24 24"
            >
              <rect height="10" rx="2" width="14" x="5" y="11" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
        ) : !isChecked && step.completionMode === "quiz" ? (
          <Link
            aria-label={`Open Step “${step.title}”`}
            className="group grid size-[var(--hit)] place-items-center no-underline"
            params={{ pathId, stepId: step.id }}
            to="/paths/$pathId/steps/$stepId"
          >
            <span
              className={cn(
                "grid size-[18px] place-items-center rounded-[4px] border-[1.5px] transition-[color,border-color,transform] duration-[var(--t-press)] ease-out group-active:scale-95 motion-reduce:transition-none motion-reduce:group-active:scale-100",
                isCurrent
                  ? "border-accent bg-paper text-accent"
                  : "border-rule-strong bg-paper text-pencil group-hover:border-ink group-hover:text-ink",
              )}
            >
              <svg
                aria-hidden="true"
                className="size-2.5"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                viewBox="0 0 24 24"
              >
                <circle cx="12" cy="12" r="4" />
              </svg>
            </span>
          </Link>
        ) : (
          <Checkbox.Root
            ref={checkboxRef}
            aria-busy={isSaving || undefined}
            aria-label={isChecked ? `Untick “${step.title}”` : `Tick off “${step.title}”`}
            checked={isChecked}
            className="group grid size-[var(--hit)] cursor-pointer place-items-center border-0 bg-transparent p-0 disabled:cursor-not-allowed"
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
                "text-on-accent grid size-[18px] place-items-center rounded-[4px] border-[1.5px] transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out group-active:scale-95 motion-reduce:transition-none motion-reduce:group-active:scale-100",
                isChecked && "border-accent bg-accent",
                !isChecked && isCurrent && "border-accent bg-paper",
                !isChecked && !isCurrent && "border-rule-strong bg-paper group-hover:border-ink",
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
        )}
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
        <Link
          className={cn(
            "decoration-rule-strong block no-underline underline-offset-[3px] hover:underline",
            isDone
              ? "text-graphite font-normal"
              : isLocked
                ? "text-graphite font-medium"
                : "text-ink font-medium",
          )}
          params={{ pathId, stepId: step.id }}
          to="/paths/$pathId/steps/$stepId"
        >
          {step.title}
        </Link>
        {isDone && step.completedAt ? (
          <span className="text-pencil mt-0.5 block text-sm">
            <span className="font-mono font-medium tracking-normal tabular-nums">
              {formatDoneDate(step.completedAt, timeZone)}
            </span>
            {step.completionMethod === "quiz"
              ? ", Quiz"
              : step.completionMethod === "override"
                ? ", Skipped quiz"
                : ""}
            {chapterLocked ? " · Saved" : ""}
          </span>
        ) : null}
        {isCurrent ? (
          <span className="text-pencil mt-0.5 block text-sm">{formatCurrentMeta(step)}</span>
        ) : null}
        {!isDone && !isCurrent && isLocked ? (
          <span className="text-pencil mt-0.5 block text-sm">Locked</span>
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
