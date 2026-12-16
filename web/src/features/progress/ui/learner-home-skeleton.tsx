import { SkeletonBar } from "@/shared/ui/skeleton";

const SKELETON_PATH_ROWS = [
  { id: "path-row-1", titleWidth: "w-[56%]", subWidth: "w-[44%]" },
  { id: "path-row-2", titleWidth: "w-[48%]", subWidth: "w-[38%]" },
] as const;

const SKELETON_LEDGER_ROWS = ["l-1", "l-2", "l-3", "l-4", "l-5", "l-6"] as const;

export function LearnerHomeSkeleton() {
  return (
    <div aria-busy="true" className="flex gap-12" data-slot="learner-home-skeleton">
      <div className="max-w-[var(--column)] min-w-0 flex-1">
        <div aria-hidden="true" className="grid gap-2.5">
          <SkeletonBar className="h-7 w-[46%]" />
          <SkeletonBar className="h-4 w-[68%]" />
        </div>

        <div aria-hidden="true" className="mt-6">
          <SkeletonBar className="mb-2.5 h-4 w-32" />
          <div className="border-rule bg-paper-2 rounded-md border px-4 py-4 md:px-5 md:py-5">
            <div className="flex items-center justify-between gap-3">
              <SkeletonBar className="h-3.5 w-[52%]" />
              <SkeletonBar className="h-3.5 w-14" />
            </div>
            <SkeletonBar className="mt-3 h-1 w-full rounded-[1px]" />
            <SkeletonBar className="mt-3.5 h-5 w-[64%]" />
            <div className="mt-2 space-y-1.5">
              <SkeletonBar className="h-3.5 w-[90%]" />
              <SkeletonBar className="h-3.5 w-[72%]" />
            </div>
            <div className="mt-4 flex items-center gap-3">
              <SkeletonBar className="h-11 w-32 rounded-md md:h-9" />
              <SkeletonBar className="h-11 w-24 rounded-md md:h-9" />
            </div>
          </div>
        </div>

        <div aria-hidden="true" className="mt-8">
          <div className="border-rule flex items-baseline justify-between border-b pb-2">
            <SkeletonBar className="h-4 w-24" />
            <SkeletonBar className="h-3.5 w-20" />
          </div>
          <ul className="divide-rule border-rule list-none divide-y border-b p-0">
            {SKELETON_PATH_ROWS.map((row) => (
              <li key={row.id} className="py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <SkeletonBar className={`h-4 ${row.titleWidth}`} />
                  <SkeletonBar className="h-3.5 w-20" />
                </div>
                <SkeletonBar className="mt-2 h-1 w-full rounded-[2px]" />
                <SkeletonBar className={`mt-2 h-3 ${row.subWidth}`} />
              </li>
            ))}
          </ul>
        </div>
        <span className="sr-only">Loading Home</span>
      </div>

      <div
        aria-hidden="true"
        className="wide:block sticky top-10 hidden w-[var(--ledger)] flex-none self-start"
      >
        <div className="divide-rule border-rule divide-y border-b">
          {SKELETON_LEDGER_ROWS.map((id) => (
            <div key={id} className="flex items-center justify-between py-[11px]">
              <SkeletonBar className="h-3.5 w-24" />
              <SkeletonBar className="h-3.5 w-12" />
            </div>
          ))}
        </div>
        <div className="mt-6">
          <SkeletonBar className="mb-2 h-3.5 w-24" />
          <SkeletonBar className="h-5 w-full rounded-[2px]" />
          <SkeletonBar className="mt-2 h-3.5 w-[80%]" />
        </div>
      </div>
    </div>
  );
}
