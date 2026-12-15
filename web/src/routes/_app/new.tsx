import { createFileRoute } from "@tanstack/react-router";
import { NewPathPage } from "@/features/intakes/ui/new-path-page";

export interface NewPathSearch {
  intakeId?: string;
  topic?: string;
}

function normalizeTopicSearch(topic: unknown): string | undefined {
  if (typeof topic === "string") {
    const trimmed = topic.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof topic === "number" || typeof topic === "boolean") {
    return String(topic);
  }
  return undefined;
}

export const Route = createFileRoute("/_app/new")({
  validateSearch: (search: Record<string, unknown>): NewPathSearch => ({
    intakeId:
      typeof search.intakeId === "string" && search.intakeId.trim().length > 0
        ? search.intakeId.trim()
        : undefined,
    topic: normalizeTopicSearch(search.topic),
  }),
  component: NewPathRoute,
});

function NewPathRoute() {
  const { intakeId, topic } = Route.useSearch();
  return <NewPathPage initialTopic={topic} intakeId={intakeId} />;
}
