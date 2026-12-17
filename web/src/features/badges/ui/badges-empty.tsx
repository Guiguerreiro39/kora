import { Link } from "@tanstack/react-router";
import * as React from "react";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { Button } from "@/shared/ui/button";
import { DraftingFrame } from "@/shared/ui/drafting-frame";

export interface BadgesEmptyProps {
  pathId: string;
  firstStep?: StepView | null;
}

export function BadgesEmpty({ pathId, firstStep }: BadgesEmptyProps) {
  const headingId = React.useId();

  return (
    <DraftingFrame
      accentRule
      animate
      aria-labelledby={headingId}
      as="section"
      className="mt-6 p-5 md:p-6"
      tone="paper"
    >
      <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
        No Badges yet
      </h2>
      <p className="text-graphite mt-1.5 max-w-[48ch] text-sm text-pretty">
        {firstStep
          ? `Complete Step 1 (${firstStep.title}) to unlock your First Step Badge. The locked list below shows what unlocks the rest.`
          : "Complete your first Step to unlock First Step. The locked list below shows what unlocks the rest."}
      </p>
      {firstStep ? (
        <div className="mt-4">
          <Button asChild variant="go">
            <Link params={{ pathId, stepId: firstStep.id }} to="/paths/$pathId/steps/$stepId">
              Open Step 1
            </Link>
          </Button>
        </div>
      ) : null}
    </DraftingFrame>
  );
}
