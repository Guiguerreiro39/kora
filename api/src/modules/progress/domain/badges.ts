import type { BadgeDef, Roadmap, Step, StepId } from "./roadmap";
import type { BadgeView, Completion } from "./types";

function stepCompletions(steps: readonly Step[], completedMap: ReadonlyMap<StepId, Completion>): Completion[] {
  const found: Completion[] = [];
  for (const step of steps) {
    const completion = completedMap.get(step.id);
    if (completion) {
      found.push(completion);
    }
  }
  return found;
}

function boundaryDate(completions: readonly Completion[], pick: "min" | "max"): Date | null {
  if (completions.length === 0) {
    return null;
  }
  const times = completions.map(completion => completion.completedAt.getTime());
  return new Date(pick === "min" ? Math.min(...times) : Math.max(...times));
}

function findStep(roadmap: Roadmap, stepId: StepId): { title: string; phaseNumber: number } | null {
  for (const [index, phase] of roadmap.phases.entries()) {
    const step = phase.steps.find(candidate => candidate.id === stepId);
    if (step) {
      return { title: step.title, phaseNumber: index + 1 };
    }
  }
  return null;
}

function resolveBadgeDetails(
  badge: BadgeDef,
  roadmap: Roadmap,
  completedMap: ReadonlyMap<StepId, Completion>,
): Pick<BadgeView, "rule" | "ruleLabel" | "earnedAt" | "progress"> {
  const { rule } = badge;
  switch (rule.kind) {
    case "firstCompletion": {
      const completions = stepCompletions(roadmap.phases.flatMap(phase => phase.steps), completedMap);
      return {
        rule: { ...rule },
        ruleLabel: "Unlocks when you complete your first Step.",
        earnedAt: boundaryDate(completions, "min")?.toISOString() ?? null,
        progress: null,
      };
    }
    case "phaseComplete": {
      const { phaseId } = rule;
      const phaseIndex = roadmap.phases.findIndex(phase => phase.id === phaseId);
      if (phaseIndex === -1) {
        throw new Error(`Unknown Phase id "${phaseId}" in Badge "${badge.id}"`);
      }
      const phase = roadmap.phases[phaseIndex];
      const completions = stepCompletions(phase.steps, completedMap);
      const done = completions.length;
      const total = phase.steps.length;
      const earnedAt = done === total ? boundaryDate(completions, "max") : null;
      return {
        rule: { ...rule },
        ruleLabel: `Unlocks when you complete all ${total} Steps in phase ${phaseIndex + 1}.`,
        earnedAt: earnedAt?.toISOString() ?? null,
        progress: { done, total },
      };
    }
    case "stepComplete": {
      const { stepId } = rule;
      const found = findStep(roadmap, stepId);
      if (!found) {
        throw new Error(`Unknown Step id "${stepId}" in Badge "${badge.id}"`);
      }
      return {
        rule: { ...rule },
        ruleLabel: `Unlocks when you complete “${found.title}”, phase ${found.phaseNumber}.`,
        earnedAt: completedMap.get(stepId)?.completedAt.toISOString() ?? null,
        progress: null,
      };
    }
  }
}

export function deriveBadges(
  roadmap: Roadmap,
  completedMap: ReadonlyMap<StepId, Completion>,
): BadgeView[] {
  return roadmap.badges.map(badge => ({
    id: badge.id,
    name: badge.name,
    description: badge.description,
    glyph: badge.glyph,
    ...resolveBadgeDetails(badge, roadmap, completedMap),
  }));
}
