import type {
  BadgeView,
  ChapterRecord,
  ChapterView,
  CompletionRecord,
  CurrentStep,
  HomeClosestBadgeView,
  HomeContinueStudyingView,
  HomeFailedQuizAttentionItem,
  HomePathSummaryView,
  HomePendingChapterSummaryAttentionItem,
  HomeRecentActivityItem,
  HomeView,
  LearnerActivityTimestamps,
  PathRecord,
} from "./types";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { derivePathBadges } from "./badges";
import { buildCompletionMap, deriveChaptersAndFrontiers, deriveLearnerTotals, toPathMetadata } from "./derive";
import { deriveStreak } from "./streak";
import { weekStartInTimeZone } from "./week";

const MAX_RECENT_ACTIVITY_ITEMS = 5;

const ACTIVITY_KIND_PRIORITY: Record<HomeRecentActivityItem["kind"], number> = {
  completed_step: 0,
  earned_badge: 1,
  failed_quiz: 2,
  updated_note: 3,
};

const EMPTY_ACTIVITY: LearnerActivityTimestamps = {
  noteUpdatedAtByStepId: new Map(),
  quizAttemptCreatedAtByStepId: new Map(),
  latestQuizAttemptByStepId: new Map(),
  tutorMessageCreatedAtByStepId: new Map(),
  failedQuizAttempts: [],
};

function maxDateMs(current: number | null, candidate: Date | null | undefined): number | null {
  if (!candidate) {
    return current;
  }
  const ts = candidate.getTime();
  if (current === null || ts > current) {
    return ts;
  }
  return current;
}

function computeChapterActivityMs(
  chapter: ChapterRecord,
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
  activity: LearnerActivityTimestamps,
): number | null {
  let maxMs: number | null = null;
  for (const step of chapter.steps) {
    maxMs = maxDateMs(maxMs, completionByStepId.get(step.id)?.completedAt);
    maxMs = maxDateMs(maxMs, step.studyGuideGeneratedAt);
    maxMs = maxDateMs(maxMs, activity.noteUpdatedAtByStepId.get(step.id));
    maxMs = maxDateMs(maxMs, activity.quizAttemptCreatedAtByStepId.get(step.id));
    maxMs = maxDateMs(maxMs, activity.tutorMessageCreatedAtByStepId.get(step.id));
  }
  return maxMs;
}

function computePathLastActivityMs(
  path: PathRecord,
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
  activity: LearnerActivityTimestamps,
): number {
  let maxMs = Math.max(path.createdAt.getTime(), path.updatedAt.getTime());
  for (const chapter of path.chapters) {
    maxMs = maxDateMs(maxMs, chapter.summaryGeneratedAt) ?? maxMs;
    const chapterActivity = computeChapterActivityMs(chapter, completionByStepId, activity);
    if (chapterActivity !== null && chapterActivity > maxMs) {
      maxMs = chapterActivity;
    }
  }
  return maxMs;
}

function selectPreferredFrontier(
  activeFrontiers: readonly CurrentStep[],
  rawChaptersById: ReadonlyMap<string, ChapterRecord>,
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
  activity: LearnerActivityTimestamps,
): CurrentStep | null {
  if (activeFrontiers.length === 0) {
    return null;
  }
  if (activeFrontiers.length === 1) {
    return activeFrontiers[0]!;
  }

  let bestFrontier = activeFrontiers[0]!;
  let bestActivityMs: number | null = null;

  for (const frontier of activeFrontiers) {
    const rawChapter = rawChaptersById.get(frontier.chapterId);
    const chapterActivityMs = rawChapter
      ? computeChapterActivityMs(rawChapter, completionByStepId, activity)
      : null;

    if (chapterActivityMs !== null && (bestActivityMs === null || chapterActivityMs > bestActivityMs)) {
      bestActivityMs = chapterActivityMs;
      bestFrontier = frontier;
    }
  }

  return bestFrontier;
}

interface ClosestBadgeCandidate {
  pathId: string;
  pathTitle: string;
  chapterNumber: number | null;
  badge: BadgeView;
  done: number;
  total: number;
  pathRank: number;
  badgeIndex: number;
}

function selectClosestBadge(candidates: readonly ClosestBadgeCandidate[]): HomeClosestBadgeView | null {
  if (candidates.length === 0) {
    return null;
  }

  const sorted = [...candidates].sort((a, b) => {
    // Highest done/total ratio first (exact integer cross-multiplication)
    const ratioDiff = b.done * a.total - a.done * b.total;
    if (ratioDiff !== 0) {
      return ratioDiff;
    }
    // Tie-break 1: fewest remaining Steps
    const remainingDiff = (a.total - a.done) - (b.total - b.done);
    if (remainingDiff !== 0) {
      return remainingDiff;
    }
    // Tie-break 2: Path recency (lower pathRank = more recently active)
    if (a.pathRank !== b.pathRank) {
      return a.pathRank - b.pathRank;
    }
    return a.badgeIndex - b.badgeIndex;
  });

  const winner = sorted[0]!;
  return {
    pathId: winner.pathId,
    pathTitle: winner.pathTitle,
    chapterNumber: winner.chapterNumber,
    badge: winner.badge,
  };
}

interface RecentActivityCandidate {
  occurredAtMs: number;
  tieKey: string;
  item: HomeRecentActivityItem;
}

function deriveRecentActivity(
  activeEntries: ReadonlyArray<{ path: PathRecord; badges: readonly BadgeView[] }>,
  completionByStepId: ReadonlyMap<string, CompletionRecord>,
  activity: LearnerActivityTimestamps,
): HomeRecentActivityItem[] {
  const candidates: RecentActivityCandidate[] = [];
  const activeStepMetaById = new Map<string, { pathId: string; pathTitle: string; stepTitle: string }>();

  for (const { path, badges } of activeEntries) {
    for (const chapter of path.chapters) {
      for (const step of chapter.steps) {
        activeStepMetaById.set(step.id, {
          pathId: path.id,
          pathTitle: path.title,
          stepTitle: step.title,
        });

        const completion = completionByStepId.get(step.id);
        if (completion) {
          candidates.push({
            occurredAtMs: completion.completedAt.getTime(),
            tieKey: `${path.id}:${step.id}`,
            item: {
              kind: "completed_step",
              pathId: path.id,
              pathTitle: path.title,
              stepId: step.id,
              stepTitle: step.title,
              method: completion.method,
              xp: step.xp,
              occurredAt: completion.completedAt.toISOString(),
            },
          });
        }

        const noteUpdatedAt = activity.noteUpdatedAtByStepId.get(step.id);
        if (noteUpdatedAt) {
          candidates.push({
            occurredAtMs: noteUpdatedAt.getTime(),
            tieKey: `${path.id}:${step.id}`,
            item: {
              kind: "updated_note",
              pathId: path.id,
              pathTitle: path.title,
              stepId: step.id,
              stepTitle: step.title,
              occurredAt: noteUpdatedAt.toISOString(),
            },
          });
        }
      }
    }

    for (const badge of badges) {
      if (badge.earnedAt === null) {
        continue;
      }
      const earnedAtMs = Date.parse(badge.earnedAt);
      if (Number.isNaN(earnedAtMs)) {
        continue;
      }
      candidates.push({
        occurredAtMs: earnedAtMs,
        tieKey: `${path.id}:${badge.id}`,
        item: {
          kind: "earned_badge",
          pathId: path.id,
          pathTitle: path.title,
          badgeId: badge.id,
          badgeTitle: badge.name,
          occurredAt: badge.earnedAt,
        },
      });
    }
  }

  for (const attempt of activity.failedQuizAttempts) {
    const stepMeta = activeStepMetaById.get(attempt.stepId);
    if (!stepMeta) {
      continue;
    }
    candidates.push({
      occurredAtMs: attempt.createdAt.getTime(),
      tieKey: `${stepMeta.pathId}:${attempt.stepId}:${attempt.id}`,
      item: {
        kind: "failed_quiz",
        pathId: stepMeta.pathId,
        pathTitle: stepMeta.pathTitle,
        stepId: attempt.stepId,
        stepTitle: stepMeta.stepTitle,
        scorePercent: attempt.scorePercent,
        occurredAt: attempt.createdAt.toISOString(),
      },
    });
  }

  candidates.sort((a, b) => {
    if (b.occurredAtMs !== a.occurredAtMs) {
      return b.occurredAtMs - a.occurredAtMs;
    }
    const kindDiff = ACTIVITY_KIND_PRIORITY[a.item.kind] - ACTIVITY_KIND_PRIORITY[b.item.kind];
    if (kindDiff !== 0) {
      return kindDiff;
    }
    return a.tieKey.localeCompare(b.tieKey);
  });

  return candidates.slice(0, MAX_RECENT_ACTIVITY_ITEMS).map(entry => entry.item);
}

export function deriveHomeView(
  allPaths: readonly PathRecord[],
  allCompletions: readonly CompletionRecord[],
  activity: LearnerActivityTimestamps = EMPTY_ACTIVITY,
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIME_ZONE,
): HomeView {
  const completionByStepId = buildCompletionMap(allCompletions);
  const { totals: learnerTotals, globalCompletedAts } = deriveLearnerTotals(allPaths, completionByStepId);
  const streak = deriveStreak(globalCompletedAts, now, timeZone);
  const currentWeekStart = weekStartInTimeZone(now, timeZone);

  const activePaths = allPaths.filter(path => path.status === "active");

  let activeStepsDone = 0;
  let activeStepsTotal = 0;
  let activeBadgesEarned = 0;
  let activeBadgesTotal = 0;
  let stepsCompletedThisWeek = 0;

  interface DerivedActivePath {
    path: PathRecord;
    lastActivityMs: number;
    chapters: ChapterView[];
    activeFrontiers: CurrentStep[];
    preferredFrontier: CurrentStep | null;
    summary: HomePathSummaryView;
    badges: BadgeView[];
    chapterNumberById: Map<string, number>;
  }

  const derivedActivePaths: DerivedActivePath[] = activePaths.map((path) => {
    const derived = deriveChaptersAndFrontiers(path, completionByStepId);
    const rawChaptersById = new Map(path.chapters.map(chapter => [chapter.id, chapter]));
    const preferredFrontier = selectPreferredFrontier(
      derived.activeFrontiers,
      rawChaptersById,
      completionByStepId,
      activity,
    );

    const lastActivityMs = computePathLastActivityMs(path, completionByStepId, activity);
    const badges = derivePathBadges(path, completionByStepId);

    activeStepsDone += derived.pathDone;
    activeStepsTotal += derived.pathTotal;
    activeBadgesTotal += badges.length;
    for (const badge of badges) {
      if (badge.earnedAt !== null) {
        activeBadgesEarned += 1;
      }
    }

    for (const chapter of path.chapters) {
      for (const step of chapter.steps) {
        const completion = completionByStepId.get(step.id);
        if (completion && weekStartInTimeZone(completion.completedAt, timeZone) === currentWeekStart) {
          stepsCompletedThisWeek += 1;
        }
      }
    }

    let currentStepTitle: string | null = null;
    if (preferredFrontier) {
      const targetChapter = derived.chapters.find(chapter => chapter.id === preferredFrontier.chapterId);
      const targetStep = targetChapter?.steps.find(step => step.id === preferredFrontier.stepId);
      currentStepTitle = targetStep?.title ?? null;
    }

    const summary: HomePathSummaryView = {
      ...toPathMetadata(path),
      done: derived.pathDone,
      total: derived.pathTotal,
      xp: derived.pathXp,
      xpTotal: derived.pathXpTotal,
      chapterCount: derived.chapters.length,
      currentStepTitle,
      openBranchCount: derived.activeFrontiers.length,
      lastActivityAt: new Date(lastActivityMs).toISOString(),
    };

    const chapterNumberById = new Map(derived.chapters.map(chapter => [chapter.id, chapter.number]));

    return {
      path,
      lastActivityMs,
      chapters: derived.chapters,
      activeFrontiers: derived.activeFrontiers,
      preferredFrontier,
      summary,
      badges,
      chapterNumberById,
    };
  });

  derivedActivePaths.sort((a, b) => {
    if (b.lastActivityMs !== a.lastActivityMs) {
      return b.lastActivityMs - a.lastActivityMs;
    }
    const updatedDiff = b.path.updatedAt.getTime() - a.path.updatedAt.getTime();
    if (updatedDiff !== 0) {
      return updatedDiff;
    }
    return a.path.id.localeCompare(b.path.id);
  });

  let continueStudying: HomeContinueStudyingView | null = null;
  for (const entry of derivedActivePaths) {
    if (!entry.preferredFrontier) {
      continue;
    }
    const chapter = entry.chapters.find(item => item.id === entry.preferredFrontier!.chapterId);
    const step = chapter?.steps.find(item => item.id === entry.preferredFrontier!.stepId);
    if (!chapter || !step) {
      continue;
    }
    continueStudying = {
      pathId: entry.path.id,
      pathTitle: entry.path.title,
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      chapterDone: chapter.done,
      chapterTotal: chapter.total,
      stepId: step.id,
      stepNumber: step.number,
      stepTitle: step.title,
      studyBriefMarkdown: step.studyBriefMarkdown,
      xp: step.xp,
      completionMode: step.completionMode,
      openBranchCount: entry.activeFrontiers.length,
    };
    break;
  }

  const allActivePathsComplete = derivedActivePaths.length > 0 && continueStudying === null;

  const badgeCandidates: ClosestBadgeCandidate[] = [];
  for (const [pathRank, entry] of derivedActivePaths.entries()) {
    for (const [badgeIndex, badge] of entry.badges.entries()) {
      if (badge.earnedAt !== null) {
        continue;
      }
      const done = badge.progress ? badge.progress.done : 0;
      const total = badge.progress ? badge.progress.total : 1;
      if (total <= 0) {
        continue;
      }
      const chapterNumber = badge.rule.kind === "chapterComplete"
        ? (entry.chapterNumberById.get(badge.rule.chapterId) ?? null)
        : null;

      badgeCandidates.push({
        pathId: entry.path.id,
        pathTitle: entry.path.title,
        chapterNumber,
        badge,
        done,
        total,
        pathRank,
        badgeIndex,
      });
    }
  }

  const recentActivity = deriveRecentActivity(derivedActivePaths, completionByStepId, activity);

  const failedQuizzes: HomeFailedQuizAttentionItem[] = [];
  for (const entry of derivedActivePaths) {
    for (const chapter of entry.chapters) {
      for (const step of chapter.steps) {
        if (step.lockState !== "unlocked" || step.completedAt !== null) {
          continue;
        }
        const latestAttempt = activity.latestQuizAttemptByStepId.get(step.id);
        if (!latestAttempt || latestAttempt.passed) {
          continue;
        }
        failedQuizzes.push({
          pathId: entry.path.id,
          pathTitle: entry.path.title,
          stepId: step.id,
          stepTitle: step.title,
          lastScorePercent: latestAttempt.scorePercent,
          attemptedAt: latestAttempt.createdAt.toISOString(),
        });
      }
    }
  }
  failedQuizzes.sort((a, b) => {
    const timeDiff = Date.parse(b.attemptedAt) - Date.parse(a.attemptedAt);
    if (timeDiff !== 0) {
      return timeDiff;
    }
    const pathDiff = a.pathId.localeCompare(b.pathId);
    if (pathDiff !== 0) {
      return pathDiff;
    }
    return a.stepId.localeCompare(b.stepId);
  });

  const MAX_PENDING_CHAPTER_SUMMARIES = 2;
  const pendingChapterSummaries: HomePendingChapterSummaryAttentionItem[] = [];
  for (const entry of derivedActivePaths) {
    for (const chapter of entry.chapters) {
      if (chapter.total <= 0 || chapter.done !== chapter.total || chapter.summaryGeneratedAt !== null) {
        continue;
      }
      let completedAtMs: number | null = null;
      for (const step of chapter.steps) {
        completedAtMs = maxDateMs(completedAtMs, completionByStepId.get(step.id)?.completedAt);
      }
      if (completedAtMs === null) {
        continue;
      }
      pendingChapterSummaries.push({
        pathId: entry.path.id,
        pathTitle: entry.path.title,
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        completedAt: new Date(completedAtMs).toISOString(),
      });
    }
  }
  pendingChapterSummaries.sort((a, b) => {
    const timeDiff = Date.parse(b.completedAt) - Date.parse(a.completedAt);
    if (timeDiff !== 0) {
      return timeDiff;
    }
    const pathDiff = a.pathId.localeCompare(b.pathId);
    if (pathDiff !== 0) {
      return pathDiff;
    }
    return a.chapterId.localeCompare(b.chapterId);
  });

  return {
    totals: {
      ...learnerTotals,
      activeStepsDone,
      activeStepsTotal,
      activeBadgesEarned,
      activeBadgesTotal,
      stepsCompletedThisWeek,
    },
    streak,
    paths: derivedActivePaths.map(entry => entry.summary),
    continueStudying,
    allActivePathsComplete,
    closestBadge: selectClosestBadge(badgeCandidates),
    attention: {
      failedQuizzes,
      pendingChapterSummaries: pendingChapterSummaries.slice(0, MAX_PENDING_CHAPTER_SUMMARIES),
    },
    recentActivity,
  };
}
