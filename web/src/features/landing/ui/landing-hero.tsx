import { Link } from "@tanstack/react-router";
import * as React from "react";
import { HERO_DIAGRAM_CAPTIONS } from "@/features/landing/model/landing-content";
import { Button } from "@/shared/ui/button";

export interface LandingHeroProps {
  inviteCodeRequired: boolean;
}

const HERO_PLATE_ALT =
  "Architectural ink and burnt-orange schematic linking an Intake Brief to branching Prerequisite Chapters, verified Steps, and a weekly progress ledger.";

export function LandingHero({ inviteCodeRequired }: LandingHeroProps) {
  const heroHeadingId = React.useId();

  return (
    <section
      aria-labelledby={heroHeadingId}
      className="mx-auto w-full max-w-[1120px] px-4 pt-8 pb-14 md:px-8 md:pt-12 md:pb-16"
      data-slot="landing-hero"
    >
      <div className="mx-auto max-w-[880px] text-center">
        <h1
          className="text-ink mx-auto max-w-[18ch] text-center text-[clamp(2.5rem,5.4vw,4.5rem)] leading-[1.03] font-semibold tracking-[-0.035em] text-balance"
          id={heroHeadingId}
        >
          Turn any deep topic into a Path you actually finish.
        </h1>

        <p className="text-graphite mx-auto mt-5 max-w-[54ch] text-center text-[16px] leading-[26px] font-normal text-pretty">
          Describe what you want to learn. Kora scopes a branching Path, verifies every external
          Resource, and pairs each Step with Study Guides, a Tutor, and Quizzes.
        </p>

        <div className="mt-7 flex flex-col items-center gap-3">
          <Button asChild className="w-full sm:w-auto sm:px-7" variant="go">
            <Link to="/signup">Create account</Link>
          </Button>

          {inviteCodeRequired ? (
            <p className="text-pencil text-center text-sm text-pretty">
              Invite code required to create an account.
            </p>
          ) : null}
        </div>
      </div>

      <figure className="border-rule mt-9 border-y pt-2 pb-5 md:mt-11 md:pt-3 md:pb-6">
        <div className="bg-paper mx-auto max-w-[880px] overflow-hidden">
          <img
            alt={HERO_PLATE_ALT}
            className="kora-art-light aspect-[21/9] h-auto w-full object-cover object-center"
            decoding="async"
            fetchPriority="high"
            height={864}
            src="/illustrations/ledger-architecture-light.webp"
            width={1152}
          />
          <img
            alt={HERO_PLATE_ALT}
            className="kora-art-dark aspect-[21/9] h-auto w-full object-cover object-center"
            decoding="async"
            fetchPriority="high"
            height={864}
            src="/illustrations/ledger-architecture-dark.webp"
            width={1152}
          />
        </div>

        <figcaption className="border-rule divide-rule mt-3 grid grid-cols-1 divide-y border-t pt-4 md:mt-4 md:grid-cols-4 md:divide-x md:divide-y-0 md:pt-5">
          {HERO_DIAGRAM_CAPTIONS.map((item) => (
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
