import { cn } from "@/shared/lib/utils";

const SKELETON_SEGMENTS = Array.from({ length: 28 }, (_, index) => `seg-${index + 1}`);

const SKELETON_ROWS = [
  { id: "row-1", titleWidth: "w-[70%]" },
  { id: "row-2", titleWidth: "w-[52%]" },
  { id: "row-3", titleWidth: "w-[64%]" },
] as const;

export function HomeSkeleton() {
  return (
    <div aria-busy="true">
      <div className="grid gap-[10px]">
        <div className="bg-rule h-5 w-[55%] rounded-[2px]" />
        <div className="bg-rule h-[10px] w-[35%] rounded-[2px]" />
        <div className="h-1.5" />
        <div aria-hidden="true" className="grid h-2 auto-cols-fr grid-flow-col gap-[3px]">
          {SKELETON_SEGMENTS.map((segment) => (
            <div key={segment} className="bg-rule rounded-[1px]" />
          ))}
        </div>
      </div>
      <ul className="mt-4 list-none p-0">
        {SKELETON_ROWS.map((row) => (
          <li
            key={row.id}
            className="border-rule grid min-h-12 grid-cols-[var(--hit)_28px_1fr_48px] items-center border-b"
          >
            <span className="grid place-items-center">
              <span className="bg-rule block size-[18px] rounded-[2px]" />
            </span>
            <span className="bg-rule block h-[10px] w-4 rounded-[2px]" />
            <span className={cn("bg-rule block h-[10px] rounded-[2px]", row.titleWidth)} />
            <span className="bg-rule block h-[10px] w-10 rounded-[2px]" />
          </li>
        ))}
      </ul>
      <span className="sr-only">Loading your Roadmap</span>
    </div>
  );
}
