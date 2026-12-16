import { Link } from "@tanstack/react-router";
import * as React from "react";
import type { HomeRecentActivityItemData } from "@/features/progress/api/home";
import { formatActivityTimestamp } from "@/shared/lib/format";

function ActivityGlyph({ kind }: { kind: HomeRecentActivityItemData["kind"] }) {
  switch (kind) {
    case "completed_step":
      return (
        <svg
          aria-hidden="true"
          className="text-accent mt-0.5 size-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
          viewBox="0 0 24 24"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      );
    case "earned_badge":
      return (
        <svg
          aria-hidden="true"
          className="text-accent mt-0.5 size-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
          viewBox="0 0 24 24"
        >
          <circle cx="12" cy="9" r="5" />
          <path d="M9.2 13.4 8 21l4-2.2L16 21l-1.2-7.6" />
        </svg>
      );
    case "updated_note":
      return (
        <svg
          aria-hidden="true"
          className="text-graphite mt-0.5 size-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
          viewBox="0 0 24 24"
        >
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
          <path d="M14 3v5h5" />
          <path d="M9 13h6" />
          <path d="M9 17h4" />
        </svg>
      );
    case "failed_quiz":
      return (
        <svg
          aria-hidden="true"
          className="text-graphite mt-0.5 size-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
          viewBox="0 0 24 24"
        >
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      );
  }
}

function ActivityRowContent({
  item,
  timeZone,
}: {
  item: HomeRecentActivityItemData;
  timeZone: string;
}) {
  const subjectTitle = item.kind === "earned_badge" ? item.badgeTitle : item.stepTitle;
  const formattedTime = formatActivityTimestamp(item.occurredAt, timeZone);

  return (
    <div className="flex items-start gap-2.5">
      <ActivityGlyph kind={item.kind} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-ink min-w-0 flex-1 truncate text-sm leading-[20px] font-medium">
            {subjectTitle}
          </span>
          <time
            className="text-pencil shrink-0 font-mono text-xs font-medium tracking-normal whitespace-nowrap tabular-nums"
            dateTime={item.occurredAt}
          >
            {formattedTime}
          </time>
        </div>

        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-[16px]">
          {item.kind === "completed_step" ? (
            <>
              <span className="text-graphite">
                {item.method === "quiz" ? "Passed Quiz" : "Completed Step"}
              </span>
              <span aria-hidden="true" className="border-rule-strong inline-block h-2.5 border-l" />
              <span className="text-accent font-medium whitespace-nowrap">
                <span className="font-mono tracking-normal tabular-nums">+{item.xp}</span> XP
              </span>
            </>
          ) : item.kind === "earned_badge" ? (
            <span className="text-graphite">Earned Badge</span>
          ) : item.kind === "updated_note" ? (
            <span className="text-graphite">Updated Note</span>
          ) : (
            <span className="text-graphite">
              Quiz attempt (
              <span className="text-ink font-mono font-medium tracking-normal tabular-nums">
                {item.scorePercent}%
              </span>
              )
            </span>
          )}
          <span aria-hidden="true" className="border-rule-strong inline-block h-2.5 border-l" />
          <span className="text-pencil min-w-0 truncate">{item.pathTitle}</span>
        </div>
      </div>
    </div>
  );
}

const ROW_LINK_CLASS =
  "hover:bg-paper-2 block min-h-[var(--hit)] px-1 py-3 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none";

function ActivityRow({ item, timeZone }: { item: HomeRecentActivityItemData; timeZone: string }) {
  if (item.kind === "earned_badge") {
    return (
      <li>
        <Link
          className={ROW_LINK_CLASS}
          params={{ pathId: item.pathId }}
          to="/paths/$pathId/badges"
        >
          <ActivityRowContent item={item} timeZone={timeZone} />
        </Link>
      </li>
    );
  }

  if (item.kind === "updated_note") {
    return (
      <li>
        <Link
          className={ROW_LINK_CLASS}
          params={{ pathId: item.pathId, stepId: item.stepId }}
          search={{ tab: "notes" }}
          to="/paths/$pathId/steps/$stepId"
        >
          <ActivityRowContent item={item} timeZone={timeZone} />
        </Link>
      </li>
    );
  }

  return (
    <li>
      <Link
        className={ROW_LINK_CLASS}
        params={{ pathId: item.pathId, stepId: item.stepId }}
        to="/paths/$pathId/steps/$stepId"
      >
        <ActivityRowContent item={item} timeZone={timeZone} />
      </Link>
    </li>
  );
}

function activityKey(item: HomeRecentActivityItemData, index: number): string {
  switch (item.kind) {
    case "earned_badge":
      return `${item.kind}:${item.pathId}:${item.badgeId}:${item.occurredAt}`;
    case "failed_quiz":
      return `${item.kind}:${item.pathId}:${item.stepId}:${item.occurredAt}:${index}`;
    default:
      return `${item.kind}:${item.pathId}:${item.stepId}:${item.occurredAt}`;
  }
}

export function LearnerHomeActivity({
  items,
  timeZone,
}: {
  items: readonly HomeRecentActivityItemData[];
  timeZone: string;
}) {
  const headingId = React.useId();

  if (items.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <div className="border-rule flex items-baseline justify-between gap-3 border-b pb-2">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
          Recent activity
        </h2>
      </div>
      <ul className="divide-rule border-rule list-none divide-y border-b p-0">
        {items.map((item, index) => (
          <ActivityRow item={item} key={activityKey(item, index)} timeZone={timeZone} />
        ))}
      </ul>
    </section>
  );
}
