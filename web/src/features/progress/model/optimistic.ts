import type { CurrentStep } from "@/shared/api/generated/models/currentStep";
import type { PhaseView } from "@/shared/api/generated/models/phaseView";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import type { StepView } from "@/shared/api/generated/models/stepView";
import type { StreakView } from "@/shared/api/generated/models/streakView";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/format";

function getDateFormatter(timeZone: string): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: DEFAULT_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  }
}

function isInThisWeek(
  completedAt: string,
  weekStart: string,
  weekClosesAt: string,
  timeZone: string,
): boolean {
  const instant = Date.parse(completedAt);
  const closesAt = Date.parse(weekClosesAt);
  if (Number.isNaN(instant) || Number.isNaN(closesAt)) {
    return false;
  }
  return getDateFormatter(timeZone).format(new Date(instant)) >= weekStart && instant < closesAt;
}

function tickStreak(streak: StreakView): StreakView {
  if (streak.thisWeekCounted || streak.weeks.length === 0) {
    return streak;
  }

  const lastIndex = streak.weeks.length - 1;
  const current = streak.current + 1;
  return {
    ...streak,
    current,
    longest: Math.max(streak.longest, current),
    thisWeekCounted: true,
    weeks: streak.weeks.map((week, index) =>
      index === lastIndex ? { ...week, counted: true } : week,
    ),
  };
}

function untickStreak(streak: StreakView, phases: PhaseView[], timeZone: string): StreakView {
  if (!streak.thisWeekCounted || streak.weeks.length === 0) {
    return streak;
  }

  const lastIndex = streak.weeks.length - 1;
  const thisWeek = streak.weeks[lastIndex];
  if (!thisWeek) {
    return streak;
  }

  const hasRemainingInThisWeek = phases.some((phase) =>
    phase.steps.some(
      (step) =>
        step.completedAt !== null &&
        isInThisWeek(step.completedAt, thisWeek.weekStart, streak.weekClosesAt, timeZone),
    ),
  );
  if (hasRemainingInThisWeek) {
    return streak;
  }

  const current = Math.max(0, streak.current - 1);
  const longest =
    streak.longest === streak.current ? Math.max(0, streak.longest - 1) : streak.longest;
  return {
    ...streak,
    current,
    longest,
    thisWeekCounted: false,
    weeks: streak.weeks.map((week, index) =>
      index === lastIndex ? { ...week, counted: false } : week,
    ),
  };
}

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
  timeZone: string,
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
  const streak = isTick ? tickStreak(view.streak) : untickStreak(view.streak, phases, timeZone);

  return {
    ...view,
    phases,
    current,
    totals: {
      ...view.totals,
      done,
      xp,
    },
    streak,
  };
}

export function applyTick(
  view: ProgressView,
  stepId: string,
  at: string,
  timeZone: string = DEFAULT_TIME_ZONE,
): ProgressView {
  return updateStepCompletion(view, stepId, at, timeZone);
}

export function applyUntick(
  view: ProgressView,
  stepId: string,
  timeZone: string = DEFAULT_TIME_ZONE,
): ProgressView {
  return updateStepCompletion(view, stepId, null, timeZone);
}
