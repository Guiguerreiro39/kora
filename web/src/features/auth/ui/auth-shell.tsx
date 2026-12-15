import { Link } from "@tanstack/react-router";
import { m, useReducedMotion } from "motion/react";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";
import { Wordmark } from "@/shared/ui/wordmark";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export interface AuthShellProps {
  children: React.ReactNode;
}

function RegistrationMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("text-rule-strong pointer-events-none size-[11px]", className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="square"
      strokeWidth={1.25}
      viewBox="0 0 11 11"
    >
      <path d="M5.5 0.5v10M0.5 5.5h10" />
    </svg>
  );
}

export function AuthShell({ children }: AuthShellProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());

  return (
    <div
      className="bg-paper text-ink relative flex min-h-dvh flex-col overflow-x-clip"
      data-slot="auth-page"
      data-theme="dark"
    >
      <div
        aria-hidden="true"
        className="kora-landing-hero-bg pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <div className="kora-drafting-grid absolute inset-0" />
      </div>

      <header className="relative z-10">
        <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-4 px-4 py-4 md:px-8 md:py-5">
          <Wordmark className="px-0 text-[17px]" />
          <Link
            className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] items-center rounded-md px-2 text-sm font-medium no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-9"
            to="/"
          >
            Back to overview
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pt-4 pb-12 md:px-8 md:pb-16">
        <m.div
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-[420px]"
          initial={shouldReduceMotion ? false : { opacity: 0.92, y: 12 }}
          transition={
            shouldReduceMotion ? { duration: 0 } : { duration: 0.42, ease: KORA_EASE_OUT }
          }
        >
          <div className="border-rule bg-paper relative rounded-md border p-6 md:p-8">
            <RegistrationMark className="absolute -top-[6px] -left-[6px]" />
            <RegistrationMark className="absolute -top-[6px] -right-[6px]" />
            <RegistrationMark className="absolute -bottom-[6px] -left-[6px]" />
            <RegistrationMark className="absolute -right-[6px] -bottom-[6px]" />

            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 grid h-[2px] grid-cols-3 gap-1.5 md:inset-x-8"
            >
              <span className="bg-accent rounded-[1px]" />
              <span className="bg-accent/55 rounded-[1px]" />
              <span className="bg-rule rounded-[1px]" />
            </span>

            {children}
          </div>

          <p className="text-pencil mt-6 text-center text-sm text-pretty">
            Private learning Paths, verified Resources, and calm weekly Streaks.
          </p>
        </m.div>
      </main>
    </div>
  );
}
