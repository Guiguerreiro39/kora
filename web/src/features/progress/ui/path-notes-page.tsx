import { Link } from "@tanstack/react-router";
import { useAuthSession } from "@/features/auth/api/session";
import { LoadError } from "@/features/progress/ui/load-error";
import { useGetApiV1PathsPathIdNotes } from "@/shared/api/generated/endpoints";
import { formatBadgeDate } from "@/shared/lib/format";
import { MarkdownContent } from "@/shared/ui/markdown-content";

export interface PathNotesPageProps {
  pathId: string;
}

export function PathNotesPage({ pathId }: PathNotesPageProps) {
  const { user } = useAuthSession();
  const timeZone = user?.timezone ?? "UTC";
  const { data: notes, isError, isPending, refetch } = useGetApiV1PathsPathIdNotes(pathId);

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
    return null;
  }

  return (
    <>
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
          <p className="text-graphite mt-1 max-w-[44ch] text-sm text-pretty">
            Write a Note in any Step and it shows up here, grouped by Chapter and Step.
          </p>
        </div>
      )}
    </>
  );
}
