import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { getGetApiV1PathsQueryOptions } from "@/shared/api/generated/endpoints";

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const sessionData = await context.queryClient.ensureQueryData(authSessionQueryOptions);
    if (!sessionData?.user) {
      throw redirect({
        to: "/login",
        search: {
          redirect: location.href,
        },
      });
    }

    return {
      user: sessionData.user,
      session: sessionData.session,
    };
  },
  loader: ({ context }) => {
    if (typeof window !== "undefined") {
      void context.queryClient.prefetchQuery(getGetApiV1PathsQueryOptions());
    }
  },
  component: AppLayout,
});

function AppLayout() {
  return <Outlet />;
}
