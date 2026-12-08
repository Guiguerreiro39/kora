import * as React from "react";
import { hasOpenModalDialog, isEditableTarget } from "@/shared/lib/keyboard";
import { cn } from "@/shared/lib/utils";

export interface PrototypeVariantOption {
  key: string;
  name: string;
}

export interface PrototypeSwitcherProps {
  variants: readonly PrototypeVariantOption[];
  current: string;
  onChange: (key: string) => void;
  stateSummary?: string;
  controls?: React.ReactNode;
  className?: string;
}

function isArrowCaptureOrEditable(target: EventTarget | null): boolean {
  if (isEditableTarget(target)) {
    return true;
  }
  if (
    target instanceof Element &&
    (target.closest('[role="textbox"]') || target.closest("[data-prototype-arrow-capture]"))
  ) {
    return true;
  }
  return false;
}

export function PrototypeSwitcher({
  variants,
  current,
  onChange,
  stateSummary,
  controls,
  className,
}: PrototypeSwitcherProps) {
  const [stateOpen, setStateOpen] = React.useState(false);
  const popoverId = React.useId();

  const activeIndex = Math.max(
    0,
    variants.findIndex((item) => item.key === current),
  );
  const activeVariant = variants[activeIndex] ?? variants[0];

  const cycle = React.useCallback(
    (delta: -1 | 1) => {
      if (variants.length === 0) {
        return;
      }
      const nextIndex = (activeIndex + delta + variants.length) % variants.length;
      const next = variants[nextIndex];
      if (next) {
        onChange(next.key);
      }
    },
    [activeIndex, onChange, variants],
  );

  React.useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
        return;
      }
      if (
        isArrowCaptureOrEditable(event.target) ||
        isArrowCaptureOrEditable(document.activeElement)
      ) {
        return;
      }
      if (hasOpenModalDialog()) {
        return;
      }

      event.preventDefault();
      cycle(event.key === "ArrowLeft" ? -1 : 1);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [cycle]);

  if (!import.meta.env.DEV) {
    return null;
  }

  return (
    <div
      className={cn(
        "fixed bottom-[calc(var(--tabbar)+12px)] left-1/2 z-50 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-col items-center gap-2 md:bottom-4",
        className,
      )}
      data-slot="prototype-switcher"
    >
      {stateOpen && (controls || stateSummary) ? (
        <section
          aria-label="Prototype state controls"
          className="border-rule-strong bg-paper text-ink shadow-hud w-[min(480px,calc(100vw-24px))] rounded-md border p-3.5 text-sm"
          id={popoverId}
        >
          <div className="border-rule mb-2.5 flex items-center justify-between gap-3 border-b pb-2">
            <span className="text-ink shrink-0 text-xs font-semibold whitespace-nowrap">
              Prototype State
            </span>
            {stateSummary ? (
              <span className="text-pencil min-w-0 truncate text-right font-mono text-xs tabular-nums">
                {stateSummary}
              </span>
            ) : null}
          </div>
          {controls}
        </section>
      ) : null}

      <div className="bg-hud text-on-hud shadow-hud border-rule-strong/30 flex items-center gap-1 rounded-full border px-1.5 py-1">
        <button
          aria-label="Previous variant"
          className="hover:bg-paper/15 grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-current transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
          onClick={() => {
            cycle(-1);
          }}
          title="Previous variant (←)"
          type="button"
        >
          <svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.8}
            viewBox="0 0 24 24"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>

        <div className="flex min-w-0 items-center gap-2 px-2 text-xs font-medium whitespace-nowrap">
          <span className="text-hud-accent font-mono font-medium tabular-nums">
            {activeVariant?.key}
          </span>
          <span aria-hidden="true" className="opacity-45">
            ·
          </span>
          <span className="max-w-[140px] truncate sm:max-w-none">{activeVariant?.name}</span>
        </div>

        <button
          aria-label="Next variant"
          className="hover:bg-paper/15 grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-current transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
          onClick={() => {
            cycle(1);
          }}
          title="Next variant (→)"
          type="button"
        >
          <svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.8}
            viewBox="0 0 24 24"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>

        {controls || stateSummary ? (
          <>
            <span aria-hidden="true" className="bg-on-hud/20 mx-0.5 h-4 w-px" />
            <button
              aria-controls={popoverId}
              aria-expanded={stateOpen}
              className={cn(
                "mr-0.5 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                stateOpen
                  ? "bg-hud-accent text-on-hud"
                  : "bg-on-hud/12 hover:bg-on-hud/20 text-on-hud",
              )}
              onClick={() => {
                setStateOpen((prev) => !prev);
              }}
              type="button"
            >
              <span>State</span>
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
