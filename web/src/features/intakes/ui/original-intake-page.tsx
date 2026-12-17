import { Link } from "@tanstack/react-router";
import * as React from "react";
import { type IntakeData, useIntake } from "@/features/intakes/api/intakes";
import { IntakeBriefPanel } from "@/features/intakes/ui/intake-brief-panel";
import { IntakeSpinner } from "@/features/intakes/ui/intake-loaders";
import { IntakeMessageList } from "@/features/intakes/ui/intake-message-list";
import { decodeApiError } from "@/shared/api/contracts";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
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

interface OriginalIntakeDetailsContentProps {
  intake: IntakeData;
  createdLabel: string;
}

function OriginalIntakeDetailsContent({ intake, createdLabel }: OriginalIntakeDetailsContentProps) {
  return (
    <>
      <dl className="space-y-0">
        {intake.topic ? (
          <div className="border-rule border-b pb-3">
            <dt className="text-pencil text-xs">Original prompt</dt>
            <dd className="text-ink mt-1 text-sm font-medium text-pretty">{intake.topic}</dd>
          </div>
        ) : null}

        <div className="border-rule grid min-w-0 grid-cols-[1fr_auto] items-baseline gap-3 border-b py-[9px]">
          <dt className="text-graphite text-sm">Status</dt>
          <dd className="text-ink text-right text-sm font-medium">
            {formatIntakeStatus(intake.status)}
          </dd>
        </div>

        <div className="border-rule grid min-w-0 grid-cols-[1fr_auto] items-baseline gap-3 border-b py-[9px]">
          <dt className="text-graphite text-sm">Created</dt>
          <dd className="text-ink text-right text-sm">
            <time
              className="font-mono font-medium tracking-normal tabular-nums"
              dateTime={intake.createdAt}
            >
              {createdLabel}
            </time>
          </dd>
        </div>

        <div className="border-rule grid min-w-0 grid-cols-[1fr_auto] items-baseline gap-3 border-b py-[9px]">
          <dt className="text-graphite text-sm">Messages</dt>
          <dd className="text-ink text-right text-sm">
            <span className="font-mono font-medium tracking-normal tabular-nums">
              {intake.messages.length}
            </span>
          </dd>
        </div>
      </dl>

      <IntakeBriefPanel brief={intake.brief} className="mt-4" />
    </>
  );
}

export function OriginalIntakePage({ pathId, intakeId }: OriginalIntakePageProps) {
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);

  React.useEffect(() => {
    void intakeId;
    setIsDetailsOpen(false);
  }, [intakeId]);

  const intakeQuery = useIntake(intakeId);
  const intake = intakeQuery.data;
  const isWaitingForIntake = !intake || intake.id !== intakeId;
  const showSkeleton = useDelayedPending(
    !intakeQuery.isError && (intakeQuery.isPending || isWaitingForIntake),
  );

  if (intakeQuery.isError) {
    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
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

  if (isWaitingForIntake) {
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

  const createdLabel = formatCreatedDate(intake.createdAt);

  return (
    <main className="flex min-h-0 flex-1 flex-col" data-viewport-lock="always">
      <div
        className="wide:flex-row wide:gap-12 flex min-h-0 flex-1 flex-col"
        data-slot="original-intake-layout"
      >
        <div className="flex min-h-0 w-full max-w-[var(--column)] flex-1 flex-col">
          <header className="border-rule shrink-0 border-b pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-ink text-xl font-semibold tracking-[-0.025em] text-balance md:text-2xl md:tracking-[-0.03em]">
                  Original Intake
                </h1>
                <span className="border-rule bg-paper-2 text-graphite rounded-md border px-2 py-0.5 text-xs font-medium">
                  Read-only
                </span>
              </div>
              <Button
                className="wide:hidden h-8 shrink-0 px-2.5 text-xs md:h-8 md:px-2.5 md:text-xs"
                onClick={() => setIsDetailsOpen(true)}
                type="button"
                variant="line"
              >
                Intake details
              </Button>
            </div>
            <p className="text-graphite mt-1.5 text-sm text-pretty">
              Your topic, Intake Brief, and conversation as captured before this Path started.
            </p>
          </header>

          {/* Contained scrollable conversation transcript starting at message 1 */}
          <section
            aria-label="Intake conversation"
            className="mt-4 flex min-h-0 flex-1 flex-col"
            data-slot="original-intake-transcript"
          >
            <div className="border-rule flex shrink-0 items-baseline justify-between gap-3 border-b pb-2.5">
              <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">
                Conversation transcript
              </h2>
              <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                {formatMessageCount(intake.messages.length)}
              </span>
            </div>

            <IntakeMessageList
              autoScroll={false}
              className="pt-4 pr-1 pb-4"
              key={intake.id}
              messages={intake.messages}
              scrollMode="contained"
              showTimestamps
            />
          </section>
        </div>

        {/* Independent scrollable 240px right rail on wide:; <1120px uses the Intake details sheet */}
        <aside
          aria-label="Intake context summary"
          className="wide:block wide:min-h-0 wide:w-[var(--ledger)] wide:flex-none wide:overflow-y-auto wide:overscroll-contain hidden"
        >
          <OriginalIntakeDetailsContent createdLabel={createdLabel} intake={intake} />
        </aside>
      </div>

      <Dialog onOpenChange={setIsDetailsOpen} open={isDetailsOpen}>
        <DialogContent
          className="gap-0 overflow-hidden p-0 md:p-0"
          closeLabel="Close intake details"
          variant="sheet"
        >
          <div className="flex h-full min-h-0 flex-col">
            <DialogHeader className="border-rule shrink-0 border-b px-5 pt-5 pb-4 md:px-6 md:pt-6">
              <DialogTitle>Intake details</DialogTitle>
              <DialogDescription>
                Original prompt, metadata, and Intake Brief captured before this Path started.
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 md:px-6 md:py-6">
              <OriginalIntakeDetailsContent createdLabel={createdLabel} intake={intake} />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
