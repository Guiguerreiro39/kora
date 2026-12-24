export type ManagedPathStatus = "active" | "archived" | "deleted";
export type LifecycleBusyState = "idle" | "archiving" | "unarchiving" | "deleting";

export interface PathLifecycleSettingsState {
  readonly pathStatus: ManagedPathStatus;
  readonly busy: LifecycleBusyState;
  readonly deleteDialogOpen: boolean;
  readonly viewingPath: boolean;
  readonly queriesPresent: boolean;
  readonly undoAvailable: boolean;
}

export type PathLifecycleSettingsEvent =
  | { readonly type: "archivePath" }
  | { readonly type: "archiveSucceeded" }
  | { readonly type: "archiveFailed" }
  | { readonly type: "undoArchivePostUnmount" }
  | { readonly type: "unarchiveSucceeded" }
  | { readonly type: "unarchiveFailed" }
  | { readonly type: "openDeleteDialog" }
  | { readonly type: "cancelDeleteDialog" }
  | { readonly type: "confirmDelete" }
  | { readonly type: "deleteSucceededNavigate" }
  | { readonly type: "deleteFailed" }
  | { readonly type: "cleanupDeletedQueries" }
  | { readonly type: "navigateToPath" }
  | { readonly type: "navigateOffPath" };

export type PathLifecycleSettingsEffect =
  | { readonly type: "runArchive" }
  | { readonly type: "runUnarchive" }
  | { readonly type: "runDelete" }
  | { readonly type: "armUndoHud" }
  | { readonly type: "navigateAway" }
  | { readonly type: "removeDeletedQueries" };

export interface PathLifecycleSettingsTransition {
  readonly state: PathLifecycleSettingsState;
  readonly effects: readonly PathLifecycleSettingsEffect[];
}

export function createInitialPathLifecycleSettingsState(): PathLifecycleSettingsState {
  return {
    pathStatus: "active",
    busy: "idle",
    deleteDialogOpen: false,
    viewingPath: true,
    queriesPresent: true,
    undoAvailable: false,
  };
}

export function canDismissDeleteDialog(state: PathLifecycleSettingsState): boolean {
  return state.busy !== "deleting";
}

export function stepPathLifecycleSettings(
  state: PathLifecycleSettingsState,
  event: PathLifecycleSettingsEvent,
): PathLifecycleSettingsState {
  switch (event.type) {
    case "archivePath": {
      if (state.pathStatus !== "active" || state.busy !== "idle" || state.deleteDialogOpen) {
        return state;
      }
      return {
        ...state,
        busy: "archiving",
      };
    }

    case "archiveSucceeded": {
      if (state.busy !== "archiving") return state;
      return {
        ...state,
        pathStatus: "archived",
        busy: "idle",
        viewingPath: false,
        undoAvailable: true,
      };
    }

    case "archiveFailed": {
      if (state.busy !== "archiving") return state;
      return {
        ...state,
        busy: "idle",
      };
    }

    case "undoArchivePostUnmount": {
      if (state.pathStatus !== "archived" || !state.undoAvailable || state.busy !== "idle") {
        return state;
      }
      return {
        ...state,
        busy: "unarchiving",
        undoAvailable: false,
      };
    }

    case "unarchiveSucceeded": {
      if (state.busy !== "unarchiving") return state;
      return {
        ...state,
        pathStatus: "active",
        busy: "idle",
        queriesPresent: true,
        undoAvailable: false,
      };
    }

    case "unarchiveFailed": {
      if (state.busy !== "unarchiving") return state;
      return {
        ...state,
        busy: "idle",
      };
    }

    case "openDeleteDialog": {
      if (state.pathStatus === "deleted" || state.busy !== "idle" || state.deleteDialogOpen) {
        return state;
      }
      return {
        ...state,
        deleteDialogOpen: true,
      };
    }

    case "cancelDeleteDialog": {
      if (!state.deleteDialogOpen || state.busy === "deleting") return state;
      return {
        ...state,
        deleteDialogOpen: false,
      };
    }

    case "confirmDelete": {
      if (!state.deleteDialogOpen || state.busy !== "idle") return state;
      return {
        ...state,
        busy: "deleting",
      };
    }

    case "deleteSucceededNavigate": {
      if (state.busy !== "deleting") return state;
      return {
        ...state,
        pathStatus: "deleted",
        busy: "idle",
        deleteDialogOpen: false,
        viewingPath: false,
        undoAvailable: false,
      };
    }

    case "deleteFailed": {
      if (state.busy !== "deleting") return state;
      return {
        ...state,
        busy: "idle",
        deleteDialogOpen: true,
      };
    }

    case "cleanupDeletedQueries": {
      if (state.pathStatus !== "deleted" || state.viewingPath || !state.queriesPresent) {
        return state;
      }
      return {
        ...state,
        queriesPresent: false,
      };
    }

    case "navigateToPath": {
      if (state.pathStatus === "deleted" || state.viewingPath) return state;
      return {
        ...state,
        viewingPath: true,
      };
    }

    case "navigateOffPath": {
      if (!state.viewingPath) return state;
      return {
        ...state,
        viewingPath: false,
        deleteDialogOpen: state.busy === "deleting" ? state.deleteDialogOpen : false,
      };
    }
  }
}

export function transitionPathLifecycleSettings(
  state: PathLifecycleSettingsState,
  event: PathLifecycleSettingsEvent,
): PathLifecycleSettingsTransition {
  const nextState = stepPathLifecycleSettings(state, event);
  const effects: PathLifecycleSettingsEffect[] = [];

  if (nextState === state) {
    return { state: nextState, effects };
  }

  switch (event.type) {
    case "archivePath":
      effects.push({ type: "runArchive" });
      break;
    case "archiveSucceeded":
      effects.push({ type: "armUndoHud" }, { type: "navigateAway" });
      break;
    case "undoArchivePostUnmount":
      effects.push({ type: "runUnarchive" });
      break;
    case "confirmDelete":
      effects.push({ type: "runDelete" });
      break;
    case "deleteSucceededNavigate":
      effects.push({ type: "navigateAway" });
      break;
    case "cleanupDeletedQueries":
      effects.push({ type: "removeDeletedQueries" });
      break;
    default:
      break;
  }

  return { state: nextState, effects };
}
