import type {
  BadgeView,
  ChapterView,
  CompletionRecord,
  CurrentStep,
  LearnerTotals,
  PathListView,
  PathMetadataView,
  PathProgressView,
  PathRecord,
  PathStatus,
  PathSummaryView,
  StepDetailView,
  StepLockState,
  StepNavigationLink,
  StepView,
  StreakView,
} from "./types";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { derivePathBadges } from "./badges";
import { deriveStreak } from "./streak";

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname;
  }
  catch {
    return url;
  }
}

function toPathMetadata(path: PathRecord): PathMetadataView {
  return {
    id: path.id,
    intakeId: path.intakeId ?? null,
    title: path.title,
    description: path.description,
    status: path.status,
    createdAt: path.createdAt.toISOString(),
    updatedAt: path.updatedAt.toISOString(),
  };
}

function buildCompletionMap(completions: readonly CompletionRecord[]): Map<string, CompletionRecord> {
  const map = new Map<string, CompletionRecord>();
  for (const entry of completions) {
    map.set(entry.stepId, entry);
  }
  return map;
}

export function deriveLearnerTotals(
  allPaths: readonly PathRecord[],
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
): { totals: LearnerTotals; globalCompletedAts: Date[] } {
  let xp = 0;
  let activePathCount = 0;
  let archivedPathCount = 0;
  const globalCompletedAts: Date[] = [];

  for (const path of allPaths) {
    if (path.status === "active") {
      activePathCount += 1;
    }
    else {
      archivedPathCount += 1;
    }

    for (const chapter of path.chapters) {
      for (const step of chapter.steps) {
        const entry = completionByStepId.get(step.id);
        if (entry) {
          xp += step.xp;
          globalCompletedAts.push(entry.completedAt);
        }
      }
    }
  }

  return {
    totals: {
      xp,
      activePathCount,
      archivedPathCount,
    },
    globalCompletedAts,
  };
}

function derivePathSummary(
  path: PathRecord,
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
): PathSummaryView {
  let xp = 0;
  let xpTotal = 0;
  let done = 0;
  let total = 0;
  let currentStepTitle: string | null = null;

  for (const chapter of path.chapters) {
    for (const step of chapter.steps) {
      total += 1;
      xpTotal += step.xp;
      const entry = completionByStepId.get(step.id);
      if (entry) {
        done += 1;
        xp += step.xp;
      }
      else if (currentStepTitle === null) {
        currentStepTitle = step.title;
      }
    }
  }

  return {
    ...toPathMetadata(path),
    done,
    total,
    xp,
    xpTotal,
    chapterCount: path.chapters.length,
    currentStepTitle,
  };
}

export function derivePathList(
  allPaths: readonly PathRecord[],
  allCompletions: readonly CompletionRecord[],
  now: Date,
  timeZone: string = DEFAULT_TIME_ZONE,
  statusFilter: PathStatus | "all" = "active",
): PathListView {
  const completionByStepId = buildCompletionMap(allCompletions);
  const { totals, globalCompletedAts } = deriveLearnerTotals(allPaths, completionByStepId);
  const filteredPaths = statusFilter === "all"
    ? allPaths
    : allPaths.filter(path => path.status === statusFilter);

  return {
    paths: filteredPaths.map(path => derivePathSummary(path, completionByStepId)),
    totals,
    streak: deriveStreak(globalCompletedAts, now, timeZone),
  };
}

function deriveChaptersAndCurrent(
  targetPath: PathRecord,
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
): {
  chapters: ChapterView[];
  current: CurrentStep | null;
  pathXp: number;
  pathXpTotal: number;
  pathDone: number;
  pathTotal: number;
} {
  let current: CurrentStep | null = null;
  let pathXp = 0;
  let pathXpTotal = 0;
  let pathDone = 0;
  let pathTotal = 0;

  const chapters: ChapterView[] = [];

  for (const [chapterIndex, chapter] of targetPath.chapters.entries()) {
    let chapterXpTotal = 0;
    let chapterDone = 0;
    const steps: StepView[] = [];

    for (const [stepIndex, step] of chapter.steps.entries()) {
      chapterXpTotal += step.xp;

      const entry = completionByStepId.get(step.id);
      let lockState: StepLockState;
      if (entry) {
        chapterDone += 1;
        pathXp += step.xp;
        lockState = "unlocked";
      }
      else if (current === null) {
        current = { chapterId: chapter.id, stepId: step.id };
        lockState = "unlocked";
      }
      else {
        lockState = "locked";
      }

      steps.push({
        id: step.id,
        number: stepIndex + 1,
        orderIndex: step.orderIndex,
        title: step.title,
        studyBriefMarkdown: step.studyBriefMarkdown,
        xp: step.xp,
        completionMode: step.completionMode,
        lockState,
        resources: step.resources.map(resource => ({
          id: resource.id,
          orderIndex: resource.orderIndex,
          title: resource.title,
          url: resource.url,
          kind: resource.kind,
          domain: extractDomain(resource.url),
          ogImageUrl: resource.ogImageUrl ?? null,
        })),
        completedAt: entry ? entry.completedAt.toISOString() : null,
        completionMethod: entry ? entry.method : null,
      });
    }

    pathXpTotal += chapterXpTotal;
    pathDone += chapterDone;
    pathTotal += chapter.steps.length;

    chapters.push({
      id: chapter.id,
      number: chapterIndex + 1,
      orderIndex: chapter.orderIndex,
      title: chapter.title,
      description: chapter.description,
      xpTotal: chapterXpTotal,
      done: chapterDone,
      total: chapter.steps.length,
      isCurrent: current !== null && current.chapterId === chapter.id,
      summaryGeneratedAt: chapter.summaryGeneratedAt ? chapter.summaryGeneratedAt.toISOString() : null,
      steps,
    });
  }

  return {
    chapters,
    current,
    pathXp,
    pathXpTotal,
    pathDone,
    pathTotal,
  };
}

export function derivePathProgress(
  targetPath: PathRecord,
  allPaths: readonly PathRecord[],
  allCompletions: readonly CompletionRecord[],
  now: Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): PathProgressView {
  const completionByStepId = buildCompletionMap(allCompletions);
  const { totals: learnerTotals, globalCompletedAts } = deriveLearnerTotals(allPaths, completionByStepId);
  const {
    chapters,
    current,
    pathXp,
    pathXpTotal,
    pathDone,
    pathTotal,
  } = deriveChaptersAndCurrent(targetPath, completionByStepId);

  return {
    path: toPathMetadata(targetPath),
    chapters,
    totals: {
      xp: pathXp,
      xpTotal: pathXpTotal,
      done: pathDone,
      total: pathTotal,
    },
    learnerTotals,
    current,
    streak: deriveStreak(globalCompletedAts, now, timeZone),
    badges: derivePathBadges(targetPath, completionByStepId),
  };
}

export function deriveStepDetail(
  targetPath: PathRecord,
  stepId: string,
  allCompletions: readonly CompletionRecord[],
): StepDetailView | null {
  const completionByStepId = buildCompletionMap(allCompletions);
  const { chapters } = deriveChaptersAndCurrent(targetPath, completionByStepId);

  const flat: Array<{ chapter: ChapterView; step: StepView }> = [];
  for (const chapter of chapters) {
    for (const step of chapter.steps) {
      flat.push({ chapter, step });
    }
  }

  const index = flat.findIndex(item => item.step.id === stepId);
  if (index < 0) {
    return null;
  }

  const entry = flat[index];
  const toNavLink = (item: { chapter: ChapterView; step: StepView } | undefined): StepNavigationLink | null => {
    if (!item) {
      return null;
    }
    return {
      id: item.step.id,
      number: item.step.number,
      chapterNumber: item.chapter.number,
      title: item.step.title,
    };
  };

  const rawStep = targetPath.chapters
    .flatMap(chapter => chapter.steps)
    .find(step => step.id === stepId);

  return {
    path: toPathMetadata(targetPath),
    chapter: {
      id: entry.chapter.id,
      number: entry.chapter.number,
      totalChapters: chapters.length,
      title: entry.chapter.title,
      description: entry.chapter.description,
      done: entry.chapter.done,
      total: entry.chapter.total,
    },
    step: entry.step,
    studyGuideMarkdown: rawStep?.studyGuideMarkdown ?? null,
    studyGuideGeneratedAt: rawStep?.studyGuideGeneratedAt ? rawStep.studyGuideGeneratedAt.toISOString() : null,
    previousStep: toNavLink(flat[index - 1]),
    nextStep: toNavLink(flat[index + 1]),
  };
}

export interface ProgressDelta {
  xpDelta: number;
  newlyEarnedBadgeIds: string[];
  streakChanged: boolean;
}

function hasStreakChanged(before: StreakView, after: StreakView): boolean {
  return after.current !== before.current || after.thisWeekCounted !== before.thisWeekCounted;
}

function findNewlyEarnedBadgeIds(before: readonly BadgeView[], after: readonly BadgeView[]): string[] {
  const earnedBefore = new Set(
    before.filter(badge => badge.earnedAt !== null).map(badge => badge.id),
  );
  return after
    .filter(badge => badge.earnedAt !== null && !earnedBefore.has(badge.id))
    .map(badge => badge.id);
}

export function deriveProgressDelta(
  before: PathProgressView,
  after: PathProgressView,
): ProgressDelta {
  return {
    xpDelta: after.totals.xp - before.totals.xp,
    newlyEarnedBadgeIds: findNewlyEarnedBadgeIds(before.badges, after.badges),
    streakChanged: hasStreakChanged(before.streak, after.streak),
  };
}
