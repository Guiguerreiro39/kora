import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { getGetApiV1ProgressQueryOptions } from "@/shared/api/generated/endpoints";
import { AppShell } from "@/shared/ui/app-shell";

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
  loader: async ({ context }) => {
    if (typeof window !== "undefined") {
      await context.queryClient.prefetchQuery(getGetApiV1ProgressQueryOptions());
    }
  },
  component: AppLayout,
});

function AppLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
