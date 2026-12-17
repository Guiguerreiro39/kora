import { Link } from "@tanstack/react-router";
import * as React from "react";
import { useAuthSession } from "@/features/auth/api/session";
import { UnlockBand } from "@/features/badges/ui/unlock-band";
import {
  isEmptyHome,
  isPathComplete,
  selectChapterLede,
  selectFocusedHomeChapter,
  selectHomeUpNext,
  selectRemainingChapterXp,
  selectRemainingInChapterLabel,
  selectSiblingFrontiers,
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
import { DraftingFrame } from "@/shared/ui/drafting-frame";
import { DEFAULT_SKELETON_DELAY_MS, useDelayedPending } from "@/shared/ui/skeleton";

const MAIN_COLUMN_CLASS = "max-w-[var(--column)] min-w-0 flex-1";

export interface HomePageProps {
  pathId: string;
  focusedChapterId?: string | null;
  onFocusChapterChange?: (chapterId: string | null) => void;
}

export function HomePage({ pathId, focusedChapterId, onFocusChapterChange }: HomePageProps) {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: progress, isError, isPending, refetch } = useGetApiV1PathsPathId(pathId);
  const { justId, clearJust, unlockedBadgeIds } = useSessionFeedback();
  const showSkeleton = useDelayedPending(isPending, DEFAULT_SKELETON_DELAY_MS);
  const [localChapterId, setLocalChapterId] = React.useState<string | null>(
    focusedChapterId ?? null,
  );

  React.useEffect(() => {
    void pathId;
    setLocalChapterId(focusedChapterId ?? null);
  }, [focusedChapterId, pathId]);

  const effectiveRequestedChapterId =
    focusedChapterId !== undefined ? focusedChapterId : localChapterId;

  const focusSelection = React.useMemo(
    () => (progress ? selectFocusedHomeChapter(progress, effectiveRequestedChapterId) : null),
    [effectiveRequestedChapterId, progress],
  );

  React.useEffect(() => {
    if (focusSelection?.shouldClearSearchParam) {
      setLocalChapterId(null);
      onFocusChapterChange?.(null);
    }
  }, [focusSelection?.shouldClearSearchParam, onFocusChapterChange]);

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
          <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
            Path complete
          </h1>
          <p className="text-graphite mt-1 max-w-[52ch] text-pretty">
            You finished every Step in {progress.path.title} — {chapterCount} {chapterWord} and{" "}
            {progress.totals.total} {stepWord} complete.
          </p>
          <DraftingFrame
            accentRule
            animate
            aria-label="Path completion recap"
            as="section"
            className="mt-6 p-5 md:p-6"
          >
            <dl className="grid grid-cols-[1fr_auto]">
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
          </DraftingFrame>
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

  const chapter = focusSelection?.chapter ?? progress.chapters[0] ?? null;
  const currentStep = focusSelection?.step ?? chapter?.steps[0] ?? null;
  const lede = selectChapterLede(progress, chapter?.id);
  const upNext = selectHomeUpNext(progress, chapter?.id);
  const siblings = selectSiblingFrontiers(progress, chapter?.id);
  const remainingLabel = selectRemainingInChapterLabel(progress, chapter?.id);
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
          <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
            {chapter.title}
          </h1>
          {lede ? <p className="text-graphite mt-1 text-pretty">{lede}</p> : null}
          <SegmentedProgress
            done={chapter.done}
            growIndex={justStep ? chapter.done - 1 : undefined}
            label={`${chapter.title} progress`}
            total={chapter.total}
          />
          {remainingChapterXp > 0 ? (
            <p className="text-pencil mt-1.5 text-xs">
              <span className="font-mono font-medium tracking-normal tabular-nums">
                {remainingChapterXp}
              </span>{" "}
              XP remaining in {chapter.title}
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
          chapterTitle={chapter.title}
          chapterTotal={chapter.total}
          isFirstStep={firstStep}
          pathId={pathId}
          step={currentStep}
        />
        {siblings.length > 0 ? (
          <section aria-label="Also unlocked" className="border-rule mt-6 border-t pt-4">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-ink text-sm font-semibold">Also unlocked</h2>
              <Link
                className="text-pencil hover:text-ink decoration-rule-strong hover:decoration-ink text-xs underline underline-offset-[3px]"
                params={{ pathId }}
                to="/paths/$pathId/plan"
              >
                Skill tree
              </Link>
            </div>
            <div className="divide-rule border-rule divide-y border-y">
              {siblings.map((sibling) => (
                <button
                  key={sibling.chapterId}
                  className="hover:bg-paper-2 flex min-h-[var(--hit)] w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent px-1 py-2.5 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                  onClick={() => {
                    setLocalChapterId(sibling.chapterId);
                    onFocusChapterChange?.(sibling.chapterId);
                  }}
                  type="button"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-ink truncate text-sm font-medium">
                      {sibling.chapterTitle}
                    </div>
                    <div className="text-pencil truncate text-xs">{sibling.stepTitle}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-graphite font-mono text-xs tabular-nums">
                      {sibling.done}/{sibling.total}
                    </span>
                    <span className="text-accent text-xs font-medium">Focus</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : null}
        <ThenList
          pathId={pathId}
          remainingLabel={remainingLabel}
          steps={upNext.steps}
          transitionCue={upNext.transitionCue}
        />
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
