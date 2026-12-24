export type HudKind = "empty" | "tick_undo" | "resource_undo" | "notice";
export type PendingCommitStatus = "none" | "armed" | "committed" | "cancelled";
export type ResourceState = "present" | "pending_remove" | "deleted";
export type StepId = "none" | "s1" | "s2";

export interface SessionFeedbackHudState {
  readonly hudKind: HudKind;
  readonly pendingCommit: PendingCommitStatus;
  readonly resourceState: ResourceState;
  readonly deleteCalls: 0 | 1 | 2;
  readonly justStep: StepId;
  readonly badgeStep: StepId;
}

export type SessionFeedbackHudEvent =
  | { readonly type: "tickStep1" }
  | { readonly type: "unlockBadgeForStep1" }
  | { readonly type: "requestRemoveResource" }
  | { readonly type: "undoHud" }
  | { readonly type: "hudTimerExpire" }
  | { readonly type: "dismissHud" }
  | { readonly type: "clearJust" }
  | { readonly type: "postNotice" }
  | { readonly type: "unmountShell" }
  | { readonly type: "deleteFailedRestore" }
  | { readonly type: "clearQueryCache" };

export type SessionFeedbackHudEffect =
  | { readonly type: "flushPendingCommit" }
  | { readonly type: "armPendingCommit" }
  | { readonly type: "cancelPendingCommit" };

export interface SessionFeedbackHudTransition {
  readonly state: SessionFeedbackHudState;
  readonly effects: readonly SessionFeedbackHudEffect[];
}

export function createInitialSessionFeedbackHudState(): SessionFeedbackHudState {
  return {
    hudKind: "empty",
    pendingCommit: "none",
    resourceState: "present",
    deleteCalls: 0,
    justStep: "none",
    badgeStep: "none",
  };
}

function flushArmedCommit(state: SessionFeedbackHudState): SessionFeedbackHudState {
  if (state.pendingCommit !== "armed") {
    return state;
  }
  const nextCalls = state.deleteCalls === 0 ? 1 : state.deleteCalls === 1 ? 2 : 2;
  return {
    ...state,
    pendingCommit: "committed",
    resourceState: "deleted",
    deleteCalls: nextCalls,
  };
}

export function stepSessionFeedbackHud(
  state: SessionFeedbackHudState,
  event: SessionFeedbackHudEvent,
): SessionFeedbackHudState {
  switch (event.type) {
    case "tickStep1": {
      if (state.hudKind === "tick_undo" && state.justStep === "s1") return state;
      const flushed = flushArmedCommit(state);
      return {
        ...flushed,
        hudKind: "tick_undo",
        justStep: "s1",
        badgeStep: "none",
      };
    }

    case "unlockBadgeForStep1": {
      if (state.justStep !== "s1" || state.badgeStep === "s1") return state;
      return {
        ...state,
        badgeStep: "s1",
      };
    }

    case "requestRemoveResource": {
      if (state.resourceState !== "present" || state.pendingCommit === "armed") return state;
      return {
        ...state,
        hudKind: "resource_undo",
        pendingCommit: "armed",
        resourceState: "pending_remove",
        justStep: "none",
        badgeStep: "none",
      };
    }

    case "undoHud": {
      if (state.hudKind !== "tick_undo" && state.hudKind !== "resource_undo") return state;
      if (state.hudKind === "resource_undo") {
        return {
          ...state,
          hudKind: "empty",
          pendingCommit: "cancelled",
          resourceState: "present",
          justStep: "none",
          badgeStep: "none",
        };
      }
      return {
        ...state,
        hudKind: "empty",
        justStep: "none",
        badgeStep: "none",
      };
    }

    case "hudTimerExpire": {
      if (state.hudKind === "empty") return state;
      const flushed = flushArmedCommit(state);
      return {
        ...flushed,
        hudKind: "empty",
        justStep: "none",
        badgeStep: "none",
      };
    }

    case "dismissHud": {
      if (state.hudKind === "empty") return state;
      const flushed = flushArmedCommit(state);
      return {
        ...flushed,
        hudKind: "empty",
      };
    }

    case "clearJust": {
      if (state.justStep === "none" && state.badgeStep === "none") return state;
      return {
        ...state,
        justStep: "none",
        badgeStep: "none",
      };
    }

    case "postNotice": {
      if (state.hudKind === "notice") return state;
      const flushed = flushArmedCommit(state);
      return {
        ...flushed,
        hudKind: "notice",
        justStep: "none",
        badgeStep: "none",
      };
    }

    case "unmountShell": {
      if (state.hudKind === "empty" && state.pendingCommit !== "armed") return state;
      const flushed = flushArmedCommit(state);
      return {
        ...flushed,
        hudKind: "empty",
        justStep: "none",
        badgeStep: "none",
      };
    }

    case "deleteFailedRestore": {
      if (state.resourceState !== "deleted" || state.pendingCommit !== "committed") return state;
      return {
        ...state,
        pendingCommit: "none",
        resourceState: "present",
        deleteCalls: 0,
      };
    }

    case "clearQueryCache": {
      if (state.resourceState === "present" && state.pendingCommit === "none") return state;
      return {
        hudKind: "empty",
        pendingCommit: "none",
        resourceState: "present",
        deleteCalls: 0,
        justStep: "none",
        badgeStep: "none",
      };
    }
  }
}

export function transitionSessionFeedbackHud(
  state: SessionFeedbackHudState,
  event: SessionFeedbackHudEvent,
): SessionFeedbackHudTransition {
  const nextState = stepSessionFeedbackHud(state, event);
  const effects: SessionFeedbackHudEffect[] = [];

  if (nextState === state) {
    return { state: nextState, effects };
  }

  if (state.pendingCommit === "armed" && nextState.pendingCommit === "committed") {
    effects.push({ type: "flushPendingCommit" });
  }
  if (state.pendingCommit === "armed" && nextState.pendingCommit === "cancelled") {
    effects.push({ type: "cancelPendingCommit" });
  }
  if (nextState.pendingCommit === "armed" && state.pendingCommit !== "armed") {
    effects.push({ type: "armPendingCommit" });
  }

  return { state: nextState, effects };
}
