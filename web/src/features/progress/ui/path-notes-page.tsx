import { Link } from "@tanstack/react-router";
import { useAuthSession } from "@/features/auth/api/session";
import { selectCurrentStep, selectFirstStep } from "@/features/progress/model/selectors";
import { LoadError } from "@/features/progress/ui/load-error";
import {
  useGetApiV1PathsPathId,
  useGetApiV1PathsPathIdNotes,
} from "@/shared/api/generated/endpoints";
import { formatBadgeDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { MarkdownContent } from "@/shared/ui/markdown-content";
import {
  DEFAULT_SKELETON_DELAY_MS,
  SkeletonBar,
  SkeletonRegion,
  useDelayedPending,
} from "@/shared/ui/skeleton";

const SKELETON_NOTE_GROUPS = [
  { id: "notes-group-1", headingWidth: "w-[46%]", rows: ["w-[58%]", "w-[44%]"] },
  { id: "notes-group-2", headingWidth: "w-[38%]", rows: ["w-[52%]"] },
] as const;

function PathNotesSkeleton() {
  return (
    <SkeletonRegion label="Loading Notes">
      <div className="space-y-2">
        <SkeletonBar className="h-7 w-24" />
        <SkeletonBar className="h-4 w-[48%]" />
      </div>
      {SKELETON_NOTE_GROUPS.map((group) => (
        <div key={group.id} className="border-rule mt-8 border-t pt-3">
          <SkeletonBar className={`h-4 ${group.headingWidth}`} />
          <ul className="mt-2 list-none p-0">
            {group.rows.map((titleWidth) => (
              <li
                key={`${group.id}-${titleWidth}`}
                className="border-rule border-b py-4 last:border-b-0"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <SkeletonBar className={`h-4 ${titleWidth}`} />
                  <SkeletonBar className="h-3 w-20" />
                </div>
                <div className="mt-3 space-y-2">
                  <SkeletonBar className="h-3.5 w-[88%]" />
                  <SkeletonBar className="h-3.5 w-[64%]" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </SkeletonRegion>
  );
}

export interface PathNotesPageProps {
  pathId: string;
}

export function PathNotesPage({ pathId }: PathNotesPageProps) {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: notes, isError, isPending, refetch } = useGetApiV1PathsPathIdNotes(pathId);
  const { data: progress } = useGetApiV1PathsPathId(pathId);
  const showSkeleton = useDelayedPending(isPending, DEFAULT_SKELETON_DELAY_MS);

  if (isError) {
    return (
      <LoadError
        onReload={() => {
          void refetch();
        }}
      />
    );
  }

  if (isPending || !notes) {
    return showSkeleton ? <PathNotesSkeleton /> : null;
  }

  const currentStep = progress ? selectCurrentStep(progress) : null;
  const targetStep = currentStep ?? (progress ? selectFirstStep(progress) : null);

  return (
    <div className="content-reveal">
      <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
        Notes
      </h1>
      {notes.totalNotes > 0 ? (
        <>
          <p className="text-graphite mt-1 text-pretty">
            {`${notes.totalNotes} ${notes.totalNotes === 1 ? "Note" : "Notes"} in ${notes.path.title}.`}
          </p>
          {notes.chapters.map((chapter) => (
            <section aria-labelledby={`notes-${chapter.id}`} className="mt-8" key={chapter.id}>
              <h2
                className="text-ink border-ink border-t pt-3 text-base font-semibold tracking-[-0.01em]"
                id={`notes-${chapter.id}`}
              >
                {`Chapter ${chapter.number}: ${chapter.title}`}
              </h2>
              <ul className="list-none p-0">
                {chapter.notes.map((note) => (
                  <li className="border-rule border-b py-4 last:border-b-0" key={note.stepId}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <Link
                        className="text-ink decoration-rule-strong inline-flex min-h-[var(--hit)] items-center text-sm font-medium underline-offset-[3px] hover:underline md:min-h-0"
                        params={{ pathId, stepId: note.stepId }}
                        to="/paths/$pathId/steps/$stepId"
                      >
                        {`Step ${note.stepNumber}: ${note.stepTitle}`}
                      </Link>
                      <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                        {`Updated ${formatBadgeDate(note.updatedAt, timeZone)}`}
                      </span>
                    </div>
                    <MarkdownContent className="mt-2" content={note.contentMarkdown} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <div className="border-rule mt-2 border-b py-6">
          <h2 className="text-ink text-base font-semibold">No Notes yet</h2>
          <p className="text-graphite mt-1 max-w-[48ch] text-sm text-pretty">
            {targetStep
              ? `Capture key ideas while studying ${targetStep.title}. Any Note you write in a Step appears here, grouped by Chapter.`
              : "Write a Note in any Step and it shows up here, grouped by Chapter and Step."}
          </p>
          {targetStep ? (
            <div className="mt-4">
              <Button asChild variant="go">
                <Link
                  params={{ pathId, stepId: targetStep.id }}
                  search={{ tab: "notes" }}
                  to="/paths/$pathId/steps/$stepId"
                >
                  {currentStep
                    ? `Write Note for Step ${targetStep.number}`
                    : `Open Step ${targetStep.number} Notes`}
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
