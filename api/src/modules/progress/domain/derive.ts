import type { Roadmap, StepId } from "./roadmap";
import type { Completion, CurrentStep, PhaseView, ProgressView, StepView } from "./types";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { deriveBadges } from "./badges";
import { deriveStreak } from "./streak";

export function deriveProgress(
  roadmap: Roadmap,
  completions: readonly Completion[],
  now: Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): ProgressView {
  const completionByStepId = new Map<StepId, Completion>();
  for (const completion of completions) {
    completionByStepId.set(completion.stepId, completion);
  }

  let current: CurrentStep | null = null;
  let totalXp = 0;
  let totalDone = 0;
  let totalSteps = 0;

  const phases: PhaseView[] = [];
  const knownCompletedAts: Date[] = [];

  for (const [phaseIndex, phase] of roadmap.phases.entries()) {
    let phaseXpTotal = 0;
    let phaseDone = 0;
    const steps: StepView[] = [];

    for (const [stepIndex, step] of phase.steps.entries()) {
      phaseXpTotal += step.xp;

      const completion = completionByStepId.get(step.id);
      if (completion) {
        phaseDone += 1;
        totalXp += step.xp;
        knownCompletedAts.push(completion.completedAt);
      }
      else if (current === null) {
        current = { phaseId: phase.id, stepId: step.id };
      }

      steps.push({
        id: step.id,
        number: stepIndex + 1,
        title: step.title,
        xp: step.xp,
        resources: step.resources.map(resource => ({
          title: resource.title,
          url: resource.url,
          domain: new URL(resource.url).hostname,
        })),
        completedAt: completion ? completion.completedAt.toISOString() : null,
      });
    }

    totalDone += phaseDone;
    totalSteps += phase.steps.length;

    const phaseView: PhaseView = {
      id: phase.id,
      number: phaseIndex + 1,
      title: phase.title,
      months: phase.months,
      xpTotal: phaseXpTotal,
      done: phaseDone,
      total: phase.steps.length,
      isCurrent: current !== null && current.phaseId === phase.id,
      steps,
    };

    phases.push(phaseView);
  }

  return {
    phases,
    totals: {
      xp: totalXp,
      done: totalDone,
      total: totalSteps,
    },
    current,
    streak: deriveStreak(knownCompletedAts, now, timeZone),
    badges: deriveBadges(roadmap, completionByStepId),
  };
}
