import { createFileRoute } from "@tanstack/react-router";
import { NewPathPage } from "@/features/intakes/ui/new-path-page";

export interface NewPathSearch {
  intakeId?: string;
  topic?: string;
}

export const Route = createFileRoute("/_app/new")({
  validateSearch: (search: Record<string, unknown>): NewPathSearch => ({
    intakeId:
      typeof search.intakeId === "string" && search.intakeId.trim().length > 0
        ? search.intakeId.trim()
        : undefined,
    topic:
      typeof search.topic === "string" && search.topic.trim().length > 0
        ? search.topic.trim()
        : undefined,
  }),
  component: NewPathRoute,
});

function NewPathRoute() {
  const { intakeId, topic } = Route.useSearch();
  return <NewPathPage initialTopic={topic} intakeId={intakeId} />;
}
