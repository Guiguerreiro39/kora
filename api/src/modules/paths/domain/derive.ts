import type {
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
  StepView,
} from "./types";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { derivePathBadges } from "./badges";
import { deriveStreak } from "./streak";

function extractDomain(url: string): string {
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

export function derivePathProgress(
  targetPath: PathRecord,
  allPaths: readonly PathRecord[],
  allCompletions: readonly CompletionRecord[],
  now: Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): PathProgressView {
  const completionByStepId = buildCompletionMap(allCompletions);
  const { totals: learnerTotals, globalCompletedAts } = deriveLearnerTotals(allPaths, completionByStepId);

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
      if (entry) {
        chapterDone += 1;
        pathXp += step.xp;
      }
      else if (current === null) {
        current = { chapterId: chapter.id, stepId: step.id };
      }

      steps.push({
        id: step.id,
        number: stepIndex + 1,
        orderIndex: step.orderIndex,
        title: step.title,
        studyBriefMarkdown: step.studyBriefMarkdown,
        xp: step.xp,
        completionMode: step.completionMode,
        resources: step.resources.map(resource => ({
          id: resource.id,
          orderIndex: resource.orderIndex,
          title: resource.title,
          url: resource.url,
          kind: resource.kind,
          domain: extractDomain(resource.url),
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
      steps,
    });
  }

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
