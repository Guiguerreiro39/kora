import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import type { CompletionMethod } from "@/shared/api/generated/models/completionMethod";
import type { CurrentStep } from "@/shared/api/generated/models/currentStep";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { StepLockState } from "@/shared/api/generated/models/stepLockState";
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

function untickStreak(streak: StreakView, chapters: ChapterView[], timeZone: string): StreakView {
  if (!streak.thisWeekCounted || streak.weeks.length === 0) {
    return streak;
  }

  const lastIndex = streak.weeks.length - 1;
  const thisWeek = streak.weeks[lastIndex];
  if (!thisWeek) {
    return streak;
  }

  const hasRemainingInThisWeek = chapters.some((chapter) =>
    chapter.steps.some(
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

function findStep(chapters: ChapterView[], stepId: string): StepView | undefined {
  for (const chapter of chapters) {
    const step = chapter.steps.find((entry) => entry.id === stepId);
    if (step) {
      return step;
    }
  }
  return undefined;
}

function recomputeLockAndCurrent(chapters: ChapterView[]): {
  chapters: ChapterView[];
  current: CurrentStep | null;
} {
  let current: CurrentStep | null = null;
  const updated = chapters.map((chapter) => {
    const steps = chapter.steps.map((step) => {
      let lockState: StepLockState;
      if (step.completedAt !== null) {
        lockState = "unlocked";
      } else if (current === null) {
        current = { chapterId: chapter.id, stepId: step.id };
        lockState = "unlocked";
      } else {
        lockState = "locked";
      }
      return { ...step, lockState };
    });
    return { ...chapter, steps };
  });

  return {
    current,
    chapters: updated.map((chapter) => ({
      ...chapter,
      isCurrent: current !== null && chapter.id === current.chapterId,
    })),
  };
}

function updateStepCompletion(
  view: PathProgressView,
  stepId: string,
  completedAt: string | null,
  timeZone: string,
  override = false,
): PathProgressView {
  const target = findStep(view.chapters, stepId);
  if (!target) {
    return view;
  }

  const isTick = completedAt !== null;
  if (isTick ? target.completedAt !== null : target.completedAt === null) {
    return view;
  }
  if (isTick && target.lockState === "locked") {
    return view;
  }
  if (isTick && target.completionMode === "quiz" && !override) {
    return view;
  }
  if (!isTick && target.completionMethod === "quiz") {
    return view;
  }

  const nextMethod: CompletionMethod | null = isTick
    ? target.completionMode === "quiz"
      ? "override"
      : "manual"
    : null;

  const chaptersWithStep = view.chapters.map((chapter) => {
    const steps = chapter.steps.map((step) => {
      if (step.id !== stepId) {
        return step;
      }
      return {
        ...step,
        completedAt,
        completionMethod: nextMethod,
      };
    });
    const done = steps.filter((step) => step.completedAt !== null).length;
    return { ...chapter, steps, done };
  });

  const { chapters, current } = recomputeLockAndCurrent(chaptersWithStep);

  const done = chapters.reduce((sum, chapter) => sum + chapter.done, 0);
  const delta = isTick ? target.xp : -target.xp;
  const xp = view.totals.xp + delta;
  const learnerXp = Math.max(0, view.learnerTotals.xp + delta);
  const streak = isTick ? tickStreak(view.streak) : untickStreak(view.streak, chapters, timeZone);

  return {
    ...view,
    chapters,
    current,
    totals: {
      ...view.totals,
      done,
      xp,
    },
    learnerTotals: {
      ...view.learnerTotals,
      xp: learnerXp,
    },
    streak,
  };
}

export function applyTick(
  view: PathProgressView,
  stepId: string,
  at: string,
  timeZone: string = DEFAULT_TIME_ZONE,
  override = false,
): PathProgressView {
  return updateStepCompletion(view, stepId, at, timeZone, override);
}

export function applyUntick(
  view: PathProgressView,
  stepId: string,
  timeZone: string = DEFAULT_TIME_ZONE,
): PathProgressView {
  return updateStepCompletion(view, stepId, null, timeZone);
}
