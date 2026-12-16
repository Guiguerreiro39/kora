import type {
  BadgeView,
  ChapterLockState,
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
  StepChapterTransition,
  StepDetailView,
  StepLockState,
  StepNavigationLink,
  StepView,
  StreakView,
} from "./types";
import { computeChapterDepths } from "@/core/path-graph";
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

export function toPathMetadata(path: PathRecord): PathMetadataView {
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

export function buildCompletionMap(completions: readonly CompletionRecord[]): Map<string, CompletionRecord> {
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

export function deriveChaptersAndFrontiers(
  targetPath: PathRecord,
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
): {
  chapters: ChapterView[];
  current: CurrentStep | null;
  activeFrontiers: CurrentStep[];
  completedChapterIds: Set<string>;
  pathXp: number;
  pathXpTotal: number;
  pathDone: number;
  pathTotal: number;
} {
  const depths = targetPath.chapters.length > 0
    ? computeChapterDepths(targetPath.chapters)
    : new Map<string, number>();

  const chapterStats = new Map<string, {
    done: number;
    total: number;
    xpTotal: number;
    completed: boolean;
    maxCompletedAtMs: number | null;
  }>();
  const completedChapterIds = new Set<string>();

  let pathXp = 0;
  let pathXpTotal = 0;
  let pathDone = 0;
  let pathTotal = 0;

  for (const chapter of targetPath.chapters) {
    let chapterDone = 0;
    let chapterXpTotal = 0;
    let maxCompletedAtMs: number | null = null;

    for (const step of chapter.steps) {
      chapterXpTotal += step.xp;
      const entry = completionByStepId.get(step.id);
      if (entry) {
        chapterDone += 1;
        pathXp += step.xp;
        const ts = entry.completedAt.getTime();
        if (maxCompletedAtMs === null || ts > maxCompletedAtMs) {
          maxCompletedAtMs = ts;
        }
      }
    }

    pathXpTotal += chapterXpTotal;
    pathDone += chapterDone;
    pathTotal += chapter.steps.length;

    const completed = chapter.steps.length > 0
      ? chapterDone === chapter.steps.length
      : true;
    if (completed) {
      completedChapterIds.add(chapter.id);
    }

    chapterStats.set(chapter.id, {
      done: chapterDone,
      total: chapter.steps.length,
      xpTotal: chapterXpTotal,
      completed,
      maxCompletedAtMs,
    });
  }

  interface FrontierCandidate {
    chapterId: string;
    stepId: string;
    inChapterMaxCompletedAtMs: number | null;
    prereqMaxCompletedAtMs: number | null;
    depth: number;
    orderIndex: number;
  }

  const frontierCandidates: FrontierCandidate[] = [];
  const draftChapters: Array<Omit<ChapterView, "isCurrent">> = [];

  for (const [chapterIndex, chapter] of targetPath.chapters.entries()) {
    const stats = chapterStats.get(chapter.id)!;
    const chapterLockState: ChapterLockState = chapter.prerequisiteChapterIds.every(
      prereqId => completedChapterIds.has(prereqId),
    )
      ? "unlocked"
      : "locked";

    let firstIncompleteStepId: string | null = null;
    const steps: StepView[] = [];

    for (const [stepIndex, step] of chapter.steps.entries()) {
      const entry = completionByStepId.get(step.id);
      let lockState: StepLockState;

      if (entry) {
        // Completed Steps stay unlocked/readable even if an upstream Chapter was unticked.
        lockState = "unlocked";
      }
      else if (chapterLockState === "unlocked" && firstIncompleteStepId === null) {
        firstIncompleteStepId = step.id;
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

    if (chapterLockState === "unlocked" && firstIncompleteStepId !== null) {
      let prereqMaxCompletedAtMs: number | null = null;
      for (const prereqId of chapter.prerequisiteChapterIds) {
        const prereqStats = chapterStats.get(prereqId);
        if (prereqStats?.maxCompletedAtMs !== null && prereqStats?.maxCompletedAtMs !== undefined) {
          if (prereqMaxCompletedAtMs === null || prereqStats.maxCompletedAtMs > prereqMaxCompletedAtMs) {
            prereqMaxCompletedAtMs = prereqStats.maxCompletedAtMs;
          }
        }
      }

      frontierCandidates.push({
        chapterId: chapter.id,
        stepId: firstIncompleteStepId,
        inChapterMaxCompletedAtMs: stats.maxCompletedAtMs,
        prereqMaxCompletedAtMs,
        depth: depths.get(chapter.id) ?? 0,
        orderIndex: chapter.orderIndex,
      });
    }

    draftChapters.push({
      id: chapter.id,
      number: chapterIndex + 1,
      orderIndex: chapter.orderIndex,
      title: chapter.title,
      description: chapter.description,
      xpTotal: stats.xpTotal,
      done: stats.done,
      total: stats.total,
      lockState: chapterLockState,
      prerequisiteChapterIds: [...chapter.prerequisiteChapterIds],
      summaryGeneratedAt: chapter.summaryGeneratedAt ? chapter.summaryGeneratedAt.toISOString() : null,
      steps,
    });
  }

  frontierCandidates.sort((a, b) => {
    if (a.inChapterMaxCompletedAtMs !== b.inChapterMaxCompletedAtMs) {
      if (a.inChapterMaxCompletedAtMs !== null && b.inChapterMaxCompletedAtMs !== null) {
        return b.inChapterMaxCompletedAtMs - a.inChapterMaxCompletedAtMs;
      }
      return a.inChapterMaxCompletedAtMs !== null ? -1 : 1;
    }

    if (a.prereqMaxCompletedAtMs !== b.prereqMaxCompletedAtMs) {
      if (a.prereqMaxCompletedAtMs !== null && b.prereqMaxCompletedAtMs !== null) {
        return b.prereqMaxCompletedAtMs - a.prereqMaxCompletedAtMs;
      }
      return a.prereqMaxCompletedAtMs !== null ? -1 : 1;
    }

    if (a.depth !== b.depth) {
      return a.depth - b.depth;
    }
    if (a.orderIndex !== b.orderIndex) {
      return a.orderIndex - b.orderIndex;
    }
    return a.chapterId.localeCompare(b.chapterId);
  });

  const activeFrontiers: CurrentStep[] = frontierCandidates.map(item => ({
    chapterId: item.chapterId,
    stepId: item.stepId,
  }));
  const current = activeFrontiers[0] ?? null;

  const chapters: ChapterView[] = draftChapters.map(chapter => ({
    ...chapter,
    isCurrent: current !== null && chapter.id === current.chapterId,
  }));

  return {
    chapters,
    current,
    activeFrontiers,
    completedChapterIds,
    pathXp,
    pathXpTotal,
    pathDone,
    pathTotal,
  };
}

function derivePathSummary(
  path: PathRecord,
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
): PathSummaryView {
  const {
    chapters,
    current,
    activeFrontiers,
    pathXp,
    pathXpTotal,
    pathDone,
    pathTotal,
  } = deriveChaptersAndFrontiers(path, completionByStepId);

  let currentStepTitle: string | null = null;
  if (current) {
    const currentChapter = chapters.find(chapter => chapter.id === current.chapterId);
    const currentStep = currentChapter?.steps.find(step => step.id === current.stepId);
    currentStepTitle = currentStep?.title ?? null;
  }

  return {
    ...toPathMetadata(path),
    done: pathDone,
    total: pathTotal,
    xp: pathXp,
    xpTotal: pathXpTotal,
    chapterCount: chapters.length,
    currentStepTitle,
    openBranchCount: activeFrontiers.length,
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
    activeFrontiers,
    pathXp,
    pathXpTotal,
    pathDone,
    pathTotal,
  } = deriveChaptersAndFrontiers(targetPath, completionByStepId);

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
    activeFrontiers,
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
  const {
    chapters,
    activeFrontiers,
    completedChapterIds,
    pathDone,
    pathTotal,
  } = deriveChaptersAndFrontiers(targetPath, completionByStepId);

  const chapterViewById = new Map(chapters.map(chapter => [chapter.id, chapter]));
  const dependentsById = new Map<string, ChapterView[]>();
  for (const chapter of chapters) {
    dependentsById.set(chapter.id, []);
  }
  for (const chapter of chapters) {
    for (const prereqId of chapter.prerequisiteChapterIds) {
      dependentsById.get(prereqId)?.push(chapter);
    }
  }

  let matchedChapter: ChapterView | null = null;
  let matchedStep: StepView | null = null;
  let matchedStepIndex = -1;

  for (const chapter of chapters) {
    const idx = chapter.steps.findIndex(step => step.id === stepId);
    if (idx >= 0) {
      matchedChapter = chapter;
      matchedStep = chapter.steps[idx]!;
      matchedStepIndex = idx;
      break;
    }
  }

  if (!matchedChapter || !matchedStep) {
    return null;
  }

  const toNavLink = (chapter: ChapterView, step: StepView): StepNavigationLink => ({
    id: step.id,
    number: step.number,
    chapterId: chapter.id,
    chapterNumber: chapter.number,
    chapterTitle: chapter.title,
    title: step.title,
  });

  let previousStep: StepNavigationLink | null = null;
  if (matchedStepIndex > 0) {
    previousStep = toNavLink(matchedChapter, matchedChapter.steps[matchedStepIndex - 1]!);
  }
  else if (matchedChapter.prerequisiteChapterIds.length === 1) {
    const solePrereq = chapterViewById.get(matchedChapter.prerequisiteChapterIds[0]!);
    if (solePrereq && solePrereq.steps.length > 0) {
      previousStep = toNavLink(solePrereq, solePrereq.steps[solePrereq.steps.length - 1]!);
    }
  }

  const isLastStepInChapter = matchedStepIndex === matchedChapter.steps.length - 1;
  const dependents = dependentsById.get(matchedChapter.id) ?? [];
  const otherPrereqsComplete = (candidate: ChapterView, excludedPrereqId: string): boolean =>
    candidate.prerequisiteChapterIds.every(
      prereqId => prereqId === excludedPrereqId || completedChapterIds.has(prereqId),
    );

  let nextStep: StepNavigationLink | null = null;
  if (!isLastStepInChapter) {
    nextStep = toNavLink(matchedChapter, matchedChapter.steps[matchedStepIndex + 1]!);
  }
  else if (dependents.length === 1) {
    const soleDependent = dependents[0]!;
    if (otherPrereqsComplete(soleDependent, matchedChapter.id) && soleDependent.steps.length > 0) {
      nextStep = toNavLink(soleDependent, soleDependent.steps[0]!);
    }
  }

  let chapterTransition: StepChapterTransition | null = null;
  if (isLastStepInChapter && nextStep === null) {
    const collectMissingPrereqs = (deps: readonly ChapterView[]) => {
      const seen = new Set<string>();
      const missing: ChapterView[] = [];
      for (const dep of deps) {
        for (const prereqId of dep.prerequisiteChapterIds) {
          if (prereqId === matchedChapter.id || completedChapterIds.has(prereqId) || seen.has(prereqId)) {
            continue;
          }
          seen.add(prereqId);
          const prereqChapter = chapterViewById.get(prereqId);
          if (prereqChapter) {
            missing.push(prereqChapter);
          }
        }
      }
      missing.sort((a, b) => a.number - b.number);
      return missing.map(c => ({ id: c.id, title: c.title }));
    };

    if (dependents.length >= 2) {
      const readyDependents = dependents.filter(dep => otherPrereqsComplete(dep, matchedChapter.id));
      if (readyDependents.length > 0) {
        chapterTransition = {
          kind: "fork",
          chapters: readyDependents.map(dep => ({ id: dep.id, title: dep.title })),
        };
      }
      else {
        chapterTransition = {
          kind: "waiting_on_prerequisites",
          chapters: collectMissingPrereqs(dependents),
          targetChapters: dependents.map(dep => ({ id: dep.id, title: dep.title })),
        };
      }
    }
    else if (dependents.length === 1) {
      const soleDependent = dependents[0]!;
      chapterTransition = {
        kind: "waiting_on_prerequisites",
        chapters: collectMissingPrereqs([soleDependent]),
        targetChapters: [{ id: soleDependent.id, title: soleDependent.title }],
      };
    }
    else {
      const otherOpenFrontiers = activeFrontiers
        .filter(frontier => frontier.chapterId !== matchedChapter.id)
        .map(frontier => chapterViewById.get(frontier.chapterId))
        .filter((chapter): chapter is ChapterView => chapter !== undefined);

      if (otherOpenFrontiers.length > 0) {
        chapterTransition = {
          kind: "other_branches_open",
          chapters: otherOpenFrontiers.map(c => ({ id: c.id, title: c.title })),
        };
      }
      else {
        const otherIncomplete = chapters.filter(
          chapter => chapter.id !== matchedChapter.id && chapter.done < chapter.total,
        );
        if (pathDone < pathTotal && otherIncomplete.length > 0) {
          chapterTransition = {
            kind: "other_branches_open",
            chapters: otherIncomplete.map(c => ({ id: c.id, title: c.title })),
          };
        }
        else {
          chapterTransition = {
            kind: "path_complete",
            chapters: [],
          };
        }
      }
    }
  }

  const rawStep = targetPath.chapters
    .flatMap(chapter => chapter.steps)
    .find(step => step.id === stepId);

  return {
    path: toPathMetadata(targetPath),
    chapter: {
      id: matchedChapter.id,
      number: matchedChapter.number,
      totalChapters: chapters.length,
      title: matchedChapter.title,
      description: matchedChapter.description,
      done: matchedChapter.done,
      total: matchedChapter.total,
      lockState: matchedChapter.lockState,
      prerequisiteChapterIds: matchedChapter.prerequisiteChapterIds,
      prerequisites: matchedChapter.prerequisiteChapterIds
        .map(prereqId => chapterViewById.get(prereqId))
        .filter((prereq): prereq is ChapterView => prereq !== undefined)
        .map(prereq => ({
          id: prereq.id,
          title: prereq.title,
          completed: completedChapterIds.has(prereq.id),
        })),
    },
    step: matchedStep,
    studyGuideMarkdown: rawStep?.studyGuideMarkdown ?? null,
    studyGuideGeneratedAt: rawStep?.studyGuideGeneratedAt ? rawStep.studyGuideGeneratedAt.toISOString() : null,
    previousStep,
    nextStep,
    chapterTransition,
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
