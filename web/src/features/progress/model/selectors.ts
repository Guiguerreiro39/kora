import type { PhaseView } from "@/shared/api/generated/models/phaseView";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import type { StepView } from "@/shared/api/generated/models/stepView";

export function isEmptyHome(progress: ProgressView): boolean {
  return progress.totals.done === 0;
}

export function isRoadmapComplete(progress: ProgressView): boolean {
  return progress.current === null;
}

function allSteps(progress: ProgressView): StepView[] {
  return progress.phases.flatMap((phase) => phase.steps);
}

export function selectCurrentPhase(progress: ProgressView): PhaseView | null {
  if (!progress.current) return null;
  return progress.phases.find((phase) => phase.id === progress.current?.phaseId) ?? null;
}

export function selectCurrentStep(progress: ProgressView): StepView | null {
  const phase = selectCurrentPhase(progress);
  if (!phase || !progress.current) return null;
  return phase.steps.find((step) => step.id === progress.current?.stepId) ?? null;
}

export function selectFirstStep(progress: ProgressView): StepView | null {
  return progress.phases[0]?.steps[0] ?? null;
}

export function selectPhaseLede(progress: ProgressView): string | null {
  const phase = selectCurrentPhase(progress);
  if (!phase) return null;
  return `Phase ${phase.number} of ${progress.phases.length}, months ${phase.months}`;
}

export function selectThenSteps(progress: ProgressView, count = 3): StepView[] {
  const current = selectCurrentStep(progress);
  if (!current) return [];
  const steps = allSteps(progress);
  const index = steps.findIndex((step) => step.id === current.id);
  if (index < 0) return [];
  return steps
    .slice(index + 1)
    .filter((step) => step.completedAt === null)
    .slice(0, count);
}

export function selectRemainingInPhaseLabel(progress: ProgressView): string | null {
  const phase = selectCurrentPhase(progress);
  const current = selectCurrentStep(progress);
  if (!phase || !current) return null;
  const left = Math.max(0, phase.total - phase.done - 1);
  if (left === 0) {
    return `last step in phase ${phase.number}`;
  }
  return `${left} left in phase ${phase.number}`;
}
