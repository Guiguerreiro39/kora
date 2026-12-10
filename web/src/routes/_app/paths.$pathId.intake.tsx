import { createFileRoute } from "@tanstack/react-router";
import { IntakeSpinner } from "@/features/intakes/ui/intake-loaders";
import { OriginalIntakePage } from "@/features/intakes/ui/original-intake-page";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";
import { useDelayedPending } from "@/shared/ui/skeleton";

export const Route = createFileRoute("/_app/paths/$pathId/intake")({
  component: PathOriginalIntakeRoute,
});

function PathOriginalIntakeRoute() {
  const { pathId } = Route.useParams();
  const { data: progress } = useGetApiV1PathsPathId(pathId);
  const showPathLoading = useDelayedPending(!progress);
  const intakeId = progress?.path.intakeId;

  if (!intakeId) {
    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        {progress ? (
          <p className="text-graphite text-sm">This Path was not created from an Intake.</p>
        ) : showPathLoading ? (
          <div className="text-graphite flex items-center gap-2 py-2 text-sm" role="status">
            <IntakeSpinner className="text-accent" size="sm" />
            <span>Loading Path…</span>
          </div>
        ) : null}
      </main>
    );
  }

  return <OriginalIntakePage intakeId={intakeId} key={intakeId} pathId={pathId} />;
}
