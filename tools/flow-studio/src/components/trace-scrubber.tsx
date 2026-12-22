import type { CounterexampleTrace, PlayableTrace } from "../../shared/snapshot.ts";
import { TracePlayDeck } from "./trace-play-deck.tsx";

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
  const playable: PlayableTrace = {
    id: `counterexample:${trace.invariantName}`,
    title: trace.invariantName,
    tone: "counterexample",
    invariantName: trace.invariantName,
    ...(trace.loopStartIndex !== undefined ? { loopStartIndex: trace.loopStartIndex } : {}),
    steps: trace.steps,
  };

  return (
    <TracePlayDeck
      trace={playable}
      activeStepIndex={activeStepIndex}
      onSelectStep={onSelectStep}
      onClose={onClose}
    />
  );
}
