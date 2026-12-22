import type { PlayableTrace } from "../../shared/snapshot.ts";
import {
  ensureTraceActorLanes,
  formatDiffNarration,
  resolveStepActors,
} from "../../shared/trace-narration.ts";

export interface StoryCardsViewProps {
  trace: PlayableTrace;
  activeStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
}

export function StoryCardsView({ trace, activeStepIndex, onSelectStep }: StoryCardsViewProps) {
  const lanes = ensureTraceActorLanes(trace);
  const fallbackActorId = lanes[0]?.id ?? "System";
  const isAlarm = trace.tone === "counterexample";

  if (trace.steps.length === 0) {
    return <div className="text-pencil py-4 text-center text-xs">No trace steps to display.</div>;
  }

  return (
    <ol data-slot="story-cards-view" className="flex flex-col gap-2">
      {trace.steps.map((step, index) => {
        const prevStep = index > 0 ? trace.steps[index - 1] : undefined;
        const isActive = index === activeStepIndex;
        const isLoopStart = trace.loopStartIndex === step.stepIndex;
        const { fromActor, toActor, actor } = resolveStepActors(step, fallbackActorId);
        const actorLabel = fromActor !== toActor ? `${fromActor} → ${toActor}` : actor;
        const narration =
          step.narration ??
          formatDiffNarration(
            step.action,
            prevStep?.vars,
            step.vars,
            step.changedVars,
            index === 0,
          );

        const activeClasses = isAlarm
          ? "border-alarm bg-alarm-wash"
          : "border-accent bg-accent-wash";
        const idleClasses = "border-rule bg-paper hover:border-rule-strong hover:bg-paper-2";
        const badgeActiveClasses = isAlarm ? "bg-alarm text-paper" : "bg-accent text-on-accent";

        return (
          <li key={`${step.stepIndex}-${step.concreteStateId}`}>
            <button
              type="button"
              onClick={() => onSelectStep(index)}
              aria-current={isActive ? "step" : undefined}
              data-slot="story-card"
              data-step-index={step.stepIndex}
              data-active={isActive ? "true" : "false"}
              className={`w-full rounded-md border px-3 py-2 text-left transition-[background-color,border-color,color] duration-150 ${
                isActive ? activeClasses : idleClasses
              }`}
            >
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-[3px] px-1.5 py-0.5 font-mono text-xs leading-none font-semibold tabular-nums ${
                      isActive ? badgeActiveClasses : "border-rule bg-paper-2 text-graphite border"
                    }`}
                  >
                    Step {step.stepIndex}
                  </span>
                  <span className="border-rule bg-paper-2 text-ink rounded-[3px] border px-1.5 py-0.5 text-xs leading-none font-medium">
                    {actorLabel}
                  </span>
                  <span className="text-pencil truncate font-mono text-xs">
                    {step.signature ?? step.action}
                  </span>
                  {isLoopStart ? (
                    <span
                      data-slot="lasso-step-marker"
                      className="border-alarm bg-alarm-wash text-alarm rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none"
                    >
                      ↻ loop
                    </span>
                  ) : null}
                </div>

                <span className="text-pencil shrink-0 font-mono text-xs tabular-nums">
                  {index === 0
                    ? "initial"
                    : step.changedVars.length === 0
                      ? "no diff"
                      : `${step.changedVars.length} changed`}
                </span>
              </div>

              <p className="text-ink text-xs leading-relaxed">{narration}</p>

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-pencil truncate">
                  Stage: <span className="text-graphite font-medium">{step.quotientNodeId}</span>
                </span>
                {step.changedVars.length > 0 ? (
                  <span className="text-graphite truncate font-mono">
                    {step.changedVars.join(", ")}
                  </span>
                ) : null}
              </div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
