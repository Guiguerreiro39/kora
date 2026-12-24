import { createFileRoute, Outlet, useMatch } from "@tanstack/react-router";
import { shouldShowPathTabsForRoute } from "@/features/auth/model/app-navigation-auth.machine";
import { PathTabs } from "@/features/progress/ui/path-tabs";
import { getGetApiV1PathsPathIdQueryOptions } from "@/shared/api/generated/endpoints";

export const Route = createFileRoute("/_app/paths/$pathId")({
  loader: ({ context, params }) => {
    if (typeof window !== "undefined") {
      void context.queryClient.prefetchQuery(getGetApiV1PathsPathIdQueryOptions(params.pathId));
    }
  },
  component: PathLayoutRoute,
});

function PathLayoutRoute() {
  const { pathId } = Route.useParams();
  const isStepRoute = Boolean(
    useMatch({ from: "/_app/paths/$pathId/steps/$stepId", shouldThrow: false }),
  );

  const showPathTabs = shouldShowPathTabsForRoute(isStepRoute);

  return (
    <div className="min-w-0" data-slot="path-layout">
      {showPathTabs ? <PathTabs pathId={pathId} /> : null}
      <Outlet />
    </div>
  );
}
