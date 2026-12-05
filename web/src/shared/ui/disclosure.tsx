import * as React from "react";
import { cn } from "@/shared/lib/utils";

export interface DisclosurePanelProps extends React.ComponentProps<"div"> {
  open: boolean;
  innerClassName?: string;
}

/**
 * Smooth CSS `grid-template-rows: 0fr -> 1fr` disclosure panel (`--t-ui`, `--ease-out`).
 * Collapses cleanly to zero height, marks closed content `inert` and `aria-hidden`,
 * and disables transitions under `prefers-reduced-motion: reduce`.
 */
export function DisclosurePanel({
  open,
  className,
  innerClassName,
  children,
  ...props
}: DisclosurePanelProps) {
  return (
    <div
      aria-hidden={!open}
      className={cn("disclosure-panel", className)}
      data-slot="disclosure-panel"
      data-state={open ? "open" : "closed"}
      inert={!open ? true : undefined}
      {...props}
    >
      <div className={cn("disclosure-panel-inner", innerClassName)}>{children}</div>
    </div>
  );
}

export interface DisclosureProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger: React.ReactNode | ((open: boolean) => React.ReactNode);
  triggerClassName?: string;
  triggerAriaLabel?: string;
  className?: string;
  panelClassName?: string;
  innerClassName?: string;
  id?: string;
  children: React.ReactNode;
}

export function Disclosure({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  trigger,
  triggerClassName,
  triggerAriaLabel,
  className,
  panelClassName,
  innerClassName,
  id,
  children,
}: DisclosureProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const generatedId = React.useId();
  const panelId = id ?? `${generatedId}-panel`;

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const toggle = () => {
    const next = !isOpen;
    if (!isControlled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <div className={className} data-slot="disclosure" data-state={isOpen ? "open" : "closed"}>
      <button
        aria-controls={panelId}
        aria-expanded={isOpen}
        aria-label={triggerAriaLabel}
        className={cn(
          "text-graphite hover:text-ink flex min-h-[var(--hit)] cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
          triggerClassName,
        )}
        onClick={toggle}
        type="button"
      >
        {typeof trigger === "function" ? trigger(isOpen) : trigger}
      </button>
      <DisclosurePanel
        className={panelClassName}
        id={panelId}
        innerClassName={innerClassName}
        open={isOpen}
      >
        {children}
      </DisclosurePanel>
    </div>
  );
}
