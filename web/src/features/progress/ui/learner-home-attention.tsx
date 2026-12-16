import { Link } from "@tanstack/react-router";
import * as React from "react";
import { type IntakeSummaryData, useActiveIntakes } from "@/features/intakes/api/intakes";
import type {
  HomeAttentionData,
  HomeFailedQuizAttentionData,
  HomePendingChapterSummaryAttentionData,
} from "@/features/progress/api/home";
import { Spinner } from "@/shared/ui/loader";

const MAX_VISIBLE_ATTENTION_ITEMS = 4;

type DraftAttentionState = "failed" | "ready" | "generating" | "clarifying";

const DRAFT_STATE_PRIORITY: Record<DraftAttentionState, number> = {
  failed: 0,
  ready: 1,
  generating: 2,
  clarifying: 3,
};

const GENERATION_STAGE_LABELS: Record<NonNullable<IntakeSummaryData["generationStage"]>, string> = {
  planning_blueprint: "Planning blueprint",
  expanding_chapters: "Expanding Chapters",
  verifying_resources: "Verifying Resources",
  repairing_chapters: "Repairing Chapters",
};

type AttentionQueueItem =
  | { kind: "draft"; intake: IntakeSummaryData; state: DraftAttentionState }
  | { kind: "failed_quiz"; item: HomeFailedQuizAttentionData }
  | { kind: "pending_summary"; item: HomePendingChapterSummaryAttentionData };

function resolveDraftState(intake: IntakeSummaryData): DraftAttentionState {
  if (intake.generationStatus === "failed") return "failed";
  if (intake.generationStatus === "generating") return "generating";
  if (intake.hasDraftPath) return "ready";
  return "clarifying";
}

function formatDraftTitle(intake: IntakeSummaryData): string {
  return intake.topic.trim() || intake.draftPathTitle?.trim() || "Draft Path";
}

function DraftRowIcon({ state }: { state: DraftAttentionState }) {
  if (state === "generating") {
    return <Spinner className="shrink-0" size="sm" tone="accent" />;
  }
  if (state === "failed") {
    return (
      <svg
        aria-hidden="true"
        className="text-alarm size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4.5M12 16h.01" />
      </svg>
    );
  }
  if (state === "ready") {
    return (
      <svg
        aria-hidden="true"
        className="text-pencil size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        <path d="m14 6 4 4" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      className="text-pencil size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M21 12a8 8 0 0 1-8 8H5l-2 2v-6a8 8 0 1 1 18-4Z" />
    </svg>
  );
}

function QuizRetryIcon() {
  return (
    <svg
      aria-hidden="true"
      className="text-pencil size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M4 12a8 8 0 1 0 2.34-5.66L4 8.7" />
      <path d="M4 4v4.7h4.7" />
    </svg>
  );
}

function SummaryDocumentIcon() {
  return (
    <svg
      aria-hidden="true"
      className="text-pencil size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M7 3.5h7l4.5 4.5v12.5H7z" />
      <path d="M14 3.5V8h4.5M10 12.5h5.5M10 16h4" />
    </svg>
  );
}

const ROW_LINK_CLASS =
  "group hover:bg-paper-2 flex min-h-[var(--hit)] flex-col gap-1 px-1 py-3 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:flex-row md:items-center md:justify-between md:gap-4";

function DraftAttentionRow({
  intake,
  state,
}: {
  intake: IntakeSummaryData;
  state: DraftAttentionState;
}) {
  const title = formatDraftTitle(intake);
  const stageLabel = intake.generationStage
    ? GENERATION_STAGE_LABELS[intake.generationStage]
    : "Generating Draft Path…";
  const hasChapterCount =
    intake.generationChaptersTotal !== null && intake.generationChaptersTotal > 0;
  const completedChapters = intake.generationChaptersCompleted ?? 0;

  let actionLabel: string;
  if (state === "failed") {
    actionLabel = "Retry";
  } else if (state === "ready") {
    actionLabel = "Review & start";
  } else if (state === "generating") {
    actionLabel = "View progress";
  } else {
    actionLabel = "Continue Intake";
  }

  return (
    <li>
      <Link className={ROW_LINK_CLASS} search={{ intakeId: intake.id }} to="/new">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <DraftRowIcon state={state} />
          <div className="min-w-0 flex-1">
            <span className="text-ink block truncate text-[15px] leading-[22px] font-medium">
              {title}
            </span>
            {state === "generating" ? (
              <span
                aria-live="polite"
                className="text-graphite block truncate text-xs"
                role="status"
              >
                {stageLabel}
                {hasChapterCount ? (
                  <>
                    {" "}
                    <span className="text-ink font-mono font-medium tracking-normal tabular-nums">
                      {completedChapters}/{intake.generationChaptersTotal}
                    </span>{" "}
                    Chapters
                  </>
                ) : null}
              </span>
            ) : state === "failed" ? (
              <span className="text-alarm block truncate text-xs">
                Draft Path generation failed
              </span>
            ) : state === "ready" ? (
              <span className="text-graphite block truncate text-xs">Draft Path ready</span>
            ) : (
              <span className="text-graphite block truncate text-xs">Draft Path clarifying</span>
            )}
          </div>
        </div>

        <span
          className={
            state === "failed"
              ? "text-alarm shrink-0 pl-[26px] text-xs font-medium whitespace-nowrap underline-offset-[3px] group-hover:underline md:pl-0"
              : state === "ready"
                ? "text-accent shrink-0 pl-[26px] text-xs font-medium whitespace-nowrap underline-offset-[3px] group-hover:underline md:pl-0"
                : "text-graphite group-hover:text-ink shrink-0 pl-[26px] text-xs font-medium whitespace-nowrap underline-offset-[3px] group-hover:underline md:pl-0"
          }
        >
          {actionLabel}
        </span>
      </Link>
    </li>
  );
}

function FailedQuizAttentionRow({ item }: { item: HomeFailedQuizAttentionData }) {
  return (
    <li>
      <Link
        className={ROW_LINK_CLASS}
        params={{ pathId: item.pathId, stepId: item.stepId }}
        to="/paths/$pathId/steps/$stepId"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <QuizRetryIcon />
          <div className="min-w-0 flex-1">
            <span className="text-ink block truncate text-[15px] leading-[22px] font-medium">
              {item.stepTitle}
            </span>
            <span className="text-graphite block truncate text-xs">{item.pathTitle}</span>
          </div>
        </div>

        <span className="text-graphite group-hover:text-ink shrink-0 pl-[26px] text-xs font-medium whitespace-nowrap underline-offset-[3px] group-hover:underline md:pl-0">
          Retry Quiz (last score{" "}
          <span className="font-mono font-medium tracking-normal tabular-nums">
            {item.lastScorePercent}%
          </span>
          )
        </span>
      </Link>
    </li>
  );
}

function PendingSummaryAttentionRow({ item }: { item: HomePendingChapterSummaryAttentionData }) {
  return (
    <li>
      <Link
        className={ROW_LINK_CLASS}
        params={{ pathId: item.pathId }}
        search={{ open: item.chapterId }}
        to="/paths/$pathId/plan"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <SummaryDocumentIcon />
          <div className="min-w-0 flex-1">
            <span className="text-ink block truncate text-[15px] leading-[22px] font-medium">
              {item.chapterTitle}
            </span>
            <span className="text-graphite block truncate text-xs">{item.pathTitle}</span>
          </div>
        </div>

        <span className="text-graphite group-hover:text-ink shrink-0 pl-[26px] text-xs font-medium whitespace-nowrap underline-offset-[3px] group-hover:underline md:pl-0">
          Generate Chapter Summary
        </span>
      </Link>
    </li>
  );
}

export interface LearnerHomeAttentionProps {
  attention: HomeAttentionData;
}

/** Conditional Home action queue merging live Drafts, failed Quiz retries, and pending Chapter Summaries. */
export function LearnerHomeAttention({ attention }: LearnerHomeAttentionProps) {
  const headingId = React.useId();
  // Shares AuthenticatedLayout's active-intakes query cache without adding a duplicate polling timer.
  const { data: activeIntakesData } = useActiveIntakes();

  const items = React.useMemo<AttentionQueueItem[]>(() => {
    const inProgressDrafts = (activeIntakesData?.intakes ?? [])
      .filter((intake) => intake.status === "in_progress")
      .map((intake) => ({
        kind: "draft" as const,
        intake,
        state: resolveDraftState(intake),
      }))
      .sort((a, b) => {
        const priorityDiff = DRAFT_STATE_PRIORITY[a.state] - DRAFT_STATE_PRIORITY[b.state];
        if (priorityDiff !== 0) return priorityDiff;
        const updatedDiff = Date.parse(b.intake.updatedAt) - Date.parse(a.intake.updatedAt);
        if (!Number.isNaN(updatedDiff) && updatedDiff !== 0) return updatedDiff;
        return a.intake.id.localeCompare(b.intake.id);
      });

    const quizItems: AttentionQueueItem[] = attention.failedQuizzes.map((item) => ({
      kind: "failed_quiz",
      item,
    }));

    const summaryItems: AttentionQueueItem[] = attention.pendingChapterSummaries.map((item) => ({
      kind: "pending_summary",
      item,
    }));

    return [...inProgressDrafts, ...quizItems, ...summaryItems].slice(
      0,
      MAX_VISIBLE_ATTENTION_ITEMS,
    );
  }, [activeIntakesData?.intakes, attention.failedQuizzes, attention.pendingChapterSummaries]);

  if (items.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <div className="border-rule flex items-baseline justify-between gap-3 border-b pb-2">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
          Needs attention
        </h2>
      </div>
      <ul className="divide-rule border-rule list-none divide-y border-b p-0">
        {items.map((entry) => {
          if (entry.kind === "draft") {
            return (
              <DraftAttentionRow
                intake={entry.intake}
                key={`draft-${entry.intake.id}`}
                state={entry.state}
              />
            );
          }
          if (entry.kind === "failed_quiz") {
            return (
              <FailedQuizAttentionRow
                item={entry.item}
                key={`quiz-${entry.item.pathId}-${entry.item.stepId}`}
              />
            );
          }
          return (
            <PendingSummaryAttentionRow
              item={entry.item}
              key={`summary-${entry.item.pathId}-${entry.item.chapterId}`}
            />
          );
        })}
      </ul>
    </section>
  );
}
