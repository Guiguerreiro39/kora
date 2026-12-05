import { Link } from "@tanstack/react-router";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { Button } from "@/shared/ui/button";

export interface BadgesEmptyProps {
  pathId: string;
  firstStep?: StepView | null;
}

export function BadgesEmpty({ pathId, firstStep }: BadgesEmptyProps) {
  return (
    <div className="border-rule mt-2 border-b py-6">
      <h2 className="text-ink text-base font-semibold">No Badges yet</h2>
      <p className="text-graphite mt-1 max-w-[48ch] text-sm text-pretty">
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
    </div>
  );
}
