import * as React from "react";
import { cn } from "@/shared/lib/utils";

export const DEFAULT_SKELETON_DELAY_MS = 300;

/**
 * Delays showing a skeleton until `delayMs` (default 300ms) have elapsed while pending.
 * Returns `false` immediately once `isPending` resolves so fast loads never flicker.
 */
export function useDelayedPending(
  isPending: boolean,
  delayMs: number = DEFAULT_SKELETON_DELAY_MS,
): boolean {
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    if (!isPending) {
      setVisible(false);
      return;
    }

    const timer = setTimeout(() => {
      setVisible(true);
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [isPending, delayMs]);

  return isPending && visible;
}

export interface SkeletonRegionProps extends React.ComponentProps<"div"> {
  label: string;
}

/** Accessible loading container (`aria-busy="true"` + screen-reader status). */
export function SkeletonRegion({ label, className, children, ...props }: SkeletonRegionProps) {
  return (
    <div aria-busy="true" className={className} data-slot="skeleton-region" {...props}>
      {children}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export interface SkeletonBarProps extends React.ComponentProps<"span"> {}

/** Hairline-ledger skeleton block with a subtle opacity pulse (static under reduced motion). */
export function SkeletonBar({ className, ...props }: SkeletonBarProps) {
  return (
    <span
      aria-hidden="true"
      className={cn("kora-skeleton-pulse bg-rule block rounded-[2px]", className)}
      data-slot="skeleton-bar"
      {...props}
    />
  );
}
