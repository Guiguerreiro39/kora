import { Link } from "@tanstack/react-router";
import { m, useReducedMotion } from "motion/react";
import * as React from "react";
import { HERO_FLOW_STEPS } from "@/features/landing/model/landing-content";
import { HeroArchitecturePlate } from "@/features/landing/ui/animated-illustrations";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

export interface LandingHeroProps {
  inviteCodeRequired: boolean;
}

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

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
  const [hoveredZone, setHoveredZone] = React.useState<number | null>(null);

  return (
    <section
      aria-labelledby={heroHeadingId}
      className="mx-auto w-full max-w-[1120px] px-4 pt-8 pb-14 md:px-8 md:pt-12 md:pb-16"
      data-slot="landing-hero"
    >
      <div className="mx-auto max-w-[880px] text-center">
        <h1
          className="text-ink mx-auto max-w-[17ch] text-center text-[clamp(2.5rem,5.4vw,4.5rem)] leading-[1.04] font-semibold tracking-[-0.035em] text-balance"
          id={heroHeadingId}
        >
          Turn any topic into a Path you{" "}
          <span className="relative inline-block whitespace-nowrap">
            actually finish.
            <svg
              aria-hidden="true"
              className="text-accent pointer-events-none absolute -bottom-1.5 left-0 h-[10px] w-full overflow-visible"
              fill="none"
              preserveAspectRatio="none"
              viewBox="0 0 240 10"
            >
              <m.path
                animate={{ pathLength: 1 }}
                d="M2 7.5C64 2.4 174 2.1 238 6.4"
                initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth={2.4}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { delay: 0.16, duration: 0.65, ease: KORA_EASE_OUT }
                }
              />
            </svg>
          </span>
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
      </div>

      <figure className="border-rule relative mt-9 border-y pt-3 pb-5 md:mt-11 md:pt-4 md:pb-6">
        <RegistrationMark className="absolute -top-[6px] left-0" />
        <RegistrationMark className="absolute -top-[6px] right-0" />
        <RegistrationMark className="absolute -bottom-[6px] left-0" />
        <RegistrationMark className="absolute right-0 -bottom-[6px]" />

        <HeroArchitecturePlate activeZone={hoveredZone} />

        <figcaption
          className="border-rule divide-rule mt-3 grid grid-cols-1 divide-y border-t pt-4 md:mt-4 md:grid-cols-4 md:divide-x md:divide-y-0 md:pt-5"
          onPointerLeave={() => {
            setHoveredZone(null);
          }}
        >
          {HERO_FLOW_STEPS.map((item, index) => (
            <div
              key={item.label}
              className="py-3 first:pt-0 last:pb-0 md:px-5 md:py-0 md:first:pl-0 md:last:pr-0"
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") {
                  setHoveredZone(index);
                }
              }}
              onPointerLeave={() => {
                setHoveredZone((current) => (current === index ? null : current));
              }}
            >
              <span
                className={cn(
                  "block text-sm font-semibold transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                  hoveredZone === index ? "text-accent" : "text-ink",
                )}
              >
                {item.label}
              </span>
              <span className="text-graphite mt-1 block text-sm text-pretty">{item.detail}</span>
            </div>
          ))}
        </figcaption>
      </figure>
    </section>
  );
}
