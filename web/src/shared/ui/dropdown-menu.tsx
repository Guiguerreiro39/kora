import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";

export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
export const DropdownMenuPortal = DropdownMenuPrimitive.Portal;

export interface DropdownMenuContentProps
  extends React.ComponentProps<typeof DropdownMenuPrimitive.Content> {}

export function DropdownMenuContent({
  className,
  sideOffset = 6,
  align = "end",
  ...props
}: DropdownMenuContentProps) {
  return (
    <DropdownMenuPortal>
      <DropdownMenuPrimitive.Content
        align={align}
        className={cn(
          "overlay-surface bg-paper text-ink border-rule-strong z-50 min-w-[180px] overflow-hidden overscroll-contain rounded-md border p-1",
          className,
        )}
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        {...props}
      />
    </DropdownMenuPortal>
  );
}

export interface DropdownMenuItemProps
  extends React.ComponentProps<typeof DropdownMenuPrimitive.Item> {
  tone?: "default" | "alarm";
}

export function DropdownMenuItem({ className, tone = "default", ...props }: DropdownMenuItemProps) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(
        "focus-visible:outline-accent flex min-h-[var(--hit)] cursor-pointer items-center gap-2 rounded-[4px] px-3 py-2 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out select-none focus-visible:outline-2 focus-visible:-outline-offset-2 data-[disabled]:pointer-events-none data-[disabled]:opacity-45 motion-reduce:transition-none md:min-h-9 md:py-1.5",
        tone === "alarm"
          ? "text-alarm data-[highlighted]:bg-alarm-wash"
          : "text-ink data-[highlighted]:bg-paper-2",
        className,
      )}
      data-slot="dropdown-menu-item"
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      className={cn("bg-rule -mx-1 my-1 h-px", className)}
      data-slot="dropdown-menu-separator"
      {...props}
    />
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return (
    <DropdownMenuPrimitive.Label
      className={cn("text-pencil px-3 py-1.5 text-xs font-medium", className)}
      data-slot="dropdown-menu-label"
      {...props}
    />
  );
}
