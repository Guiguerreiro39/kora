import { Link } from "@tanstack/react-router";
import * as React from "react";
import { LANDING_STARTER_TOPICS } from "@/features/landing/model/landing-content";
import { Button } from "@/shared/ui/button";

export function LandingStarterTopics() {
  const headingId = React.useId();
  const listBaseId = React.useId();

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule border-t"
      data-slot="landing-starter-topics"
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 py-16 md:px-8 md:py-24">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:items-start md:gap-12">
          <div className="md:col-span-5">
            <h2
              className="text-ink max-w-[16ch] text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance"
              id={headingId}
            >
              Pick a topic you have been putting off
            </h2>
            <p className="text-graphite mt-4 max-w-[44ch] text-[16px] leading-[26px] font-normal text-pretty">
              Choose a curated subject to prefill your Intake right after sign-up, or start from any
              topic of your own.
            </p>

            <div className="mt-8">
              <Button asChild className="w-full sm:w-auto sm:px-7" variant="go">
                <Link to="/signup">Create account</Link>
              </Button>
            </div>
          </div>

          <div className="md:col-span-7">
            <ul className="border-rule divide-rule m-0 list-none divide-y border-y p-0">
              {LANDING_STARTER_TOPICS.map((topic, index) => {
                const summaryId = `${listBaseId}-summary-${index}`;
                return (
                  <li key={topic.title}>
                    <Link
                      aria-describedby={summaryId}
                      aria-label={topic.title}
                      className="group hover:bg-paper-2 flex min-h-[var(--hit)] items-center justify-between gap-4 px-2 py-5 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:px-3"
                      search={{ redirect: `/new?topic=${encodeURIComponent(topic.title)}` }}
                      to="/signup"
                    >
                      <span className="min-w-0">
                        <span className="text-ink block text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-balance">
                          {topic.title}
                        </span>
                        <span
                          className="text-graphite mt-0.5 block text-sm text-pretty"
                          id={summaryId}
                        >
                          {topic.summary}
                        </span>
                      </span>

                      <svg
                        aria-hidden="true"
                        className="text-pencil group-hover:text-accent size-4 shrink-0 transition-[color,transform] duration-[var(--t-press)] ease-out group-hover:translate-x-[2px] group-hover:-translate-y-[2px] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
                        fill="none"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.6}
                        viewBox="0 0 24 24"
                      >
                        <path d="M7 17 17 7M9 7h8v8" />
                      </svg>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
