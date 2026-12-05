import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { StepView } from "@/shared/api/generated/models/stepView";

export function isEmptyHome(progress: PathProgressView): boolean {
  return progress.totals.done === 0;
}

export function isPathComplete(progress: PathProgressView): boolean {
  return progress.current === null;
}

export function isChapterReached(chapter: ChapterView): boolean {
  if (chapter.summaryGeneratedAt !== null || chapter.isCurrent || chapter.done > 0) {
    return true;
  }
  return chapter.steps.some((step) => step.lockState === "unlocked" || step.completedAt !== null);
}

export function selectRemainingChapterXp(chapter: ChapterView): number {
  return chapter.steps.reduce((sum, step) => sum + (step.completedAt === null ? step.xp : 0), 0);
}

function allSteps(progress: PathProgressView): StepView[] {
  return progress.chapters.flatMap((chapter) => chapter.steps);
}

export function selectCurrentChapter(progress: PathProgressView): ChapterView | null {
  if (!progress.current) return null;
  return progress.chapters.find((chapter) => chapter.id === progress.current?.chapterId) ?? null;
}

export function selectCurrentStep(progress: PathProgressView): StepView | null {
  const chapter = selectCurrentChapter(progress);
  if (!chapter || !progress.current) return null;
  return chapter.steps.find((step) => step.id === progress.current?.stepId) ?? null;
}

export function selectFirstStep(progress: PathProgressView): StepView | null {
  return progress.chapters[0]?.steps[0] ?? null;
}

export function selectChapterLede(progress: PathProgressView): string | null {
  const chapter = selectCurrentChapter(progress);
  if (!chapter) return null;
  const base = `Chapter ${chapter.number} of ${progress.chapters.length}`;
  return chapter.description ? `${base} — ${chapter.description}` : base;
}

export function selectThenSteps(progress: PathProgressView, count = 3): StepView[] {
  const current = selectCurrentStep(progress);
  if (!current) return [];
  const steps = allSteps(progress);
  const index = steps.findIndex((step) => step.id === current.id);
  if (index < 0) return [];
  return steps
    .slice(index + 1)
    .filter((step) => step.completedAt === null)
    .slice(0, count);
}

export function selectRemainingInChapterLabel(progress: PathProgressView): string | null {
  const chapter = selectCurrentChapter(progress);
  const current = selectCurrentStep(progress);
  if (!chapter || !current) return null;
  const left = Math.max(0, chapter.total - chapter.done - 1);
  if (left === 0) {
    return `last Step in Chapter ${chapter.number}`;
  }
  return `${left} left in Chapter ${chapter.number}`;
}
