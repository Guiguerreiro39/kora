import type * as React from "react";
import { cn } from "@/shared/lib/utils";

export type SpinnerSize = "sm" | "md" | "lg";
export type SpinnerTone = "accent" | "graphite" | "current";

export interface SpinnerProps extends Omit<React.ComponentProps<"span">, "children"> {
  size?: SpinnerSize;
  /** Optional visible text shown beside the spinner. */
  label?: string;
  /** Color tone for the active hairline arc. Defaults to "accent". */
  tone?: SpinnerTone;
}

const SPINNER_SIZES: Record<SpinnerSize, { svg: string; strokeWidth: number; text: string }> = {
  sm: { svg: "size-4", strokeWidth: 1.75, text: "text-xs" },
  md: { svg: "size-5", strokeWidth: 1.6, text: "text-sm" },
  lg: { svg: "size-7", strokeWidth: 1.5, text: "text-sm" },
};

const SPINNER_TONES: Record<SpinnerTone, string> = {
  accent: "text-accent",
  graphite: "text-graphite",
  current: "text-current",
};

/** Calm hairline SVG spinner using Kora tokens, stopping cleanly under reduced motion. */
export function Spinner({
  size = "md",
  label,
  tone = "accent",
  className,
  role,
  "aria-live": ariaLive,
  "aria-hidden": ariaHidden,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  ...props
}: SpinnerProps) {
  const sizeConfig = SPINNER_SIZES[size];
  const isAnnounced = Boolean(label || ariaLabel || ariaLabelledBy);

  const svg = (
    <svg
      aria-hidden="true"
      className={cn("kora-spinner shrink-0", sizeConfig.svg, SPINNER_TONES[tone])}
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle
        className={tone === "current" ? undefined : "stroke-rule"}
        cx="12"
        cy="12"
        r="9"
        stroke={tone === "current" ? "currentColor" : undefined}
        strokeOpacity={tone === "current" ? 0.22 : undefined}
        strokeWidth={sizeConfig.strokeWidth}
      />
      <path
        d="M12 3a9 9 0 0 1 9 9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth={sizeConfig.strokeWidth}
      />
    </svg>
  );

  if (isAnnounced) {
    return (
      <span
        aria-hidden={ariaHidden}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-live={ariaLive ?? "polite"}
        className={cn("inline-flex items-center gap-2", className)}
        data-size={size}
        data-slot="spinner"
        {...props}
        role="status"
      >
        {svg}
        {label ? <span className={cn("text-graphite", sizeConfig.text)}>{label}</span> : null}
      </span>
    );
  }

  return (
    <span
      aria-hidden={ariaHidden ?? true}
      className={cn("inline-flex items-center gap-2", className)}
      data-size={size}
      data-slot="spinner"
      role={role}
      {...props}
    >
      {svg}
    </span>
  );
}

export type ThinkingDotsTone = "accent" | "graphite";
export type ThinkingDotsSize = "sm" | "md";

export interface ThinkingDotsProps extends Omit<React.ComponentProps<"span">, "children"> {
  /** Optional visible text rendered beside the animated dots (e.g. "Kora is thinking"). */
  label?: string;
  /** Dot color tone. Defaults to "accent". */
  tone?: ThinkingDotsTone;
  /** Dot size. Defaults to "md". */
  size?: ThinkingDotsSize;
}

const THINKING_DOT_SIZES: Record<ThinkingDotsSize, string> = {
  sm: "size-1",
  md: "size-1.5",
};

const THINKING_DOT_TONES: Record<ThinkingDotsTone, string> = {
  accent: "bg-accent",
  graphite: "bg-graphite",
};

/** Three-dot staggered wave loader for conversational and AI thinking states. */
export function ThinkingDots({
  label,
  tone = "accent",
  size = "md",
  className,
  role,
  "aria-live": ariaLive,
  "aria-hidden": ariaHidden,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  ...props
}: ThinkingDotsProps) {
  const isHidden = ariaHidden === true || ariaHidden === "true";
  const dotClassName = cn(
    "kora-thinking-dot inline-block rounded-full",
    THINKING_DOT_SIZES[size],
    THINKING_DOT_TONES[tone],
  );

  const dots = (
    <span aria-hidden="true" className="inline-flex items-center gap-1">
      <span className={dotClassName} />
      <span className={dotClassName} />
      <span className={dotClassName} />
    </span>
  );

  if (isHidden) {
    return (
      <span
        aria-hidden={ariaHidden}
        className={cn("text-graphite inline-flex items-center gap-2 text-sm", className)}
        data-slot="thinking-dots"
        role={role}
        {...props}
      >
        {label ? <span>{label}</span> : null}
        {dots}
      </span>
    );
  }

  return (
    <span
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-live={ariaLive ?? "polite"}
      className={cn("text-graphite inline-flex items-center gap-2 text-sm", className)}
      data-slot="thinking-dots"
      {...props}
      role="status"
    >
      {label ? (
        <span>{label}</span>
      ) : !ariaLabel && !ariaLabelledBy ? (
        <span className="sr-only">Thinking…</span>
      ) : null}
      {dots}
    </span>
  );
}

export interface LoadingPanelProps extends React.ComponentProps<"div"> {
  /** Primary status heading (e.g. "Generating Draft Path…"). */
  title: string;
  /** Optional secondary description beneath the title. */
  subtitle?: string;
  /** Optional calm progress or timing hint beneath the subtitle. */
  hint?: string;
}

/** Hairline-framed centered loading panel for sustained async operations. */
export function LoadingPanel({
  title,
  subtitle,
  hint,
  className,
  children,
  role,
  "aria-live": ariaLive,
  ...props
}: LoadingPanelProps) {
  return (
    <div
      aria-busy="true"
      aria-live={ariaLive ?? "polite"}
      className={cn(
        "border-rule bg-paper-2 flex flex-col items-center justify-center rounded-md border px-6 py-10 text-center",
        className,
      )}
      data-slot="loading-panel"
      role={role ?? "status"}
      {...props}
    >
      <Spinner size="lg" />
      <p className="text-ink mt-4 text-base font-semibold tracking-[-0.01em] text-balance">
        {title}
      </p>
      {subtitle ? (
        <p className="text-graphite mt-1.5 max-w-[44ch] text-sm text-pretty">{subtitle}</p>
      ) : null}
      {hint ? <p className="text-pencil mt-3 text-xs text-pretty">{hint}</p> : null}
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  );
}
