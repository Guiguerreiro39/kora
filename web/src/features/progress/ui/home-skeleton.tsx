import { cn } from "@/shared/lib/utils";
import { SkeletonBar } from "@/shared/ui/skeleton";

const SKELETON_SEGMENTS = Array.from({ length: 12 }, (_, index) => `seg-${index + 1}`);

const SKELETON_ROWS = [
  { id: "row-1", titleWidth: "w-[68%]" },
  { id: "row-2", titleWidth: "w-[54%]" },
  { id: "row-3", titleWidth: "w-[62%]" },
] as const;

export function HomeSkeleton() {
  return (
    <div aria-busy="true" data-slot="home-skeleton">
      <div className="grid gap-[10px]">
        <SkeletonBar className="h-6 w-[52%]" />
        <SkeletonBar className="h-3.5 w-[72%]" />
        <div className="h-1" />
        <div aria-hidden="true" className="grid h-2 auto-cols-fr grid-flow-col gap-[3px]">
          {SKELETON_SEGMENTS.map((segment) => (
            <SkeletonBar key={segment} className="h-full rounded-[1px]" />
          ))}
        </div>
      </div>

      <div
        aria-hidden="true"
        className="border-rule bg-paper-2 mt-6 rounded-md border px-4 py-4 md:px-5 md:py-5"
      >
        <div className="flex items-center justify-between gap-3">
          <SkeletonBar className="h-3.5 w-[44%]" />
          <SkeletonBar className="h-3.5 w-14" />
        </div>
        <SkeletonBar className="mt-3 h-5 w-[66%]" />
        <div className="mt-2.5 space-y-2">
          <SkeletonBar className="h-3 w-[92%]" />
          <SkeletonBar className="h-3 w-[74%]" />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <SkeletonBar className="h-11 w-32 rounded-md md:h-9" />
          <SkeletonBar className="h-4 w-20" />
        </div>
      </div>

      <div aria-hidden="true" className="mt-8">
        <div className="border-rule flex items-baseline justify-between border-b pb-2">
          <SkeletonBar className="h-4 w-28" />
          <SkeletonBar className="h-3 w-20" />
        </div>
        <ul className="list-none p-0">
          {SKELETON_ROWS.map((row) => (
            <li
              key={row.id}
              className="border-rule grid min-h-12 grid-cols-[var(--hit)_28px_1fr_48px] items-center border-b"
            >
              <span className="grid place-items-center">
                <SkeletonBar className="size-[18px]" />
              </span>
              <SkeletonBar className="h-[10px] w-4" />
              <SkeletonBar className={cn("h-[10px]", row.titleWidth)} />
              <SkeletonBar className="h-[10px] w-10" />
            </li>
          ))}
        </ul>
      </div>
      <span className="sr-only">Loading your Path</span>
    </div>
  );
}
