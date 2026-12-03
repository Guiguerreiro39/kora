import type * as React from "react";
import type { BadgeProgress } from "@/shared/api/generated/models/badgeProgress";
import type { BadgeViewGlyph } from "@/shared/api/generated/models/badgeViewGlyph";
import { cn } from "@/shared/lib/utils";

export interface BadgeRingProps {
  glyph: BadgeViewGlyph;
  numeral?: number;
  earned?: boolean;
  closing?: boolean;
  progress?: BadgeProgress | null;
  size?: 40 | 64;
}

type LineGlyph = Exclude<BadgeViewGlyph, "numeral">;

const LINE_GLYPHS: Record<LineGlyph, React.ReactNode> = {
  flag: <path d="M6 20V5h10l-2 3.5L16 12H6" />,
  award: (
    <>
      <circle cx={12} cy={10} r={4.5} />
      <path d="m9.5 14-1.5 6 4-2 4 2-1.5-6" />
    </>
  ),
  bug: (
    <>
      <rect height={11} rx={4} width={8} x={8} y={8} />
      <path d="M12 8v11M8 13H5M19 13h-3M9 8 7.5 5.5M15 8l1.5-2.5" />
    </>
  ),
  pen: <path d="M5 19h4L19 9l-4-4L5 15z" />,
};

export function BadgeRing({
  glyph,
  numeral,
  earned = false,
  closing = false,
  progress,
  size = 40,
}: BadgeRingProps) {
  const fraction =
    !earned && progress && progress.total > 0 && progress.done > 0
      ? Math.min(progress.done / progress.total, 1)
      : null;

  return (
    <svg
      aria-label={earned ? "Earned" : "Locked"}
      className="flex-none"
      height={size}
      role="img"
      viewBox="0 0 40 40"
      width={size}
    >
      <circle
        className={earned ? "stroke-accent" : "stroke-rule"}
        cx={20}
        cy={20}
        data-slot="track"
        fill="none"
        r={17}
        strokeWidth={3}
      />
      {earned && closing ? (
        <circle
          className="stroke-accent ring-close"
          cx={20}
          cy={20}
          data-slot="closing-arc"
          fill="none"
          pathLength={100}
          r={17}
          strokeLinecap="round"
          strokeWidth={3}
          transform="rotate(-90 20 20)"
        />
      ) : null}
      {fraction !== null ? (
        <circle
          className="stroke-accent"
          cx={20}
          cy={20}
          data-slot="arc"
          fill="none"
          pathLength={100}
          r={17}
          strokeDasharray={100}
          strokeDashoffset={100 - fraction * 100}
          strokeLinecap="round"
          strokeWidth={3}
          transform="rotate(-90 20 20)"
        />
      ) : null}
      {glyph === "numeral" ? (
        <text
          className={cn(
            "font-mono text-sm font-medium tracking-normal tabular-nums",
            earned ? "fill-accent" : "fill-graphite",
          )}
          textAnchor="middle"
          x={20}
          y={24.5}
        >
          {numeral}
        </text>
      ) : (
        <g
          className={earned ? "stroke-accent" : "stroke-graphite"}
          data-slot="glyph"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
          transform="translate(11 11) scale(.75)"
        >
          {LINE_GLYPHS[glyph]}
        </g>
      )}
    </svg>
  );
}
