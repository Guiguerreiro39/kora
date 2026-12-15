import { Link } from "@tanstack/react-router";
import { m, useReducedMotion } from "motion/react";
import * as React from "react";
import { HeroBranchingPath } from "@/features/landing/ui/hero-branching-path";
import { KORA_EASE_OUT, ParallaxLayer } from "@/features/landing/ui/landing-motion";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

export interface LandingHeroProps {
  inviteCodeRequired: boolean;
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

function DraftingHighlight({
  children,
  reducedMotion,
}: {
  children: React.ReactNode;
  reducedMotion: boolean;
}) {
  return (
    <span className="relative mt-2.5 inline-block px-3.5 pt-1 pb-4 align-baseline whitespace-nowrap md:mt-3 md:px-4 md:pt-1.5 md:pb-5">
      {/* Sweeping --accent-wash calibration field */}
      <m.span
        animate={{ scaleX: 1 }}
        aria-hidden="true"
        className="bg-accent-wash border-accent/30 pointer-events-none absolute inset-0 origin-left border"
        initial={reducedMotion ? false : { scaleX: 0 }}
        transition={
          reducedMotion ? { duration: 0 } : { delay: 0.14, duration: 0.56, ease: KORA_EASE_OUT }
        }
      />

      {/* Precision CAD corner registration brackets */}
      <span
        aria-hidden="true"
        className="border-accent pointer-events-none absolute -top-px -left-px size-2.5 border-t-[1.5px] border-l-[1.5px] md:size-3"
      />
      <span
        aria-hidden="true"
        className="border-accent pointer-events-none absolute -top-px -right-px size-2.5 border-t-[1.5px] border-r-[1.5px] md:size-3"
      />
      <span
        aria-hidden="true"
        className="border-accent pointer-events-none absolute -bottom-px -left-px size-2.5 border-b-[1.5px] border-l-[1.5px] md:size-3"
      />
      <span
        aria-hidden="true"
        className="border-accent pointer-events-none absolute -right-px -bottom-px size-2.5 border-r-[1.5px] border-b-[1.5px] md:size-3"
      />

      {/* Diagonal Skill-Tree vertex node dots */}
      <m.span
        animate={{ opacity: 1, scale: 1 }}
        aria-hidden="true"
        className="bg-accent pointer-events-none absolute -top-[3px] -right-[3px] size-[6px] rounded-full"
        initial={reducedMotion ? false : { opacity: 0, scale: 0.4 }}
        transition={
          reducedMotion ? { duration: 0 } : { delay: 0.42, duration: 0.28, ease: KORA_EASE_OUT }
        }
      />
      <m.span
        animate={{ opacity: 1, scale: 1 }}
        aria-hidden="true"
        className="bg-accent pointer-events-none absolute -bottom-[3px] -left-[3px] size-[6px] rounded-full"
        initial={reducedMotion ? false : { opacity: 0, scale: 0.4 }}
        transition={
          reducedMotion ? { duration: 0 } : { delay: 0.5, duration: 0.28, ease: KORA_EASE_OUT }
        }
      />

      {/* Crisp foreground headline phrase */}
      <span className="text-ink relative z-10">{children}</span>

      {/* Signature 3-segment Chapter completion bar inset along bottom edge */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3.5 bottom-2 grid h-[3px] grid-cols-3 gap-1.5 md:inset-x-4 md:bottom-2.5"
      >
        {[0, 1, 2].map((segment) => (
          <span key={segment} className="bg-rule relative overflow-hidden rounded-[1px]">
            <m.span
              animate={{ scaleX: 1 }}
              className="bg-accent absolute inset-0 origin-left"
              initial={reducedMotion ? false : { scaleX: 0 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : {
                      delay: 0.34 + segment * 0.14,
                      duration: 0.38,
                      ease: KORA_EASE_OUT,
                    }
              }
            />
          </span>
        ))}
      </span>
    </span>
  );
}

export function LandingHero({ inviteCodeRequired }: LandingHeroProps) {
  const heroHeadingId = React.useId();
  const shouldReduceMotion = Boolean(useReducedMotion());

  return (
    <section
      aria-labelledby={heroHeadingId}
      className="mx-auto w-full max-w-[1120px] px-4 pt-6 pb-14 md:px-8 md:pt-9 md:pb-16"
      data-slot="landing-hero"
    >
      <m.div
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-[880px] text-center"
        initial={shouldReduceMotion ? false : { opacity: 0.92, y: 12 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.48, ease: KORA_EASE_OUT }}
      >
        <h1
          className="text-ink mx-auto max-w-[17ch] text-center text-[clamp(2.35rem,5.2vw,4.375rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-balance"
          id={heroHeadingId}
        >
          Turn any topic into a Path you{" "}
          <DraftingHighlight reducedMotion={shouldReduceMotion}>actually finish.</DraftingHighlight>
        </h1>

        <p className="text-graphite mx-auto mt-5 max-w-[54ch] text-center text-[16px] leading-[26px] font-normal text-pretty">
          Tell Kora what you want to learn. It builds a private Path, checks every link, and guides
          you one Step at a time.
        </p>

        <div className="mt-6 flex justify-center">
          <Button asChild className="w-full sm:w-auto sm:px-7" variant="go">
            <Link to="/signup">Create account</Link>
          </Button>
        </div>

        {inviteCodeRequired ? (
          <p className="text-pencil mt-3 text-center text-sm text-pretty">
            Invite code required to create an account.
          </p>
        ) : null}
      </m.div>

      <ParallaxLayer className="mt-7 md:mt-9" offset={-16}>
        <figure className="border-rule relative border-y py-5 md:py-6">
          <RegistrationMark className="absolute -top-[6px] left-0" />
          <RegistrationMark className="absolute -top-[6px] right-0" />
          <RegistrationMark className="absolute -bottom-[6px] left-0" />
          <RegistrationMark className="absolute right-0 -bottom-[6px]" />

          <HeroBranchingPath />
        </figure>
      </ParallaxLayer>
    </section>
  );
}
