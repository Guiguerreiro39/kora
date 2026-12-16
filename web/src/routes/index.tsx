import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { LANDING_DESCRIPTION, LANDING_TITLE } from "@/features/landing/model/landing-content";
import { LandingPage } from "@/features/landing/ui/landing-page";
import { LearnerHomePage } from "@/features/progress/ui/learner-home-page";
import {
  getGetApiV1HomeQueryOptions,
  getGetApiV1PathsQueryOptions,
} from "@/shared/api/generated/endpoints";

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
      void context.queryClient.prefetchQuery(getGetApiV1HomeQueryOptions());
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

function RootIndexRoute() {
  const { isAuthenticated: routeIsAuthenticated } = Route.useRouteContext();
  const { data: sessionData } = useQuery({
    ...authSessionQueryOptions,
    enabled: false,
  });
  const isAuthenticated =
    sessionData !== undefined ? Boolean(sessionData?.user) : routeIsAuthenticated;

  if (!isAuthenticated) {
    return <LandingPage />;
  }

  return <LearnerHomePage />;
}
