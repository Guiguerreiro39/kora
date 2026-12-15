import * as React from "react";

interface EditorialArtworkProps {
  lightSrc: string;
  darkSrc: string;
  alt: string;
}

function EditorialArtwork({ lightSrc, darkSrc, alt }: EditorialArtworkProps) {
  return (
    <div className="border-rule bg-paper overflow-hidden rounded-md border">
      <img
        alt={alt}
        className="kora-art-light aspect-[4/3] h-auto w-full object-cover"
        decoding="async"
        height={864}
        loading="lazy"
        src={lightSrc}
        width={1152}
      />
      <img
        alt={alt}
        className="kora-art-dark aspect-[4/3] h-auto w-full object-cover"
        decoding="async"
        height={864}
        loading="lazy"
        src={darkSrc}
        width={1152}
      />
    </div>
  );
}

export function EditorialContrast() {
  const headingId = React.useId();

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule border-t"
      data-slot="landing-editorial-contrast"
    >
      <div className="mx-auto w-full max-w-[1040px] px-4 py-12 md:px-8 md:py-16">
        <div className="max-w-[60ch]">
          <h2
            className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance md:text-xl"
            id={headingId}
          >
            Why it holds up in week 4
          </h2>
          <p className="text-graphite mt-2 text-pretty">
            Generic AI study plans look tidy on day one and fall apart once the material gets dense.
            Kora keeps your Path grounded in checked sources, honest recall, and calm weekly pacing.
          </p>
        </div>

        <div className="border-rule divide-rule mt-8 divide-y border-t border-b">
          {/* Band 1: Verified external Resources + Quiz-isolated Tutor */}
          <div className="grid grid-cols-1 items-center gap-8 py-8 md:grid-cols-12 md:gap-12 md:py-10">
            <div className="divide-rule divide-y md:col-span-6">
              <div className="pb-6">
                <h3 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                  Verified external Resources
                </h3>
                <p className="text-graphite mt-2 text-sm leading-relaxed text-pretty">
                  Every Draft Path verifies Resource URLs against real primary documentation, talks,
                  and interactive labs—dropping dead links or generic homepages before your Path
                  ever starts.
                </p>
              </div>

              <div className="pt-6">
                <h3 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                  Quiz-isolated Tutor
                </h3>
                <p className="text-graphite mt-2 text-sm leading-relaxed text-pretty">
                  Ask the Step Tutor for worked intuition or Socratic hints grounded in your Study
                  Guide, Resources, Notes, and Intake Brief—while keeping Quiz questions and answers
                  strictly separated so every pass reflects real recall.
                </p>
              </div>
            </div>

            <div className="md:col-span-6">
              <EditorialArtwork
                alt="Architectural ink and burnt-orange diagram linking a branching Prerequisite graph to a structured Path ledger grid and segmented Chapter progress bars."
                darkSrc="/illustrations/ledger-architecture-dark.webp"
                lightSrc="/illustrations/ledger-architecture-light.webp"
              />
            </div>
          </div>

          {/* Band 2: Chapter Summaries + Desktop and mobile sync */}
          <div className="grid grid-cols-1 items-center gap-8 py-8 md:grid-cols-12 md:gap-12 md:py-10">
            <div className="order-2 md:order-1 md:col-span-6">
              <EditorialArtwork
                alt="Architectural drafting compass and geometric ring beside calibrated ruler ticks representing steady weekly Streak cadence."
                darkSrc="/illustrations/ledger-compass-dark.webp"
                lightSrc="/illustrations/ledger-compass-light.webp"
              />
            </div>

            <div className="divide-rule order-1 divide-y md:order-2 md:col-span-6">
              <div className="pb-6">
                <h3 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                  Chapter Summaries
                </h3>
                <p className="text-graphite mt-2 text-sm leading-relaxed text-pretty">
                  When a Chapter reaches completion, Kora synthesizes its Steps, Study Briefs, Study
                  Guides, and your personal Notes into a durable Chapter Summary built for fast
                  revision weeks later.
                </p>
              </div>

              <div className="pt-6">
                <h3 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                  Desktop and mobile sync
                </h3>
                <p className="text-graphite mt-2 text-sm leading-relaxed text-pretty">
                  Draft a branching Path and study deep guides at your desk, then review Notes,
                  Chapter Summaries, and your timezone-calibrated weekly Streak from your phone
                  without losing context.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
