import { Link } from "@tanstack/react-router";
import { useIntake } from "@/features/intakes/api/intakes";
import { decodeApiError } from "@/shared/api/contracts";
import { SkeletonBar, SkeletonRegion, useDelayedPending } from "@/shared/ui/skeleton";

export interface OriginalIntakePageProps {
  pathId: string;
  intakeId: string;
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
          <div className="border-rule space-y-2.5 border-b pb-5">
            <SkeletonBar className="h-7 w-[42%]" />
            <SkeletonBar className="h-3.5 w-[78%]" />
          </div>
          <div className="divide-y divide-[var(--rule)]">
            <div className="space-y-2 py-4">
              <SkeletonBar className="h-3 w-10" />
              <SkeletonBar className="h-4 w-[86%]" />
              <SkeletonBar className="h-4 w-[62%]" />
            </div>
            <div className="space-y-2 py-4">
              <SkeletonBar className="h-3 w-8" />
              <SkeletonBar className="h-4 w-[74%]" />
            </div>
            <div className="space-y-2 py-4">
              <SkeletonBar className="h-3 w-10" />
              <SkeletonBar className="h-4 w-[90%]" />
              <SkeletonBar className="h-4 w-[54%]" />
            </div>
          </div>
        </SkeletonRegion>
      </main>
    );
  }

  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <header className="border-rule border-b pb-5">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          Original Intake
        </h1>
        <p className="text-graphite mt-1 text-sm text-pretty">
          {intake.topic ? `${intake.topic} — ` : ""}
          Your goals and constraints as captured before this Path started. This record is read-only.
        </p>
      </header>

      <ol aria-label="Intake conversation" className="divide-y divide-[var(--rule)]">
        {intake.messages.map((msg) => (
          <li className="py-3.5" key={msg.id}>
            <div
              className={
                msg.role === "assistant"
                  ? "text-accent text-xs font-medium"
                  : "text-pencil text-xs font-medium"
              }
            >
              {msg.role === "assistant" ? "Kora" : "You"}
            </div>
            <p className="text-ink mt-1 text-base text-pretty whitespace-pre-wrap">{msg.content}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
