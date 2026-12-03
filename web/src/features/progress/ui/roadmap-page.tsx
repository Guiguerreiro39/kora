import { useAuthSession } from "@/features/auth/api/session";
import { LoadError } from "@/features/progress/ui/load-error";
import { OverallProgress } from "@/features/progress/ui/overall-progress";
import { PhaseSection } from "@/features/progress/ui/phase-section";
import { useGetApiV1Progress } from "@/shared/api/generated/endpoints";

export function RoadmapPage() {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: progress, isError, isPending, refetch } = useGetApiV1Progress();

  if (isError) {
    return (
      <LoadError
        onReload={() => {
          void refetch();
        }}
      />
    );
  }

  if (isPending || !progress) {
    return null;
  }

  const lastPhase = progress.phases.at(-1);
  const lede = lastPhase
    ? `${progress.phases.length} Phases, ${progress.totals.total} Steps, ${lastPhase.months} months.`
    : `${progress.phases.length} Phases, ${progress.totals.total} Steps.`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            Roadmap
          </h1>
          <p className="text-graphite mt-1 text-pretty">{lede}</p>
        </div>
        <OverallProgress totals={progress.totals} />
      </div>
      {progress.phases.map((phase, index) => (
        <PhaseSection
          key={phase.id}
          currentStepId={progress.current?.stepId ?? null}
          forceOpen={progress.current === null && index === progress.phases.length - 1}
          phase={phase}
          timeZone={timeZone}
        />
      ))}
    </>
  );
}
