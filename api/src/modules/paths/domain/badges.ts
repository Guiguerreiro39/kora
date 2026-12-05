import type { BadgeView, CompletionRecord, PathRecord, StepRecord } from "./types";

function collectCompletions(
  steps: readonly StepRecord[],
  completedMap: ReadonlyMap<string, CompletionRecord>,
): CompletionRecord[] {
  const found: CompletionRecord[] = [];
  for (const step of steps) {
    const entry = completedMap.get(step.id);
    if (entry) {
      found.push(entry);
    }
  }
  return found;
}

function boundaryDate(completions: readonly CompletionRecord[], pick: "min" | "max"): Date | null {
  if (completions.length === 0) {
    return null;
  }
  const times = completions.map(entry => entry.completedAt.getTime());
  return new Date(pick === "min" ? Math.min(...times) : Math.max(...times));
}

function stepCountPhrase(count: number): string {
  return `${count} ${count === 1 ? "Step" : "Steps"}`;
}

export function derivePathBadges(
  path: PathRecord,
  completedMap: ReadonlyMap<string, CompletionRecord>,
): BadgeView[] {
  const allSteps = path.chapters.flatMap(chapter => chapter.steps);
  const allCompletions = collectCompletions(allSteps, completedMap);
  const totalSteps = allSteps.length;
  const totalDone = allCompletions.length;

  const badges: BadgeView[] = [
    {
      id: "first-step",
      name: "First Step",
      description: "Complete your first Step in this Path.",
      glyph: "flag",
      rule: { kind: "firstCompletion" },
      ruleLabel: "Unlocks when you complete your first Step.",
      earnedAt: boundaryDate(allCompletions, "min")?.toISOString() ?? null,
      progress: null,
    },
  ];

  for (const [index, chapter] of path.chapters.entries()) {
    const chapterNumber = index + 1;
    const chapterCompletions = collectCompletions(chapter.steps, completedMap);
    const done = chapterCompletions.length;
    const total = chapter.steps.length;
    const earnedAt = total > 0 && done === total
      ? boundaryDate(chapterCompletions, "max")
      : null;

    badges.push({
      id: `chapter-${chapter.id}`,
      name: chapter.title,
      description: `Complete all ${stepCountPhrase(total)} in Chapter ${chapterNumber}.`,
      glyph: "numeral",
      rule: { kind: "chapterComplete", chapterId: chapter.id },
      ruleLabel: `Unlocks when you complete all ${stepCountPhrase(total)} in Chapter ${chapterNumber}.`,
      earnedAt: earnedAt?.toISOString() ?? null,
      progress: { done, total },
    });
  }

  const pathEarnedAt = totalSteps > 0 && totalDone === totalSteps
    ? boundaryDate(allCompletions, "max")
    : null;

  badges.push({
    id: "path-complete",
    name: "Path Complete",
    description: `Complete all ${stepCountPhrase(totalSteps)} in this Path.`,
    glyph: "award",
    rule: { kind: "pathComplete" },
    ruleLabel: "Unlocks when you complete every Step in this Path.",
    earnedAt: pathEarnedAt?.toISOString() ?? null,
    progress: { done: totalDone, total: totalSteps },
  });

  return badges;
}
