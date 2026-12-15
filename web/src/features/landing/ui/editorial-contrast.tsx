import * as React from "react";

interface EditorialArtworkProps {
  lightSrc: string;
  darkSrc: string;
  alt: string;
}

function EditorialArtwork({ lightSrc, darkSrc, alt }: EditorialArtworkProps) {
  return (
    <div className="border-rule relative overflow-hidden border-y py-4 md:py-6">
      <div
        aria-hidden="true"
        className="kora-drafting-grid-soft pointer-events-none absolute inset-0"
      />
      <img
        alt={alt}
        className="kora-art-light kora-art-blend relative aspect-[4/3] h-auto w-full object-contain"
        decoding="async"
        height={864}
        loading="lazy"
        src={lightSrc}
        width={1152}
      />
      <img
        alt={alt}
        className="kora-art-dark kora-art-blend relative aspect-[4/3] h-auto w-full object-contain"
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
      className="border-rule bg-paper scroll-mt-20 border-t"
      data-slot="landing-editorial-contrast"
      id="why-kora"
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 py-16 md:px-8 md:py-24">
        <div className="max-w-[60ch]">
          <h2
            className="text-ink max-w-[24ch] text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance"
            id={headingId}
          >
            Built to keep you studying past week one
          </h2>
          <p className="text-graphite mt-4 text-[16px] leading-[26px] font-normal text-pretty">
            Chat threads get buried and gamified streaks reward tapping instead of learning. Kora
            stays calm, verified, and grounded in real recall.
          </p>
        </div>

        <div className="border-rule divide-rule mt-10 divide-y border-y md:mt-12">
          {/* Band 1: Verified links + Quiz-isolated Tutor */}
          <div className="grid grid-cols-1 items-center gap-8 py-10 md:grid-cols-12 md:gap-12 md:py-14">
            <div className="divide-rule divide-y md:col-span-6">
              <div className="pb-7">
                <h3 className="text-ink text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-balance">
                  Verified links, not dead ends
                </h3>
                <p className="text-graphite mt-2 text-[16px] leading-[26px] font-normal text-pretty">
                  Every Draft Path checks its reading, video, and reference links before you begin.
                  Broken pages and vague homepages are removed so your study time goes into real
                  material.
                </p>
              </div>

              <div className="pt-7">
                <h3 className="text-ink text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-balance">
                  A Tutor that protects your Quizzes
                </h3>
                <p className="text-graphite mt-2 text-[16px] leading-[26px] font-normal text-pretty">
                  Ask the Step Tutor for plain-language explanations or gentle hints grounded in
                  your Study Guide and Notes. Quiz questions and answers stay strictly separate so
                  every pass reflects real recall.
                </p>
              </div>
            </div>

            <div className="md:col-span-6">
              <EditorialArtwork
                alt="Architectural ink and burnt-orange diagram showing a Step reading spine beside an isolated Tutor column and recall checkpoints."
                darkSrc="/illustrations/ledger-study-dark.webp"
                lightSrc="/illustrations/ledger-study-light.webp"
              />
            </div>
          </div>

          {/* Band 2: Chapter Summaries from your Notes + Calm weekly cadence across devices */}
          <div className="grid grid-cols-1 items-center gap-8 py-10 md:grid-cols-12 md:gap-12 md:py-14">
            <div className="order-2 md:order-1 md:col-span-6">
              <EditorialArtwork
                alt="Architectural drafting compass and geometric ring beside calibrated ruler ticks representing steady weekly Streak cadence."
                darkSrc="/illustrations/ledger-compass-dark.webp"
                lightSrc="/illustrations/ledger-compass-light.webp"
              />
            </div>

            <div className="divide-rule order-1 divide-y md:order-2 md:col-span-6">
              <div className="pb-7">
                <h3 className="text-ink text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-balance">
                  Chapter Summaries from your Notes
                </h3>
                <p className="text-graphite mt-2 text-[16px] leading-[26px] font-normal text-pretty">
                  When you finish a Chapter, Kora brings together its Steps, Study Guides, and your
                  own Notes into a clean Chapter Summary you can revisit weeks later.
                </p>
              </div>

              <div className="pt-7">
                <h3 className="text-ink text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-balance">
                  Calm weekly cadence across devices
                </h3>
                <p className="text-graphite mt-2 text-[16px] leading-[26px] font-normal text-pretty">
                  Plan a Path and read full Study Guides at your desk, then review Notes, Chapter
                  Summaries, and your Monday-to-Sunday Streak from your phone without losing your
                  place.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
