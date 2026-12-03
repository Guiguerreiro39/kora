import { createFileRoute } from "@tanstack/react-router";
import { RoadmapPage } from "@/features/progress/ui/roadmap-page";

export const Route = createFileRoute("/_app/paths/$pathId/plan")({
  component: PathPlanRoute,
});

function PathPlanRoute() {
  const { pathId } = Route.useParams();
  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <RoadmapPage pathId={pathId} />
    </main>
  );
}
