import { m } from "motion/react";
import * as React from "react";
import {
  NOTE_AUTOSAVE_DEBOUNCE_MS,
  type NoteSaveStatus,
  useStepNoteAutosave,
} from "@/features/progress/model/step-note-autosave";
import { useGetApiV1StepsStepIdNote } from "@/shared/api/generated/endpoints";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/loader";
import { MarkdownContent } from "@/shared/ui/markdown-content";
import {
  DEFAULT_SKELETON_DELAY_MS,
  SkeletonBar,
  SkeletonRegion,
  useDelayedPending,
} from "@/shared/ui/skeleton";

type NoteMode = "write" | "preview";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export interface StepNoteSectionProps {
  pathId: string;
  stepId: string;
  /** Idle time before a draft is saved; exposed so tests can run quickly. */
  debounceMs?: number;
  /** Rail layout omits the top divider used when stacked inline below Resources. */
  variant?: "inline" | "rail";
  /** Hide visible heading when the Companion Rail tab header provides the Notes label. */
  hideHeading?: boolean;
  /** Optional ref populated with an imperative flush function for pre-navigation saves. */
  flushRef?: React.MutableRefObject<(() => void) | null>;
  /** Optional ref populated with a helper to append Markdown chunks into the Note draft. */
  appendRef?: React.MutableRefObject<((markdown: string) => void) | null>;
  /** Notifies parent whenever draft content transitions between empty and non-empty. */
  onHasContentChange?: (hasContent: boolean) => void;
}

export function StepNoteSection({
  pathId,
  stepId,
  debounceMs = NOTE_AUTOSAVE_DEBOUNCE_MS,
  variant = "inline",
  hideHeading = false,
  flushRef,
  appendRef,
  onHasContentChange,
}: StepNoteSectionProps) {
  const headingId = React.useId();
  const { data, isError, isPending, refetch } = useGetApiV1StepsStepIdNote(stepId);
  const showSkeleton = useDelayedPending(isPending, DEFAULT_SKELETON_DELAY_MS);

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        variant === "inline" && "border-rule mt-8 border-t pt-5",
        variant === "rail" && "flex h-full min-h-0 flex-1 flex-col",
      )}
    >
      <h2
        className={cn(
          "text-ink text-base font-semibold tracking-[-0.01em]",
          variant === "rail" && "shrink-0",
          hideHeading && "wide:sr-only",
        )}
        id={headingId}
      >
        Notes
      </h2>
      {isError ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-alarm text-sm" role="alert">
            Couldn’t load your Note.
          </p>
          <Button
            onClick={() => {
              void refetch();
            }}
            type="button"
            variant="line"
          >
            Reload
          </Button>
        </div>
      ) : isPending ? (
        showSkeleton ? (
          <SkeletonRegion
            className={cn(
              "mt-3",
              variant === "rail" ? "wide:mt-0 flex min-h-0 flex-1 flex-col gap-3" : "space-y-3",
            )}
            label="Loading Note…"
          >
            <div className="flex shrink-0 items-center gap-4">
              <SkeletonBar className="h-4 w-12" />
              <SkeletonBar className="h-4 w-14" />
            </div>
            <SkeletonBar
              className={cn("w-full", variant === "rail" ? "min-h-40 flex-1" : "h-32")}
            />
          </SkeletonRegion>
        ) : null
      ) : (
        <StepNoteEditor
          appendRef={appendRef}
          debounceMs={debounceMs}
          flushRef={flushRef}
          hideHeading={hideHeading}
          initialContent={data.note?.contentMarkdown ?? ""}
          key={stepId}
          onHasContentChange={onHasContentChange}
          pathId={pathId}
          stepId={stepId}
          variant={variant}
        />
      )}
    </section>
  );
}

interface StepNoteEditorProps {
  pathId: string;
  stepId: string;
  initialContent: string;
  debounceMs: number;
  variant: "inline" | "rail";
  hideHeading: boolean;
  flushRef?: React.MutableRefObject<(() => void) | null>;
  appendRef?: React.MutableRefObject<((markdown: string) => void) | null>;
  onHasContentChange?: (hasContent: boolean) => void;
}

function StepNoteEditor({
  pathId,
  stepId,
  initialContent,
  debounceMs,
  variant,
  hideHeading,
  flushRef,
  appendRef,
  onHasContentChange,
}: StepNoteEditorProps) {
  const switcherId = React.useId();
  const [mode, setMode] = React.useState<NoteMode>("write");
  const { draft, setDraft, status, retry, flush } = useStepNoteAutosave({
    pathId,
    stepId,
    initialContent,
    debounceMs,
  });

  const latestDraftRef = React.useRef(draft);
  latestDraftRef.current = draft;

  React.useEffect(() => {
    onHasContentChange?.(draft.trim().length > 0);
  }, [draft, onHasContentChange]);

  React.useEffect(() => {
    if (!flushRef) {
      return;
    }
    flushRef.current = flush;
    return () => {
      if (flushRef.current === flush) {
        flushRef.current = null;
      }
    };
  }, [flush, flushRef]);

  React.useEffect(() => {
    if (!appendRef) {
      return;
    }
    const append = (chunk: string) => {
      const trimmed = chunk.trim();
      if (!trimmed) {
        return;
      }
      const current = latestDraftRef.current;
      const next = current.trim().length > 0 ? `${current.trimEnd()}\n\n${trimmed}` : trimmed;
      setDraft(next);
    };
    appendRef.current = append;
    return () => {
      if (appendRef.current === append) {
        appendRef.current = null;
      }
    };
  }, [appendRef, setDraft]);

  return (
    <div
      className={cn(
        hideHeading ? "mt-3 wide:mt-0" : "mt-3",
        variant === "rail" ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-3",
      )}
    >
      <div className="border-rule flex shrink-0 flex-wrap items-center justify-between gap-3 border-b">
        <div className="-mb-px flex items-center gap-4">
          <ModeButton
            active={mode === "write"}
            layoutId={`step-note-mode-${switcherId}`}
            onSelect={() => {
              setMode("write");
            }}
          >
            Write
          </ModeButton>
          <ModeButton
            active={mode === "preview"}
            layoutId={`step-note-mode-${switcherId}`}
            onSelect={() => {
              setMode("preview");
            }}
          >
            Preview
          </ModeButton>
        </div>
        <div className="pb-1.5">
          <NoteSaveIndicator onRetry={retry} status={status} />
        </div>
      </div>

      {mode === "write" ? (
        <textarea
          aria-label="Note"
          className={cn(
            "border-rule-strong bg-paper text-ink placeholder:text-pencil w-full rounded-md border px-3 py-2 text-[16px] leading-6 transition-colors md:text-base",
            variant === "rail"
              ? "min-h-0 flex-1 resize-none overflow-y-auto overscroll-contain"
              : "min-h-32 resize-y",
          )}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          placeholder="Write your own notes for this Step. Markdown is supported."
          value={draft}
        />
      ) : (
        <div
          className={cn(
            "border-rule bg-paper-2 [&_code]:bg-paper [&_pre]:bg-paper rounded-md border px-4 py-3",
            variant === "rail" ? "min-h-0 flex-1 overflow-y-auto overscroll-contain" : "min-h-32",
          )}
        >
          {draft.trim().length > 0 ? (
            <MarkdownContent content={draft} />
          ) : (
            <p className="text-pencil text-sm">Nothing to preview yet.</p>
          )}
        </div>
      )}
    </div>
  );
}

interface ModeButtonProps {
  active: boolean;
  layoutId: string;
  onSelect: () => void;
  children: React.ReactNode;
}

function ModeButton({ active, layoutId, onSelect, children }: ModeButtonProps) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "relative inline-flex min-h-[var(--hit)] cursor-pointer items-center border-0 bg-transparent pb-2 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[32px]",
        active ? "text-ink" : "text-graphite hover:text-ink",
      )}
      onClick={onSelect}
      type="button"
    >
      <span>{children}</span>
      {active ? (
        <m.span
          aria-hidden="true"
          className="border-accent pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2"
          layoutId={layoutId}
          transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
        />
      ) : null}
    </button>
  );
}

interface NoteSaveIndicatorProps {
  status: NoteSaveStatus;
  onRetry: () => void;
}

function NoteSaveIndicator({ status, onRetry }: NoteSaveIndicatorProps) {
  if (status === "error") {
    return (
      <div className="flex items-center gap-2" role="alert">
        <span className="text-alarm text-sm">Not saved</span>
        <Button onClick={onRetry} type="button" variant="line">
          Retry
        </Button>
      </div>
    );
  }

  return (
    <p aria-live="polite" className="text-pencil inline-flex items-center gap-1.5 text-sm">
      {status === "saving" ? (
        <>
          <Spinner data-slot="saving-spinner" size="sm" tone="accent" />
          <span>Saving…</span>
        </>
      ) : status === "saved" ? (
        "Saved"
      ) : null}
    </p>
  );
}
