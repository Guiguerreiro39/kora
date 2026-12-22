import type * as React from "react";

export interface RegistrationMarkProps extends Omit<React.SVGProps<SVGSVGElement>, "aria-hidden"> {
  className?: string;
}

export function RegistrationMark({ className = "", ...props }: RegistrationMarkProps) {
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
      className={`text-rule-strong pointer-events-none size-[11px] ${className}`}
    >
      <path d="M5.5 0.5v10M0.5 5.5h10" />
    </svg>
  );
}
