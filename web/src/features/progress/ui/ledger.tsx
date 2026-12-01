import { RoadmapSummary } from "@/features/progress/ui/roadmap-summary";
import type { ProgressTotals } from "@/shared/api/generated/models/progressTotals";

export interface LedgerProps {
  totals: ProgressTotals;
}

export function Ledger({ totals }: LedgerProps) {
  return (
    <aside
      aria-label="Totals"
      className="wide:block sticky top-10 hidden w-[var(--ledger)] flex-none self-start"
    >
      <dl className="grid grid-cols-[1fr_auto]">
        <dt className="border-rule text-graphite border-b py-[9px] text-sm">XP</dt>
        <dd className="border-rule text-ink border-b py-[9px] text-right font-mono text-sm font-medium tracking-normal tabular-nums">
          {totals.xp}
        </dd>
      </dl>
      <RoadmapSummary totals={totals} variant="ledger" />
    </aside>
  );
}
