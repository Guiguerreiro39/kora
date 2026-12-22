export type NoteSaveStatus = "idle" | "saving" | "saved" | "error";

export interface NoteAutosaveMachineState<TContent extends string = string> {
  draft: TContent;
  lastSaved: TContent;
  inFlight: TContent | null;
  status: NoteSaveStatus;
  timerPending: boolean;
  unmounted: boolean;
}

export type NoteAutosaveEvent<TContent extends string = string> =
  | { type: "edit"; next: TContent }
  | { type: "timerFire" }
  | { type: "flush" }
  | { type: "retry" }
  | { type: "saveSucceeded" }
  | { type: "saveFailed" }
  | { type: "unmount" };

export type NoteAutosaveEffect<TContent extends string = string> =
  | { type: "clearTimer" }
  | { type: "scheduleTimer" }
  | { type: "startSave"; content: TContent }
  | { type: "cacheOptimisticNote"; content: TContent }
  | { type: "cacheSavedNote"; updateNoteCache: boolean }
  | { type: "restoreConfirmedNote" }
  | { type: "rollbackOptimisticNote" }
  | { type: "invalidateNoteQuery" }
  | { type: "flushDirect"; content: TContent };

export interface NoteAutosaveTransition<TContent extends string = string> {
  state: NoteAutosaveMachineState<TContent>;
  effects: NoteAutosaveEffect<TContent>[];
}

export function createInitialNoteAutosaveState<TContent extends string>(
  initialContent: TContent,
): NoteAutosaveMachineState<TContent> {
  return {
    draft: initialContent,
    lastSaved: initialContent,
    inFlight: null,
    status: "idle",
    timerPending: false,
    unmounted: false,
  };
}

function stepSaveAttempt<TContent extends string>(
  state: NoteAutosaveMachineState<TContent>,
): NoteAutosaveMachineState<TContent> {
  if (state.unmounted) {
    return state;
  }
  if (state.inFlight !== null) {
    return {
      ...state,
      timerPending: false,
    };
  }
  if (state.draft === state.lastSaved) {
    const nextStatus: NoteSaveStatus =
      state.status === "error" || state.status === "saving" ? "idle" : state.status;
    return {
      ...state,
      status: nextStatus,
      timerPending: false,
    };
  }
  return {
    ...state,
    inFlight: state.draft,
    status: "saving",
    timerPending: false,
  };
}

export function stepNoteAutosave<TContent extends string>(
  state: NoteAutosaveMachineState<TContent>,
  event: NoteAutosaveEvent<TContent>,
): NoteAutosaveMachineState<TContent> {
  switch (event.type) {
    case "edit": {
      if (state.unmounted) {
        return state;
      }
      if (state.inFlight !== null) {
        return {
          ...state,
          draft: event.next,
          timerPending: false,
        };
      }
      if (event.next === state.lastSaved) {
        return {
          ...state,
          draft: event.next,
          status: "idle",
          timerPending: false,
        };
      }
      return {
        ...state,
        draft: event.next,
        status: "idle",
        timerPending: true,
      };
    }

    case "timerFire": {
      if (!state.timerPending) {
        return state;
      }
      return stepSaveAttempt(state);
    }

    case "retry": {
      return stepSaveAttempt(state);
    }

    case "flush": {
      if (state.unmounted) {
        return state;
      }
      if (state.draft === state.lastSaved) {
        const nextStatus: NoteSaveStatus =
          state.inFlight === null && state.status === "saving" ? "idle" : state.status;
        return {
          ...state,
          status: nextStatus,
          timerPending: false,
        };
      }
      if (state.inFlight !== null) {
        return {
          ...state,
          timerPending: false,
        };
      }
      return {
        ...state,
        inFlight: state.draft,
        status: "saving",
        timerPending: false,
      };
    }

    case "saveSucceeded": {
      if (state.inFlight === null) {
        return state;
      }
      const savedContent = state.inFlight;
      if (state.unmounted) {
        if (state.draft !== savedContent) {
          return {
            ...state,
            lastSaved: state.draft,
            inFlight: null,
            timerPending: false,
          };
        }
        return {
          ...state,
          lastSaved: savedContent,
          inFlight: null,
          timerPending: false,
        };
      }
      if (state.draft === savedContent) {
        return {
          ...state,
          lastSaved: savedContent,
          inFlight: null,
          status: "saved",
          timerPending: false,
        };
      }
      return {
        ...state,
        lastSaved: savedContent,
        inFlight: null,
        status: "saving",
        timerPending: true,
      };
    }

    case "saveFailed": {
      if (state.inFlight === null) {
        return state;
      }
      const failedContent = state.inFlight;
      if (state.unmounted) {
        if (state.draft !== failedContent && state.draft !== state.lastSaved) {
          return {
            ...state,
            lastSaved: state.draft,
            inFlight: null,
            timerPending: false,
          };
        }
        return {
          ...state,
          inFlight: null,
          timerPending: false,
        };
      }
      if (state.draft === state.lastSaved) {
        return {
          ...state,
          inFlight: null,
          status: "idle",
          timerPending: false,
        };
      }
      if (state.draft !== failedContent) {
        return {
          ...state,
          inFlight: null,
          status: "error",
          timerPending: true,
        };
      }
      return {
        ...state,
        inFlight: null,
        status: "error",
        timerPending: false,
      };
    }

    case "unmount": {
      if (state.unmounted) {
        return state;
      }
      if (state.draft !== state.lastSaved && state.inFlight === null) {
        return {
          ...state,
          lastSaved: state.draft,
          timerPending: false,
          unmounted: true,
        };
      }
      return {
        ...state,
        timerPending: false,
        unmounted: true,
      };
    }
  }
}

export function transitionNoteAutosave<TContent extends string>(
  state: NoteAutosaveMachineState<TContent>,
  event: NoteAutosaveEvent<TContent>,
): NoteAutosaveTransition<TContent> {
  const nextState = stepNoteAutosave(state, event);
  const effects: NoteAutosaveEffect<TContent>[] = [];

  switch (event.type) {
    case "edit": {
      if (state.unmounted) {
        break;
      }
      effects.push({ type: "clearTimer" });
      if (
        state.inFlight === null &&
        event.next === state.lastSaved &&
        state.draft !== state.lastSaved
      ) {
        effects.push({ type: "restoreConfirmedNote" });
      }
      if (nextState.timerPending) {
        effects.push({ type: "scheduleTimer" });
      }
      break;
    }

    case "timerFire": {
      if (state.unmounted || !state.timerPending) {
        break;
      }
      effects.push({ type: "clearTimer" });
      if (state.inFlight === null && nextState.inFlight !== null) {
        effects.push({ type: "startSave", content: nextState.inFlight });
      }
      break;
    }

    case "retry": {
      if (state.unmounted) {
        break;
      }
      effects.push({ type: "clearTimer" });
      if (state.inFlight === null && nextState.inFlight !== null) {
        effects.push({ type: "startSave", content: nextState.inFlight });
      }
      break;
    }

    case "flush": {
      if (state.unmounted) {
        break;
      }
      effects.push({ type: "clearTimer" });
      if (state.inFlight !== null) {
        if (state.draft !== state.inFlight) {
          effects.push({ type: "cacheOptimisticNote", content: state.draft });
        }
        break;
      }
      if (state.draft === state.lastSaved) {
        break;
      }
      if (nextState.inFlight !== null) {
        effects.push({ type: "startSave", content: nextState.inFlight });
      }
      break;
    }

    case "saveSucceeded": {
      if (state.inFlight === null) {
        break;
      }
      const savedContent = state.inFlight;
      effects.push({
        type: "cacheSavedNote",
        updateNoteCache: state.draft === savedContent,
      });
      if (state.unmounted) {
        if (state.draft !== savedContent) {
          effects.push({ type: "flushDirect", content: state.draft });
        }
      } else if (nextState.timerPending) {
        effects.push({ type: "scheduleTimer" });
      }
      break;
    }

    case "saveFailed": {
      if (state.inFlight === null) {
        break;
      }
      const failedContent = state.inFlight;
      effects.push({ type: "rollbackOptimisticNote" });
      if (state.unmounted) {
        if (state.draft !== failedContent && state.draft !== state.lastSaved) {
          effects.push({ type: "flushDirect", content: state.draft });
        } else {
          effects.push({ type: "invalidateNoteQuery" });
        }
      } else if (nextState.timerPending) {
        effects.push({ type: "scheduleTimer" });
      }
      break;
    }

    case "unmount": {
      if (state.unmounted) {
        break;
      }
      effects.push({ type: "clearTimer" });
      if (state.draft !== state.lastSaved && state.inFlight === null) {
        effects.push({ type: "flushDirect", content: state.draft });
      }
      break;
    }
  }

  return { state: nextState, effects };
}

export function shouldWarnBeforeUnload<TContent extends string>(
  state: NoteAutosaveMachineState<TContent>,
): boolean {
  return state.status === "saving" || state.status === "error" || state.draft !== state.lastSaved;
}
