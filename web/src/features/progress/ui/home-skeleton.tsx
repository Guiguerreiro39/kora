import { cn } from "@/shared/lib/utils";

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
        <div className="bg-rule h-6 w-[52%] rounded-[2px] motion-safe:animate-pulse" />
        <div className="bg-rule h-3.5 w-[72%] rounded-[2px] motion-safe:animate-pulse" />
        <div className="h-1" />
        <div aria-hidden="true" className="grid h-2 auto-cols-fr grid-flow-col gap-[3px]">
          {SKELETON_SEGMENTS.map((segment) => (
            <div key={segment} className="bg-rule rounded-[1px] motion-safe:animate-pulse" />
          ))}
        </div>
      </div>

      <div
        aria-hidden="true"
        className="border-rule bg-paper-2 mt-6 rounded-md border px-4 py-4 md:px-5 md:py-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="bg-rule h-3.5 w-[44%] rounded-[2px] motion-safe:animate-pulse" />
          <div className="bg-rule h-3.5 w-14 rounded-[2px] motion-safe:animate-pulse" />
        </div>
        <div className="bg-rule mt-3 h-5 w-[66%] rounded-[2px] motion-safe:animate-pulse" />
        <div className="mt-2.5 space-y-2">
          <div className="bg-rule h-3 w-[92%] rounded-[2px] motion-safe:animate-pulse" />
          <div className="bg-rule h-3 w-[74%] rounded-[2px] motion-safe:animate-pulse" />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <div className="bg-rule h-11 w-32 rounded-md motion-safe:animate-pulse md:h-9" />
          <div className="bg-rule h-4 w-20 rounded-[2px] motion-safe:animate-pulse" />
        </div>
      </div>

      <div aria-hidden="true" className="mt-8">
        <div className="border-rule flex items-baseline justify-between border-b pb-2">
          <div className="bg-rule h-4 w-28 rounded-[2px] motion-safe:animate-pulse" />
          <div className="bg-rule h-3 w-20 rounded-[2px] motion-safe:animate-pulse" />
        </div>
        <ul className="list-none p-0">
          {SKELETON_ROWS.map((row) => (
            <li
              key={row.id}
              className="border-rule grid min-h-12 grid-cols-[var(--hit)_28px_1fr_48px] items-center border-b"
            >
              <span className="grid place-items-center">
                <span className="bg-rule block size-[18px] rounded-[2px] motion-safe:animate-pulse" />
              </span>
              <span className="bg-rule block h-[10px] w-4 rounded-[2px] motion-safe:animate-pulse" />
              <span
                className={cn(
                  "bg-rule block h-[10px] rounded-[2px] motion-safe:animate-pulse",
                  row.titleWidth,
                )}
              />
              <span className="bg-rule block h-[10px] w-10 rounded-[2px] motion-safe:animate-pulse" />
            </li>
          ))}
        </ul>
      </div>
      <span className="sr-only">Loading your Path</span>
    </div>
  );
}
