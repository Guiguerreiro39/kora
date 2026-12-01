import type * as React from "react";
import { cn } from "@/shared/lib/utils";

export function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "border-rule-strong bg-paper text-ink placeholder:text-pencil aria-invalid:border-alarm flex h-[var(--hit)] w-full rounded-md border px-3 text-[16px] transition-colors disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
      data-slot="input"
      type={type}
      {...props}
    />
  );
}
