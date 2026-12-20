import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import {
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdNotesQueryKey,
  getGetApiV1StepsStepIdNoteQueryKey,
  putApiV1StepsStepIdNote,
} from "@/shared/api/generated/endpoints";
import type { StepNoteResponse } from "@/shared/api/generated/models/stepNoteResponse";

export const NOTE_AUTOSAVE_DEBOUNCE_MS = 800;

export type NoteSaveStatus = "idle" | "saving" | "saved" | "error";

export interface UseStepNoteAutosaveOptions {
  pathId: string;
  stepId: string;
  initialContent: string;
  debounceMs?: number;
}

/**
 * Debounced, serialized auto-save for one Step Note. Only one PUT is ever in flight; edits made
 * during a save are saved afterwards, a failed save keeps the draft and can be retried, and a
 * pending draft is written when the editor unmounts (for example when leaving the Step).
 */
export function useStepNoteAutosave({
  pathId,
  stepId,
  initialContent,
  debounceMs = NOTE_AUTOSAVE_DEBOUNCE_MS,
}: UseStepNoteAutosaveOptions) {
  const queryClient = useQueryClient();
  const [draft, setDraftState] = React.useState(initialContent);
  const [status, setStatus] = React.useState<NoteSaveStatus>("idle");

  const draftRef = React.useRef(initialContent);
  const lastSavedRef = React.useRef(initialContent);
  const lastConfirmedCacheRef = React.useRef<StepNoteResponse | undefined>(undefined);
  const inFlightRef = React.useRef(false);
  const unmountedRef = React.useRef(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const mutation = useMutation({
    mutationFn: (contentMarkdown: string) => putApiV1StepsStepIdNote(stepId, { contentMarkdown }),
  });
  const { mutateAsync } = mutation;

  const noteQueryKey = React.useMemo(() => getGetApiV1StepsStepIdNoteQueryKey(stepId), [stepId]);

  const cacheSavedNote = React.useCallback(
    (response: StepNoteResponse, updateNoteCache = true) => {
      lastConfirmedCacheRef.current = response;
      if (updateNoteCache) {
        queryClient.setQueryData(noteQueryKey, response);
      }
      void queryClient.invalidateQueries({
        queryKey: getGetApiV1PathsPathIdNotesQueryKey(pathId),
      });
      void queryClient.invalidateQueries({
        queryKey: getGetApiV1HomeQueryKey(),
      });
    },
    [noteQueryKey, pathId, queryClient],
  );

  const cacheOptimisticNote = React.useCallback(
    (content: string): StepNoteResponse | undefined => {
      void queryClient.cancelQueries({ queryKey: noteQueryKey });
      const previous = queryClient.getQueryData<StepNoteResponse>(noteQueryKey);
      if (lastConfirmedCacheRef.current === undefined && previous !== undefined) {
        lastConfirmedCacheRef.current = previous;
      }
      const optimistic: StepNoteResponse = {
        stepId,
        note:
          content.trim().length > 0
            ? {
                contentMarkdown: content,
                updatedAt: new Date().toISOString(),
              }
            : null,
      };
      queryClient.setQueryData<StepNoteResponse>(noteQueryKey, optimistic);
      return lastConfirmedCacheRef.current ?? previous;
    },
    [noteQueryKey, queryClient, stepId],
  );

  const rollbackOptimisticNote = React.useCallback(
    (previous: StepNoteResponse | undefined) => {
      if (previous !== undefined) {
        queryClient.setQueryData(noteQueryKey, previous);
      }
    },
    [noteQueryKey, queryClient],
  );

  const flushDirect = React.useCallback(
    (content: string) => {
      lastSavedRef.current = content;
      const previousCached = cacheOptimisticNote(content);
      void putApiV1StepsStepIdNote(stepId, { contentMarkdown: content })
        .then((response) => {
          cacheSavedNote(response);
        })
        .catch(() => {
          rollbackOptimisticNote(previousCached);
          void queryClient.invalidateQueries({
            queryKey: noteQueryKey,
          });
        });
    },
    [
      cacheOptimisticNote,
      cacheSavedNote,
      noteQueryKey,
      queryClient,
      rollbackOptimisticNote,
      stepId,
    ],
  );

  const clearTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const save = React.useCallback(async () => {
    clearTimer();
    if (inFlightRef.current) return;

    const content = draftRef.current;
    if (content === lastSavedRef.current) {
      setStatus((current) => (current === "error" || current === "saving" ? "idle" : current));
      return;
    }

    inFlightRef.current = true;
    setStatus("saving");
    const previousCached = cacheOptimisticNote(content);
    try {
      const response = await mutateAsync(content);
      lastSavedRef.current = content;
      // Preserve a newer optimistic cache entry (e.g. from flush() while this PUT was in flight)
      cacheSavedNote(response, draftRef.current === content);
      inFlightRef.current = false;
      if (unmountedRef.current) {
        if (draftRef.current !== lastSavedRef.current) {
          flushDirect(draftRef.current);
        }
        return;
      }
      if (draftRef.current === lastSavedRef.current) {
        setStatus("saved");
      } else {
        timerRef.current = setTimeout(() => void save(), debounceMs);
      }
    } catch {
      inFlightRef.current = false;
      if (unmountedRef.current) {
        rollbackOptimisticNote(previousCached);
        if (draftRef.current !== content && draftRef.current !== lastSavedRef.current) {
          flushDirect(draftRef.current);
        } else {
          void queryClient.invalidateQueries({
            queryKey: noteQueryKey,
          });
        }
        return;
      }
      rollbackOptimisticNote(previousCached);
      if (draftRef.current === lastSavedRef.current) {
        setStatus("idle");
        return;
      }
      if (draftRef.current !== content) {
        timerRef.current = setTimeout(() => void save(), debounceMs);
      }
      setStatus("error");
    }
  }, [
    cacheOptimisticNote,
    cacheSavedNote,
    clearTimer,
    debounceMs,
    flushDirect,
    mutateAsync,
    noteQueryKey,
    queryClient,
    rollbackOptimisticNote,
  ]);

  const setDraft = React.useCallback(
    (next: string) => {
      draftRef.current = next;
      setDraftState(next);
      clearTimer();
      if (inFlightRef.current) return;
      if (next === lastSavedRef.current) {
        setStatus((current) => (current === "saving" ? current : "idle"));
        return;
      }
      setStatus("idle");
      timerRef.current = setTimeout(() => void save(), debounceMs);
    },
    [clearTimer, debounceMs, save],
  );

  const flush = React.useCallback(() => {
    clearTimer();
    const pending = draftRef.current;
    if (pending === lastSavedRef.current) {
      return;
    }
    if (inFlightRef.current) {
      cacheOptimisticNote(pending);
      return;
    }
    void save();
  }, [cacheOptimisticNote, clearTimer, save]);

  const shouldWarnBeforeUnload =
    status === "saving" || status === "error" || draft !== lastSavedRef.current;

  React.useEffect(() => {
    if (!shouldWarnBeforeUnload) {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [shouldWarnBeforeUnload]);

  React.useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearTimer();
      const pending = draftRef.current;
      if (pending === lastSavedRef.current || inFlightRef.current) return;
      flushDirect(pending);
    };
  }, [clearTimer, flushDirect]);

  return { draft, setDraft, status, retry: save, flush };
}
