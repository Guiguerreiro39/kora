import { Link } from "@tanstack/react-router";
import { cn } from "@/shared/lib/utils";

export interface WordmarkProps {
  className?: string;
  asLink?: boolean;
}

const WORDMARK_CLASSES =
  "text-ink inline-flex min-h-[var(--hit)] w-fit items-center gap-2 rounded-md px-2 py-1 text-base font-semibold tracking-[-0.01em] no-underline md:min-h-0";

function WordmarkContent() {
  return (
    <>
      <svg aria-hidden="true" className="size-[18px] shrink-0" fill="none" viewBox="0 0 24 24">
        <g className="text-accent">
          <line
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth={1.6}
            x1="10.5"
            x2="18.5"
            y1="12"
            y2="4"
          />
          <circle cx="18.5" cy="4" fill="currentColor" r="1.6" />
        </g>
        <g className="text-ink">
          <line
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth={1.6}
            x1="5.5"
            x2="5.5"
            y1="4"
            y2="20"
          />
          <line
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth={1.6}
            x1="5.5"
            x2="10.5"
            y1="12"
            y2="12"
          />
          <line
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth={1.6}
            x1="10.5"
            x2="18.5"
            y1="12"
            y2="20"
          />
          <circle cx="5.5" cy="4" fill="currentColor" r="1.6" />
          <circle cx="5.5" cy="12" fill="currentColor" r="1.6" />
          <circle cx="5.5" cy="20" fill="currentColor" r="1.6" />
          <circle cx="10.5" cy="12" fill="currentColor" r="1.6" />
          <circle cx="18.5" cy="20" fill="currentColor" r="1.6" />
        </g>
      </svg>
      <span translate="no">Kora</span>
    </>
  );
}

export function Wordmark({ className, asLink = true }: WordmarkProps) {
  if (!asLink) {
    return (
      <div className={cn(WORDMARK_CLASSES, className)} data-slot="wordmark">
        <WordmarkContent />
      </div>
    );
  }

  return (
    <Link
      className={cn(
        WORDMARK_CLASSES,
        "transition-opacity duration-[var(--t-press)] ease-out hover:opacity-80 motion-reduce:transition-none",
        className,
      )}
      data-slot="wordmark"
      to="/"
    >
      <WordmarkContent />
    </Link>
  );
}
