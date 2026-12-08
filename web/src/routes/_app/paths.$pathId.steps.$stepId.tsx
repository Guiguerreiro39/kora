import { createFileRoute } from "@tanstack/react-router";
import type { PrototypeVariantKey } from "@/features/progress/ui/prototype/step-workspace-prototype-data";
import {
  StepWorkspacePage,
  type StepWorkspaceTab,
} from "@/features/progress/ui/step-workspace-page";
import { getGetApiV1PathsPathIdStepsStepIdQueryOptions } from "@/shared/api/generated/endpoints";

export type { StepWorkspaceTab };

export interface StepWorkspaceSearch {
  tab?: StepWorkspaceTab;
  variant?: PrototypeVariantKey;
}

function parseStepWorkspaceTab(value: unknown): StepWorkspaceTab | undefined {
  if (value === "study" || value === "notes" || value === "quiz") {
    return value;
  }
  return undefined;
}

function parsePrototypeVariant(value: unknown): PrototypeVariantKey | undefined {
  if (!import.meta.env.DEV) {
    return undefined;
  }
  if (value === "A" || value === "B" || value === "C") {
    return value;
  }
  return undefined;
}

export const Route = createFileRoute("/_app/paths/$pathId/steps/$stepId")({
  validateSearch: (search: Record<string, unknown>): StepWorkspaceSearch => ({
    tab: parseStepWorkspaceTab(search.tab),
    variant: parsePrototypeVariant(search.variant),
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
  const { tab, variant } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <StepWorkspacePage
      activeTab={tab ?? "study"}
      onTabChange={(nextTab) => {
        void navigate({
          search: (prev) => ({ ...prev, tab: nextTab }),
          replace: true,
        });
      }}
      onVariantChange={(nextVariant) => {
        void navigate({
          search: (prev) => ({ ...prev, variant: nextVariant }),
          replace: true,
        });
      }}
      pathId={pathId}
      stepId={stepId}
      variant={variant}
    />
  );
}
