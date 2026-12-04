import { Link } from "@tanstack/react-router";
import { useIntake } from "@/features/intakes/api/intakes";
import { decodeApiError } from "@/shared/api/contracts";

export interface OriginalIntakePageProps {
  pathId: string;
  intakeId: string;
}

export function OriginalIntakePage({ pathId, intakeId }: OriginalIntakePageProps) {
  const intakeQuery = useIntake(intakeId);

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
    return (
      <main aria-busy="true" className="max-w-[var(--column)] min-w-0 flex-1">
        <p className="text-graphite text-sm">Loading Original Intake…</p>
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
