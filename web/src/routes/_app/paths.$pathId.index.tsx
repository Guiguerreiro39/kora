import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/features/progress/ui/home-page";

export const Route = createFileRoute("/_app/paths/$pathId/")({
  component: PathTodayRoute,
});

function PathTodayRoute() {
  const { pathId } = Route.useParams();
  return <HomePage pathId={pathId} />;
}
