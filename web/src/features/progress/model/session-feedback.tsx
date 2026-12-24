import * as React from "react";
import {
  createInitialSessionFeedbackHudState,
  type SessionFeedbackHudEvent,
  type SessionFeedbackHudState,
  transitionSessionFeedbackHud,
} from "@/features/progress/model/session-feedback-hud.machine";
import type { HudItem } from "@/shared/ui/hud";

const GAIN_DURATION_MS = 3000;
const NO_BADGES: readonly string[] = [];

export type HudUndo =
  | { action: "untick"; pathId: string; stepId: string }
  | { action: "tick"; pathId: string; stepId: string; completedAt: string; override?: boolean }
  | { action: "custom"; onUndo: () => void };

export interface HudAction {
  label: string;
  onAction: () => void;
}

export type SessionHudItem = HudItem & {
  undo?: HudUndo;
  hudAction?: HudAction;
};

export interface NotifyInput {
  message: string;
  accent?: string;
  tone?: "default" | "alarm";
  undoLabel?: string;
  /** Called if the Learner clicks Undo before the notice expires or is replaced. */
  onUndo?: () => void;
  /** Called once if the notice expires, is dismissed, is replaced, or unmounts without Undo. */
  onCommit?: () => void;
  /** Optional non-undo follow-up action button (e.g. "Review" or "View"). */
  actionLabel?: string;
  onAction?: () => void;
}

export interface CompletionFailure {
  action: "tick" | "untick";
  pathId: string;
  stepId: string;
  completedAt?: string;
  override?: boolean;
  fromHome?: boolean;
}

export interface TickedInput {
  pathId: string;
  stepId: string;
  stepNumber: number;
  xp: number;
  streakCurrent?: number;
  /** Sticky Completions (a passed Quiz) cannot be unticked, so the HUD omits Undo. */
  sticky?: boolean;
}

export interface UntickedInput {
  pathId: string;
  stepId: string;
  stepNumber: number;
  previousCompletedAt: string;
  override?: boolean;
}

export interface BadgesUnlockedInput {
  stepId: string;
  badgeIds: readonly string[];
}

export interface SessionFeedbackContextValue {
  justId: string | null;
  gain: number | null;
  hud: SessionHudItem | null;
  failure: CompletionFailure | null;
  unlockedBadgeIds: readonly string[];
  ticked: (input: TickedInput) => void;
  unticked: (input: UntickedInput) => void;
  notify: (input: NotifyInput) => void;
  undoHud: () => void;
  triggerHudAction: () => void;
  badgesUnlocked: (input: BadgesUnlockedInput) => void;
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
  unlockedBadgeIds: readonly string[];
}

type FeedbackAction =
  | { type: "ticked"; input: TickedInput }
  | { type: "unticked"; input: UntickedInput }
  | { type: "notify"; input: NotifyInput }
  | { type: "badgesUnlocked"; input: BadgesUnlockedInput }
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
  unlockedBadgeIds: NO_BADGES,
};

function reducer(state: FeedbackState, action: FeedbackAction): FeedbackState {
  switch (action.type) {
    case "ticked": {
      const id = state.nextId;
      const { pathId, stepId, stepNumber, xp, streakCurrent, sticky } = action.input;
      return {
        nextId: id + 1,
        justId: stepId,
        gain: { id, amount: xp },
        hud: {
          id,
          message: `Step ${stepNumber} done`,
          accent: `+${xp} XP`,
          ...(streakCurrent !== undefined ? { streakCurrent } : {}),
          ...(sticky ? {} : { undo: { action: "untick", pathId, stepId } }),
        },
        failure: null,
        unlockedBadgeIds: NO_BADGES,
      };
    }
    case "unticked": {
      const id = state.nextId;
      const { pathId, stepId, stepNumber, previousCompletedAt, override } = action.input;
      return {
        nextId: id + 1,
        justId: null,
        gain: null,
        hud: {
          id,
          message: `Step ${stepNumber} unticked`,
          undo: {
            action: "tick",
            pathId,
            stepId,
            completedAt: previousCompletedAt,
            ...(override ? { override: true } : {}),
          },
        },
        failure: null,
        unlockedBadgeIds: NO_BADGES,
      };
    }
    case "notify": {
      const id = state.nextId;
      const { message, accent, tone, undoLabel, onUndo, actionLabel, onAction } = action.input;
      return {
        ...state,
        nextId: id + 1,
        hud: {
          id,
          message,
          ...(accent !== undefined ? { accent } : {}),
          ...(tone !== undefined ? { tone } : {}),
          ...(undoLabel !== undefined ? { undoLabel } : {}),
          ...(onUndo ? { undo: { action: "custom", onUndo } } : {}),
          ...(onAction
            ? {
                actionLabel: actionLabel ?? "View",
                hudAction: { label: actionLabel ?? "View", onAction },
              }
            : {}),
        },
      };
    }
    case "badgesUnlocked": {
      const { stepId, badgeIds } = action.input;
      if (state.justId !== stepId || badgeIds.length === 0) {
        return state;
      }
      return {
        ...state,
        unlockedBadgeIds: badgeIds,
      };
    }
    case "failed":
      return {
        ...state,
        failure: action.failure,
        hud: null,
        gain: null,
        justId: null,
        unlockedBadgeIds: NO_BADGES,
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
        unlockedBadgeIds: NO_BADGES,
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
  const pendingCommitRef = React.useRef<(() => void) | null>(null);
  const hudRef = React.useRef<SessionHudItem | null>(state.hud);
  const hudMachineRef = React.useRef<SessionFeedbackHudState>(
    createInitialSessionFeedbackHudState(),
  );

  React.useEffect(() => {
    hudRef.current = state.hud;
  }, [state.hud]);

  const executeHudMachine = React.useCallback(
    (event: SessionFeedbackHudEvent, nextCommit?: (() => void) | null) => {
      const { state: nextState, effects } = transitionSessionFeedbackHud(
        hudMachineRef.current,
        event,
      );
      hudMachineRef.current = nextState;
      for (const effect of effects) {
        if (effect.type === "flushPendingCommit") {
          const commit = pendingCommitRef.current;
          pendingCommitRef.current = null;
          commit?.();
        } else if (effect.type === "cancelPendingCommit") {
          pendingCommitRef.current = null;
        } else if (effect.type === "armPendingCommit") {
          pendingCommitRef.current = nextCommit ?? null;
        }
      }
    },
    [],
  );

  const flushPendingCommit = React.useCallback(() => {
    const commit = pendingCommitRef.current;
    pendingCommitRef.current = null;
    commit?.();
  }, []);

  React.useEffect(() => {
    return () => {
      executeHudMachine({ type: "unmountShell" });
      const commit = pendingCommitRef.current;
      pendingCommitRef.current = null;
      commit?.();
    };
  }, [executeHudMachine]);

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

  const ticked = React.useCallback(
    (input: TickedInput) => {
      executeHudMachine({ type: "tickStep1" });
      flushPendingCommit();
      dispatch({ type: "ticked", input });
    },
    [executeHudMachine, flushPendingCommit],
  );

  const unticked = React.useCallback(
    (input: UntickedInput) => {
      executeHudMachine({ type: "postNotice" });
      flushPendingCommit();
      dispatch({ type: "unticked", input });
    },
    [executeHudMachine, flushPendingCommit],
  );

  const notify = React.useCallback(
    (input: NotifyInput) => {
      if (input.onCommit) {
        flushPendingCommit();
        if (hudMachineRef.current.resourceState !== "present") {
          executeHudMachine({ type: "clearQueryCache" });
        }
        executeHudMachine({ type: "requestRemoveResource" }, input.onCommit);
        pendingCommitRef.current = input.onCommit;
      } else {
        executeHudMachine({ type: "postNotice" });
        flushPendingCommit();
        pendingCommitRef.current = null;
      }
      dispatch({ type: "notify", input });
    },
    [executeHudMachine, flushPendingCommit],
  );

  const undoHud = React.useCallback(() => {
    const currentHud = hudRef.current;
    executeHudMachine({ type: "undoHud" });
    pendingCommitRef.current = null;
    dispatch({ type: "dismissHud" });
    if (currentHud?.undo?.action === "custom") {
      currentHud.undo.onUndo();
    }
  }, [executeHudMachine]);

  const triggerHudAction = React.useCallback(() => {
    const currentHud = hudRef.current;
    executeHudMachine({ type: "dismissHud" });
    pendingCommitRef.current = null;
    dispatch({ type: "dismissHud" });
    currentHud?.hudAction?.onAction();
  }, [executeHudMachine]);

  const badgesUnlocked = React.useCallback(
    (input: BadgesUnlockedInput) => {
      if (input.badgeIds.length > 0) {
        executeHudMachine({ type: "unlockBadgeForStep1" });
      }
      dispatch({ type: "badgesUnlocked", input });
    },
    [executeHudMachine],
  );

  const failed = React.useCallback(
    (failure: CompletionFailure) => {
      executeHudMachine({ type: "dismissHud" });
      flushPendingCommit();
      dispatch({ type: "failed", failure });
    },
    [executeHudMachine, flushPendingCommit],
  );

  const clearFailure = React.useCallback(() => {
    dispatch({ type: "clearFailure" });
  }, []);

  const dismissHud = React.useCallback(() => {
    executeHudMachine({ type: "dismissHud" });
    flushPendingCommit();
    dispatch({ type: "dismissHud" });
  }, [executeHudMachine, flushPendingCommit]);

  const clearJust = React.useCallback(() => {
    executeHudMachine({ type: "clearJust" });
    dispatch({ type: "clearJust" });
  }, [executeHudMachine]);

  const gain = state.gain?.amount ?? null;

  const value = React.useMemo<SessionFeedbackContextValue>(
    () => ({
      justId: state.justId,
      gain,
      hud: state.hud,
      failure: state.failure,
      unlockedBadgeIds: state.unlockedBadgeIds,
      ticked,
      unticked,
      notify,
      undoHud,
      triggerHudAction,
      badgesUnlocked,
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
      state.unlockedBadgeIds,
      ticked,
      unticked,
      notify,
      undoHud,
      triggerHudAction,
      badgesUnlocked,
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
