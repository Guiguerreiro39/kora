import { useState } from "react";
import type { CounterexampleTrace } from "../../shared/snapshot.ts";
import { formatStateValue } from "../lib/format-value.ts";

export interface TraceScrubberProps {
  trace: CounterexampleTrace;
  activeStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
  onClose: () => void;
}

export function TraceScrubber({
  trace,
  activeStepIndex,
  onSelectStep,
  onClose,
}: TraceScrubberProps) {
  const [changedOnly, setChangedOnly] = useState(false);

  const steps = trace.steps;
  const clampedIndex = Math.max(0, Math.min(activeStepIndex, Math.max(0, steps.length - 1)));
  const currentStep = steps[clampedIndex];
  const prevStep = clampedIndex > 0 ? steps[clampedIndex - 1] : undefined;

  if (!currentStep) {
    return null;
  }

  const changedSet = new Set(currentStep.changedVars);
  const allVarKeys = Array.from(
    new Set([...Object.keys(currentStep.vars), ...(prevStep ? Object.keys(prevStep.vars) : [])]),
  ).sort();

  const visibleVarKeys = changedOnly ? allVarKeys.filter((k) => changedSet.has(k)) : allVarKeys;
  const isFinalStep = clampedIndex === steps.length - 1;

  return (
    <section
      aria-label="Counterexample trace scrubber"
      data-slot="trace-scrubber"
      className="border-rule bg-paper flex max-h-[42%] shrink-0 flex-col border-t"
    >
      <div className="border-rule bg-paper-2 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className="bg-alarm inline-block size-2 shrink-0 rounded-[1px]"
          />
          <span
            data-slot="trace-invariant-name"
            className="text-alarm truncate font-mono text-xs font-semibold"
          >
            {trace.invariantName}
          </span>
          <span
            data-slot="trace-step-counter"
            className="text-graphite font-mono text-xs tabular-nums"
          >
            Step {currentStep.stepIndex} / {Math.max(0, steps.length - 1)}
          </span>
          {trace.loopStartIndex !== undefined ? (
            <span
              data-slot="lasso-loop-badge"
              className="border-alarm bg-alarm-wash text-alarm rounded-[3px] border px-1.5 py-0.5 font-mono text-xs"
            >
              Loops back to step {trace.loopStartIndex}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChangedOnly((v) => !v)}
            aria-pressed={changedOnly}
            className={`rounded-md border px-2 py-1 text-xs font-medium transition-[background-color,border-color,color] duration-150 ${
              changedOnly
                ? "border-accent-border bg-accent-wash text-accent"
                : "border-rule-strong text-graphite hover:border-ink hover:text-ink"
            }`}
          >
            {changedOnly ? "Changed only" : "All variables"}
          </button>

          <button
            type="button"
            onClick={() => onSelectStep(Math.max(0, clampedIndex - 1))}
            disabled={clampedIndex <= 0}
            aria-label="Previous trace step"
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Prev
          </button>

          <button
            type="button"
            onClick={() => onSelectStep(Math.min(steps.length - 1, clampedIndex + 1))}
            disabled={clampedIndex >= steps.length - 1}
            aria-label="Next trace step"
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Next
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close trace scrubber"
            className="border-rule text-graphite hover:border-rule-strong hover:text-ink flex size-7 items-center justify-center rounded-md border transition-[border-color,color] duration-150"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              aria-hidden="true"
            >
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
        </div>
      </div>

      <div
        data-slot="trace-step-strip"
        className="border-rule flex shrink-0 items-center gap-1 overflow-x-auto border-b px-4 py-1.5"
      >
        {steps.map((step, index) => {
          const isActive = index === clampedIndex;
          const isLoopStart = trace.loopStartIndex === step.stepIndex;
          return (
            <div
              key={`${step.stepIndex}-${step.concreteStateId}`}
              className="flex shrink-0 items-center gap-1"
            >
              {index > 0 ? (
                <span aria-hidden="true" className="text-pencil font-mono text-xs">
                  →
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => onSelectStep(index)}
                aria-current={isActive ? "step" : undefined}
                data-slot="trace-step-pill"
                data-step-index={step.stepIndex}
                data-loop-start={isLoopStart ? "true" : "false"}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-xs transition-[background-color,border-color,color] duration-150 ${
                  isActive
                    ? "border-alarm bg-alarm-wash text-alarm font-medium"
                    : "border-rule bg-paper text-graphite hover:border-rule-strong hover:text-ink"
                }`}
              >
                <span>
                  {step.stepIndex}: {step.action}
                </span>
                {isLoopStart ? (
                  <span
                    data-slot="lasso-step-marker"
                    className="border-alarm bg-alarm-wash text-alarm rounded-[3px] border px-1 py-0.25 text-xs leading-none"
                  >
                    ↻ loop
                  </span>
                ) : null}
              </button>
            </div>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="text-pencil">Stage</span>
              <span className="text-ink truncate font-medium">{currentStep.quotientNodeId}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-pencil">Action</span>
              <span className="text-ink font-mono">{currentStep.action}</span>
            </span>
          </div>
          <span className="text-pencil font-mono tabular-nums">
            {currentStep.changedVars.length}{" "}
            <span className="font-sans">
              {currentStep.changedVars.length === 1 ? "variable changed" : "variables changed"}
            </span>
          </span>
        </div>

        {visibleVarKeys.length === 0 ? (
          <div className="text-pencil py-2 text-xs">
            {clampedIndex === 0
              ? "Initial state — no prior variable changes."
              : "No variable changes in this step."}
          </div>
        ) : (
          <table className="border-rule w-full border-collapse border font-mono text-xs">
            <thead>
              <tr className="border-rule bg-paper-2 text-pencil border-b text-left">
                <th className="w-[34%] px-2.5 py-1.5 font-sans font-medium">Variable</th>
                <th className="px-2.5 py-1.5 font-sans font-medium">Value</th>
              </tr>
            </thead>
            <tbody className="divide-rule divide-y">
              {visibleVarKeys.map((key) => {
                const isChanged = changedSet.has(key);
                const currVal = formatStateValue(currentStep.vars[key]);
                const prevVal = prevStep ? formatStateValue(prevStep.vars[key]) : undefined;
                const rowHighlight = isChanged
                  ? isFinalStep
                    ? "bg-alarm-wash text-alarm"
                    : "bg-accent-wash text-accent"
                  : "bg-paper text-graphite";

                return (
                  <tr
                    key={key}
                    data-slot="trace-var-row"
                    data-var-name={key}
                    data-changed={isChanged ? "true" : "false"}
                    className={rowHighlight}
                  >
                    <td className="px-2.5 py-1.5 align-top font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        {isChanged ? (
                          <span
                            aria-hidden="true"
                            className={`inline-block size-1.5 shrink-0 rounded-[1px] ${
                              isFinalStep ? "bg-alarm" : "bg-accent"
                            }`}
                          />
                        ) : null}
                        <span>{key}</span>
                      </span>
                    </td>
                    <td className="break-all px-2.5 py-1.5 align-top">
                      {isChanged && prevVal !== undefined ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span className="text-pencil line-through">{prevVal}</span>
                          <span aria-hidden="true">→</span>
                          <span className="font-semibold">{currVal}</span>
                        </span>
                      ) : (
                        <span className="text-ink">{currVal}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
