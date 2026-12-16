import { Link } from "@tanstack/react-router";
import * as React from "react";
import { useAuthSession } from "@/features/auth/api/session";
import {
  type HomeContinueStudyingData,
  type HomePathSummaryData,
  useLearnerHome,
} from "@/features/progress/api/home";
import { LearnerHomeActivity } from "@/features/progress/ui/learner-home-activity";
import { LearnerHomeAttention } from "@/features/progress/ui/learner-home-attention";
import {
  LearnerHomeInlineLedger,
  LearnerHomeLedger,
} from "@/features/progress/ui/learner-home-ledger";
import { LearnerHomeSkeleton } from "@/features/progress/ui/learner-home-skeleton";
import { LearnerHomeZeroPaths } from "@/features/progress/ui/learner-home-zero-paths";
import { LoadError } from "@/features/progress/ui/load-error";
import { SegmentedProgress } from "@/features/progress/ui/segmented-progress";
import { DEFAULT_TIME_ZONE, formatWeekClose } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { DEFAULT_SKELETON_DELAY_MS, useDelayedPending } from "@/shared/ui/skeleton";

const MAIN_COLUMN_CLASS = "max-w-[var(--column)] min-w-0 flex-1";

function extractFirstName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.split(/\s+/)[0] ?? null;
}

function summarizeStudyBrief(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
}

function ContinueStudyingBand({ target }: { target: HomeContinueStudyingData }) {
  const headingId = React.useId();
  const briefExcerpt = target.studyBriefMarkdown
    ? summarizeStudyBrief(target.studyBriefMarkdown)
    : "";
  const isQuizStep = target.completionMode === "quiz";

  return (
    <section aria-labelledby={headingId} className="mt-6">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-ink text-sm font-semibold" id={headingId}>
          Continue studying
        </h2>
        {target.openBranchCount >= 2 ? (
          <Link
            className="text-graphite hover:text-ink decoration-rule-strong hover:decoration-ink text-xs underline underline-offset-[3px]"
            params={{ pathId: target.pathId }}
            to="/paths/$pathId/plan"
          >
            {target.openBranchCount} parallel Branches open
          </Link>
        ) : null}
      </div>

      <div className="bg-accent-wash border-rule rounded-md border px-4 py-4 md:px-5 md:py-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <span className="text-accent font-medium">{target.pathTitle}</span>
            <span aria-hidden="true" className="border-rule-strong inline-block h-3 border-l" />
            <span className="text-graphite">{target.chapterTitle}</span>
            <span aria-hidden="true" className="border-rule-strong inline-block h-3 border-l" />
            <span className="text-graphite">{isQuizStep ? "Quiz" : "Hands-on"}</span>
          </div>
          <span className="text-accent font-medium whitespace-nowrap">
            <span className="font-mono tracking-normal tabular-nums">+{target.xp}</span> XP
          </span>
        </div>

        <SegmentedProgress
          className="mt-2.5"
          compact
          done={target.chapterDone}
          label={`${target.chapterTitle} progress`}
          total={target.chapterTotal}
        />

        <h3 className="text-ink mt-3 text-lg font-semibold tracking-[-0.01em] text-balance">
          <Link
            className="text-ink decoration-rule-strong no-underline underline-offset-[3px] hover:underline"
            params={{ pathId: target.pathId, stepId: target.stepId }}
            to="/paths/$pathId/steps/$stepId"
          >
            {target.stepTitle}
          </Link>
        </h3>

        {briefExcerpt ? (
          <p className="text-graphite mt-1.5 line-clamp-3 text-sm leading-[20px] text-pretty">
            {briefExcerpt}
          </p>
        ) : null}

        <div className="mt-4 flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
          <Button asChild className="shrink-0 max-md:w-full" variant="go">
            <Link
              params={{ pathId: target.pathId, stepId: target.stepId }}
              to="/paths/$pathId/steps/$stepId"
            >
              Continue Step
            </Link>
          </Button>
          <Button asChild className="shrink-0 max-md:w-full" variant="line">
            <Link params={{ pathId: target.pathId }} to="/paths/$pathId">
              Open Path
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

function AllActivePathsCompleteBand({
  activePathCount,
  activeStepsDone,
  activeBadgesEarned,
  activeBadgesTotal,
  firstPathId,
}: {
  activePathCount: number;
  activeStepsDone: number;
  activeBadgesEarned: number;
  activeBadgesTotal: number;
  firstPathId: string | undefined;
}) {
  const headingId = React.useId();
  const pathWord = activePathCount === 1 ? "Path" : "Paths";
  const stepWord = activeStepsDone === 1 ? "Step" : "Steps";

  return (
    <section aria-labelledby={headingId} className="mt-6">
      <div className="bg-accent-wash border-rule rounded-md border px-4 py-4 md:px-5 md:py-5">
        <h2
          className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance"
          id={headingId}
        >
          All active Paths complete
        </h2>
        <p className="text-graphite mt-1.5 max-w-[54ch] text-sm text-pretty">
          Every Step across your{" "}
          <span className="text-ink font-mono font-medium tabular-nums">{activePathCount}</span>{" "}
          active {pathWord} is finished —{" "}
          <span className="text-ink font-mono font-medium tabular-nums">{activeStepsDone}</span>{" "}
          {stepWord} complete and{" "}
          <span className="text-ink font-mono font-medium tabular-nums">
            {activeBadgesEarned}/{activeBadgesTotal}
          </span>{" "}
          Badges earned.
        </p>
        <div className="mt-4 flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
          <Button asChild className="shrink-0 max-md:w-full" variant="go">
            <Link to="/new">Start a new Path</Link>
          </Button>
          {firstPathId ? (
            <Button asChild className="shrink-0 max-md:w-full" variant="line">
              <Link params={{ pathId: firstPathId }} to="/paths/$pathId/plan">
                Review Chapter Summaries
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function PathListRow({ path }: { path: HomePathSummaryData }) {
  const percent = path.total > 0 ? Math.round((path.done / path.total) * 100) : 0;
  const isComplete = path.total > 0 && path.done >= path.total;

  return (
    <li>
      <Link
        className="hover:bg-paper-2 block min-h-[var(--hit)] px-1 py-3.5 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
        params={{ pathId: path.id }}
        to="/paths/$pathId"
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-ink min-w-0 flex-1 truncate text-[15px] leading-[22px] font-medium">
            {path.title}
          </span>
          <span className="flex shrink-0 items-baseline gap-3 text-xs whitespace-nowrap">
            <span className="text-graphite font-mono font-medium tracking-normal tabular-nums">
              {path.done}/{path.total}
            </span>
            <span className="text-pencil font-mono font-medium tracking-normal tabular-nums">
              {path.xp} XP
            </span>
          </span>
        </div>

        <div
          aria-label={`${path.title} progress`}
          aria-valuemax={Math.max(1, path.total)}
          aria-valuemin={0}
          aria-valuenow={path.done}
          className="bg-rule mt-2 h-1 w-full overflow-hidden rounded-[2px]"
          role="progressbar"
        >
          <span className="bg-accent block h-full" style={{ width: `${percent}%` }} />
        </div>

        <div className="mt-1.5 flex items-baseline justify-between gap-3 text-xs">
          <span className="text-graphite min-w-0 flex-1 truncate">
            {isComplete || !path.currentStepTitle ? "Complete" : `Next: ${path.currentStepTitle}`}
          </span>
          {!isComplete && path.openBranchCount >= 2 ? (
            <span className="text-pencil shrink-0 whitespace-nowrap">
              {path.openBranchCount} parallel Branches open
            </span>
          ) : null}
        </div>
      </Link>
    </li>
  );
}

export function LearnerHomePage() {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? DEFAULT_TIME_ZONE;
  const { data: home, isError, isPending, refetch } = useLearnerHome();
  const showSkeleton = useDelayedPending(isPending, DEFAULT_SKELETON_DELAY_MS);
  const pathsHeadingId = React.useId();

  if (isError) {
    return (
      <main className={MAIN_COLUMN_CLASS}>
        <LoadError
          onReload={() => {
            void refetch();
          }}
          title="Couldn’t load Home"
        />
      </main>
    );
  }

  if (isPending || !home) {
    return showSkeleton ? <LearnerHomeSkeleton /> : <main className={MAIN_COLUMN_CLASS} />;
  }

  const firstName = extractFirstName(user?.name);

  if (home.totals.activePathCount === 0) {
    return <LearnerHomeZeroPaths firstName={firstName} home={home} timeZone={timeZone} />;
  }

  const heading = firstName ? `Welcome back, ${firstName}` : "Home";
  const { weekday, time } = formatWeekClose(home.streak.weekClosesAt, timeZone);
  const stepsThisWeek = home.totals.stepsCompletedThisWeek;

  return (
    <div className="flex gap-12">
      <main className={MAIN_COLUMN_CLASS}>
        <header>
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            {heading}
          </h1>
          <p className="text-graphite mt-1 text-sm text-pretty">
            {home.streak.thisWeekCounted ? (
              stepsThisWeek > 0 ? (
                <>
                  <span className="text-ink font-mono font-medium tracking-normal tabular-nums">
                    {stepsThisWeek}
                  </span>{" "}
                  {stepsThisWeek === 1 ? "Step" : "Steps"} completed this week — this week counts
                  toward your Streak.
                </>
              ) : (
                "This week counts toward your Streak."
              )
            ) : (
              <>
                Complete{" "}
                <span className="text-ink font-mono font-medium tracking-normal tabular-nums">
                  1
                </span>{" "}
                Step before {weekday} {time} to count this week.
              </>
            )}
          </p>
        </header>

        {home.continueStudying ? (
          <ContinueStudyingBand target={home.continueStudying} />
        ) : home.allActivePathsComplete ? (
          <AllActivePathsCompleteBand
            activeBadgesEarned={home.totals.activeBadgesEarned}
            activeBadgesTotal={home.totals.activeBadgesTotal}
            activePathCount={home.totals.activePathCount}
            activeStepsDone={home.totals.activeStepsDone}
            firstPathId={home.paths[0]?.id}
          />
        ) : null}

        <LearnerHomeAttention attention={home.attention} />

        <section aria-labelledby={pathsHeadingId} className="mt-8">
          <div className="border-rule flex items-baseline justify-between gap-3 border-b pb-2">
            <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={pathsHeadingId}>
              Your Paths
            </h2>
            <Link
              className="text-graphite hover:text-ink decoration-rule-strong hover:decoration-ink text-sm font-medium underline underline-offset-[3px]"
              to="/new"
            >
              + New Path
            </Link>
          </div>
          <ul className="divide-rule border-rule list-none divide-y border-b p-0">
            {home.paths.map((path) => (
              <PathListRow key={path.id} path={path} />
            ))}
          </ul>
        </section>

        <LearnerHomeActivity items={home.recentActivity} timeZone={timeZone} />

        <LearnerHomeInlineLedger home={home} timeZone={timeZone} />
      </main>

      <LearnerHomeLedger home={home} timeZone={timeZone} />
    </div>
  );
}
