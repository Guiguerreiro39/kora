import type { CurrentStep } from "@/shared/api/generated/models/currentStep";
import type { PhaseView } from "@/shared/api/generated/models/phaseView";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import type { StepView } from "@/shared/api/generated/models/stepView";

function findStep(phases: PhaseView[], stepId: string): StepView | undefined {
  for (const phase of phases) {
    const step = phase.steps.find((entry) => entry.id === stepId);
    if (step) {
      return step;
    }
  }
  return undefined;
}

function findCurrentStep(phases: PhaseView[]): CurrentStep | null {
  for (const phase of phases) {
    const step = phase.steps.find((entry) => entry.completedAt === null);
    if (step) {
      return { phaseId: phase.id, stepId: step.id };
    }
  }
  return null;
}

function updateStepCompletion(
  view: ProgressView,
  stepId: string,
  completedAt: string | null,
): ProgressView {
  const target = findStep(view.phases, stepId);
  if (!target) {
    return view;
  }

  const isTick = completedAt !== null;
  if (isTick ? target.completedAt !== null : target.completedAt === null) {
    return view;
  }

  const phasesWithStep = view.phases.map((phase) => {
    const steps = phase.steps.map((step) => {
      if (step.id !== stepId) {
        return step;
      }
      return { ...step, completedAt };
    });
    const done = steps.filter((step) => step.completedAt !== null).length;
    return { ...phase, steps, done };
  });

  const current = findCurrentStep(phasesWithStep);
  const phases = phasesWithStep.map((phase) => ({
    ...phase,
    isCurrent: current !== null && phase.id === current.phaseId,
  }));

  const done = phases.reduce((sum, phase) => sum + phase.done, 0);
  const xp = view.totals.xp + (isTick ? target.xp : -target.xp);

  return {
    ...view,
    phases,
    current,
    totals: {
      ...view.totals,
      done,
      xp,
    },
  };
}

export function applyTick(view: ProgressView, stepId: string, at: string): ProgressView {
  return updateStepCompletion(view, stepId, at);
}

export function applyUntick(view: ProgressView, stepId: string): ProgressView {
  return updateStepCompletion(view, stepId, null);
}
