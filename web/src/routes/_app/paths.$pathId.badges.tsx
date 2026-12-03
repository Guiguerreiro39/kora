import { createFileRoute } from "@tanstack/react-router";
import { BadgesPage } from "@/features/badges/ui/badges-page";

export const Route = createFileRoute("/_app/paths/$pathId/badges")({
  component: PathBadgesRoute,
});

function PathBadgesRoute() {
  const { pathId } = Route.useParams();
  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <BadgesPage pathId={pathId} />
    </main>
  );
}
