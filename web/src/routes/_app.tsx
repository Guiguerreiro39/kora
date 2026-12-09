import {
  createFileRoute,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import * as React from "react";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { type IntakeSummaryData, useActiveIntakes } from "@/features/intakes/api/intakes";
import {
  SessionFeedbackProvider,
  useSessionFeedback,
} from "@/features/progress/model/session-feedback";
import { CompletionHud } from "@/features/progress/ui/completion-hud";
import { getGetApiV1PathsQueryOptions } from "@/shared/api/generated/endpoints";
import { AppShell, type DraftPathNavItem } from "@/shared/ui/app-shell";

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

function formatDraftLabel(intake: IntakeSummaryData): string {
  return intake.topic.trim() || intake.draftPathTitle?.trim() || "Draft Path";
}

function AppLayoutContent() {
  const navigate = useNavigate();
  const { notify } = useSessionFeedback();
  const currentLocation = useRouterState({
    select: (state) => {
      const search = state.location.search as { intakeId?: unknown };
      return {
        pathname: state.location.pathname,
        intakeId: typeof search?.intakeId === "string" ? search.intakeId : undefined,
      };
    },
  });
  const locationRef = React.useRef(currentLocation);
  locationRef.current = currentLocation;

  const activeIntakesQuery = useActiveIntakes({
    refetchInterval: (query) => {
      const intakes = query.state.data?.intakes;
      if (intakes?.some((intake) => intake.generationStatus === "generating")) {
        return 3000;
      }
      return false;
    },
  });

  const hasSeededRef = React.useRef(false);
  const prevStatusByIdRef = React.useRef<Map<string, IntakeSummaryData["generationStatus"]>>(
    new Map(),
  );

  React.useEffect(() => {
    const intakes = activeIntakesQuery.data?.intakes;
    if (!intakes) {
      return;
    }

    const prevMap = prevStatusByIdRef.current;
    const nextMap = new Map<string, IntakeSummaryData["generationStatus"]>();
    for (const intake of intakes) {
      nextMap.set(intake.id, intake.generationStatus);
    }

    if (!hasSeededRef.current) {
      hasSeededRef.current = true;
      prevStatusByIdRef.current = nextMap;
      return;
    }

    const { pathname, intakeId: activeIntakeId } = locationRef.current;

    for (const intake of intakes) {
      const prevStatus = prevMap.get(intake.id);
      if (prevStatus !== "generating") {
        continue;
      }

      if (pathname === "/new" && activeIntakeId === intake.id) {
        continue;
      }

      const label = formatDraftLabel(intake);
      if (intake.generationStatus === "idle" && intake.hasDraftPath) {
        notify({
          message: `Draft Path ready: ${label}`,
          actionLabel: "Review",
          onAction: () => {
            void navigate({ to: "/new", search: { intakeId: intake.id } });
          },
        });
      } else if (intake.generationStatus === "failed") {
        notify({
          message: `Draft Path failed: ${label}`,
          tone: "alarm",
          actionLabel: "View",
          onAction: () => {
            void navigate({ to: "/new", search: { intakeId: intake.id } });
          },
        });
      }
    }

    prevStatusByIdRef.current = nextMap;
  }, [activeIntakesQuery.data, navigate, notify]);

  const draftPaths = React.useMemo<DraftPathNavItem[]>(() => {
    const intakes = activeIntakesQuery.data?.intakes ?? [];
    return intakes
      .filter((intake) => intake.status === "in_progress")
      .map((intake) => ({
        id: intake.id,
        title: formatDraftLabel(intake),
        generationStatus: intake.generationStatus,
        hasDraftPath: intake.hasDraftPath,
      }));
  }, [activeIntakesQuery.data]);

  return (
    <AppShell draftPaths={draftPaths}>
      <Outlet />
      <CompletionHud />
    </AppShell>
  );
}

function AppLayout() {
  return (
    <SessionFeedbackProvider>
      <AppLayoutContent />
    </SessionFeedbackProvider>
  );
}
