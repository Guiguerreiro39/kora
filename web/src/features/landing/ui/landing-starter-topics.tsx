import { Link } from "@tanstack/react-router";
import * as React from "react";
import { LANDING_STARTER_TOPICS } from "@/features/landing/model/landing-content";
import { Button } from "@/shared/ui/button";

export function LandingStarterTopics() {
  const headingId = React.useId();

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule border-t"
      data-slot="landing-starter-topics"
    >
      <div className="mx-auto w-full max-w-[1040px] px-4 py-12 md:px-8 md:py-16">
        <div className="max-w-[58ch]">
          <h2
            className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance md:text-xl"
            id={headingId}
          >
            Pick a topic to start
          </h2>
          <p className="text-graphite mt-2 text-pretty">
            Choose a starting subject to prefill your Intake conversation right after you create
            your account.
          </p>
        </div>

        <ul className="mt-6 flex list-none flex-wrap gap-2 p-0">
          {LANDING_STARTER_TOPICS.map((topic) => (
            <li key={topic}>
              <Link
                className="border-rule-strong bg-paper text-ink hover:bg-paper-2 inline-flex min-h-[var(--hit)] items-center rounded-md border px-3.5 text-sm font-medium no-underline transition-[background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-9"
                search={{ redirect: `/new?topic=${encodeURIComponent(topic)}` }}
                to="/signup"
              >
                {topic}
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-8 flex flex-col gap-3 md:flex-row md:items-center">
          <Button asChild className="w-full md:w-auto" variant="go">
            <Link to="/signup">Create account</Link>
          </Button>
          <Button asChild className="w-full md:w-auto" variant="line">
            <Link to="/login">Sign in</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
