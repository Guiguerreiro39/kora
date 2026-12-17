import { Link } from "@tanstack/react-router";
import * as React from "react";
import { ParallaxLayer, RevealBlock } from "@/features/landing/ui/landing-motion";
import { Button } from "@/shared/ui/button";
import { DraftingFrame } from "@/shared/ui/drafting-frame";

export function LandingStarterTopics() {
  const headingId = React.useId();

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule bg-paper border-t"
      data-slot="landing-starter-topics"
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 py-16 md:px-8 md:py-24">
        <DraftingFrame borderVariant="band" className="py-12 md:py-16" tone="transparent">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <ParallaxLayer className="h-full w-full" offset={22}>
              <div className="kora-drafting-grid-soft absolute -inset-y-8 inset-x-0" />
            </ParallaxLayer>
          </div>

          <RevealBlock className="relative mx-auto max-w-[640px] px-2 text-center" y={22}>
            <h2
              className="text-ink mx-auto max-w-[20ch] text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance"
              id={headingId}
            >
              Ready to finish what you start?
            </h2>
            <p className="text-graphite mx-auto mt-4 max-w-[48ch] text-[16px] leading-[26px] font-normal text-pretty">
              Create your account and run your first Intake in under two minutes. Bring any subject,
              at your own weekly pace.
            </p>

            <Button asChild className="mt-8 w-full sm:w-auto sm:px-7" variant="go">
              <Link to="/signup">Create account</Link>
            </Button>
          </RevealBlock>
        </DraftingFrame>
      </div>
    </section>
  );
}
