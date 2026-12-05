import { Link } from "@tanstack/react-router";
import { useIntake } from "@/features/intakes/api/intakes";
import {
  hasParsedContext,
  parseContextFromMessages,
} from "@/features/intakes/model/intake-presets";
import { IntakeSpinner } from "@/features/intakes/ui/intake-loaders";
import { IntakeMessageList } from "@/features/intakes/ui/intake-message-list";
import { IntakePreferencesList } from "@/features/intakes/ui/intake-preferences-list";
import { decodeApiError } from "@/shared/api/contracts";
import { SkeletonBar, SkeletonRegion, useDelayedPending } from "@/shared/ui/skeleton";

export interface OriginalIntakePageProps {
  pathId: string;
  intakeId: string;
}

const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function formatCreatedDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return DATE_FORMATTER.format(parsed);
}

function formatMessageCount(count: number): string {
  return `${count} ${count === 1 ? "message" : "messages"}`;
}

function formatIntakeStatus(status: string): string {
  if (status === "completed") return "Started";
  if (status === "discarded") return "Discarded";
  return "In progress";
}

export function OriginalIntakePage({ pathId, intakeId }: OriginalIntakePageProps) {
  const intakeQuery = useIntake(intakeId);
  const showSkeleton = useDelayedPending(intakeQuery.isPending);

  if (intakeQuery.isError) {
    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          Could not load Original Intake
        </h1>
        <p className="text-graphite mt-2 text-sm text-pretty" role="alert">
          {decodeApiError(intakeQuery.error).message || "This Intake is no longer available."}
        </p>
        <Link
          className="text-accent mt-4 inline-block text-sm font-medium"
          params={{ pathId }}
          to="/paths/$pathId"
        >
          Back to Path
        </Link>
      </main>
    );
  }

  const intake = intakeQuery.data;
  if (!intake) {
    if (!showSkeleton) {
      return <main className="max-w-[var(--column)] min-w-0 flex-1" />;
    }

    return (
      <main className="min-w-0 flex-1">
        <SkeletonRegion label="Loading Original Intake">
          <div className="wide:max-w-none wide:grid-cols-[minmax(0,var(--column))_var(--ledger)] wide:items-start wide:gap-x-12 grid max-w-[var(--column)] grid-cols-1 gap-y-5">
            <div className="border-rule space-y-2.5 border-b pb-4">
              <div className="flex items-center gap-2.5">
                <IntakeSpinner className="text-accent" size="sm" />
                <SkeletonBar className="h-7 w-[42%]" />
              </div>
              <SkeletonBar className="h-3.5 w-[78%]" />
            </div>

            <div className="border-rule wide:col-start-2 wide:row-start-1 wide:row-span-2 wide:w-[var(--ledger)] wide:border-b-0 wide:pb-0 space-y-3 border-b pb-4">
              <SkeletonBar className="h-3 w-24" />
              <SkeletonBar className="h-4 w-[85%]" />
              <div className="wide:grid-cols-1 grid grid-cols-3 gap-3 pt-1">
                <SkeletonBar className="h-4 w-full" />
                <SkeletonBar className="h-4 w-full" />
                <SkeletonBar className="h-4 w-full" />
              </div>
            </div>

            <div className="wide:col-start-1 wide:row-start-2 space-y-4">
              <div className="border-rule flex items-center justify-between border-b pb-2.5">
                <SkeletonBar className="h-4 w-36" />
                <SkeletonBar className="h-3.5 w-16" />
              </div>
              <div className="space-y-2">
                <SkeletonBar className="h-3 w-10" />
                <SkeletonBar className="h-4 w-[86%]" />
                <SkeletonBar className="h-4 w-[62%]" />
              </div>
              <div className="border-rule bg-paper-2 space-y-2 rounded-md border p-3">
                <SkeletonBar className="h-3 w-8" />
                <SkeletonBar className="h-4 w-[74%]" />
              </div>
              <div className="space-y-2">
                <SkeletonBar className="h-3 w-10" />
                <SkeletonBar className="h-4 w-[90%]" />
                <SkeletonBar className="h-4 w-[54%]" />
              </div>
            </div>
          </div>
        </SkeletonRegion>
      </main>
    );
  }

  const parsedContext = parseContextFromMessages(intake.messages);
  const hasSelectedOptions = hasParsedContext(parsedContext);
  const createdLabel = formatCreatedDate(intake.createdAt);

  return (
    <main className="min-w-0 flex-1">
      <div
        className="wide:max-w-none wide:grid-cols-[minmax(0,var(--column))_var(--ledger)] wide:items-start wide:gap-x-12 grid max-w-[var(--column)] grid-cols-1 gap-y-5"
        data-slot="original-intake-layout"
      >
        <header className="border-rule border-b pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
              Original Intake
            </h1>
            <span className="border-rule bg-paper-2 text-graphite rounded-md border px-2 py-0.5 text-xs font-medium">
              Read-only
            </span>
          </div>
          <p className="text-graphite mt-1.5 text-sm text-pretty">
            Your goals and preferences as captured before this Path started.
          </p>
        </header>

        {/* Sticky 240px right rail on wide:; collapses to compact summary strip above transcript below 1120px */}
        <aside
          aria-label="Intake context summary"
          className="border-rule wide:col-start-2 wide:row-start-1 wide:row-span-2 wide:sticky wide:top-10 wide:w-[var(--ledger)] wide:border-b-0 wide:pb-0 border-b pb-4"
        >
          <dl className="space-y-3 wide:space-y-0">
            {intake.topic ? (
              <div className="wide:border-rule wide:border-b wide:pb-3">
                <dt className="text-pencil text-xs">Original prompt</dt>
                <dd className="text-ink mt-1 text-sm font-medium text-pretty">{intake.topic}</dd>
              </div>
            ) : null}

            <div className="wide:grid-cols-1 wide:gap-0 grid grid-cols-3 gap-3">
              <div className="wide:border-rule wide:grid wide:grid-cols-[1fr_auto] wide:items-baseline wide:gap-3 wide:border-b wide:py-[9px] min-w-0">
                <dt className="text-pencil wide:text-graphite wide:text-sm text-xs">Status</dt>
                <dd className="text-ink wide:mt-0 wide:text-right mt-0.5 text-sm font-medium">
                  {formatIntakeStatus(intake.status)}
                </dd>
              </div>

              <div className="wide:border-rule wide:grid wide:grid-cols-[1fr_auto] wide:items-baseline wide:gap-3 wide:border-b wide:py-[9px] min-w-0">
                <dt className="text-pencil wide:text-graphite wide:text-sm text-xs">Created</dt>
                <dd className="text-ink wide:mt-0 wide:text-right mt-0.5 text-sm">
                  <time
                    className="font-mono font-medium tracking-normal tabular-nums"
                    dateTime={intake.createdAt}
                  >
                    {createdLabel}
                  </time>
                </dd>
              </div>

              <div className="wide:border-rule wide:grid wide:grid-cols-[1fr_auto] wide:items-baseline wide:gap-3 wide:border-b wide:py-[9px] min-w-0">
                <dt className="text-pencil wide:text-graphite wide:text-sm text-xs">Messages</dt>
                <dd className="text-ink wide:mt-0 wide:text-right mt-0.5 text-sm">
                  <span className="font-mono font-medium tracking-normal tabular-nums">
                    {intake.messages.length}
                  </span>
                </dd>
              </div>
            </div>

            {hasSelectedOptions ? (
              <div className="wide:pt-4">
                <dt className="text-pencil text-xs">Step 1 preferences</dt>
                <dd className="mt-2">
                  <IntakePreferencesList context={parsedContext} />
                </dd>
              </div>
            ) : null}
          </dl>
        </aside>

        {/* Natural page-scrolling conversation transcript immediately below compact header */}
        <section
          aria-label="Intake conversation"
          className="wide:col-start-1 wide:row-start-2 min-w-0"
          data-slot="original-intake-transcript"
        >
          <div className="border-rule flex items-baseline justify-between gap-3 border-b pb-2.5">
            <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">
              Conversation transcript
            </h2>
            <span className="text-pencil font-mono text-xs font-medium tabular-nums">
              {formatMessageCount(intake.messages.length)}
            </span>
          </div>

          <IntakeMessageList
            autoScroll={false}
            className="pt-4"
            contextMessageId={parsedContext.contextMessageId}
            messages={intake.messages}
            scrollMode="natural"
            showTimestamps
          />
        </section>
      </div>
    </main>
  );
}
