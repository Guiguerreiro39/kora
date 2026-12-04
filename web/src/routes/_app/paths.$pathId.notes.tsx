import { createFileRoute } from "@tanstack/react-router";
import { PathNotesPage } from "@/features/progress/ui/path-notes-page";

export const Route = createFileRoute("/_app/paths/$pathId/notes")({
  component: PathNotesRoute,
});

function PathNotesRoute() {
  const { pathId } = Route.useParams();
  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <PathNotesPage pathId={pathId} />
    </main>
  );
}
