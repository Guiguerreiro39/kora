import { createFileRoute, Navigate } from "@tanstack/react-router";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { LANDING_DESCRIPTION, LANDING_TITLE } from "@/features/landing/model/landing-content";
import { LandingPage } from "@/features/landing/ui/landing-page";
import { EmptyPaths } from "@/features/progress/ui/empty-paths";
import { LoadError } from "@/features/progress/ui/load-error";
import { getGetApiV1PathsQueryOptions, useGetApiV1Paths } from "@/shared/api/generated/endpoints";

export const Route = createFileRoute("/")({
  beforeLoad: async ({ context }) => {
    const sessionData = await context.queryClient.ensureQueryData(authSessionQueryOptions);
    return {
      isAuthenticated: Boolean(sessionData?.user),
      user: sessionData?.user ?? null,
      session: sessionData?.session ?? null,
    };
  },
  loader: ({ context }) => {
    if (context.isAuthenticated && typeof window !== "undefined") {
      void context.queryClient.prefetchQuery(getGetApiV1PathsQueryOptions());
    }
  },
  head: () => ({
    meta: [
      { title: LANDING_TITLE },
      { name: "description", content: LANDING_DESCRIPTION },
      { property: "og:title", content: LANDING_TITLE },
      { property: "og:description", content: LANDING_DESCRIPTION },
      { property: "og:image", content: "/og-image.png" },
      { name: "twitter:title", content: LANDING_TITLE },
      { name: "twitter:description", content: LANDING_DESCRIPTION },
      { name: "twitter:image", content: "/og-image.png" },
    ],
  }),
  component: RootIndexRoute,
});

function PathsHomeRoute() {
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

function RootIndexRoute() {
  const { isAuthenticated } = Route.useRouteContext();

  if (!isAuthenticated) {
    return <LandingPage />;
  }

  return <PathsHomeRoute />;
}
