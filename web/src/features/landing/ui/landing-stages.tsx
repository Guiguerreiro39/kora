import * as React from "react";
import { LANDING_STAGES } from "@/features/landing/model/landing-content";

export function LandingStages() {
  const headingId = React.useId();

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule border-t"
      data-slot="landing-stages"
    >
      <div className="mx-auto w-full max-w-[1040px] px-4 py-12 md:px-8 md:py-16">
        <div className="max-w-[58ch]">
          <h2
            className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance md:text-xl"
            id={headingId}
          >
            How Kora works
          </h2>
          <p className="text-graphite mt-2 text-pretty">
            Three steady stages from a rough subject to verified understanding.
          </p>
        </div>

        <ol className="border-rule divide-rule mt-8 grid list-none grid-cols-1 divide-y border-t border-b p-0 md:grid-cols-3 md:divide-x md:divide-y-0">
          {LANDING_STAGES.map((stage) => (
            <li
              key={stage.number}
              className="flex flex-col gap-2 py-6 md:px-6 md:first:pl-0 md:last:pr-0"
            >
              <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                {stage.number}
              </span>
              <h3 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                {stage.title}
              </h3>
              <p className="text-graphite text-sm leading-relaxed text-pretty">
                {stage.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
