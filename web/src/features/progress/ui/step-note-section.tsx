import * as React from "react";
import {
  NOTE_AUTOSAVE_DEBOUNCE_MS,
  type NoteSaveStatus,
  useStepNoteAutosave,
} from "@/features/progress/model/step-note-autosave";
import { useGetApiV1StepsStepIdNote } from "@/shared/api/generated/endpoints";
import { Button } from "@/shared/ui/button";
import { MarkdownContent } from "@/shared/ui/markdown-content";

type NoteMode = "write" | "preview";

export interface StepNoteSectionProps {
  pathId: string;
  stepId: string;
  /** Idle time before a draft is saved; exposed so tests can run quickly. */
  debounceMs?: number;
}

export function StepNoteSection({
  pathId,
  stepId,
  debounceMs = NOTE_AUTOSAVE_DEBOUNCE_MS,
}: StepNoteSectionProps) {
  const headingId = React.useId();
  const { data, isError, isPending, refetch } = useGetApiV1StepsStepIdNote(stepId);

  return (
    <section aria-labelledby={headingId} className="border-rule mt-8 border-t pt-5">
      <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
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
        <div aria-busy="true" className="bg-rule mt-3 h-24 w-full rounded-[2px]" />
      ) : (
        <StepNoteEditor
          debounceMs={debounceMs}
          initialContent={data.note?.contentMarkdown ?? ""}
          key={stepId}
          pathId={pathId}
          stepId={stepId}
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
}

function StepNoteEditor({ pathId, stepId, initialContent, debounceMs }: StepNoteEditorProps) {
  const [mode, setMode] = React.useState<NoteMode>("write");
  const { draft, setDraft, status, retry } = useStepNoteAutosave({
    pathId,
    stepId,
    initialContent,
    debounceMs,
  });

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <ModeButton
            active={mode === "write"}
            onSelect={() => {
              setMode("write");
            }}
          >
            Write
          </ModeButton>
          <ModeButton
            active={mode === "preview"}
            onSelect={() => {
              setMode("preview");
            }}
          >
            Preview
          </ModeButton>
        </div>
        <NoteSaveIndicator onRetry={retry} status={status} />
      </div>

      {mode === "write" ? (
        <textarea
          aria-label="Note"
          className="border-rule-strong bg-paper text-ink placeholder:text-pencil min-h-32 w-full resize-y rounded-md border px-3 py-2 text-[16px] leading-6 transition-colors"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          placeholder="Write your own notes for this Step. Markdown is supported."
          value={draft}
        />
      ) : (
        <div className="border-rule min-h-32 rounded-md border px-3 py-2">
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
  onSelect: () => void;
  children: React.ReactNode;
}

function ModeButton({ active, onSelect, children }: ModeButtonProps) {
  return (
    <Button
      aria-pressed={active}
      className={active ? "bg-paper-2 text-ink" : undefined}
      onClick={onSelect}
      type="button"
      variant="text"
    >
      {children}
    </Button>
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
    <p aria-live="polite" className="text-pencil text-sm">
      {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : null}
    </p>
  );
}
