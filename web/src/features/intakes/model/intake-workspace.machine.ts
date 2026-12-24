export type IntakeStage = "topic" | "clarify" | "generating" | "review";
export type IntakeStatus = "none" | "in_progress" | "completed" | "discarded";
export type IntakeViewLocation = "on_intake" | "other_route";
export type IntakeToastState = "none" | "ready_toast" | "failed_toast";

export interface IntakeWorkspaceState {
  readonly stage: IntakeStage;
  readonly intakeStatus: IntakeStatus;
  readonly activeView: IntakeViewLocation;
  readonly openerFired: boolean;
  readonly sseActive: boolean;
  readonly hasOptimisticMsg: boolean;
  readonly hydrationLocked: boolean;
  readonly hasDraft: boolean;
  readonly toastState: IntakeToastState;
}

export type IntakeWorkspaceEvent =
  | { readonly type: "createIntake" }
  | { readonly type: "fireAutoOpener" }
  | { readonly type: "sendMessageSse" }
  | { readonly type: "sseDone" }
  | { readonly type: "sseErrorRollback" }
  | { readonly type: "startGeneration" }
  | { readonly type: "leaveIntakeRoute" }
  | { readonly type: "returnToIntakeRoute" }
  | { readonly type: "pollGenerationReady" }
  | { readonly type: "pollGenerationFailed" }
  | { readonly type: "commitStartPath" }
  | { readonly type: "discardIntake" }
  | { readonly type: "dismissToast" };

export function createInitialIntakeWorkspaceState(): IntakeWorkspaceState {
  return {
    stage: "topic",
    intakeStatus: "none",
    activeView: "on_intake",
    openerFired: false,
    sseActive: false,
    hasOptimisticMsg: false,
    hydrationLocked: false,
    hasDraft: false,
    toastState: "none",
  };
}

export function stepIntakeWorkspace(
  state: IntakeWorkspaceState,
  event: IntakeWorkspaceEvent,
): IntakeWorkspaceState {
  switch (event.type) {
    case "createIntake": {
      if (state.stage !== "topic" || state.intakeStatus !== "none") return state;
      return {
        ...state,
        stage: "clarify",
        intakeStatus: "in_progress",
        activeView: "on_intake",
        openerFired: false,
        hasDraft: false,
        toastState: "none",
      };
    }

    case "fireAutoOpener": {
      if (
        state.stage !== "clarify" ||
        state.intakeStatus !== "in_progress" ||
        state.activeView !== "on_intake" ||
        state.openerFired ||
        state.sseActive
      ) {
        return state;
      }
      return {
        ...state,
        openerFired: true,
        sseActive: true,
        hydrationLocked: true,
      };
    }

    case "sendMessageSse": {
      if (
        (state.stage !== "clarify" && state.stage !== "review") ||
        state.intakeStatus !== "in_progress" ||
        state.activeView !== "on_intake" ||
        state.sseActive
      ) {
        return state;
      }
      return {
        ...state,
        sseActive: true,
        hasOptimisticMsg: true,
        hydrationLocked: true,
      };
    }

    case "sseDone": {
      if (!state.sseActive) return state;
      return {
        ...state,
        sseActive: false,
        hasOptimisticMsg: false,
        hydrationLocked: false,
      };
    }

    case "sseErrorRollback": {
      if (!state.sseActive) return state;
      return {
        ...state,
        sseActive: false,
        hasOptimisticMsg: false,
        hydrationLocked: false,
      };
    }

    case "startGeneration": {
      if (
        (state.stage !== "clarify" && state.stage !== "review") ||
        state.intakeStatus !== "in_progress" ||
        state.activeView !== "on_intake" ||
        state.sseActive
      ) {
        return state;
      }
      return {
        ...state,
        stage: "generating",
      };
    }

    case "leaveIntakeRoute": {
      if (state.intakeStatus !== "in_progress" || state.activeView !== "on_intake") return state;
      return {
        ...state,
        activeView: "other_route",
        sseActive: false,
        hasOptimisticMsg: false,
        hydrationLocked: false,
      };
    }

    case "returnToIntakeRoute": {
      if (state.activeView !== "other_route") return state;
      return {
        ...state,
        activeView: "on_intake",
        toastState: "none",
      };
    }

    case "pollGenerationReady": {
      if (state.stage !== "generating" || state.intakeStatus !== "in_progress") return state;
      return {
        ...state,
        stage: "review",
        hasDraft: true,
        toastState: state.activeView === "other_route" ? "ready_toast" : "none",
      };
    }

    case "pollGenerationFailed": {
      if (state.stage !== "generating" || state.intakeStatus !== "in_progress") return state;
      return {
        ...state,
        stage: state.hasDraft ? "review" : "clarify",
        toastState: state.activeView === "other_route" ? "failed_toast" : "none",
      };
    }

    case "commitStartPath": {
      if (
        state.stage !== "review" ||
        state.intakeStatus !== "in_progress" ||
        state.activeView !== "on_intake" ||
        !state.hasDraft ||
        state.sseActive
      ) {
        return state;
      }
      return {
        ...state,
        intakeStatus: "completed",
      };
    }

    case "discardIntake": {
      if (
        state.intakeStatus !== "in_progress" ||
        state.activeView !== "on_intake" ||
        state.sseActive ||
        state.stage === "generating"
      ) {
        return state;
      }
      return {
        ...state,
        intakeStatus: "discarded",
        toastState: "none",
      };
    }

    case "dismissToast": {
      if (state.toastState === "none") return state;
      return {
        ...state,
        toastState: "none",
      };
    }
  }
}

export type IntakeWorkspaceEffect =
  | { readonly type: "lockHydration" }
  | { readonly type: "unlockHydration" }
  | { readonly type: "abortSse" }
  | { readonly type: "rollbackOptimisticMessage" }
  | { readonly type: "notifyDraftReady" }
  | { readonly type: "notifyDraftFailed" };

export interface IntakeWorkspaceTransition {
  readonly state: IntakeWorkspaceState;
  readonly effects: readonly IntakeWorkspaceEffect[];
}

export function transitionIntakeWorkspace(
  state: IntakeWorkspaceState,
  event: IntakeWorkspaceEvent,
): IntakeWorkspaceTransition {
  const nextState = stepIntakeWorkspace(state, event);
  const effects: IntakeWorkspaceEffect[] = [];

  if (nextState === state) {
    return { state: nextState, effects };
  }

  if (!state.hydrationLocked && nextState.hydrationLocked) {
    effects.push({ type: "lockHydration" });
  }
  if (state.hydrationLocked && !nextState.hydrationLocked) {
    effects.push({ type: "unlockHydration" });
  }
  if (event.type === "leaveIntakeRoute" && state.sseActive) {
    effects.push({ type: "abortSse" });
  }
  if (event.type === "sseErrorRollback") {
    effects.push({ type: "rollbackOptimisticMessage" });
  }
  if (nextState.toastState === "ready_toast" && state.toastState !== "ready_toast") {
    effects.push({ type: "notifyDraftReady" });
  }
  if (nextState.toastState === "failed_toast" && state.toastState !== "failed_toast") {
    effects.push({ type: "notifyDraftFailed" });
  }

  return { state: nextState, effects };
}

export function canHydrateIntakeWorkspace(isStreaming: boolean): boolean {
  return !isStreaming;
}

export function canFireIntakeAutoOpener(input: {
  readonly status: IntakeStatus;
  readonly messageCount: number;
  readonly hasDraftPath: boolean;
  readonly isGenerating: boolean;
  readonly alreadyAttempted: boolean;
  readonly inFlight: boolean;
}): boolean {
  return (
    input.status === "in_progress" &&
    input.messageCount === 0 &&
    !input.hasDraftPath &&
    !input.isGenerating &&
    !input.alreadyAttempted &&
    !input.inFlight
  );
}

export function canSendIntakeMessage(input: {
  readonly status: IntakeStatus;
  readonly isStreaming: boolean;
  readonly isGenerating: boolean;
}): boolean {
  return input.status === "in_progress" && !input.isStreaming && !input.isGenerating;
}

export function canStartIntakeGeneration(input: {
  readonly status: IntakeStatus;
  readonly isStreaming: boolean;
  readonly isGenerating: boolean;
}): boolean {
  return input.status === "in_progress" && !input.isStreaming && !input.isGenerating;
}

export function canCommitIntakeStartPath(input: {
  readonly status: IntakeStatus;
  readonly hasDraftPath: boolean;
  readonly isBusy: boolean;
}): boolean {
  return input.status === "in_progress" && input.hasDraftPath && !input.isBusy;
}

export function shouldShowBackgroundDraftToast(
  currentIntakeId: string | undefined,
  settledIntakeId: string,
): boolean {
  return currentIntakeId !== settledIntakeId;
}
