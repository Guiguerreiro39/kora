import { useAuthSession } from "@/features/auth/api/session";
import { LoadError } from "@/features/progress/ui/load-error";
import { OverallProgress } from "@/features/progress/ui/overall-progress";
import { PhaseSection } from "@/features/progress/ui/phase-section";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";

export interface RoadmapPageProps {
  pathId: string;
}

export function RoadmapPage({ pathId }: RoadmapPageProps) {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: progress, isError, isPending, refetch } = useGetApiV1PathsPathId(pathId);

  if (isError) {
    return (
      <LoadError
        onReload={() => {
          void refetch();
        }}
      />
    );
  }

  if (isPending || !progress) {
    return null;
  }

  const chapterWord = progress.chapters.length === 1 ? "Chapter" : "Chapters";
  const stepWord = progress.totals.total === 1 ? "Step" : "Steps";
  const lede = `${progress.chapters.length} ${chapterWord}, ${progress.totals.total} ${stepWord}.`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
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
          pathId={pathId}
          timeZone={timeZone}
        />
      ))}
    </>
  );
}
