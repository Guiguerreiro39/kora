import { m, useReducedMotion } from "motion/react";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";

export const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export interface RegistrationMarkProps extends Omit<React.SVGProps<SVGSVGElement>, "aria-hidden"> {
  className?: string;
}

export function RegistrationMark({ className, ...props }: RegistrationMarkProps) {
  return (
    <svg
      data-slot="registration-mark"
      fill="none"
      stroke="currentColor"
      strokeLinecap="square"
      strokeWidth={1.25}
      viewBox="0 0 11 11"
      {...props}
      aria-hidden="true"
      className={cn("text-rule-strong pointer-events-none size-[11px]", className)}
    >
      <path d="M5.5 0.5v10M0.5 5.5h10" />
    </svg>
  );
}

export interface AccentRuleBarProps
  extends Omit<React.HTMLAttributes<HTMLSpanElement>, "aria-hidden" | "children"> {
  className?: string;
}

export function AccentRuleBar({ className, ...props }: AccentRuleBarProps) {
  return (
    <span
      data-slot="accent-rule-bar"
      {...props}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-x-5 top-0 grid h-[2px] grid-cols-3 gap-1.5 md:inset-x-6",
        className,
      )}
    >
      <span className="bg-accent rounded-[1px]" />
      <span className="bg-accent/55 rounded-[1px]" />
      <span className="bg-rule rounded-[1px]" />
    </span>
  );
}

export type DraftingFrameTone = "paper" | "paper-2" | "accent-wash" | "transparent";
export type DraftingFrameBorderVariant = "box" | "band";
export type DraftingFrameElement = "div" | "section" | "figure";

type DraftingFrameBaseHtmlProps = Omit<
  React.HTMLAttributes<HTMLElement>,
  "onAnimationStart" | "onDrag" | "onDragEnd" | "onDragStart"
> & {
  [key: `data-${string}`]: string | number | boolean | undefined;
};

export interface DraftingFrameProps extends DraftingFrameBaseHtmlProps {
  as?: DraftingFrameElement;
  tone?: DraftingFrameTone;
  borderVariant?: DraftingFrameBorderVariant;
  registrationMarks?: boolean;
  accentRule?: boolean;
  accentRuleClassName?: string;
  draftingGrid?: boolean;
  animate?: boolean;
}

const TONE_CLASSES: Record<DraftingFrameTone, string> = {
  paper: "bg-paper border-rule",
  "paper-2": "bg-paper-2 border-rule",
  "accent-wash": "bg-accent-wash border-accent-border",
  transparent: "border-rule",
};

const BORDER_VARIANT_CLASSES: Record<DraftingFrameBorderVariant, string> = {
  box: "rounded-md border",
  band: "border-y",
};

const BOX_MARK_POSITIONS = [
  "absolute -top-[6px] -left-[6px]",
  "absolute -top-[6px] -right-[6px]",
  "absolute -bottom-[6px] -left-[6px]",
  "absolute -right-[6px] -bottom-[6px]",
] as const;

const BAND_MARK_POSITIONS = [
  "absolute -top-[6px] left-0",
  "absolute -top-[6px] right-0",
  "absolute -bottom-[6px] left-0",
  "absolute right-0 -bottom-[6px]",
] as const;

function DraftingFrameDecorations({
  borderVariant,
  registrationMarks,
  accentRule,
  accentRuleClassName,
  draftingGrid,
}: {
  borderVariant: DraftingFrameBorderVariant;
  registrationMarks: boolean;
  accentRule: boolean;
  accentRuleClassName?: string;
  draftingGrid: boolean;
}) {
  const markPositions = borderVariant === "band" ? BAND_MARK_POSITIONS : BOX_MARK_POSITIONS;

  return (
    <>
      {draftingGrid ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]"
          data-slot="drafting-frame-grid"
        >
          <div className="kora-drafting-grid-soft absolute inset-0" />
        </div>
      ) : null}

      {registrationMarks
        ? markPositions.map((position) => <RegistrationMark key={position} className={position} />)
        : null}

      {accentRule ? <AccentRuleBar className={accentRuleClassName} /> : null}
    </>
  );
}

const MOTION_ELEMENTS = {
  div: m.div,
  section: m.section,
  figure: m.figure,
} as const;

export function DraftingFrame({
  as = "div",
  tone = "paper",
  borderVariant = "box",
  registrationMarks = true,
  accentRule = false,
  accentRuleClassName,
  draftingGrid = false,
  animate = false,
  className,
  children,
  ...props
}: DraftingFrameProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());

  const frameClassName = cn(
    "relative isolate",
    TONE_CLASSES[tone],
    BORDER_VARIANT_CLASSES[borderVariant],
    className,
  );

  const decorations = (
    <DraftingFrameDecorations
      accentRule={accentRule}
      accentRuleClassName={accentRuleClassName}
      borderVariant={borderVariant}
      draftingGrid={draftingGrid}
      registrationMarks={registrationMarks}
    />
  );

  if (animate) {
    const MotionTag = MOTION_ELEMENTS[as];
    return (
      <MotionTag
        animate={{ opacity: 1, y: 0 }}
        className={frameClassName}
        data-slot="drafting-frame"
        initial={shouldReduceMotion ? false : { opacity: 0.92, y: 12 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.42, ease: KORA_EASE_OUT }}
        {...props}
      >
        {decorations}
        {children}
      </MotionTag>
    );
  }

  const StaticTag = as;
  return (
    <StaticTag className={frameClassName} data-slot="drafting-frame" {...props}>
      {decorations}
      {children}
    </StaticTag>
  );
}
