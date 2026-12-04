import { createFileRoute } from "@tanstack/react-router";
import { OriginalIntakePage } from "@/features/intakes/ui/original-intake-page";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";

export const Route = createFileRoute("/_app/paths/$pathId/intake")({
  component: PathOriginalIntakeRoute,
});

function PathOriginalIntakeRoute() {
  const { pathId } = Route.useParams();
  const { data: progress } = useGetApiV1PathsPathId(pathId);
  const intakeId = progress?.path.intakeId;

  if (!intakeId) {
    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <p className="text-graphite text-sm">
          {progress ? "This Path was not created from an Intake." : "Loading…"}
        </p>
      </main>
    );
  }

  return <OriginalIntakePage intakeId={intakeId} pathId={pathId} />;
}
