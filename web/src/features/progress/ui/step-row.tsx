import { Checkbox } from "radix-ui";
import type { StepView } from "@/shared/api/generated/models/stepView";

export interface StepRowProps {
  step: StepView;
}

export function StepRow({ step }: StepRowProps) {
  const stepNumber = String(step.number).padStart(2, "0");

  return (
    <li className="border-rule grid min-h-12 grid-cols-[var(--hit)_28px_1fr_auto] items-start border-b">
      <span className="grid size-[var(--hit)] place-items-center">
        <Checkbox.Root
          aria-label={`Tick off “${step.title}”`}
          checked={false}
          className="grid size-[var(--hit)] cursor-pointer place-items-center border-0 bg-transparent p-0 disabled:cursor-not-allowed"
          disabled
        >
          <span className="border-rule-strong bg-paper text-on-burp grid size-[18px] place-items-center rounded-[4px] border-[1.5px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none">
            <svg
              aria-hidden="true"
              className="size-3 opacity-0"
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
      <span className="text-pencil pt-[13px] font-mono text-xs font-medium tracking-normal tabular-nums">
        {stepNumber}
      </span>
      <div className="min-w-0 py-3">
        <span className="text-ink font-medium">{step.title}</span>
      </div>
      <span className="text-pencil pt-[13px] pl-3 text-right font-mono text-xs font-medium tracking-normal whitespace-nowrap tabular-nums">
        <span>{step.xp}</span> XP
      </span>
    </li>
  );
}
