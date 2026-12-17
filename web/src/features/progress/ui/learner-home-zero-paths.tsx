import { Link, useNavigate } from "@tanstack/react-router";
import { Schema } from "effect";
import * as React from "react";
import {
  type IntakeSummaryData,
  useActiveIntakes,
  useCreateIntake,
} from "@/features/intakes/api/intakes";
import type { HomeData } from "@/features/progress/api/home";
import { WeekStrip } from "@/features/streak/ui/week-strip";
import { decodeApiError } from "@/shared/api/contracts";
import { DEFAULT_TIME_ZONE, formatWeekClose, formatWeekUnit } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { DraftingFrame } from "@/shared/ui/drafting-frame";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  useAppForm,
} from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { Spinner } from "@/shared/ui/loader";
import { type DraftNavStatus, getDraftNavStatus } from "@/shared/ui/quick-switcher";

const TopicFormSchema = Schema.Struct({
  topic: Schema.Trim.pipe(
    Schema.minLength(1, {
      message: () => "Enter a topic or goal to start your Intake.",
    }),
    Schema.maxLength(300, {
      message: () => "Keep your topic under 300 characters.",
    }),
  ),
});

const FIRST_RUN_STEPS = [
  {
    number: "1",
    title: "Clarify your goal",
    description:
      "Answer a few focused questions about your baseline, weekly pace, and target outcome.",
  },
  {
    number: "2",
    title: "Review your Path",
    description:
      "Inspect the Chapters, Steps, and verified Resources in your Draft Path and refine anything before starting.",
  },
  {
    number: "3",
    title: "Study, verify & track",
    description:
      "Work through Study Guides, ask the Tutor, pass Quizzes, and build a steady weekly Streak.",
  },
] as const;

const DRAFT_STATUS_PRIORITY: Record<DraftNavStatus, number> = {
  failed: 0,
  ready: 1,
  generating: 2,
  clarifying: 3,
};

const GENERATION_STAGE_LABELS: Record<NonNullable<IntakeSummaryData["generationStage"]>, string> = {
  planning_blueprint: "Planning blueprint & prerequisites",
  expanding_chapters: "Expanding Chapters & Study Briefs",
  verifying_resources: "Verifying Resource links",
  repairing_chapters: "Repairing Chapter links",
};

function DraftStatusIcon({ status }: { status: DraftNavStatus }) {
  if (status === "clarifying") {
    return (
      <svg
        aria-hidden="true"
        className="text-pencil size-4 shrink-0"
        data-status="clarifying"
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
  if (status === "generating") {
    return <Spinner className="shrink-0" data-status="generating" size="sm" tone="accent" />;
  }
  if (status === "failed") {
    return (
      <svg
        aria-hidden="true"
        className="text-alarm size-4 shrink-0"
        data-status="failed"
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
  return (
    <svg
      aria-hidden="true"
      className="text-accent size-4 shrink-0"
      data-status="ready"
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

function getDraftActionLabel(status: DraftNavStatus): string {
  switch (status) {
    case "failed":
      return "Retry";
    case "ready":
      return "Review & start";
    case "generating":
      return "View progress";
    case "clarifying":
      return "Continue Intake";
  }
}

function ZeroPathsDraftRow({ intake }: { intake: IntakeSummaryData }) {
  const status = getDraftNavStatus(intake);
  const title = intake.topic.trim() || intake.draftPathTitle?.trim() || "Draft Path";
  const stageLabel = intake.generationStage
    ? GENERATION_STAGE_LABELS[intake.generationStage]
    : "Generating Draft Path…";
  const hasChapterProgress =
    status === "generating" &&
    intake.generationChaptersTotal !== null &&
    intake.generationChaptersTotal > 0;
  const chaptersCompleted = intake.generationChaptersCompleted ?? 0;

  return (
    <li>
      <Link
        className="hover:bg-paper-2 flex min-h-[var(--hit)] items-center justify-between gap-4 px-1 py-3.5 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
        search={{ intakeId: intake.id }}
        to="/new"
      >
        <span className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-0.5 shrink-0">
            <DraftStatusIcon status={status} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-ink block truncate text-[15px] leading-[22px] font-medium">
              {title}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              {status === "failed" ? (
                <>
                  <span className="text-alarm font-medium">Failed</span>
                  {intake.generationError ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="border-rule-strong inline-block h-2.5 border-l"
                      />
                      <span className="text-graphite min-w-0 truncate">
                        {intake.generationError}
                      </span>
                    </>
                  ) : null}
                </>
              ) : status === "ready" ? (
                <span className="text-graphite">Ready to review</span>
              ) : status === "generating" ? (
                <>
                  <span className="text-graphite">{stageLabel}</span>
                  {hasChapterProgress ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="border-rule-strong inline-block h-2.5 border-l"
                      />
                      <span className="text-pencil">
                        <span className="font-mono font-medium tracking-normal tabular-nums">
                          {chaptersCompleted}/{intake.generationChaptersTotal}
                        </span>{" "}
                        Chapters
                      </span>
                    </>
                  ) : null}
                </>
              ) : (
                <span className="text-graphite">Clarifying</span>
              )}
            </span>
          </span>
        </span>
        <span
          className={
            status === "failed"
              ? "text-alarm shrink-0 text-xs font-medium whitespace-nowrap"
              : status === "ready"
                ? "text-accent shrink-0 text-xs font-medium whitespace-nowrap"
                : "text-graphite shrink-0 text-xs font-medium whitespace-nowrap"
          }
        >
          {getDraftActionLabel(status)}
        </span>
      </Link>
    </li>
  );
}

function ArchivedHomeLedgerBody({
  home,
  timeZone = DEFAULT_TIME_ZONE,
}: {
  home: HomeData;
  timeZone?: string;
}) {
  const { totals, streak } = home;
  const { weekday, time } = formatWeekClose(streak.weekClosesAt, timeZone);

  return (
    <>
      <dl className="grid grid-cols-[1fr_auto]">
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Total XP</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.xp}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Archived Paths</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.archivedPathCount}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Streak</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right text-sm">
          <span className="font-mono font-medium tracking-normal tabular-nums">
            {streak.current}
          </span>{" "}
          {formatWeekUnit(streak.current)}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Longest Streak</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right text-sm">
          <span className="font-mono font-medium tracking-normal tabular-nums">
            {streak.longest}
          </span>{" "}
          {formatWeekUnit(streak.longest)}
        </dd>
      </dl>

      <div className="mt-6">
        <h2 className="text-ink mb-2 text-sm font-semibold">Last 12 weeks</h2>
        <WeekStrip streak={streak} />
        <p className="text-graphite mt-2 text-sm text-pretty">
          {streak.thisWeekCounted
            ? "This week counts."
            : `Nothing ticked this week yet. Closes ${weekday} ${time}.`}
        </p>
      </div>
    </>
  );
}

export interface LearnerHomeZeroPathsProps {
  home: HomeData;
  firstName: string | null;
  timeZone: string;
}

export function LearnerHomeZeroPaths({ home, firstName, timeZone }: LearnerHomeZeroPathsProps) {
  const navigate = useNavigate();
  const createIntake = useCreateIntake();
  const activeIntakesQuery = useActiveIntakes();
  const draftsHeadingId = React.useId();
  const overviewHeadingId = React.useId();
  const topicInputRef = React.useRef<HTMLInputElement | null>(null);
  const isMountedRef = React.useRef(true);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const hasArchivedPaths = home.totals.archivedPathCount > 0;
  const archivedWord = home.totals.archivedPathCount === 1 ? "Path" : "Paths";

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const sortedDrafts = React.useMemo(() => {
    const items = (activeIntakesQuery.data?.intakes ?? []).filter(
      (intake) => intake.status === "in_progress",
    );
    return items
      .map((intake, index) => ({
        intake,
        index,
        priority: DRAFT_STATUS_PRIORITY[getDraftNavStatus(intake)],
      }))
      .sort((a, b) => a.priority - b.priority || a.index - b.index)
      .map((entry) => entry.intake);
  }, [activeIntakesQuery.data]);

  const heading = hasArchivedPaths
    ? firstName
      ? `Welcome back, ${firstName}`
      : "Home"
    : firstName
      ? `Welcome, ${firstName}`
      : "Start your first Path";

  const form = useAppForm({
    defaultValues: {
      topic: "",
    },
    validators: {
      onSubmit: Schema.standardSchemaV1(TopicFormSchema),
    },
    onSubmitInvalid: () => {
      topicInputRef.current?.focus();
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        const created = await createIntake.mutateAsync(value.topic.trim());
        if (!isMountedRef.current) {
          return;
        }
        await navigate({ to: "/new", search: { intakeId: created.id } });
      } catch (err) {
        if (!isMountedRef.current) {
          return;
        }
        const decoded = decodeApiError(err);
        setSubmitError(decoded.message || "Couldn’t start Intake. Please try again.");
      }
    },
  });

  const mainContent = (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <header className="border-rule border-b pb-6">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
          {heading}
        </h1>
        <p className="text-graphite mt-2 max-w-[52ch] text-pretty">
          {hasArchivedPaths
            ? "You don’t have any active Paths right now. Start a new Path below, or restore an archived Path anytime."
            : "Describe any subject you want to study. Kora clarifies your goal and builds structured Chapters, Study Briefs, Resources, and Quizzes for you."}
        </p>
      </header>

      <DraftingFrame
        accentRule
        animate
        className="mt-6 p-5 md:p-6"
        draftingGrid
        registrationMarks
        tone="paper"
      >
        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void form.handleSubmit();
          }}
        >
          <form.Field name="topic">
            {(field) => (
              <FormField field={field}>
                <FormItem>
                  <FormLabel>What do you want to learn?</FormLabel>
                  <FormControl>
                    <Input
                      autoComplete="off"
                      disabled={createIntake.isPending}
                      maxLength={300}
                      name={field.name}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        if (submitError) {
                          setSubmitError(null);
                        }
                        field.handleChange(event.target.value);
                      }}
                      placeholder="e.g. Conversational Spanish, macroeconomics, watercolor, PostgreSQL…"
                      ref={topicInputRef}
                      value={field.state.value}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              </FormField>
            )}
          </form.Field>

          {submitError ? (
            <div
              className="border-alarm bg-alarm-wash text-alarm rounded-md border px-3 py-2.5 text-sm"
              role="alert"
            >
              {submitError}
            </div>
          ) : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button
              busy={createIntake.isPending}
              className="w-full sm:w-auto"
              type="submit"
              variant="go"
            >
              {createIntake.isPending ? (
                <>
                  <Spinner size="sm" tone="current" />
                  <span>Starting Intake…</span>
                </>
              ) : (
                "Start Intake"
              )}
            </Button>
            <Link
              className="text-graphite hover:text-ink decoration-rule-strong hover:decoration-ink inline-flex min-h-[var(--hit)] items-center justify-center text-sm font-medium underline underline-offset-[3px] transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none sm:min-h-9 sm:justify-start"
              to="/new"
            >
              Customize pace &amp; level first
            </Link>
          </div>
        </form>
      </DraftingFrame>

      {sortedDrafts.length > 0 ? (
        <section aria-labelledby={draftsHeadingId} className="mt-8">
          <div className="border-rule flex items-baseline justify-between gap-3 border-b pb-2">
            <h2
              className="text-ink text-base font-semibold tracking-[-0.01em]"
              id={draftsHeadingId}
            >
              Drafts
            </h2>
            <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
              {sortedDrafts.length}
            </span>
          </div>
          <ul className="divide-rule border-rule list-none divide-y border-b p-0">
            {sortedDrafts.map((intake) => (
              <ZeroPathsDraftRow intake={intake} key={intake.id} />
            ))}
          </ul>
        </section>
      ) : null}

      {hasArchivedPaths ? (
        <>
          <div className="border-rule mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
            <p className="text-graphite text-sm text-pretty">
              <span className="text-ink font-mono font-medium tracking-normal tabular-nums">
                {home.totals.archivedPathCount}
              </span>{" "}
              archived {archivedWord} saved in Settings.
            </p>
            <Button asChild className="max-sm:w-full" variant="line">
              <Link to="/settings">View archived Paths</Link>
            </Button>
          </div>

          <section
            aria-label="Progress summary"
            className="border-rule wide:hidden mt-8 border-t pt-6"
          >
            <ArchivedHomeLedgerBody home={home} timeZone={timeZone} />
          </section>
        </>
      ) : (
        <section aria-labelledby={overviewHeadingId} className="mt-10">
          <h2
            className="text-ink text-base font-semibold tracking-[-0.01em]"
            id={overviewHeadingId}
          >
            How Kora works
          </h2>
          <ol className="border-rule divide-rule mt-3 list-none divide-y border-y p-0">
            {FIRST_RUN_STEPS.map((step) => (
              <li
                className="grid grid-cols-[20px_1fr] items-baseline gap-3 py-3.5"
                key={step.number}
              >
                <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                  {step.number}.
                </span>
                <div className="min-w-0">
                  <p className="text-ink text-sm font-medium">{step.title}</p>
                  <p className="text-graphite mt-0.5 text-sm text-pretty">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );

  if (!hasArchivedPaths) {
    return mainContent;
  }

  return (
    <div className="flex gap-12">
      {mainContent}
      <aside
        aria-label="Ledger"
        className="wide:block sticky top-10 hidden w-[var(--ledger)] flex-none self-start"
      >
        <ArchivedHomeLedgerBody home={home} timeZone={timeZone} />
      </aside>
    </div>
  );
}
