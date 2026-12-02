import type { BadgeDef, PhaseId, Roadmap, StepId } from "./roadmap";
import type { BadgeView, Completion, CurrentStep, PhaseView, ProgressView, StepView } from "./types";
import { deriveStreak } from "./streak";

function resolveBadgeDetails(
  badge: BadgeDef,
  phaseById: ReadonlyMap<PhaseId, PhaseView>,
  stepTitleById: ReadonlyMap<StepId, string>,
): Pick<BadgeView, "rule" | "ruleLabel" | "progress"> {
  switch (badge.rule.kind) {
    case "firstCompletion":
      return {
        rule: { ...badge.rule },
        ruleLabel: "First Step",
        progress: null,
      };
    case "phaseComplete": {
      const phase = phaseById.get(badge.rule.phaseId);
      if (!phase) {
        throw new Error(`Unknown Phase id "${badge.rule.phaseId}" in Badge "${badge.id}"`);
      }
      return {
        rule: { ...badge.rule },
        ruleLabel: `Phase ${phase.number}`,
        progress: { done: phase.done, total: phase.total },
      };
    }
    case "stepComplete": {
      const stepTitle = stepTitleById.get(badge.rule.stepId);
      if (stepTitle === undefined) {
        throw new Error(`Unknown Step id "${badge.rule.stepId}" in Badge "${badge.id}"`);
      }
      return {
        rule: { ...badge.rule },
        ruleLabel: stepTitle,
        progress: null,
      };
    }
  }
}

export function deriveProgress(
  roadmap: Roadmap,
  completions: readonly Completion[],
  now: Date,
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
  const phaseById = new Map<PhaseId, PhaseView>();
  const stepTitleById = new Map<StepId, string>();
  const knownCompletedAts: Date[] = [];

  for (const [phaseIndex, phase] of roadmap.phases.entries()) {
    let phaseXpTotal = 0;
    let phaseDone = 0;
    const steps: StepView[] = [];

    for (const [stepIndex, step] of phase.steps.entries()) {
      stepTitleById.set(step.id, step.title);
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
    phaseById.set(phase.id, phaseView);
  }

  const badges: BadgeView[] = roadmap.badges.map(badge => ({
    id: badge.id,
    name: badge.name,
    description: badge.description,
    glyph: badge.glyph,
    earnedAt: null,
    ...resolveBadgeDetails(badge, phaseById, stepTitleById),
  }));

  return {
    phases,
    totals: {
      xp: totalXp,
      done: totalDone,
      total: totalSteps,
    },
    current,
    streak: deriveStreak(knownCompletedAts, now),
    badges,
  };
}
