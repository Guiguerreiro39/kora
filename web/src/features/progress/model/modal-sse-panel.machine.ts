export interface ModalSsePanelState {
  readonly dialogOpen: boolean;
  readonly cached: boolean;
  readonly lazyGetActive: boolean;
  readonly sseActive: boolean;
  readonly streamError: boolean;
  readonly mounted: boolean;
}

export type ModalSsePanelEvent =
  | { readonly type: "openDialog" }
  | { readonly type: "closeDialog" }
  | { readonly type: "lazyGetDone" }
  | { readonly type: "startSseGenerate" }
  | { readonly type: "sseComplete" }
  | { readonly type: "sseFail" }
  | { readonly type: "unmountPanel" };

export type ModalSsePanelEffect =
  | { readonly type: "enableLazyGet" }
  | { readonly type: "cancelLazyGet" }
  | { readonly type: "startSse" }
  | { readonly type: "abortSse" };

export interface ModalSsePanelTransition {
  readonly state: ModalSsePanelState;
  readonly effects: readonly ModalSsePanelEffect[];
}

export interface ModalSsePanelOptions {
  readonly useLazyGetOnOpen?: boolean;
}

export function createInitialModalSsePanelState(): ModalSsePanelState {
  return {
    dialogOpen: false,
    cached: false,
    lazyGetActive: false,
    sseActive: false,
    streamError: false,
    mounted: true,
  };
}

export function stepModalSsePanel(
  state: ModalSsePanelState,
  event: ModalSsePanelEvent,
  options?: ModalSsePanelOptions,
): ModalSsePanelState {
  const useLazyGetOnOpen = options?.useLazyGetOnOpen !== false;
  switch (event.type) {
    case "openDialog": {
      if (!state.mounted || state.dialogOpen) return state;
      const shouldStartGet =
        useLazyGetOnOpen && state.cached && !state.sseActive && !state.lazyGetActive;
      return {
        ...state,
        dialogOpen: true,
        lazyGetActive: shouldStartGet ? true : state.lazyGetActive,
      };
    }

    case "closeDialog": {
      if (!state.mounted || !state.dialogOpen) return state;
      return {
        ...state,
        dialogOpen: false,
      };
    }

    case "lazyGetDone": {
      if (!state.mounted || !state.lazyGetActive) return state;
      return {
        ...state,
        lazyGetActive: false,
      };
    }

    case "startSseGenerate": {
      if (!state.mounted || !state.dialogOpen || state.sseActive) return state;
      return {
        ...state,
        lazyGetActive: false,
        sseActive: true,
        streamError: false,
      };
    }

    case "sseComplete": {
      if (!state.mounted || !state.sseActive) return state;
      return {
        ...state,
        sseActive: false,
        cached: true,
        streamError: false,
      };
    }

    case "sseFail": {
      if (!state.mounted || !state.sseActive) return state;
      return {
        ...state,
        sseActive: false,
        streamError: true,
      };
    }

    case "unmountPanel": {
      if (!state.mounted) return state;
      return {
        ...state,
        dialogOpen: false,
        lazyGetActive: false,
        sseActive: false,
        mounted: false,
      };
    }
  }
}

export function transitionModalSsePanel(
  state: ModalSsePanelState,
  event: ModalSsePanelEvent,
  options?: ModalSsePanelOptions,
): ModalSsePanelTransition {
  const nextState = stepModalSsePanel(state, event, options);
  const effects: ModalSsePanelEffect[] = [];

  if (nextState === state) {
    return { state: nextState, effects };
  }

  switch (event.type) {
    case "openDialog": {
      if (nextState.lazyGetActive && !state.lazyGetActive) {
        effects.push({ type: "enableLazyGet" });
      }
      break;
    }
    case "startSseGenerate": {
      if (state.lazyGetActive) {
        effects.push({ type: "cancelLazyGet" });
      }
      effects.push({ type: "startSse" });
      break;
    }
    case "unmountPanel": {
      if (state.lazyGetActive) {
        effects.push({ type: "cancelLazyGet" });
      }
      if (state.sseActive) {
        effects.push({ type: "abortSse" });
      }
      break;
    }
    default:
      break;
  }

  return { state: nextState, effects };
}
