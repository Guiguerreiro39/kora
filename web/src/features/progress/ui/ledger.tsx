import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import type { ProgressTotals } from "@/shared/api/generated/models/progressTotals";
import { cn } from "@/shared/lib/utils";

export interface LedgerProps {
  totals: ProgressTotals;
}

export function Ledger({ totals }: LedgerProps) {
  const { gain } = useSessionFeedback();

  return (
    <aside
      aria-label="Totals"
      className="wide:block sticky top-10 hidden w-[var(--ledger)] flex-none self-start"
    >
      <dl className="grid grid-cols-[1fr_auto]">
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">XP</dt>
        <dd
          className={cn(
            "border-rule border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums",
            gain !== null ? "text-burp" : "text-ink",
          )}
        >
          {totals.xp}
          {gain !== null ? <span className="ml-1.5">+{gain}</span> : null}
        </dd>
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">Roadmap</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.done}/{totals.total}
        </dd>
      </dl>
    </aside>
  );
}
