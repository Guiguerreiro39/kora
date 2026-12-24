export type QuizPhase =
  | "closed"
  | "loading"
  | "error_quota"
  | "error_locked"
  | "answering"
  | "submitting"
  | "graded_pass"
  | "graded_fail"
  | "skip_dialog";

export type QuizMode = "graded" | "practice";
export type LoadToken = "t0" | "t1";
export type InFlightToken = "none" | LoadToken;
export type StepCompletionMethod = "none" | "quiz" | "override";

export interface StepQuizMachineState {
  readonly phase: QuizPhase;
  readonly mode: QuizMode;
  readonly loadToken: LoadToken;
  readonly inFlightToken: InFlightToken;
  readonly hasLoadedQuiz: boolean;
  readonly answeredAll: boolean;
  readonly completionMethod: StepCompletionMethod;
}

export type StepQuizEvent =
  | { readonly type: "openGraded" }
  | { readonly type: "openPractice" }
  | { readonly type: "loadSuccess" }
  | { readonly type: "loadQuotaError" }
  | { readonly type: "loadLockedError" }
  | { readonly type: "staleLoadArrive" }
  | { readonly type: "answerAll" }
  | { readonly type: "submitQuiz" }
  | { readonly type: "gradePass" }
  | { readonly type: "gradeFail" }
  | { readonly type: "retakeQuiz" }
  | { readonly type: "openSkipDialog" }
  | { readonly type: "confirmSkipOverride" }
  | { readonly type: "cancelLoad" }
  | { readonly type: "closeSheet" }
  | { readonly type: "switchStep" };

export type StepQuizEffect =
  | { readonly type: "startLoad"; readonly fresh: boolean }
  | { readonly type: "bumpLoadToken" }
  | { readonly type: "submitAttempt" };

export interface StepQuizTransition {
  readonly state: StepQuizMachineState;
  readonly effects: readonly StepQuizEffect[];
}

export function createInitialStepQuizState(): StepQuizMachineState {
  return {
    phase: "closed",
    mode: "graded",
    loadToken: "t0",
    inFlightToken: "none",
    hasLoadedQuiz: false,
    answeredAll: false,
    completionMethod: "none",
  };
}

function nextToken(current: LoadToken): LoadToken {
  return current === "t0" ? "t1" : "t0";
}

export function canSubmitStepQuiz(state: StepQuizMachineState): boolean {
  return state.phase === "answering" && state.hasLoadedQuiz && state.answeredAll;
}

export function stepQuiz(state: StepQuizMachineState, event: StepQuizEvent): StepQuizMachineState {
  switch (event.type) {
    case "openGraded": {
      if (state.phase !== "closed" || state.completionMethod !== "none") return state;
      if (state.hasLoadedQuiz) {
        return {
          ...state,
          phase: "answering",
          mode: "graded",
        };
      }
      const token = nextToken(state.loadToken);
      return {
        ...state,
        phase: "loading",
        mode: "graded",
        loadToken: token,
        inFlightToken: token,
        answeredAll: false,
      };
    }

    case "openPractice": {
      if (state.phase !== "closed" || state.completionMethod === "none") return state;
      if (state.hasLoadedQuiz) {
        return {
          ...state,
          phase: "answering",
          mode: "practice",
        };
      }
      const token = nextToken(state.loadToken);
      return {
        ...state,
        phase: "loading",
        mode: "practice",
        loadToken: token,
        inFlightToken: token,
        answeredAll: false,
      };
    }

    case "loadSuccess": {
      if (state.phase !== "loading" || state.inFlightToken !== state.loadToken) return state;
      return {
        ...state,
        phase: "answering",
        inFlightToken: "none",
        hasLoadedQuiz: true,
        answeredAll: false,
      };
    }

    case "loadQuotaError": {
      if (state.phase !== "loading" || state.inFlightToken !== state.loadToken) return state;
      return {
        ...state,
        phase: "error_quota",
        inFlightToken: "none",
      };
    }

    case "loadLockedError": {
      if (state.phase !== "loading" || state.inFlightToken !== state.loadToken) return state;
      return {
        ...state,
        phase: "error_locked",
        inFlightToken: "none",
      };
    }

    case "staleLoadArrive": {
      if (state.inFlightToken === "none" || state.inFlightToken === state.loadToken) return state;
      return {
        ...state,
        inFlightToken: "none",
      };
    }

    case "answerAll": {
      if (state.phase !== "answering" || state.answeredAll) return state;
      return {
        ...state,
        answeredAll: true,
      };
    }

    case "submitQuiz": {
      if (state.phase !== "answering" || !state.answeredAll) return state;
      return {
        ...state,
        phase: "submitting",
      };
    }

    case "gradePass": {
      if (state.phase !== "submitting") return state;
      return {
        ...state,
        phase: "graded_pass",
        completionMethod: state.mode === "graded" ? "quiz" : state.completionMethod,
      };
    }

    case "gradeFail": {
      if (state.phase !== "submitting") return state;
      return {
        ...state,
        phase: "graded_fail",
      };
    }

    case "retakeQuiz": {
      if (state.phase !== "graded_fail") return state;
      return {
        ...state,
        phase: "answering",
        answeredAll: false,
      };
    }

    case "openSkipDialog": {
      if (state.phase !== "closed" || state.completionMethod !== "none") return state;
      return {
        ...state,
        phase: "skip_dialog",
      };
    }

    case "confirmSkipOverride": {
      if (state.phase !== "skip_dialog" || state.completionMethod === "quiz") return state;
      return {
        ...state,
        phase: "closed",
        completionMethod: "override",
        hasLoadedQuiz: false,
        answeredAll: false,
      };
    }

    case "cancelLoad": {
      if (state.phase !== "loading") return state;
      return {
        ...state,
        phase: "closed",
        loadToken: nextToken(state.loadToken),
        hasLoadedQuiz: false,
        answeredAll: false,
      };
    }

    case "closeSheet": {
      if (state.phase === "closed" || state.phase === "loading" || state.phase === "submitting") {
        return state;
      }
      if (state.phase === "graded_pass" || state.phase === "graded_fail") {
        return {
          ...state,
          phase: "closed",
          hasLoadedQuiz: false,
          answeredAll: false,
        };
      }
      return {
        ...state,
        phase: "closed",
      };
    }

    case "switchStep": {
      if (state.phase === "closed" && state.completionMethod === "none" && !state.hasLoadedQuiz) {
        return state;
      }
      return {
        phase: "closed",
        mode: "graded",
        loadToken: nextToken(state.loadToken),
        inFlightToken: state.inFlightToken,
        hasLoadedQuiz: false,
        answeredAll: false,
        completionMethod: "none",
      };
    }
  }
}

export function transitionStepQuiz(
  state: StepQuizMachineState,
  event: StepQuizEvent,
): StepQuizTransition {
  const nextState = stepQuiz(state, event);
  const effects: StepQuizEffect[] = [];

  if (nextState === state) {
    return { state: nextState, effects };
  }

  switch (event.type) {
    case "openGraded":
    case "openPractice": {
      if (nextState.phase === "loading") {
        effects.push({ type: "bumpLoadToken" }, { type: "startLoad", fresh: false });
      }
      break;
    }
    case "cancelLoad":
    case "switchStep": {
      effects.push({ type: "bumpLoadToken" });
      break;
    }
    case "submitQuiz": {
      effects.push({ type: "submitAttempt" });
      break;
    }
    default:
      break;
  }

  return { state: nextState, effects };
}
