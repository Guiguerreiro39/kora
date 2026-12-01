import { cn } from "@/shared/lib/utils";

export interface WordmarkProps {
  className?: string;
}

export function Wordmark({ className }: WordmarkProps) {
  return (
    <div
      className={cn(
        "text-ink flex items-center gap-2 px-2 text-base font-semibold tracking-[-0.01em]",
        className,
      )}
      data-slot="wordmark"
    >
      <svg
        aria-hidden="true"
        className="text-burp size-[18px] shrink-0"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <path d="M4 18 9 12l4 3 7-9" />
        <circle cx="20" cy="6" fill="currentColor" r="1.6" />
      </svg>
      <span>Security Path</span>
    </div>
  );
}
