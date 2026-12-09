import { useAiQuotas } from "@/features/settings/api/ai-quotas";
import { SkeletonBar, SkeletonRegion, useDelayedPending } from "@/shared/ui/skeleton";

const SKELETON_ROWS = [
  { id: "intake", labelWidth: "w-32", ratioWidth: "w-10" },
  { id: "draft", labelWidth: "w-40", ratioWidth: "w-10" },
  { id: "quiz", labelWidth: "w-28", ratioWidth: "w-10" },
  { id: "summary", labelWidth: "w-36", ratioWidth: "w-10" },
  { id: "study-guide", labelWidth: "w-28", ratioWidth: "w-10" },
  { id: "step-tutor", labelWidth: "w-32", ratioWidth: "w-10" },
] as const;

function formatWindowLabel(windowMinutes: number): string {
  if (windowMinutes % 60 === 0) {
    const hours = windowMinutes / 60;
    return hours === 1 ? "rolling 1-hour window" : `rolling ${hours}-hour window`;
  }
  return `rolling ${windowMinutes}-minute window`;
}

function formatResetAt(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AiQuotasSection() {
  const quotasQuery = useAiQuotas();
  const showSkeleton = useDelayedPending(quotasQuery.isPending);
  const data = quotasQuery.data;

  return (
    <section className="border-rule border-t pt-6">
      <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">AI usage</h2>
      <p className="text-graphite mt-1 text-sm text-pretty">
        {data
          ? `Per-Learner generation limits measured over a ${formatWindowLabel(data.windowMinutes)}.`
          : "Per-Learner generation limits measured over a rolling window."}
      </p>

      {quotasQuery.isPending ? (
        showSkeleton ? (
          <SkeletonRegion
            className="border-rule mt-4 divide-y divide-[var(--rule)] border-t"
            label="Loading AI usage…"
          >
            {SKELETON_ROWS.map((row) => (
              <div className="py-3" key={row.id}>
                <div className="flex items-center justify-between gap-3">
                  <SkeletonBar className={`h-4 ${row.labelWidth}`} />
                  <SkeletonBar className={`h-3.5 ${row.ratioWidth}`} />
                </div>
                <SkeletonBar className="mt-2 h-[2px] w-full rounded-[1px]" />
              </div>
            ))}
          </SkeletonRegion>
        ) : null
      ) : quotasQuery.isError ? (
        <p className="text-alarm mt-4 text-sm" role="alert">
          Could not load AI usage quotas.
        </p>
      ) : data ? (
        <ul className="border-rule mt-4 divide-y divide-[var(--rule)] border-t">
          {data.quotas.map((item) => {
            const percent =
              item.limit > 0 ? Math.min(100, Math.round((item.used / item.limit) * 100)) : 0;
            const exhausted = item.remaining === 0;

            return (
              <li className="py-3" key={item.operation}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-ink text-sm font-medium">{item.label}</span>
                  <span
                    className={
                      exhausted
                        ? "text-alarm font-mono text-xs font-medium tabular-nums"
                        : "text-pencil font-mono text-xs font-medium tabular-nums"
                    }
                  >
                    {item.used}/{item.limit}
                  </span>
                </div>

                <div
                  aria-hidden="true"
                  className="bg-rule mt-2 h-[2px] w-full overflow-hidden rounded-[1px]"
                >
                  <div
                    className={exhausted ? "bg-alarm h-full" : "bg-accent h-full"}
                    style={{ width: `${percent}%` }}
                  />
                </div>

                {item.resetAt ? (
                  <p className="text-pencil mt-1.5 text-xs">
                    {exhausted ? "Limit reached. Next slot opens " : "Oldest usage expires "}
                    <span className="font-mono tabular-nums">{formatResetAt(item.resetAt)}</span>.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
