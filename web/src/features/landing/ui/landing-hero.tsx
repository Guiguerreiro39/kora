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

export function LandingHero({ inviteCodeRequired }: LandingHeroProps) {
  const heroHeadingId = React.useId();
  const shouldReduceMotion = Boolean(useReducedMotion());

  return (
    <section
      aria-labelledby={heroHeadingId}
      className="mx-auto w-full max-w-[1120px] px-4 pt-8 pb-14 md:px-8 md:pt-12 md:pb-16"
      data-slot="landing-hero"
    >
      <m.div
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-[880px] text-center"
        initial={shouldReduceMotion ? false : { opacity: 0.92, y: 12 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.48, ease: KORA_EASE_OUT }}
      >
        <h1
          className="text-ink mx-auto max-w-[17ch] text-center text-[clamp(2.5rem,5.4vw,4.5rem)] leading-[1.04] font-semibold tracking-[-0.035em] text-balance"
          id={heroHeadingId}
        >
          Turn any topic into a Path you <span className="text-accent">actually finish.</span>
        </h1>

        <p className="text-graphite mx-auto mt-6 max-w-[54ch] text-center text-[16px] leading-[26px] font-normal text-pretty">
          Tell Kora what you want to learn. It builds a private Path, checks every link, and guides
          you one Step at a time.
        </p>

        <div className="mt-7 flex justify-center">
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

      <ParallaxLayer className="mt-9 md:mt-11" offset={-16}>
        <figure className="border-rule relative border-y py-6 md:py-7">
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
