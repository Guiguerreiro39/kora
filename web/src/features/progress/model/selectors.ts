import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import type { CurrentStep } from "@/shared/api/generated/models/currentStep";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { StepView } from "@/shared/api/generated/models/stepView";

export interface FocusedHomeSelection {
  chapter: ChapterView | null;
  step: StepView | null;
  frontier: CurrentStep | null;
  shouldClearSearchParam: boolean;
}

export interface SiblingFrontierItem {
  chapterId: string;
  chapterTitle: string;
  done: number;
  total: number;
  stepId: string;
  stepTitle: string;
}

export interface HomeUpNextSelection {
  steps: StepView[];
  transitionCue: string | null;
}

function getOrderedFrontiers(progress: PathProgressView): CurrentStep[] {
  if (progress.activeFrontiers && progress.activeFrontiers.length > 0) {
    return progress.activeFrontiers;
  }
  return progress.current ? [progress.current] : [];
}

function isChapterCompleted(chapter: ChapterView): boolean {
  return chapter.steps.length > 0 && chapter.steps.every((step) => step.completedAt !== null);
}

export function isEmptyHome(progress: PathProgressView): boolean {
  return progress.totals.done === 0;
}

export function isPathComplete(progress: PathProgressView): boolean {
  return progress.current === null;
}

export function isChapterReached(chapter: ChapterView): boolean {
  if (chapter.done > 0 || chapter.summaryGeneratedAt !== null) {
    return true;
  }
  return chapter.steps.some((step) => step.lockState === "unlocked");
}

export function selectRemainingChapterXp(chapter: ChapterView): number {
  return chapter.steps.reduce((sum, step) => (step.completedAt === null ? sum + step.xp : sum), 0);
}

export function selectFocusedHomeChapter(
  progress: PathProgressView,
  requestedChapterId?: string | null,
): FocusedHomeSelection {
  if (progress.current === null) {
    return {
      chapter: null,
      step: null,
      frontier: null,
      shouldClearSearchParam: Boolean(requestedChapterId),
    };
  }

  const frontiers = getOrderedFrontiers(progress);
  const byChapterId = new Map(progress.chapters.map((chapter) => [chapter.id, chapter]));

  const resolveFrontier = (
    frontier: CurrentStep | null,
  ): { chapter: ChapterView | null; step: StepView | null } => {
    if (!frontier) {
      return { chapter: null, step: null };
    }
    const chapter = byChapterId.get(frontier.chapterId) ?? null;
    if (!chapter || chapter.lockState === "locked") {
      return { chapter: null, step: null };
    }
    const step = chapter.steps.find(
      (item) => item.id === frontier.stepId && item.completedAt === null,
    );
    if (!step) {
      const fallbackStep = chapter.steps.find((item) => item.completedAt === null) ?? null;
      return fallbackStep ? { chapter, step: fallbackStep } : { chapter: null, step: null };
    }
    return { chapter, step };
  };

  if (requestedChapterId) {
    const requestedFrontier = frontiers.find(
      (frontier) => frontier.chapterId === requestedChapterId,
    );
    if (requestedFrontier) {
      const resolved = resolveFrontier(requestedFrontier);
      if (resolved.chapter && resolved.step) {
        return {
          chapter: resolved.chapter,
          step: resolved.step,
          frontier: { chapterId: resolved.chapter.id, stepId: resolved.step.id },
          shouldClearSearchParam: false,
        };
      }
    }
  }

  const primaryFrontier = progress.current ?? frontiers[0] ?? null;
  const resolvedPrimary = resolveFrontier(primaryFrontier);
  return {
    chapter: resolvedPrimary.chapter,
    step: resolvedPrimary.step,
    frontier:
      resolvedPrimary.chapter && resolvedPrimary.step
        ? { chapterId: resolvedPrimary.chapter.id, stepId: resolvedPrimary.step.id }
        : null,
    shouldClearSearchParam: Boolean(requestedChapterId),
  };
}

export function selectSiblingFrontiers(
  progress: PathProgressView,
  focusedChapterId?: string | null,
): SiblingFrontierItem[] {
  if (progress.current === null) {
    return [];
  }
  const frontiers = getOrderedFrontiers(progress);
  if (frontiers.length <= 1) {
    return [];
  }

  const activeChapterId = focusedChapterId ?? progress.current.chapterId;
  const chapterById = new Map(progress.chapters.map((chapter) => [chapter.id, chapter]));

  const items: SiblingFrontierItem[] = [];
  for (const frontier of frontiers) {
    if (frontier.chapterId === activeChapterId) {
      continue;
    }
    const chapter = chapterById.get(frontier.chapterId);
    if (!chapter || chapter.lockState === "locked") {
      continue;
    }
    const step =
      chapter.steps.find((item) => item.id === frontier.stepId && item.completedAt === null) ??
      chapter.steps.find((item) => item.completedAt === null);
    if (!step) {
      continue;
    }
    items.push({
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      done: chapter.done,
      total: chapter.total,
      stepId: step.id,
      stepTitle: step.title,
    });
  }

  return items;
}

export function selectCurrentChapter(
  progress: PathProgressView,
  focusedChapterId?: string | null,
): ChapterView | null {
  return selectFocusedHomeChapter(progress, focusedChapterId).chapter;
}

export function selectCurrentStep(
  progress: PathProgressView,
  focusedChapterId?: string | null,
): StepView | null {
  return selectFocusedHomeChapter(progress, focusedChapterId).step;
}

export function selectFirstStep(progress: PathProgressView): StepView | null {
  return progress.chapters[0]?.steps[0] ?? null;
}

export function selectChapterLede(
  progress: PathProgressView,
  focusedChapterId?: string | null,
): string | null {
  const chapter = selectCurrentChapter(progress, focusedChapterId);
  if (!chapter) {
    return null;
  }
  return chapter.description;
}

export function selectHomeUpNext(
  progress: PathProgressView,
  focusedChapterId?: string | null,
  count = 3,
): HomeUpNextSelection {
  const { chapter, step } = selectFocusedHomeChapter(progress, focusedChapterId);
  if (!chapter || !step) {
    return { steps: [], transitionCue: null };
  }

  const orderedInChapter = [...chapter.steps].sort((a, b) => a.orderIndex - b.orderIndex);
  const currentIdx = orderedInChapter.findIndex((item) => item.id === step.id);
  const remainingInChapter = orderedInChapter.filter(
    (item, index) => item.completedAt === null && index > currentIdx,
  );
  const scopedSteps = remainingInChapter.slice(0, count);

  const chapterById = new Map(progress.chapters.map((item) => [item.id, item]));
  const siblingFrontiers = selectSiblingFrontiers(progress, chapter.id);
  const directChildren = progress.chapters.filter((item) =>
    (item.prerequisiteChapterIds ?? []).includes(chapter.id),
  );

  // Unambiguous 1-to-1 / merge-ready next Chapter preview:
  // single downstream child whose other Prerequisites are already done, and no competing open Branches.
  const soleChild = directChildren.length === 1 ? directChildren[0] : undefined;
  if (soleChild && siblingFrontiers.length === 0 && !isChapterCompleted(soleChild)) {
    const nextChapter = soleChild;
    const allOtherPrereqsDone = (nextChapter.prerequisiteChapterIds ?? []).every((prereqId) => {
      if (prereqId === chapter.id) {
        return true;
      }
      const prereq = chapterById.get(prereqId);
      return prereq ? isChapterCompleted(prereq) : true;
    });

    if (allOtherPrereqsDone) {
      if (scopedSteps.length >= count) {
        return { steps: scopedSteps, transitionCue: null };
      }
      const nextChapterSteps = [...nextChapter.steps]
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .filter((item) => item.completedAt === null);
      const combined = [...scopedSteps, ...nextChapterSteps].slice(0, count);
      return { steps: combined, transitionCue: null };
    }
  }

  // Otherwise keep `Up next` strictly scoped to the focused Chapter and provide a concise transition cue
  // when reaching the end of the Chapter (or when sibling/branch state needs navigation context).
  if (scopedSteps.length >= count) {
    return { steps: scopedSteps, transitionCue: null };
  }

  const readyAfterThis = directChildren.filter(
    (child) =>
      !isChapterCompleted(child) &&
      (child.prerequisiteChapterIds ?? []).every((prereqId) => {
        if (prereqId === chapter.id) {
          return true;
        }
        const prereq = chapterById.get(prereqId);
        return prereq ? isChapterCompleted(prereq) : true;
      }),
  );

  let transitionCue: string | null = null;
  if (readyAfterThis.length >= 2) {
    transitionCue = `Unlocks ${readyAfterThis.map((item) => item.title).join(" & ")} next.`;
  } else {
    const blockedMerge = directChildren.find(
      (child) => !isChapterCompleted(child) && !readyAfterThis.includes(child),
    );
    if (blockedMerge) {
      const missingTitles = (blockedMerge.prerequisiteChapterIds ?? [])
        .filter((prereqId) => {
          if (prereqId === chapter.id) {
            return false;
          }
          const prereq = chapterById.get(prereqId);
          return prereq ? !isChapterCompleted(prereq) : false;
        })
        .map((prereqId) => chapterById.get(prereqId)?.title)
        .filter((title): title is string => Boolean(title));
      if (missingTitles.length > 0) {
        transitionCue = `${blockedMerge.title} also requires ${missingTitles.join(" & ")}.`;
      }
    } else if (readyAfterThis.length === 1 && readyAfterThis[0]) {
      transitionCue = `Unlocks ${readyAfterThis[0].title} next.`;
    } else if (directChildren.length === 0 && siblingFrontiers.length > 0) {
      transitionCue = `${
        siblingFrontiers.length === 1 ? "Another Branch is" : "Other Branches are"
      } open: ${siblingFrontiers.map((item) => item.chapterTitle).join(", ")}.`;
    }
  }

  return { steps: scopedSteps, transitionCue };
}

export function selectThenSteps(
  progress: PathProgressView,
  count = 3,
  focusedChapterId?: string | null,
): StepView[] {
  return selectHomeUpNext(progress, focusedChapterId, count).steps;
}

export function selectRemainingInChapterLabel(
  progress: PathProgressView,
  focusedChapterId?: string | null,
): string | null {
  const { chapter, step } = selectFocusedHomeChapter(progress, focusedChapterId);
  if (!chapter || !step) {
    return null;
  }

  const remaining = Math.max(0, chapter.total - chapter.done - 1);
  if (remaining === 0) {
    return `last Step in ${chapter.title}`;
  }
  return `${remaining} left in ${chapter.title}`;
}
