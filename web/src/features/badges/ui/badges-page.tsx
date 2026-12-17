import { useAuthSession } from "@/features/auth/api/session";
import { BadgeList } from "@/features/badges/ui/badge-list";
import { BadgesEmpty } from "@/features/badges/ui/badges-empty";
import { LoadError } from "@/features/progress/ui/load-error";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";
import {
  DEFAULT_SKELETON_DELAY_MS,
  SkeletonBar,
  SkeletonRegion,
  useDelayedPending,
} from "@/shared/ui/skeleton";

const SKELETON_BADGE_ROWS = [
  { id: "badge-row-1", titleWidth: "w-[36%]", descWidth: "w-[64%]" },
  { id: "badge-row-2", titleWidth: "w-[44%]", descWidth: "w-[58%]" },
  { id: "badge-row-3", titleWidth: "w-[32%]", descWidth: "w-[70%]" },
] as const;

function BadgesSkeleton() {
  return (
    <SkeletonRegion label="Loading Badges">
      <div className="space-y-2">
        <SkeletonBar className="h-7 w-28" />
        <SkeletonBar className="h-4 w-[52%]" />
      </div>
      <div className="mt-8">
        <div className="border-rule border-b pb-2">
          <SkeletonBar className="h-4 w-24" />
        </div>
        <ul className="list-none p-0">
          {SKELETON_BADGE_ROWS.map((row) => (
            <li
              key={row.id}
              className="border-rule grid grid-cols-[40px_1fr_auto] items-center gap-4 border-b py-4"
            >
              <SkeletonBar className="size-10 rounded-full" />
              <div className="min-w-0 space-y-2">
                <SkeletonBar className={`h-4 ${row.titleWidth}`} />
                <SkeletonBar className={`h-3.5 ${row.descWidth}`} />
              </div>
              <SkeletonBar className="h-3 w-12" />
            </li>
          ))}
        </ul>
      </div>
    </SkeletonRegion>
  );
}

export interface BadgesPageProps {
  pathId: string;
}

export function BadgesPage({ pathId }: BadgesPageProps) {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: progress, isError, isPending, refetch } = useGetApiV1PathsPathId(pathId);
  const showSkeleton = useDelayedPending(isPending, DEFAULT_SKELETON_DELAY_MS);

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
    return showSkeleton ? <BadgesSkeleton /> : null;
  }

  const earned = progress.badges.filter((badge) => badge.earnedAt !== null);
  const locked = progress.badges.filter((badge) => badge.earnedAt === null);
  const firstStep = progress.chapters[0]?.steps[0] ?? null;

  return (
    <div className="content-reveal">
      <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
        Badges
      </h1>
      <p className="text-graphite mt-1 text-pretty">
        {`${earned.length} of ${progress.badges.length} earned in ${progress.path.title}.`}
      </p>
      {earned.length > 0 ? (
        <BadgeList
          badges={earned}
          chapters={progress.chapters}
          timeZone={timeZone}
          title="Earned"
        />
      ) : (
        <BadgesEmpty firstStep={firstStep} pathId={pathId} />
      )}
      <BadgeList badges={locked} chapters={progress.chapters} timeZone={timeZone} title="Locked" />
    </div>
  );
}
