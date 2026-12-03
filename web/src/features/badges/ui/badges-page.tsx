import { useAuthSession } from "@/features/auth/api/session";
import { BadgeList } from "@/features/badges/ui/badge-list";
import { BadgesEmpty } from "@/features/badges/ui/badges-empty";
import { LoadError } from "@/features/progress/ui/load-error";
import { useGetApiV1Progress } from "@/shared/api/generated/endpoints";

export function BadgesPage() {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: progress, isError, isPending, refetch } = useGetApiV1Progress();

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
        {`${earned.length} of ${progress.badges.length} earned.`}
      </p>
      {earned.length > 0 ? (
        <BadgeList badges={earned} phases={progress.phases} timeZone={timeZone} title="Earned" />
      ) : (
        <BadgesEmpty />
      )}
      <BadgeList badges={locked} phases={progress.phases} timeZone={timeZone} title="Locked" />
    </>
  );
}
