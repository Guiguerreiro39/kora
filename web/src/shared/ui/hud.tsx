import { AnimatePresence, m, useIsPresent, useReducedMotion } from "motion/react";
import * as React from "react";
import { formatWeekUnit } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const DISMISS_DELAY_MS = 5000;
const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export interface HudItem {
  id: number;
  message: string;
  accent?: string;
  streakCurrent?: number;
  undoLabel?: string;
  actionLabel?: string;
  tone?: "default" | "alarm";
}

export interface HudProps {
  item: HudItem | null;
  /** Omit for feedback that cannot be undone, such as a sticky Quiz Completion or save notice. */
  onUndo?: () => void;
  /** Optional non-undo follow-up action (e.g. "Review" or "View"). */
  onAction?: () => void;
  onDismiss: () => void;
  className?: string;
}

interface HudPillProps {
  item: HudItem;
  onUndo?: () => void;
  onAction?: () => void;
  onDismiss: () => void;
  ref?: React.Ref<HTMLElement>;
}

function HudPill({ item, onUndo, onAction, onDismiss, ref }: HudPillProps) {
  const isPresent = useIsPresent();
  const shouldReduceMotion = useReducedMotion();
  const [hovered, setHovered] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const remainingRef = React.useRef(DISMISS_DELAY_MS);
  const dismissedRef = React.useRef(false);
  const onDismissRef = React.useRef(onDismiss);

  React.useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const paused = hovered || focused || !isPresent;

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

  const motionProps = shouldReduceMotion
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 0.12, ease: "linear" as const },
      }
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: 6 },
        transition: { duration: 0.2, ease: KORA_EASE_OUT },
      };

  const buttonHandler = onUndo ?? onAction;
  const buttonLabel = onUndo ? (item.undoLabel ?? "Undo") : (item.actionLabel ?? "View");
  const isAlarm = item.tone === "alarm";

  const pillClassName = cn(
    "bg-hud text-on-hud shadow-hud flex max-w-full items-center gap-3 rounded-full py-1 pl-4 text-sm whitespace-nowrap",
    isPresent ? "pointer-events-auto" : "pointer-events-none",
    buttonHandler ? "pr-1" : "py-2 pr-4",
  );

  const innerContent = (
    <>
      {isAlarm ? (
        <svg
          aria-hidden="true"
          className="text-hud-accent size-[14px] shrink-0"
          data-tone="alarm"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
          viewBox="0 0 24 24"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4.5M12 16h.01" />
        </svg>
      ) : (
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
      )}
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
      {buttonHandler ? (
        <button
          className="text-on-hud h-[var(--hit)] shrink-0 cursor-pointer rounded-full border-0 bg-transparent px-4 font-semibold transition-opacity duration-[var(--t-press)] ease-out hover:opacity-85 active:opacity-70 motion-reduce:transition-none"
          disabled={!isPresent}
          onClick={buttonHandler}
          tabIndex={isPresent ? 0 : -1}
          type="button"
        >
          {buttonLabel}
        </button>
      ) : null}
    </>
  );

  if (!isPresent) {
    return (
      <m.div
        ref={ref as React.Ref<HTMLDivElement>}
        aria-hidden="true"
        className={pillClassName}
        data-slot="hud"
        data-state="exiting"
        {...motionProps}
      >
        {innerContent}
      </m.div>
    );
  }

  return (
    <m.output
      ref={ref as React.Ref<HTMLOutputElement>}
      className={pillClassName}
      data-slot="hud"
      data-state="open"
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
      {...motionProps}
    >
      {innerContent}
    </m.output>
  );
}

export function Hud({ item, onUndo, onAction, onDismiss, className }: HudProps) {
  return (
    <div
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar)+var(--s-3))] z-20 flex justify-center px-3 md:bottom-[var(--s-6)] md:pl-[var(--sidebar)]",
        className,
      )}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {item ? (
          <HudPill
            key={item.id}
            item={item}
            onAction={onAction}
            onDismiss={onDismiss}
            onUndo={onUndo}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
