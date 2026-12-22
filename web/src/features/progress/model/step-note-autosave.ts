import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import {
  createInitialNoteAutosaveState,
  type NoteAutosaveEvent,
  type NoteAutosaveMachineState,
  type NoteSaveStatus,
  shouldWarnBeforeUnload,
  transitionNoteAutosave,
} from "@/features/progress/model/step-note-autosave.machine";
import {
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdNotesQueryKey,
  getGetApiV1StepsStepIdNoteQueryKey,
  putApiV1StepsStepIdNote,
} from "@/shared/api/generated/endpoints";
import type { StepNoteResponse } from "@/shared/api/generated/models/stepNoteResponse";

export const NOTE_AUTOSAVE_DEBOUNCE_MS = 800;

export type { NoteSaveStatus };

export interface UseStepNoteAutosaveOptions {
  pathId: string;
  stepId: string;
  initialContent: string;
  debounceMs?: number;
}

interface EffectContext {
  response?: StepNoteResponse;
  previousCached?: StepNoteResponse;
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
  const [snapshot, setSnapshot] = React.useState<NoteAutosaveMachineState>(() =>
    createInitialNoteAutosaveState(initialContent),
  );

  const stateRef = React.useRef<NoteAutosaveMachineState>(snapshot);
  const lastConfirmedCacheRef = React.useRef<StepNoteResponse | undefined>(undefined);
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

  const dispatchRef = React.useRef<(event: NoteAutosaveEvent, context?: EffectContext) => void>(
    () => {},
  );

  const dispatch = React.useCallback(
    (event: NoteAutosaveEvent, context?: EffectContext) => {
      const prevState = stateRef.current;
      const { state: nextState, effects } = transitionNoteAutosave(prevState, event);
      stateRef.current = nextState;

      if (
        !nextState.unmounted &&
        (nextState.draft !== prevState.draft ||
          nextState.status !== prevState.status ||
          nextState.lastSaved !== prevState.lastSaved)
      ) {
        setSnapshot(nextState);
      }

      for (const effect of effects) {
        switch (effect.type) {
          case "clearTimer": {
            clearTimer();
            break;
          }
          case "scheduleTimer": {
            clearTimer();
            timerRef.current = setTimeout(() => {
              dispatchRef.current({ type: "timerFire" });
            }, debounceMs);
            break;
          }
          case "startSave": {
            const previousCached = cacheOptimisticNote(effect.content);
            void mutateAsync(effect.content)
              .then((response) => {
                dispatchRef.current({ type: "saveSucceeded" }, { response });
              })
              .catch(() => {
                dispatchRef.current({ type: "saveFailed" }, { previousCached });
              });
            break;
          }
          case "cacheOptimisticNote": {
            cacheOptimisticNote(effect.content);
            break;
          }
          case "cacheSavedNote": {
            if (context?.response !== undefined) {
              cacheSavedNote(context.response, effect.updateNoteCache);
            }
            break;
          }
          case "restoreConfirmedNote": {
            rollbackOptimisticNote(lastConfirmedCacheRef.current);
            break;
          }
          case "rollbackOptimisticNote": {
            rollbackOptimisticNote(context?.previousCached);
            break;
          }
          case "invalidateNoteQuery": {
            void queryClient.invalidateQueries({
              queryKey: noteQueryKey,
            });
            break;
          }
          case "flushDirect": {
            flushDirect(effect.content);
            break;
          }
        }
      }
    },
    [
      cacheOptimisticNote,
      cacheSavedNote,
      clearTimer,
      debounceMs,
      flushDirect,
      mutateAsync,
      noteQueryKey,
      queryClient,
      rollbackOptimisticNote,
    ],
  );

  dispatchRef.current = dispatch;

  const setDraft = React.useCallback((next: string) => {
    dispatchRef.current({ type: "edit", next });
  }, []);

  const retry = React.useCallback(() => {
    dispatchRef.current({ type: "retry" });
  }, []);

  const flush = React.useCallback(() => {
    dispatchRef.current({ type: "flush" });
  }, []);

  const warnBeforeUnload = shouldWarnBeforeUnload(snapshot);

  React.useEffect(() => {
    if (!warnBeforeUnload) {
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
  }, [warnBeforeUnload]);

  React.useEffect(() => {
    stateRef.current = { ...stateRef.current, unmounted: false };
    return () => {
      dispatchRef.current({ type: "unmount" });
    };
  }, []);

  return { draft: snapshot.draft, setDraft, status: snapshot.status, retry, flush };
}
