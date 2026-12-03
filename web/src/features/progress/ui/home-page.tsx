import * as React from "react";
import { useAuthSession } from "@/features/auth/api/session";
import { UnlockBand } from "@/features/badges/ui/unlock-band";
import {
  isEmptyHome,
  isRoadmapComplete,
  selectCurrentPhase,
  selectCurrentStep,
  selectFirstStep,
  selectPhaseLede,
  selectRemainingInPhaseLabel,
  selectThenSteps,
} from "@/features/progress/model/selectors";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { EmptyHome } from "@/features/progress/ui/empty-home";
import { HomeSkeleton } from "@/features/progress/ui/home-skeleton";
import { Ledger } from "@/features/progress/ui/ledger";
import { LoadError } from "@/features/progress/ui/load-error";
import { NextStep } from "@/features/progress/ui/next-step";
import { RoadmapSummary } from "@/features/progress/ui/roadmap-summary";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { StepRow } from "@/features/progress/ui/step-row";
import { ThenList } from "@/features/progress/ui/then-list";
import { StreakSection } from "@/features/streak/ui/streak-section";
import { useGetApiV1Progress } from "@/shared/api/generated/endpoints";

const SKELETON_DELAY_MS = 300;
const MAIN_COLUMN_CLASS = "max-w-[var(--column)] min-w-0 flex-1";

function useDelayedPending(isPending: boolean, delayMs: number): boolean {
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    if (!isPending) {
      setVisible(false);
      return;
    }

    const timer = setTimeout(() => {
      setVisible(true);
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [isPending, delayMs]);

  return isPending && visible;
}

export function HomePage() {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: progress, isError, isPending, refetch } = useGetApiV1Progress();
  const { justId, clearJust, unlockedBadgeIds } = useSessionFeedback();
  const showSkeleton = useDelayedPending(isPending, SKELETON_DELAY_MS);

  React.useEffect(() => {
    return () => {
      clearJust();
    };
  }, [clearJust]);

  if (isError) {
    return (
      <main className={MAIN_COLUMN_CLASS}>
        <LoadError
          onReload={() => {
            void refetch();
          }}
        />
      </main>
    );
  }

  if (isPending || !progress) {
    return <main className={MAIN_COLUMN_CLASS}>{showSkeleton ? <HomeSkeleton /> : null}</main>;
  }

  const unlockedBadges = progress.badges.filter((badge) => unlockedBadgeIds.includes(badge.id));

  if (isRoadmapComplete(progress)) {
    return (
      <>
        <main className={MAIN_COLUMN_CLASS}>
          <UnlockBand badges={unlockedBadges} phases={progress.phases} />
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            Roadmap complete
          </h1>
          <RoadmapSummary totals={progress.totals} />
        </main>
        <Ledger
          badges={progress.badges}
          streak={progress.streak}
          timeZone={timeZone}
          totals={progress.totals}
        />
      </>
    );
  }

  if (isEmptyHome(progress)) {
    return (
      <>
        <main className={MAIN_COLUMN_CLASS}>
          <EmptyHome firstStep={selectFirstStep(progress)} />
        </main>
        <Ledger
          badges={progress.badges}
          streak={progress.streak}
          timeZone={timeZone}
          totals={progress.totals}
        />
      </>
    );
  }

  const phase = selectCurrentPhase(progress);
  const currentStep = selectCurrentStep(progress);
  const lede = selectPhaseLede(progress);
  const thenSteps = selectThenSteps(progress);
  const remainingLabel = selectRemainingInPhaseLabel(progress);

  if (!phase || !currentStep) {
    return null;
  }

  const justStep = justId
    ? phase.steps.find((step) => step.id === justId && step.completedAt !== null)
    : undefined;

  return (
    <>
      <main className={MAIN_COLUMN_CLASS}>
        <UnlockBand badges={unlockedBadges} phases={progress.phases} />
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          {phase.title}
        </h1>
        {lede ? <p className="text-graphite mt-1 text-pretty">{lede}</p> : null}
        <SegmentedProgress
          done={phase.done}
          growIndex={justStep ? phase.done - 1 : undefined}
          label={`Phase ${phase.number} progress`}
          total={phase.total}
        />
        {justStep ? (
          <ul className="mt-4 list-none p-0">
            <StepRow key={justStep.id} state="just" step={justStep} timeZone={timeZone} />
          </ul>
        ) : null}
        <NextStep phaseTotal={phase.total} step={currentStep} />
        <ThenList remainingLabel={remainingLabel} steps={thenSteps} />
        <StreakSection streak={progress.streak} timeZone={timeZone} />
        <RoadmapSummary totals={progress.totals} />
      </main>
      <Ledger
        badges={progress.badges}
        streak={progress.streak}
        timeZone={timeZone}
        totals={progress.totals}
      />
    </>
  );
}
