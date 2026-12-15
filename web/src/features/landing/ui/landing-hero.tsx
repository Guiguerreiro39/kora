import { Link } from "@tanstack/react-router";
import * as React from "react";
import { WorkspacePreview } from "@/features/landing/ui/workspace-preview";
import { Button } from "@/shared/ui/button";

export interface LandingHeroProps {
  inviteCodeRequired: boolean;
}

export function LandingHero({ inviteCodeRequired }: LandingHeroProps) {
  const heroHeadingId = React.useId();

  return (
    <section
      aria-labelledby={heroHeadingId}
      className="mx-auto w-full max-w-[1040px] px-4 py-12 md:px-8 md:py-16"
      data-slot="landing-hero"
    >
      <div className="max-w-[640px]">
        <h1
          className="text-ink max-w-[22ch] text-xl font-semibold tracking-[-0.02em] text-balance md:text-[36px] md:leading-[42px]"
          id={heroHeadingId}
        >
          Turn any deep topic into a structured learning Path.
        </h1>

        <p className="text-graphite mt-4 max-w-[56ch] text-base text-pretty md:text-lg">
          Kora helps self-directed Learners turn ambitious subjects into private, AI-generated
          Paths—pairing sequenced Chapters, Study Briefs, on-demand Study Guides, a Tutor, and
          Quizzes with a calm weekly Streak ledger.
        </p>

        <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center">
          <Button asChild className="w-full md:w-auto" variant="go">
            <Link to="/signup">Create account</Link>
          </Button>
          <Button asChild className="w-full md:w-auto" variant="line">
            <Link to="/login">Sign in</Link>
          </Button>
        </div>

        {inviteCodeRequired ? (
          <p className="text-pencil mt-3 text-sm text-pretty">
            Invite-only deployment — an invite code is required to create an account.
          </p>
        ) : null}
      </div>

      <WorkspacePreview />
    </section>
  );
}
