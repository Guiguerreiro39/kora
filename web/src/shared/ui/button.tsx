import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";

const buttonVariants = cva(
  "inline-flex h-[var(--hit)] cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent px-5 text-base font-medium whitespace-nowrap no-underline transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out select-none active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 motion-reduce:transition-none motion-reduce:active:scale-100 md:h-9 md:px-4 md:text-sm [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        go: "bg-accent text-on-accent hover:bg-accent-hover disabled:hover:bg-accent",
        line: "border-rule-strong text-ink hover:bg-paper-2 bg-transparent disabled:hover:bg-transparent",
        text: "text-graphite hover:text-ink bg-transparent px-2 underline-offset-4 hover:underline md:px-2",
      },
    },
    defaultVariants: {
      variant: "go",
    },
  },
);

export interface ButtonProps
  extends React.ComponentProps<"button">,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  busy?: boolean;
}

export function Button({
  className,
  variant,
  asChild = false,
  busy = false,
  disabled,
  "aria-busy": ariaBusy,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      aria-busy={busy ? true : ariaBusy}
      className={cn(buttonVariants({ variant, className }))}
      data-slot="button"
      disabled={disabled ?? busy}
      {...props}
    />
  );
}

export { buttonVariants };
