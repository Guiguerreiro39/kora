import * as React from "react";
import type { HudItem } from "@/shared/ui/hud";

const GAIN_DURATION_MS = 3000;

export type HudUndo =
  | { action: "untick"; stepId: string }
  | { action: "tick"; stepId: string; completedAt: string };

export type SessionHudItem = HudItem & { undo: HudUndo };

export interface CompletionFailure {
  action: "tick" | "untick";
  stepId: string;
  completedAt?: string;
}

export interface TickedInput {
  stepId: string;
  stepNumber: number;
  xp: number;
  streakCurrent?: number;
}

export interface UntickedInput {
  stepId: string;
  stepNumber: number;
  previousCompletedAt: string;
}

export interface SessionFeedbackContextValue {
  justId: string | null;
  gain: number | null;
  hud: SessionHudItem | null;
  failure: CompletionFailure | null;
  ticked: (input: TickedInput) => void;
  unticked: (input: UntickedInput) => void;
  failed: (failure: CompletionFailure) => void;
  clearFailure: () => void;
  dismissHud: () => void;
  clearJust: () => void;
}

interface FeedbackState {
  nextId: number;
  justId: string | null;
  gain: { id: number; amount: number } | null;
  hud: SessionHudItem | null;
  failure: CompletionFailure | null;
}

type FeedbackAction =
  | { type: "ticked"; input: TickedInput }
  | { type: "unticked"; input: UntickedInput }
  | { type: "failed"; failure: CompletionFailure }
  | { type: "clearFailure" }
  | { type: "dismissHud" }
  | { type: "clearJust" }
  | { type: "clearGain" };

const INITIAL_STATE: FeedbackState = {
  nextId: 1,
  justId: null,
  gain: null,
  hud: null,
  failure: null,
};

function reducer(state: FeedbackState, action: FeedbackAction): FeedbackState {
  switch (action.type) {
    case "ticked": {
      const id = state.nextId;
      const { stepId, stepNumber, xp, streakCurrent } = action.input;
      return {
        nextId: id + 1,
        justId: stepId,
        gain: { id, amount: xp },
        hud: {
          id,
          message: `Step ${stepNumber} done`,
          accent: `+${xp} XP`,
          ...(streakCurrent !== undefined ? { streakCurrent } : {}),
          undo: { action: "untick", stepId },
        },
        failure: null,
      };
    }
    case "unticked": {
      const id = state.nextId;
      const { stepId, stepNumber, previousCompletedAt } = action.input;
      return {
        nextId: id + 1,
        justId: null,
        gain: null,
        hud: {
          id,
          message: `Step ${stepNumber} unticked`,
          undo: { action: "tick", stepId, completedAt: previousCompletedAt },
        },
        failure: null,
      };
    }
    case "failed":
      return {
        ...state,
        failure: action.failure,
        hud: null,
        gain: null,
        justId: null,
      };
    case "clearFailure":
      return {
        ...state,
        failure: null,
      };
    case "dismissHud":
      return {
        ...state,
        hud: null,
      };
    case "clearJust":
      return {
        ...state,
        justId: null,
        gain: null,
      };
    case "clearGain":
      return {
        ...state,
        gain: null,
      };
  }
}

const SessionFeedbackContext = React.createContext<SessionFeedbackContextValue | null>(null);

export interface SessionFeedbackProviderProps {
  children: React.ReactNode;
}

export function SessionFeedbackProvider({ children }: SessionFeedbackProviderProps) {
  const [state, dispatch] = React.useReducer(reducer, INITIAL_STATE);

  React.useEffect(() => {
    if (state.gain === null) {
      return;
    }

    const timeoutId = setTimeout(() => {
      dispatch({ type: "clearGain" });
    }, GAIN_DURATION_MS);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [state.gain]);

  const ticked = React.useCallback((input: TickedInput) => {
    dispatch({ type: "ticked", input });
  }, []);

  const unticked = React.useCallback((input: UntickedInput) => {
    dispatch({ type: "unticked", input });
  }, []);

  const failed = React.useCallback((failure: CompletionFailure) => {
    dispatch({ type: "failed", failure });
  }, []);

  const clearFailure = React.useCallback(() => {
    dispatch({ type: "clearFailure" });
  }, []);

  const dismissHud = React.useCallback(() => {
    dispatch({ type: "dismissHud" });
  }, []);

  const clearJust = React.useCallback(() => {
    dispatch({ type: "clearJust" });
  }, []);

  const gain = state.gain?.amount ?? null;

  const value = React.useMemo<SessionFeedbackContextValue>(
    () => ({
      justId: state.justId,
      gain,
      hud: state.hud,
      failure: state.failure,
      ticked,
      unticked,
      failed,
      clearFailure,
      dismissHud,
      clearJust,
    }),
    [
      state.justId,
      gain,
      state.hud,
      state.failure,
      ticked,
      unticked,
      failed,
      clearFailure,
      dismissHud,
      clearJust,
    ],
  );

  return (
    <SessionFeedbackContext.Provider value={value}>{children}</SessionFeedbackContext.Provider>
  );
}

export function useSessionFeedback(): SessionFeedbackContextValue {
  const context = React.useContext(SessionFeedbackContext);
  if (context === null) {
    throw new Error("useSessionFeedback must be used within SessionFeedbackProvider");
  }
  return context;
}
