import { createFileRoute, Navigate } from "@tanstack/react-router";
import { EmptyPaths } from "@/features/progress/ui/empty-paths";
import { LoadError } from "@/features/progress/ui/load-error";
import { useGetApiV1Paths } from "@/shared/api/generated/endpoints";

export const Route = createFileRoute("/_app/")({
  component: PathsLandingRoute,
});

function PathsLandingRoute() {
  const { data, isError, isPending, refetch } = useGetApiV1Paths();

  if (isError) {
    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <LoadError
          onReload={() => {
            void refetch();
          }}
        />
      </main>
    );
  }

  if (isPending || !data) {
    return null;
  }

  const firstPath = data.paths[0];
  if (firstPath) {
    return <Navigate params={{ pathId: firstPath.id }} replace to="/paths/$pathId" />;
  }

  return <EmptyPaths archivedPathCount={data.totals.archivedPathCount} />;
}
