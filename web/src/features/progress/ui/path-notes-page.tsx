import { Link } from "@tanstack/react-router";
import * as React from "react";
import { useAuthSession } from "@/features/auth/api/session";
import { selectCurrentStep, selectFirstStep } from "@/features/progress/model/selectors";
import { LoadError } from "@/features/progress/ui/load-error";
import {
  useGetApiV1PathsPathId,
  useGetApiV1PathsPathIdNotes,
} from "@/shared/api/generated/endpoints";
import type { PathNoteItem } from "@/shared/api/generated/models/pathNoteItem";
import type { PathNotesChapter } from "@/shared/api/generated/models/pathNotesChapter";
import { formatBadgeDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { DisclosurePanel } from "@/shared/ui/disclosure";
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

function findLatestNoteStepId(chapters: readonly PathNotesChapter[]): string | null {
  let latestStepId: string | null = null;
  let latestTime = Number.NEGATIVE_INFINITY;

  for (const chapter of chapters) {
    for (const note of chapter.notes) {
      const parsed = Date.parse(note.updatedAt);
      const timestamp = Number.isNaN(parsed) ? 0 : parsed;
      if (latestStepId === null || timestamp > latestTime) {
        latestTime = timestamp;
        latestStepId = note.stepId;
      }
    }
  }

  return latestStepId;
}

function PathNotesSkeleton() {
  return (
    <SkeletonRegion label="Loading Notes">
      <div className="space-y-2">
        <div className="flex items-center gap-2.5">
          <SkeletonBar className="h-7 w-24 animate-pulse motion-reduce:animate-none" />
          <svg
            aria-hidden="true"
            className="text-pencil size-4 shrink-0 animate-spin motion-reduce:animate-none"
            data-slot="loading-spinner"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-20"
              cx="12"
              cy="12"
              r="9"
              stroke="currentColor"
              strokeWidth="2"
            />
            <path
              d="M21 12a9 9 0 0 0-9-9"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2"
            />
          </svg>
        </div>
        <SkeletonBar className="h-4 w-[48%] animate-pulse motion-reduce:animate-none" />
      </div>
      {SKELETON_NOTE_GROUPS.map((group) => (
        <div key={group.id} className="border-rule mt-8 border-t pt-3">
          <SkeletonBar
            className={`h-4 animate-pulse motion-reduce:animate-none ${group.headingWidth}`}
          />
          <ul className="mt-2 list-none p-0">
            {group.rows.map((titleWidth) => (
              <li
                key={`${group.id}-${titleWidth}`}
                className="border-rule border-b py-4 last:border-b-0"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <SkeletonBar
                    className={`h-4 animate-pulse motion-reduce:animate-none ${titleWidth}`}
                  />
                  <SkeletonBar className="h-3 w-20 animate-pulse motion-reduce:animate-none" />
                </div>
                <div className="mt-3 space-y-2">
                  <SkeletonBar className="h-3.5 w-[88%] animate-pulse motion-reduce:animate-none" />
                  <SkeletonBar className="h-3.5 w-[64%] animate-pulse motion-reduce:animate-none" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </SkeletonRegion>
  );
}

interface NoteAccordionItemProps {
  pathId: string;
  chapterNumber: number;
  note: PathNoteItem;
  timeZone: string;
  isOpen: boolean;
  onToggle: () => void;
}

function NoteAccordionItem({
  pathId,
  chapterNumber,
  note,
  timeZone,
  isOpen,
  onToggle,
}: NoteAccordionItemProps) {
  const panelId = React.useId();

  return (
    <li className="border-rule border-b last:border-b-0">
      <div className="flex items-center gap-2 py-1.5">
        <button
          aria-controls={panelId}
          aria-expanded={isOpen}
          className="group hover:bg-paper-2 -ml-2 flex min-h-[var(--hit)] min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2 py-2 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
          onClick={onToggle}
          type="button"
        >
          <svg
            aria-hidden="true"
            className={cn(
              "text-pencil group-hover:text-ink size-3.5 shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
              isOpen && "rotate-90",
            )}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.6}
            viewBox="0 0 24 24"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-pencil shrink-0 font-mono text-xs font-medium tracking-normal tabular-nums">
                {`Ch ${chapterNumber}, Step ${note.stepNumber}`}
              </span>
              <span className="text-ink min-w-0 text-base font-medium text-pretty">
                {note.stepTitle}
              </span>
            </div>
            <span className="text-pencil mt-0.5 block font-mono text-xs font-medium tracking-normal tabular-nums">
              {`Updated ${formatBadgeDate(note.updatedAt, timeZone)}`}
            </span>
          </div>
        </button>

        <Link
          aria-label={`Open Step ${note.stepNumber}: ${note.stepTitle}`}
          className="text-graphite hover:text-ink decoration-rule-strong inline-flex min-h-[var(--hit)] shrink-0 items-center px-2 text-sm font-medium underline-offset-[3px] transition-colors duration-[var(--t-press)] ease-out hover:underline motion-reduce:transition-none md:min-h-[32px]"
          params={{ pathId, stepId: note.stepId }}
          search={{ tab: "notes" }}
          to="/paths/$pathId/steps/$stepId"
        >
          Open Step
        </Link>
      </div>

      <DisclosurePanel id={panelId} open={isOpen}>
        <div className="pt-1 pb-4 pl-6">
          <div className="border-rule bg-paper-2 [&_code]:bg-paper [&_pre]:bg-paper rounded-md border px-4 py-3.5">
            <MarkdownContent content={note.contentMarkdown} />
          </div>
        </div>
      </DisclosurePanel>
    </li>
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
  const [userExpandedIds, setUserExpandedIds] = React.useState<ReadonlySet<string> | null>(null);

  const prevPathIdRef = React.useRef(pathId);
  if (prevPathIdRef.current !== pathId) {
    prevPathIdRef.current = pathId;
    setUserExpandedIds(null);
  }

  const allNoteStepIds = React.useMemo(
    () => (notes ? notes.chapters.flatMap((chapter) => chapter.notes.map((n) => n.stepId)) : []),
    [notes],
  );

  const latestNoteStepId = React.useMemo(
    () => (notes ? findLatestNoteStepId(notes.chapters) : null),
    [notes],
  );

  const expandedIds = React.useMemo(() => {
    if (userExpandedIds !== null) {
      return userExpandedIds;
    }
    return new Set(latestNoteStepId ? [latestNoteStepId] : []);
  }, [latestNoteStepId, userExpandedIds]);

  const allExpanded =
    allNoteStepIds.length > 0 && allNoteStepIds.every((stepId) => expandedIds.has(stepId));

  const toggleNote = React.useCallback(
    (stepId: string) => {
      setUserExpandedIds((current) => {
        const base = current ?? new Set<string>(latestNoteStepId ? [latestNoteStepId] : []);
        const next = new Set(base);
        if (next.has(stepId)) {
          next.delete(stepId);
        } else {
          next.add(stepId);
        }
        return next;
      });
    },
    [latestNoteStepId],
  );

  const toggleAll = React.useCallback(() => {
    if (allExpanded) {
      setUserExpandedIds(new Set());
    } else {
      setUserExpandedIds(new Set(allNoteStepIds));
    }
  }, [allExpanded, allNoteStepIds]);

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
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <p className="text-graphite text-pretty">
              {`${notes.totalNotes} ${notes.totalNotes === 1 ? "Note" : "Notes"} in ${notes.path.title}.`}
            </p>
            {notes.totalNotes > 1 ? (
              <Button onClick={toggleAll} type="button" variant="text">
                {allExpanded ? "Collapse all" : "Expand all"}
              </Button>
            ) : null}
          </div>
          {notes.chapters.map((chapter) => (
            <section aria-labelledby={`notes-${chapter.id}`} className="mt-8" key={chapter.id}>
              <h2
                className="text-ink border-ink border-t pt-3 pb-1 text-base font-semibold tracking-[-0.01em]"
                id={`notes-${chapter.id}`}
              >
                {`Chapter ${chapter.number}: ${chapter.title}`}
              </h2>
              <ul className="list-none p-0">
                {chapter.notes.map((note) => (
                  <NoteAccordionItem
                    chapterNumber={chapter.number}
                    isOpen={expandedIds.has(note.stepId)}
                    key={note.stepId}
                    note={note}
                    onToggle={() => {
                      toggleNote(note.stepId);
                    }}
                    pathId={pathId}
                    timeZone={timeZone}
                  />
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
