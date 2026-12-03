import { createFileRoute } from "@tanstack/react-router";
import { StepWorkspacePage } from "@/features/progress/ui/step-workspace-page";
import { getGetApiV1PathsPathIdStepsStepIdQueryOptions } from "@/shared/api/generated/endpoints";

export const Route = createFileRoute("/_app/paths/$pathId/steps/$stepId")({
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
