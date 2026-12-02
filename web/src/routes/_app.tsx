import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { SessionFeedbackProvider } from "@/features/progress/model/session-feedback";
import { CompletionHud } from "@/features/progress/ui/completion-hud";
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
  loader: ({ context }) => {
    if (typeof window !== "undefined") {
      void context.queryClient.prefetchQuery(getGetApiV1ProgressQueryOptions());
    }
  },
  component: AppLayout,
});

function AppLayout() {
  return (
    <AppShell>
      <SessionFeedbackProvider>
        <Outlet />
        <CompletionHud />
      </SessionFeedbackProvider>
    </AppShell>
  );
}
