import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

export interface CompletionErrorProps {
  action: "tick" | "untick";
  onRetry: () => void;
  className?: string;
}

export function CompletionError({ action, onRetry, className }: CompletionErrorProps) {
  return (
    <div
      className={cn(
        "bg-alarm-wash text-ink grid grid-cols-[16px_1fr] gap-3 rounded-md px-4 py-3 text-sm",
        className,
      )}
      role="alert"
    >
      <svg
        aria-hidden="true"
        className="text-alarm mt-px size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 8v4.5M12 15.8v.2" />
      </svg>
      <div>
        <b className="text-alarm font-semibold">Completion not saved.</b>{" "}
        {action === "tick" ? "The Step is unticked again." : "The Step is ticked again."}{" "}
        <Button
          className="text-ink h-auto p-0 text-sm underline underline-offset-[3px] md:h-auto md:px-0"
          onClick={onRetry}
          type="button"
          variant="text"
        >
          Try again
        </Button>
      </div>
    </div>
  );
}
