import * as React from "react";
import { formatWeekUnit } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const DISMISS_DELAY_MS = 5000;

export interface HudItem {
  id: number;
  message: string;
  accent?: string;
  streakCurrent?: number;
}

export interface HudProps {
  item: HudItem | null;
  onUndo: () => void;
  onDismiss: () => void;
  className?: string;
}

interface HudPillProps {
  item: HudItem;
  onUndo: () => void;
  onDismiss: () => void;
}

function HudPill({ item, onUndo, onDismiss }: HudPillProps) {
  const [hovered, setHovered] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const remainingRef = React.useRef(DISMISS_DELAY_MS);
  const dismissedRef = React.useRef(false);
  const onDismissRef = React.useRef(onDismiss);

  React.useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const paused = hovered || focused;

  React.useEffect(() => {
    if (paused || dismissedRef.current) {
      return;
    }

    const startedAt = Date.now();
    const timeoutId = setTimeout(() => {
      dismissedRef.current = true;
      remainingRef.current = 0;
      onDismissRef.current();
    }, remainingRef.current);

    return () => {
      clearTimeout(timeoutId);
      const elapsed = Date.now() - startedAt;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [paused]);

  return (
    <output
      className="hud-pill bg-hud text-on-hud shadow-hud pointer-events-auto flex max-w-full items-center gap-3 rounded-full py-1 pr-1 pl-4 text-sm whitespace-nowrap"
      data-slot="hud"
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) {
          return;
        }
        setFocused(false);
      }}
      onFocus={() => {
        setFocused(true);
      }}
      onMouseEnter={() => {
        setHovered(true);
      }}
      onMouseLeave={() => {
        setHovered(false);
      }}
    >
      <svg
        aria-hidden="true"
        className="size-[14px] shrink-0"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
      <span className="shrink-0">{item.message}</span>
      {item.accent ? (
        <span className="text-hud-accent shrink-0 font-mono font-medium tracking-normal tabular-nums">
          {item.accent}
        </span>
      ) : null}
      {typeof item.streakCurrent === "number" ? (
        <span className="shrink-0">
          Streak{" "}
          <span className="font-mono font-medium tracking-normal tabular-nums">
            {item.streakCurrent}
          </span>{" "}
          {formatWeekUnit(item.streakCurrent)}
        </span>
      ) : null}
      <button
        className="text-on-hud h-[var(--hit)] shrink-0 cursor-pointer rounded-full border-0 bg-transparent px-4 font-semibold"
        onClick={onUndo}
        type="button"
      >
        Undo
      </button>
    </output>
  );
}

export function Hud({ item, onUndo, onDismiss, className }: HudProps) {
  return (
    <div
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar)+var(--s-3))] z-20 flex justify-center px-3 md:bottom-[var(--s-6)] md:pl-[var(--sidebar)]",
        className,
      )}
    >
      {item ? <HudPill key={item.id} item={item} onDismiss={onDismiss} onUndo={onUndo} /> : null}
    </div>
  );
}
