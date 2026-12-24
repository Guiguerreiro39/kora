export type TutorThreadState = "empty" | "populated";
export type TutorTurnState = "idle" | "streaming" | "resetting" | "error";
export type TutorDraftState = "empty" | "typed";

export interface StepTutorSseState {
  readonly thread: TutorThreadState;
  readonly turn: TutorTurnState;
  readonly draft: TutorDraftState;
  readonly mounted: boolean;
}

export type StepTutorSseEvent =
  | { readonly type: "typeDraft" }
  | { readonly type: "clearDraft" }
  | { readonly type: "receiveStudyGuidePrompt" }
  | { readonly type: "sendTurn" }
  | { readonly type: "turnDone" }
  | { readonly type: "turnFailRestoreDraft" }
  | { readonly type: "startReset" }
  | { readonly type: "resetDone" }
  | { readonly type: "resetFailed" }
  | { readonly type: "unmountTutor" };

export type StepTutorSseEffect =
  | { readonly type: "startStream" }
  | { readonly type: "abortStream" }
  | { readonly type: "startReset" }
  | { readonly type: "prefillDraft" }
  | { readonly type: "restoreDraft" }
  | { readonly type: "clearDraft" };

export interface StepTutorSseTransition {
  readonly state: StepTutorSseState;
  readonly effects: readonly StepTutorSseEffect[];
}

export function createInitialStepTutorSseState(): StepTutorSseState {
  return {
    thread: "empty",
    turn: "idle",
    draft: "empty",
    mounted: true,
  };
}

export function canSendTutorTurn(state: StepTutorSseState, isLocked: boolean): boolean {
  return (
    state.mounted &&
    !isLocked &&
    state.draft === "typed" &&
    (state.turn === "idle" || state.turn === "error")
  );
}

export function canResetTutorThread(state: StepTutorSseState, isLocked: boolean): boolean {
  return state.mounted && !isLocked && state.thread === "populated" && state.turn === "idle";
}

export function stepTutorSse(
  state: StepTutorSseState,
  event: StepTutorSseEvent,
): StepTutorSseState {
  switch (event.type) {
    case "typeDraft": {
      if (!state.mounted || state.draft === "typed" || state.turn === "resetting") return state;
      return {
        ...state,
        draft: "typed",
      };
    }

    case "clearDraft": {
      if (!state.mounted || state.draft === "empty") return state;
      return {
        ...state,
        draft: "empty",
        turn: state.turn === "error" ? "idle" : state.turn,
      };
    }

    case "receiveStudyGuidePrompt": {
      if (!state.mounted || state.turn === "resetting") return state;
      if (state.turn === "idle" || state.turn === "error") {
        return {
          ...state,
          turn: "streaming",
          draft: "empty",
        };
      }
      if (state.draft === "typed") return state;
      return {
        ...state,
        draft: "typed",
      };
    }

    case "sendTurn": {
      if (!state.mounted || state.draft !== "typed") return state;
      if (state.turn !== "idle" && state.turn !== "error") return state;
      return {
        ...state,
        turn: "streaming",
        draft: "empty",
      };
    }

    case "turnDone": {
      if (!state.mounted || state.turn !== "streaming") return state;
      return {
        ...state,
        thread: "populated",
        turn: "idle",
      };
    }

    case "turnFailRestoreDraft": {
      if (!state.mounted || state.turn !== "streaming") return state;
      return {
        ...state,
        turn: "error",
        draft: "typed",
      };
    }

    case "startReset": {
      if (!state.mounted || state.thread !== "populated" || state.turn !== "idle") return state;
      return {
        ...state,
        turn: "resetting",
      };
    }

    case "resetDone": {
      if (!state.mounted || state.turn !== "resetting") return state;
      return {
        ...state,
        thread: "empty",
        turn: "idle",
        draft: "empty",
      };
    }

    case "resetFailed": {
      if (!state.mounted || state.turn !== "resetting") return state;
      return {
        ...state,
        turn: "idle",
      };
    }

    case "unmountTutor": {
      if (!state.mounted) return state;
      return {
        ...state,
        turn: "idle",
        mounted: false,
      };
    }
  }
}

export function transitionStepTutorSse(
  state: StepTutorSseState,
  event: StepTutorSseEvent,
): StepTutorSseTransition {
  const nextState = stepTutorSse(state, event);
  const effects: StepTutorSseEffect[] = [];

  if (nextState === state) {
    return { state: nextState, effects };
  }

  switch (event.type) {
    case "receiveStudyGuidePrompt": {
      if (nextState.turn === "streaming" && state.turn !== "streaming") {
        effects.push({ type: "clearDraft" }, { type: "startStream" });
      } else {
        effects.push({ type: "prefillDraft" });
      }
      break;
    }
    case "sendTurn": {
      effects.push({ type: "clearDraft" }, { type: "startStream" });
      break;
    }
    case "turnFailRestoreDraft": {
      effects.push({ type: "restoreDraft" });
      break;
    }
    case "startReset": {
      effects.push({ type: "startReset" });
      break;
    }
    case "resetDone": {
      effects.push({ type: "clearDraft" });
      break;
    }
    case "unmountTutor": {
      if (state.turn === "streaming") {
        effects.push({ type: "abortStream" });
      }
      break;
    }
    default:
      break;
  }

  return { state: nextState, effects };
}
