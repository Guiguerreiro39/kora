import * as React from "react";
import { LANDING_STAGES, type LandingStageId } from "@/features/landing/model/landing-content";
import { RevealBlock } from "@/features/landing/ui/landing-motion";

function ShapePathMotif() {
  return (
    <div
      aria-hidden="true"
      className="border-rule divide-rule flex h-28 flex-col justify-center divide-y border-y"
    >
      <div className="flex items-center justify-between gap-3 py-2 text-sm">
        <span className="text-graphite font-medium">Your goal</span>
        <span className="bg-rule block h-[2px] w-20 rounded-[1px]" />
      </div>
      <div className="flex items-center justify-between gap-3 py-2 text-sm">
        <span className="text-graphite font-medium">Your pace</span>
        <span className="bg-rule block h-[2px] w-14 rounded-[1px]" />
      </div>
      <div className="bg-accent-wash -mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2 text-sm">
        <span className="text-accent inline-flex items-center gap-1.5 font-semibold">
          <svg
            aria-hidden="true"
            className="size-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.8}
            viewBox="0 0 24 24"
          >
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
          Path ready
        </span>
        <span className="bg-accent block h-[2px] w-16 rounded-[1px]" />
      </div>
    </div>
  );
}

function StudyStepMotif() {
  return (
    <div
      aria-hidden="true"
      className="border-rule divide-rule grid h-28 grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] divide-x border-y"
    >
      <div className="flex flex-col justify-between py-2.5 pr-3.5">
        <div>
          <span className="text-ink block text-sm font-medium">Study Guide</span>
          <span className="bg-rule mt-2 block h-[2px] w-full rounded-[1px]" />
          <span className="bg-rule mt-1.5 block h-[2px] w-4/5 rounded-[1px]" />
        </div>
        <div className="border-rule flex items-center justify-between border-t pt-2">
          <span className="text-graphite text-sm">Resources</span>
          <svg
            aria-hidden="true"
            className="text-pencil size-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.6}
            viewBox="0 0 24 24"
          >
            <path d="M9 5h10v10M19 5 6 18" />
          </svg>
        </div>
      </div>

      <div className="flex flex-col justify-between py-2.5 pl-3.5">
        <div className="border-rule flex items-center gap-3 border-b pb-1.5 text-sm">
          <span className="border-accent text-accent -mb-[7px] border-b-2 pb-1.5 font-medium">
            Tutor
          </span>
          <span className="text-pencil">Notes</span>
        </div>
        <div className="space-y-1.5 pt-2">
          <span className="bg-rule block h-[2px] w-full rounded-[1px]" />
          <span className="bg-accent/55 block h-[2px] w-3/4 rounded-[1px]" />
          <span className="bg-rule block h-[2px] w-2/3 rounded-[1px]" />
        </div>
      </div>
    </div>
  );
}

function VerifyRecallMotif() {
  return (
    <div
      aria-hidden="true"
      className="border-rule flex h-28 flex-col justify-between border-y py-3"
    >
      <div className="flex items-center gap-2.5">
        <div className="grid h-2 flex-1 grid-cols-4 gap-[3px]">
          <span className="bg-accent rounded-[1px]" />
          <span className="bg-accent rounded-[1px]" />
          <span className="bg-accent rounded-[1px]" />
          <span className="bg-accent rounded-[1px]" />
        </div>

        <svg
          aria-hidden="true"
          className="text-accent size-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
          viewBox="0 0 24 24"
        >
          <path d="M5 12h14m-5-5 5 5-5 5" />
        </svg>

        <span className="text-accent inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold">
          <span className="bg-accent size-2 rounded-full" />
          Next Chapter
        </span>
      </div>

      <div className="border-rule flex items-center justify-between gap-3 border-t pt-3">
        <span className="text-graphite text-sm">Weekly Streak</span>
        <div className="flex items-center gap-[3px]">
          <span className="bg-accent size-3 rounded-[2px]" />
          <span className="bg-accent size-3 rounded-[2px]" />
          <span className="bg-accent size-3 rounded-[2px]" />
          <span className="bg-accent size-3 rounded-[2px]" />
          <span className="border-accent bg-paper size-3 rounded-[2px] border" />
          <span className="bg-rule size-3 rounded-[2px]" />
          <span className="bg-rule size-3 rounded-[2px]" />
        </div>
      </div>
    </div>
  );
}

function StageMotif({ stageId }: { stageId: LandingStageId }) {
  switch (stageId) {
    case "shape-path":
      return <ShapePathMotif />;
    case "study-step":
      return <StudyStepMotif />;
    case "verify-recall":
      return <VerifyRecallMotif />;
  }
}

export function LandingStages() {
  const headingId = React.useId();

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule bg-paper scroll-mt-20 border-t"
      data-slot="landing-stages"
      id="how-it-works"
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 py-16 md:px-8 md:py-24">
        <RevealBlock className="max-w-[60ch]">
          <h2
            className="text-ink max-w-[24ch] text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance"
            id={headingId}
          >
            How Kora turns a goal into a habit
          </h2>
          <p className="text-graphite mt-4 text-[16px] leading-[26px] font-normal text-pretty">
            Three clear steps from a blank page to real understanding, for any subject you choose.
          </p>
        </RevealBlock>

        <ol className="border-rule divide-rule mt-10 grid list-none grid-cols-1 divide-y border-y p-0 md:mt-12 md:grid-cols-3 md:divide-x md:divide-y-0">
          {LANDING_STAGES.map((stage, index) => (
            <li key={stage.id} className="py-8 md:px-8 md:py-10 md:first:pl-0 md:last:pr-0">
              <RevealBlock delay={index * 0.09} y={24}>
                <StageMotif stageId={stage.id} />

                <h3 className="text-ink mt-6 text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-balance">
                  {stage.title}
                </h3>
                <p className="text-graphite mt-2 text-[16px] leading-[26px] font-normal text-pretty">
                  {stage.description}
                </p>
              </RevealBlock>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
