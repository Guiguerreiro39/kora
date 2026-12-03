import { useAuthSession } from "@/features/auth/api/session";
import { BadgeList } from "@/features/badges/ui/badge-list";
import { BadgesEmpty } from "@/features/badges/ui/badges-empty";
import { LoadError } from "@/features/progress/ui/load-error";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";

export interface BadgesPageProps {
  pathId: string;
}

export function BadgesPage({ pathId }: BadgesPageProps) {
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

  const earned = progress.badges.filter((badge) => badge.earnedAt !== null);
  const locked = progress.badges.filter((badge) => badge.earnedAt === null);

  return (
    <>
      <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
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
        <BadgesEmpty />
      )}
      <BadgeList badges={locked} chapters={progress.chapters} timeZone={timeZone} title="Locked" />
    </>
  );
}
