import type { StreakView, StreakWeek } from "./types";
import { addWeeks, lisbonWeekStart, weekClosesAt } from "./week";

const STREAK_WINDOW_WEEKS = 12;

export function deriveStreak(completedAts: readonly Date[], now: Date): StreakView {
  const thisWeek = lisbonWeekStart(now);
  const counted = new Set<string>();
  for (const completedAt of completedAts) {
    const weekStart = lisbonWeekStart(completedAt);
    if (weekStart <= thisWeek) {
      counted.add(weekStart);
    }
  }

  const thisWeekCounted = counted.has(thisWeek);

  let current = 0;
  let cursor = thisWeekCounted ? thisWeek : addWeeks(thisWeek, -1);
  while (counted.has(cursor)) {
    current += 1;
    cursor = addWeeks(cursor, -1);
  }

  const sortedWeeks = [...counted].sort();
  let longest = 0;
  let run = 0;
  let previousWeek: string | null = null;
  for (const weekStart of sortedWeeks) {
    run = previousWeek !== null && addWeeks(previousWeek, 1) === weekStart ? run + 1 : 1;
    longest = Math.max(longest, run);
    previousWeek = weekStart;
  }

  const weeks: StreakWeek[] = Array.from({ length: STREAK_WINDOW_WEEKS }, (_, index) => {
    const weekStart = addWeeks(thisWeek, index - (STREAK_WINDOW_WEEKS - 1));
    return {
      weekStart,
      counted: counted.has(weekStart),
    };
  });

  return {
    current,
    longest,
    thisWeekCounted,
    weekClosesAt: weekClosesAt(thisWeek),
    weeks,
  };
}
