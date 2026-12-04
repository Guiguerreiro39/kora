import { createFileRoute } from "@tanstack/react-router";
import { NewPathPage } from "@/features/intakes/ui/new-path-page";

export interface NewPathSearch {
  intakeId?: string;
}

export const Route = createFileRoute("/_app/new")({
  validateSearch: (search: Record<string, unknown>): NewPathSearch => ({
    intakeId:
      typeof search.intakeId === "string" && search.intakeId.trim().length > 0
        ? search.intakeId.trim()
        : undefined,
  }),
  component: NewPathRoute,
});

function NewPathRoute() {
  const { intakeId } = Route.useSearch();
  return <NewPathPage intakeId={intakeId} />;
}
