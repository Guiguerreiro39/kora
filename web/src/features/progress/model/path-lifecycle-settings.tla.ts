import {
  createInitialPathLifecycleSettingsState,
  type LifecycleBusyState,
  type ManagedPathStatus,
  stepPathLifecycleSettings,
} from "./path-lifecycle-settings.machine.ts";

const initial = createInitialPathLifecycleSettingsState();

let pathStatus: ManagedPathStatus = initial.pathStatus;
let busy: LifecycleBusyState = initial.busy;
let deleteDialogOpen: boolean = initial.deleteDialogOpen;
let viewingPath: boolean = initial.viewingPath;
let queriesPresent: boolean = initial.queriesPresent;
let undoAvailable: boolean = initial.undoAvailable;

function apply(next: typeof initial): void {
  pathStatus = next.pathStatus;
  busy = next.busy;
  deleteDialogOpen = next.deleteDialogOpen;
  viewingPath = next.viewingPath;
  queriesPresent = next.queriesPresent;
  undoAvailable = next.undoAvailable;
}

export function archivePath(): void {
  if (pathStatus !== "active" || busy !== "idle" || deleteDialogOpen) return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "archivePath" },
    ),
  );
}

export function archiveSucceeded(): void {
  if (busy !== "archiving") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "archiveSucceeded" },
    ),
  );
}

export function archiveFailed(): void {
  if (busy !== "archiving") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "archiveFailed" },
    ),
  );
}

export function undoArchivePostUnmount(): void {
  if (pathStatus !== "archived" || !undoAvailable || busy !== "idle") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "undoArchivePostUnmount" },
    ),
  );
}

export function unarchiveSucceeded(): void {
  if (busy !== "unarchiving") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "unarchiveSucceeded" },
    ),
  );
}

export function unarchiveFailed(): void {
  if (busy !== "unarchiving") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "unarchiveFailed" },
    ),
  );
}

export function openDeleteDialog(): void {
  if (pathStatus === "deleted" || busy !== "idle" || deleteDialogOpen) return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "openDeleteDialog" },
    ),
  );
}

export function cancelDeleteDialog(): void {
  if (!deleteDialogOpen || busy === "deleting") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "cancelDeleteDialog" },
    ),
  );
}

export function confirmDelete(): void {
  if (!deleteDialogOpen || busy !== "idle") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "confirmDelete" },
    ),
  );
}

export function deleteSucceededNavigate(): void {
  if (busy !== "deleting") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "deleteSucceededNavigate" },
    ),
  );
}

export function deleteFailed(): void {
  if (busy !== "deleting") return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "deleteFailed" },
    ),
  );
}

export function cleanupDeletedQueries(): void {
  if (pathStatus !== "deleted" || viewingPath || !queriesPresent) return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "cleanupDeletedQueries" },
    ),
  );
}

export function navigateToPath(): void {
  if (pathStatus === "deleted" || viewingPath) return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "navigateToPath" },
    ),
  );
}

export function navigateOffPath(): void {
  if (!viewingPath) return;
  apply(
    stepPathLifecycleSettings(
      { pathStatus, busy, deleteDialogOpen, viewingPath, queriesPresent, undoAvailable },
      { type: "navigateOffPath" },
    ),
  );
}

export function DeleteDialogLockedWhileDeleting(): boolean {
  if (busy === "deleting") {
    return deleteDialogOpen;
  }
  return true;
}

export function DeletedPathNeverViewed(): boolean {
  if (pathStatus === "deleted") {
    return !viewingPath;
  }
  return true;
}

export function QueriesRemovedOnlyAfterLeavingDeletedPath(): boolean {
  if (!queriesPresent) {
    return pathStatus === "deleted" && !viewingPath;
  }
  return true;
}

export function UndoOnlyForArchivedPath(): boolean {
  if (undoAvailable) {
    return pathStatus === "archived";
  }
  return true;
}
