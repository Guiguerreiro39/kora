import { Link } from "@tanstack/react-router";
import { useIntake } from "@/features/intakes/api/intakes";
import {
  hasParsedContext,
  parseContextFromMessages,
} from "@/features/intakes/model/intake-presets";
import { IntakeSpinner } from "@/features/intakes/ui/intake-loaders";
import { IntakeMessageList } from "@/features/intakes/ui/intake-message-list";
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
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <SkeletonRegion label="Loading Original Intake">
          <div className="border-rule space-y-2.5 border-b pb-5 motion-safe:animate-pulse">
            <div className="flex items-center gap-2.5">
              <IntakeSpinner className="text-accent" size="sm" />
              <SkeletonBar className="h-7 w-[42%]" />
            </div>
            <SkeletonBar className="h-3.5 w-[78%]" />
          </div>
          <div className="border-rule grid grid-cols-3 gap-4 border-b py-4 motion-safe:animate-pulse">
            <div className="space-y-1.5">
              <SkeletonBar className="h-3 w-12" />
              <SkeletonBar className="h-4 w-24" />
            </div>
            <div className="space-y-1.5">
              <SkeletonBar className="h-3 w-14" />
              <SkeletonBar className="h-4 w-16" />
            </div>
            <div className="space-y-1.5">
              <SkeletonBar className="h-3 w-12" />
              <SkeletonBar className="h-4 w-20" />
            </div>
          </div>
          <div className="border-rule mt-6 space-y-4 rounded-md border p-4 motion-safe:animate-pulse">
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
        </SkeletonRegion>
      </main>
    );
  }

  const parsedContext = parseContextFromMessages(intake.messages);
  const hasSelectedOptions = hasParsedContext(parsedContext);
  const createdLabel = formatCreatedDate(intake.createdAt);

  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <header className="border-rule border-b pb-5">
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

        {/* Structured Intake context & conversation stats ledger */}
        <dl
          aria-label="Intake context summary"
          className="border-rule mt-4 space-y-3 border-t pt-4"
        >
          {intake.topic ? (
            <div>
              <dt className="text-pencil text-xs">Original prompt</dt>
              <dd className="text-ink mt-0.5 text-base font-medium text-pretty">{intake.topic}</dd>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-pencil text-xs">Created</dt>
              <dd className="text-ink mt-0.5 font-mono text-sm font-medium tabular-nums">
                <time dateTime={intake.createdAt}>{createdLabel}</time>
              </dd>
            </div>
            <div>
              <dt className="text-pencil text-xs">Messages</dt>
              <dd className="text-ink mt-0.5 font-mono text-sm font-medium tabular-nums">
                {intake.messages.length}
              </dd>
            </div>
            <div>
              <dt className="text-pencil text-xs">Status</dt>
              <dd className="text-ink mt-0.5 text-sm font-medium">
                {formatIntakeStatus(intake.status)}
              </dd>
            </div>
          </div>

          {hasSelectedOptions ? (
            <div className="border-rule border-t pt-3">
              <dt className="text-pencil text-xs">Step 1 preferences</dt>
              <dd className="mt-2 flex flex-wrap gap-2">
                {parsedContext.experience ? (
                  <span className="border-rule bg-paper-2 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs">
                    <span className="text-pencil">Experience</span>
                    <span className="text-ink font-medium">{parsedContext.experience}</span>
                  </span>
                ) : null}
                {parsedContext.pace ? (
                  <span className="border-rule bg-paper-2 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs">
                    <span className="text-pencil">Weekly pace</span>
                    <span className="text-ink font-mono font-medium tabular-nums">
                      {parsedContext.pace}
                    </span>
                  </span>
                ) : null}
                {parsedContext.focus ? (
                  <span className="border-rule bg-paper-2 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs">
                    <span className="text-pencil">Learning focus</span>
                    <span className="text-ink font-medium">{parsedContext.focus}</span>
                  </span>
                ) : null}
              </dd>
            </div>
          ) : null}
        </dl>
      </header>

      {/* Bounded scrollable conversation transcript */}
      <section
        aria-label="Intake conversation"
        className="border-rule mt-6 flex min-h-0 flex-col rounded-md border"
        data-slot="original-intake-transcript"
      >
        <div className="border-rule bg-paper-2 flex items-center justify-between gap-3 border-b px-4 py-2.5 text-xs">
          <span className="text-ink font-medium">Conversation transcript</span>
          <span className="text-pencil font-mono font-medium tabular-nums">
            {formatMessageCount(intake.messages.length)}
          </span>
        </div>

        <IntakeMessageList
          className="max-h-[min(60dvh,560px)] p-4"
          contextMessageId={parsedContext.contextMessageId}
          messages={intake.messages}
          showTimestamps
        />
      </section>
    </main>
  );
}
