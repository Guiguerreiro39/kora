import { createFileRoute } from "@tanstack/react-router";
import {
  StepWorkspacePage,
  type StepWorkspaceTab,
} from "@/features/progress/ui/step-workspace-page";
import { getGetApiV1PathsPathIdStepsStepIdQueryOptions } from "@/shared/api/generated/endpoints";

export type { StepWorkspaceTab };

export interface StepWorkspaceSearch {
  tab?: StepWorkspaceTab;
}

function parseStepWorkspaceTab(value: unknown): StepWorkspaceTab | undefined {
  if (value === "study" || value === "tutor" || value === "notes" || value === "quiz") {
    return value;
  }
  return undefined;
}

export const Route = createFileRoute("/_app/paths/$pathId/steps/$stepId")({
  validateSearch: (search: Record<string, unknown>): StepWorkspaceSearch => ({
    tab: parseStepWorkspaceTab(search.tab),
  }),
  loader: ({ context, params }) => {
    if (typeof window !== "undefined") {
      void context.queryClient.prefetchQuery(
        getGetApiV1PathsPathIdStepsStepIdQueryOptions(params.pathId, params.stepId),
      );
    }
  },
  component: PathStepWorkspaceRoute,
});

function PathStepWorkspaceRoute() {
  const { pathId, stepId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <StepWorkspacePage
      activeTab={tab ?? "study"}
      onTabChange={(nextTab) => {
        void navigate({
          search: { tab: nextTab },
          replace: true,
        });
      }}
      pathId={pathId}
      stepId={stepId}
    />
  );
}
