import { createFileRoute } from "@tanstack/react-router";
import { StepWorkspacePage } from "@/features/progress/ui/step-workspace-page";
import { getGetApiV1PathsPathIdStepsStepIdQueryOptions } from "@/shared/api/generated/endpoints";

export type StepWorkspaceTab = "study" | "notes" | "quiz";

export interface StepWorkspaceSearch {
  tab?: StepWorkspaceTab;
}

function parseStepTab(value: unknown): StepWorkspaceTab | undefined {
  if (value === "study" || value === "notes" || value === "quiz") {
    return value;
  }
  return undefined;
}

export const Route = createFileRoute("/_app/paths/$pathId/steps/$stepId")({
  validateSearch: (search: Record<string, unknown>): StepWorkspaceSearch => ({
    tab: parseStepTab(search.tab),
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
  return <StepWorkspacePage pathId={pathId} stepId={stepId} />;
}
