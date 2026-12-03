import { useCompletionActions } from "@/features/progress/model/progress-mutations";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { Button } from "@/shared/ui/button";

export interface EmptyHomeProps {
  pathId: string;
  firstStep: StepView | null;
}

export function EmptyHome({ pathId, firstStep }: EmptyHomeProps) {
  const { tick } = useCompletionActions(pathId);

  if (!firstStep) {
    return null;
  }

  const firstResource = firstStep.resources[0];

  return (
    <div className="border-rule border-b py-6">
      <h1 className="text-ink text-base font-semibold">Start with Step 1: {firstStep.title}</h1>
      <p className="text-graphite mt-1 max-w-[48ch] text-sm text-pretty">
        Your first Completion earns {firstStep.xp} XP and the First Step Badge, and starts your
        Streak.
      </p>
      {firstStep.studyBriefMarkdown ? (
        <p className="text-ink mt-3 max-w-[54ch] text-sm text-pretty">
          {firstStep.studyBriefMarkdown}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {firstResource ? (
          <Button asChild variant="go">
            <a href={firstResource.url} rel="noopener" target="_blank">
              Open {firstResource.title}
              <svg
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.6}
                viewBox="0 0 24 24"
              >
                <path d="M9 5h10v10M19 5 6 18" />
              </svg>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </Button>
        ) : null}
        <Button
          onClick={() => {
            tick(firstStep.id, { fromHome: true });
          }}
          type="button"
          variant={firstResource ? "line" : "go"}
        >
          Mark complete
        </Button>
      </div>
    </div>
  );
}
