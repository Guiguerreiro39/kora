import { useAuthSession } from "@/features/auth/api/session";
import { LoadError } from "@/features/progress/ui/load-error";
import { OverallProgress } from "@/features/progress/ui/overall-progress";
import { PhaseSection } from "@/features/progress/ui/phase-section";
import { SkillTreePathView } from "@/features/progress/ui/skill-tree-path-view";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";
import { hasBranchingTopology } from "@/shared/lib/skill-tree-layout";
import {
  DEFAULT_SKELETON_DELAY_MS,
  SkeletonBar,
  SkeletonRegion,
  useDelayedPending,
} from "@/shared/ui/skeleton";

const SKELETON_SEGMENTS = Array.from({ length: 8 }, (_, index) => `plan-seg-${index + 1}`);
const SKELETON_STEP_ROWS = [
  { id: "plan-row-1", width: "w-[68%]" },
  { id: "plan-row-2", width: "w-[54%]" },
  { id: "plan-row-3", width: "w-[62%]" },
] as const;

function RoadmapSkeleton() {
  return (
    <SkeletonRegion label="Loading Path plan">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <SkeletonBar className="h-7 w-[48%]" />
          <SkeletonBar className="h-4 w-[70%]" />
        </div>
        <div className="w-32 space-y-2">
          <SkeletonBar className="ml-auto h-3 w-20" />
          <SkeletonBar className="h-1 w-full" />
        </div>
      </div>

      <div className="border-rule mt-6 border-t pt-3">
        <div className="flex items-baseline justify-between gap-4">
          <SkeletonBar className="h-5 w-[42%]" />
          <SkeletonBar className="h-4 w-10" />
        </div>
        <SkeletonBar className="mt-2 h-3.5 w-[64%]" />
        <div aria-hidden="true" className="mt-2 grid h-2 auto-cols-fr grid-flow-col gap-[3px]">
          {SKELETON_SEGMENTS.map((segment) => (
            <SkeletonBar key={segment} className="h-full rounded-[1px]" />
          ))}
        </div>
        <ul className="mt-3 list-none p-0">
          {SKELETON_STEP_ROWS.map((row) => (
            <li
              key={row.id}
              className="border-rule grid min-h-12 grid-cols-[var(--hit)_28px_1fr_48px] items-center border-b"
            >
              <span className="grid place-items-center">
                <SkeletonBar className="size-[18px]" />
              </span>
              <SkeletonBar className="h-[10px] w-4" />
              <SkeletonBar className={`h-[10px] ${row.width}`} />
              <SkeletonBar className="h-[10px] w-10" />
            </li>
          ))}
        </ul>
      </div>

      <div className="border-rule mt-8 border-t pt-3">
        <div className="flex items-baseline justify-between gap-4">
          <SkeletonBar className="h-5 w-[36%]" />
          <SkeletonBar className="h-4 w-10" />
        </div>
        <SkeletonBar className="mt-2 h-3.5 w-[52%]" />
        <div aria-hidden="true" className="mt-2 grid h-1 auto-cols-fr grid-flow-col gap-[2px]">
          {SKELETON_SEGMENTS.map((segment) => (
            <SkeletonBar key={`collapsed-${segment}`} className="h-full rounded-[1px]" />
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

export interface RoadmapPageProps {
  pathId: string;
  openChapterIds?: readonly string[];
  onToggleChapter?: (chapterId: string, open: boolean) => void;
}

export function RoadmapPage({ pathId, openChapterIds, onToggleChapter }: RoadmapPageProps) {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: progress, isError, isPending, refetch } = useGetApiV1PathsPathId(pathId);
  const showSkeleton = useDelayedPending(isPending, DEFAULT_SKELETON_DELAY_MS);

  if (isError) {
    return (
      <div className="max-w-[var(--column)]">
        <LoadError
          onReload={() => {
            void refetch();
          }}
        />
      </div>
    );
  }

  if (isPending || !progress) {
    return showSkeleton ? (
      <div className="max-w-[var(--column)]">
        <RoadmapSkeleton />
      </div>
    ) : null;
  }

  if (hasBranchingTopology(progress.chapters)) {
    const requestedChapterId =
      openChapterIds && openChapterIds.length > 0
        ? (openChapterIds[openChapterIds.length - 1] ?? null)
        : null;
    return (
      <SkillTreePathView
        progress={progress}
        requestedChapterId={requestedChapterId}
        timeZone={timeZone}
      />
    );
  }

  const chapterWord = progress.chapters.length === 1 ? "Chapter" : "Chapters";
  const stepWord = progress.totals.total === 1 ? "Step" : "Steps";
  const lede = `${progress.chapters.length} ${chapterWord}, ${progress.totals.total} ${stepWord}.`;

  return (
    <div className="content-reveal max-w-[var(--column)]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
            {progress.path.title}
          </h1>
          <p className="text-graphite mt-1 text-pretty">
            {progress.path.description ? `${progress.path.description} ${lede}` : lede}
          </p>
        </div>
        <OverallProgress totals={progress.totals} />
      </div>
      {progress.chapters.map((chapter, index) => (
        <PhaseSection
          key={chapter.id}
          chapter={chapter}
          currentStepId={progress.current?.stepId ?? null}
          forceOpen={progress.current === null && index === progress.chapters.length - 1}
          onOpenChange={
            onToggleChapter
              ? (nextOpen) => {
                  onToggleChapter(chapter.id, nextOpen);
                }
              : undefined
          }
          open={openChapterIds ? openChapterIds.includes(chapter.id) : undefined}
          pathId={pathId}
          timeZone={timeZone}
        />
      ))}
    </div>
  );
}
