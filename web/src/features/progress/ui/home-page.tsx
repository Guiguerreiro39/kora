import { Link } from "@tanstack/react-router";
import * as React from "react";
import { useAuthSession } from "@/features/auth/api/session";
import { UnlockBand } from "@/features/badges/ui/unlock-band";
import {
  isEmptyHome,
  isPathComplete,
  selectChapterLede,
  selectCurrentChapter,
  selectCurrentStep,
  selectFirstStep,
  selectRemainingChapterXp,
  selectRemainingInChapterLabel,
  selectThenSteps,
} from "@/features/progress/model/selectors";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { HomeSkeleton } from "@/features/progress/ui/home-skeleton";
import { Ledger } from "@/features/progress/ui/ledger";
import { LoadError } from "@/features/progress/ui/load-error";
import { NextStep } from "@/features/progress/ui/next-step";
import { RoadmapSummary } from "@/features/progress/ui/roadmap-summary";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { StepRow } from "@/features/progress/ui/step-row";
import { ThenList } from "@/features/progress/ui/then-list";
import { StreakSection } from "@/features/streak/ui/streak-section";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";
import { Button } from "@/shared/ui/button";
import { DEFAULT_SKELETON_DELAY_MS, useDelayedPending } from "@/shared/ui/skeleton";

const MAIN_COLUMN_CLASS = "max-w-[var(--column)] min-w-0 flex-1";

export interface HomePageProps {
  pathId: string;
}

export function HomePage({ pathId }: HomePageProps) {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: progress, isError, isPending, refetch } = useGetApiV1PathsPathId(pathId);
  const { justId, clearJust, unlockedBadgeIds } = useSessionFeedback();
  const showSkeleton = useDelayedPending(isPending, DEFAULT_SKELETON_DELAY_MS);

  React.useEffect(() => {
    void pathId;
    clearJust();
    return () => {
      clearJust();
    };
  }, [clearJust, pathId]);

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

  if (isPathComplete(progress)) {
    const earnedBadgeCount = progress.badges.filter((badge) => badge.earnedAt !== null).length;
    const totalBadgeCount = progress.badges.length;
    const chapterCount = progress.chapters.length;
    const chapterWord = chapterCount === 1 ? "Chapter" : "Chapters";
    const stepWord = progress.totals.total === 1 ? "Step" : "Steps";

    return (
      <div className="flex gap-12">
        <main className={MAIN_COLUMN_CLASS}>
          <UnlockBand badges={unlockedBadges} chapters={progress.chapters} pathId={pathId} />
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            Path complete
          </h1>
          <p className="text-graphite mt-1 max-w-[52ch] text-pretty">
            You finished every Step in {progress.path.title} — {chapterCount} {chapterWord} and{" "}
            {progress.totals.total} {stepWord} complete.
          </p>
          <section aria-label="Path completion recap" className="mt-6">
            <dl className="border-ink grid grid-cols-[1fr_auto] border-t">
              <dt className="border-rule text-graphite border-b py-2.5 text-sm">Steps completed</dt>
              <dd className="border-rule text-ink border-b py-2.5 text-right font-mono text-sm font-medium tracking-normal tabular-nums">
                {progress.totals.done}/{progress.totals.total}
              </dd>
              <dt className="border-rule text-graphite border-b py-2.5 text-sm">Path XP earned</dt>
              <dd className="border-rule text-ink border-b py-2.5 text-right text-sm">
                <span className="font-mono font-medium tracking-normal tabular-nums">
                  {progress.totals.xp}
                </span>{" "}
                XP
              </dd>
              <dt className="border-rule text-graphite border-b py-2.5 text-sm">Badges earned</dt>
              <dd className="border-rule text-ink border-b py-2.5 text-right font-mono text-sm font-medium tracking-normal tabular-nums">
                {earnedBadgeCount}/{totalBadgeCount}
              </dd>
            </dl>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button asChild variant="go">
                <Link to="/new">Start a new Path</Link>
              </Button>
              <Button asChild variant="line">
                <Link params={{ pathId }} to="/paths/$pathId/plan">
                  Review Chapter Summaries
                </Link>
              </Button>
            </div>
          </section>
          <RoadmapSummary totals={progress.totals} />
        </main>
        <Ledger
          badges={progress.badges}
          learnerTotals={progress.learnerTotals}
          streak={progress.streak}
          timeZone={timeZone}
          totals={progress.totals}
        />
      </div>
    );
  }

  const chapter = selectCurrentChapter(progress) ?? progress.chapters[0] ?? null;
  const currentStep = selectCurrentStep(progress) ?? selectFirstStep(progress);
  const lede = selectChapterLede(progress);
  const thenSteps = selectThenSteps(progress);
  const remainingLabel = selectRemainingInChapterLabel(progress);
  const firstStep = isEmptyHome(progress);

  if (!chapter || !currentStep) {
    return null;
  }

  const remainingChapterXp = selectRemainingChapterXp(chapter);
  const justStep = justId
    ? chapter.steps.find((step) => step.id === justId && step.completedAt !== null)
    : undefined;

  return (
    <div className="flex gap-12">
      <main className={MAIN_COLUMN_CLASS}>
        <UnlockBand badges={unlockedBadges} chapters={progress.chapters} pathId={pathId} />
        <header>
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            {chapter.title}
          </h1>
          {lede ? <p className="text-graphite mt-1 text-pretty">{lede}</p> : null}
          <SegmentedProgress
            done={chapter.done}
            growIndex={justStep ? chapter.done - 1 : undefined}
            label={`Chapter ${chapter.number} progress`}
            total={chapter.total}
          />
          {remainingChapterXp > 0 ? (
            <p className="text-pencil mt-1.5 text-xs">
              <span className="font-mono font-medium tracking-normal tabular-nums">
                {remainingChapterXp}
              </span>{" "}
              XP remaining in Chapter{" "}
              <span className="font-mono font-medium tracking-normal tabular-nums">
                {chapter.number}
              </span>
            </p>
          ) : null}
        </header>
        {justStep ? (
          <ul className="mt-4 list-none p-0">
            <StepRow
              key={justStep.id}
              pathId={pathId}
              state="just"
              step={justStep}
              timeZone={timeZone}
            />
          </ul>
        ) : null}
        <NextStep
          chapterNumber={chapter.number}
          chapterTotal={chapter.total}
          isFirstStep={firstStep}
          pathId={pathId}
          step={currentStep}
        />
        <ThenList pathId={pathId} remainingLabel={remainingLabel} steps={thenSteps} />
        <StreakSection streak={progress.streak} timeZone={timeZone} />
        <RoadmapSummary totals={progress.totals} />
      </main>
      <Ledger
        badges={progress.badges}
        learnerTotals={progress.learnerTotals}
        streak={progress.streak}
        timeZone={timeZone}
        totals={progress.totals}
      />
    </div>
  );
}
