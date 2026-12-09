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

function parseCompletedAtMs(iso: string | null): number | null {
  if (!iso) {
    return null;
  }
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function compareNullableDesc(a: number | null, b: number | null): number {
  if (a !== null && b !== null) {
    return b - a;
  }
  if (a !== null) {
    return -1;
  }
  if (b !== null) {
    return 1;
  }
  return 0;
}

function computeChapterDepths(chapters: readonly ChapterView[]): Map<string, number> {
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const memo = new Map<string, number>();
  const visiting = new Set<string>();

  const depthOf = (id: string): number => {
    const cached = memo.get(id);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(id)) {
      return 0;
    }
    visiting.add(id);
    const chapter = byId.get(id);
    let maxPrereqDepth = -1;
    if (chapter) {
      for (const prereqId of chapter.prerequisiteChapterIds) {
        if (byId.has(prereqId)) {
          maxPrereqDepth = Math.max(maxPrereqDepth, depthOf(prereqId));
        }
      }
    }
    visiting.delete(id);
    const depth = maxPrereqDepth + 1;
    memo.set(id, depth);
    return depth;
  };

  for (const chapter of chapters) {
    depthOf(chapter.id);
  }
  return memo;
}

function recomputeLockAndCurrent(chapters: ChapterView[]): {
  chapters: ChapterView[];
  current: CurrentStep | null;
  activeFrontiers: CurrentStep[];
} {
  const orderedChapters = [...chapters].sort((a, b) => a.orderIndex - b.orderIndex);
  const completedByChapterId = new Map<string, boolean>();
  const maxCompletedAtByChapterId = new Map<string, number | null>();

  for (const chapter of orderedChapters) {
    let allDone = chapter.steps.length > 0;
    let maxMs: number | null = null;
    for (const step of chapter.steps) {
      if (step.completedAt === null) {
        allDone = false;
      } else {
        const ms = parseCompletedAtMs(step.completedAt);
        if (ms !== null && (maxMs === null || ms > maxMs)) {
          maxMs = ms;
        }
      }
    }
    completedByChapterId.set(chapter.id, allDone);
    maxCompletedAtByChapterId.set(chapter.id, maxMs);
  }

  const depthByChapterId = computeChapterDepths(orderedChapters);
  const derivedByChapterId = new Map<string, { lockState: StepLockState; steps: StepView[] }>();

  interface FrontierCandidate {
    frontier: CurrentStep;
    inChapterMaxCompletedAtMs: number | null;
    prereqMaxCompletedAtMs: number | null;
    depth: number;
    orderIndex: number;
    chapterId: string;
  }

  const frontierCandidates: FrontierCandidate[] = [];

  for (const chapter of orderedChapters) {
    const allPrereqsSatisfied = chapter.prerequisiteChapterIds.every(
      (prereqId) => completedByChapterId.get(prereqId) ?? true,
    );
    const chapterLockState: StepLockState = allPrereqsSatisfied ? "unlocked" : "locked";
    const sortedSteps = [...chapter.steps].sort((a, b) => a.orderIndex - b.orderIndex);
    const firstIncompleteIndex = sortedSteps.findIndex((step) => step.completedAt === null);

    const updatedSteps: StepView[] = sortedSteps.map((step, idx) => {
      if (step.completedAt !== null) {
        return { ...step, lockState: "unlocked" };
      }
      if (chapterLockState === "locked") {
        return { ...step, lockState: "locked" };
      }
      return {
        ...step,
        lockState: idx === firstIncompleteIndex ? "unlocked" : "locked",
      };
    });

    const frontierStep =
      chapterLockState === "unlocked" && firstIncompleteIndex >= 0
        ? updatedSteps[firstIncompleteIndex]
        : undefined;

    derivedByChapterId.set(chapter.id, {
      lockState: chapterLockState,
      steps: updatedSteps,
    });

    if (frontierStep) {
      let prereqMaxMs: number | null = null;
      for (const prereqId of chapter.prerequisiteChapterIds) {
        const prereqMs = maxCompletedAtByChapterId.get(prereqId) ?? null;
        if (prereqMs !== null && (prereqMaxMs === null || prereqMs > prereqMaxMs)) {
          prereqMaxMs = prereqMs;
        }
      }
      frontierCandidates.push({
        frontier: { chapterId: chapter.id, stepId: frontierStep.id },
        inChapterMaxCompletedAtMs: maxCompletedAtByChapterId.get(chapter.id) ?? null,
        prereqMaxCompletedAtMs: prereqMaxMs,
        depth: depthByChapterId.get(chapter.id) ?? 0,
        orderIndex: chapter.orderIndex,
        chapterId: chapter.id,
      });
    }
  }

  frontierCandidates.sort((a, b) => {
    const tier1 = compareNullableDesc(a.inChapterMaxCompletedAtMs, b.inChapterMaxCompletedAtMs);
    if (tier1 !== 0) {
      return tier1;
    }
    const tier2 = compareNullableDesc(a.prereqMaxCompletedAtMs, b.prereqMaxCompletedAtMs);
    if (tier2 !== 0) {
      return tier2;
    }
    const tier3 = a.depth - b.depth;
    if (tier3 !== 0) {
      return tier3;
    }
    const tier4 = a.orderIndex - b.orderIndex;
    if (tier4 !== 0) {
      return tier4;
    }
    return a.chapterId.localeCompare(b.chapterId);
  });

  const activeFrontiers = frontierCandidates.map((candidate) => candidate.frontier);
  const current = activeFrontiers[0] ?? null;

  return {
    current,
    activeFrontiers,
    chapters: chapters.map((chapter) => {
      const derived = derivedByChapterId.get(chapter.id);
      if (!derived) {
        return chapter;
      }
      const stepById = new Map(derived.steps.map((step) => [step.id, step]));
      return {
        ...chapter,
        lockState: derived.lockState,
        isCurrent: current !== null && chapter.id === current.chapterId,
        steps: chapter.steps.map((step) => stepById.get(step.id) ?? step),
      };
    }),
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

  const { chapters, current, activeFrontiers } = recomputeLockAndCurrent(chaptersWithStep);

  const done = chapters.reduce((sum, chapter) => sum + chapter.done, 0);
  const delta = isTick ? target.xp : -target.xp;
  const xp = view.totals.xp + delta;
  const learnerXp = Math.max(0, view.learnerTotals.xp + delta);
  const streak = isTick ? tickStreak(view.streak) : untickStreak(view.streak, chapters, timeZone);

  return {
    ...view,
    chapters,
    current,
    activeFrontiers,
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
