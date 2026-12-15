import { useNavigate } from "@tanstack/react-router";
import { m, useReducedMotion } from "motion/react";
import * as React from "react";
import {
  HERO_FLOW_STEPS,
  HERO_PLACEHOLDER_EXAMPLES,
} from "@/features/landing/model/landing-content";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

export interface LandingHeroProps {
  inviteCodeRequired: boolean;
}

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

const HERO_PLATE_ALT =
  "Architectural ink and burnt-orange schematic linking a short Intake to branching Chapters, verified Steps, and a weekly progress Streak.";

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
  const navigate = useNavigate();
  const shouldReduceMotion = Boolean(useReducedMotion());

  const [topic, setTopic] = React.useState("");
  const [isFocused, setIsFocused] = React.useState(false);
  const [placeholderIndex, setPlaceholderIndex] = React.useState(0);

  React.useEffect(() => {
    if (shouldReduceMotion || isFocused || topic.trim().length > 0) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setPlaceholderIndex((current) => (current + 1) % HERO_PLACEHOLDER_EXAMPLES.length);
    }, 3500);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isFocused, shouldReduceMotion, topic]);

  const activePlaceholder =
    HERO_PLACEHOLDER_EXAMPLES[placeholderIndex] ?? HERO_PLACEHOLDER_EXAMPLES[0];

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = topic.trim();
    if (trimmed) {
      void navigate({
        to: "/signup",
        search: { redirect: `/new?topic=${encodeURIComponent(trimmed)}` },
      });
      return;
    }
    void navigate({ to: "/signup" });
  };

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

        <form
          className="bg-paper border-rule-strong focus-within:border-accent mx-auto mt-7 flex max-w-[560px] flex-col gap-2 rounded-md border p-1.5 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none sm:flex-row sm:items-center"
          onSubmit={handleSubmit}
        >
          <input
            aria-label="What do you want to learn?"
            autoComplete="off"
            className="text-ink placeholder:text-pencil min-h-[var(--hit)] flex-1 bg-transparent px-3 text-[16px] leading-[22px] focus:outline-none md:min-h-9"
            name="topic"
            onBlur={() => {
              setIsFocused(false);
            }}
            onChange={(event) => {
              setTopic(event.target.value);
            }}
            onFocus={() => {
              setIsFocused(true);
            }}
            placeholder={activePlaceholder}
            type="text"
            value={topic}
          />
          <Button className="w-full shrink-0 sm:w-auto sm:px-5" type="submit" variant="go">
            Start a Path
          </Button>
        </form>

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

        <div className="mx-auto max-w-[860px] overflow-hidden">
          <img
            alt={HERO_PLATE_ALT}
            className="kora-art-light kora-art-blend aspect-[21/9] h-auto w-full object-cover object-center"
            decoding="async"
            fetchPriority="high"
            height={864}
            src="/illustrations/ledger-architecture-light.webp"
            width={1152}
          />
          <img
            alt={HERO_PLATE_ALT}
            className="kora-art-dark kora-art-blend aspect-[21/9] h-auto w-full object-cover object-center"
            decoding="async"
            fetchPriority="high"
            height={864}
            src="/illustrations/ledger-architecture-dark.webp"
            width={1152}
          />
        </div>

        <figcaption className="border-rule divide-rule mt-3 grid grid-cols-1 divide-y border-t pt-4 md:mt-4 md:grid-cols-4 md:divide-x md:divide-y-0 md:pt-5">
          {HERO_FLOW_STEPS.map((item) => (
            <div
              key={item.label}
              className="py-3 first:pt-0 last:pb-0 md:px-5 md:py-0 md:first:pl-0 md:last:pr-0"
            >
              <span className="text-ink block text-sm font-semibold">{item.label}</span>
              <span className="text-graphite mt-1 block text-sm text-pretty">{item.detail}</span>
            </div>
          ))}
        </figcaption>
      </figure>
    </section>
  );
}
