export const title = "Path Lifecycle & Settings Mutations";

export const stateDescriptions = {
  "Active (Viewing)": "Active path is open in the workspace with no mutation in flight.",
  "Active (Off-Path)": "Active path exists while the learner is on another route.",
  "Archiving Path": "Archive PATCH request is in flight for the active path.",
  "Archived (Undo Armed)":
    "Path is archived after navigating away, with post-unmount HUD Undo available.",
  "Archived (Idle)": "Path is archived without an active Undo banner.",
  "Unarchiving Path": "Unarchive PATCH request is restoring the path to active.",
  "Delete Dialog Open": "Confirmation AlertDialog is open before permanent deletion.",
  "Deleting Path (Locked)": "DELETE request is in flight; confirmation dialog cannot be dismissed.",
  "Deleted (Pending Cleanup)":
    "Learner navigated away from the deleted path; subtree query cleanup runs next.",
  "Deleted (Cleaned Up)": "Deleted path is unmounted and its cached queries have been removed.",
};

export const actionDescriptions = {
  archivePath: "Starts PATCH archive for an active idle path.",
  archiveSucceeded: "Marks path archived, navigates away, and arms HUD Undo.",
  archiveFailed: "Archive PATCH failed and returned the path to idle.",
  undoArchivePostUnmount: "Triggers unarchive from the HUD Undo button even after unmount.",
  unarchiveSucceeded: "Restores the path back to active status.",
  unarchiveFailed: "Unarchive PATCH failed and left the path archived and idle.",
  openDeleteDialog: "Opens the permanent delete confirmation dialog.",
  cancelDeleteDialog: "Closes the delete confirmation dialog when not actively deleting.",
  confirmDelete: "Locks the dialog and starts the DELETE request.",
  deleteSucceededNavigate:
    "Marks path deleted, closes dialog, and navigates off the path before clearing queries.",
  deleteFailed: "DELETE failed, keeping the confirmation dialog open and unlocking cancel.",
  cleanupDeletedQueries: "Removes deleted path subtree queries safely after navigation.",
  navigateToPath: "Navigates into an active or archived path route.",
  navigateOffPath: "Navigates off the path route unless a delete request is locking the dialog.",
};

export const invariantDescriptions = {
  DeleteDialogLockedWhileDeleting:
    "While a delete request is in flight, the confirmation dialog remains locked open.",
  DeletedPathNeverViewed:
    "Once a path is marked deleted, the workspace never stays viewing that path.",
  QueriesRemovedOnlyAfterLeavingDeletedPath:
    "Subtree query caches are removed only after the path is deleted and unmounted.",
  UndoOnlyForArchivedPath: "Archive Undo is available strictly for archived paths.",
  Deadlock: "Path lifecycle transitions always allow a valid next action or cleanup.",
};

export const colors = {
  Active: "blue",
  Pending: "orange",
  Archived: "teal",
  Deleted: "pink",
};

export const state = (v) => {
  if (v.busy === "archiving") return "Archiving Path";
  if (v.busy === "unarchiving") return "Unarchiving Path";
  if (v.busy === "deleting") return "Deleting Path (Locked)";
  if (v.deleteDialogOpen) return "Delete Dialog Open";
  if (v.pathStatus === "deleted") {
    return v.queriesPresent ? "Deleted (Pending Cleanup)" : "Deleted (Cleaned Up)";
  }
  if (v.pathStatus === "archived") {
    return v.undoAvailable ? "Archived (Undo Armed)" : "Archived (Idle)";
  }
  return v.viewingPath ? "Active (Viewing)" : "Active (Off-Path)";
};

export const group = (v) => {
  if (v.busy !== "idle" || v.deleteDialogOpen) return "Pending";
  if (v.pathStatus === "deleted") return "Deleted";
  if (v.pathStatus === "archived") return "Archived";
  return "Active";
};

export const step = (action) => {
  switch (action) {
    case "archivePath":
      return "archive path";
    case "archiveSucceeded":
      return "archived + undo";
    case "archiveFailed":
      return "archive failed";
    case "undoArchivePostUnmount":
      return "undo archive";
    case "unarchiveSucceeded":
      return "restored";
    case "unarchiveFailed":
      return "unarchive failed";
    case "openDeleteDialog":
      return "open delete dialog";
    case "cancelDeleteDialog":
      return "cancel delete";
    case "confirmDelete":
      return "confirm delete";
    case "deleteSucceededNavigate":
      return "deleted -> leave";
    case "deleteFailed":
      return "delete failed (dialog stays open)";
    case "cleanupDeletedQueries":
      return "remove queries";
    case "navigateToPath":
      return "open path";
    case "navigateOffPath":
      return "leave path";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "Lifecycle UI", label: "Lifecycle UI", tone: "accent" },
  { id: "Path API", label: "Path API", tone: "accent" },
  { id: "Query Cache", label: "Query Cache", tone: "muted" },
];

export const message = (action) => {
  switch (action) {
    case "Init":
      return { from: "Lifecycle UI", to: "Query Cache", label: "active path loaded" };
    case "archivePath":
      return { from: "Learner", to: "Path API", label: "PATCH archived" };
    case "archiveSucceeded":
      return { from: "Path API", to: "Lifecycle UI", label: "leave + arm Undo" };
    case "archiveFailed":
      return { from: "Path API", to: "Lifecycle UI", label: "archive error" };
    case "undoArchivePostUnmount":
      return { from: "Learner", to: "Path API", label: "HUD Undo -> active" };
    case "unarchiveSucceeded":
      return { from: "Path API", to: "Query Cache", label: "path restored" };
    case "unarchiveFailed":
      return { from: "Path API", to: "Lifecycle UI", label: "unarchive error" };
    case "openDeleteDialog":
      return { from: "Learner", to: "Lifecycle UI", label: "open AlertDialog" };
    case "cancelDeleteDialog":
      return { from: "Learner", to: "Lifecycle UI", label: "cancel dialog" };
    case "confirmDelete":
      return { from: "Learner", to: "Path API", label: "DELETE (lock dialog)" };
    case "deleteSucceededNavigate":
      return { from: "Path API", to: "Lifecycle UI", label: "navigate away first" };
    case "deleteFailed":
      return { from: "Path API", to: "Lifecycle UI", label: "error -> keep open" };
    case "cleanupDeletedQueries":
      return { from: "Lifecycle UI", to: "Query Cache", label: "removeQueries" };
    case "navigateToPath":
      return { from: "Learner", to: "Lifecycle UI", label: "open path" };
    case "navigateOffPath":
      return { from: "Learner", to: "Lifecycle UI", label: "leave path" };
    default:
      return { from: "Lifecycle UI", to: "Lifecycle UI", label: action };
  }
};

export const narrate = (action) => {
  switch (action) {
    case "Init":
      return "Learner is viewing an active path with queries cached.";
    case "archivePath":
      return "Started archiving the active path.";
    case "archiveSucceeded":
      return "Path archived; UI navigated away and armed post-unmount HUD Undo.";
    case "archiveFailed":
      return "Archive request failed and returned the path controls to idle.";
    case "undoArchivePostUnmount":
      return "Learner clicked Undo on the HUD pill after leaving the path.";
    case "unarchiveSucceeded":
      return "Path was restored to active status.";
    case "unarchiveFailed":
      return "Unarchive request failed and left the path archived.";
    case "openDeleteDialog":
      return "Opened the permanent delete confirmation dialog.";
    case "cancelDeleteDialog":
      return "Canceled and closed the delete confirmation dialog.";
    case "confirmDelete":
      return "Locked the confirmation dialog and sent the DELETE request.";
    case "deleteSucceededNavigate":
      return "Delete succeeded and navigated off the path before clearing cached queries.";
    case "deleteFailed":
      return "Delete failed; dialog remained open with Cancel unlocked.";
    case "cleanupDeletedQueries":
      return "Safely removed deleted path subtree queries after navigation.";
    case "navigateToPath":
      return "Learner navigated to the path workspace.";
    case "navigateOffPath":
      return "Learner navigated away from the path workspace.";
    default:
      return `${action} ran.`;
  }
};

export const explainDisabled = (action, v) => {
  if (action === "cancelDeleteDialog" && v.busy === "deleting") {
    return "The delete dialog cannot be dismissed while deletion is in flight.";
  }
  if (action === "cleanupDeletedQueries" && v.viewingPath) {
    return "Navigate off the deleted path before removing its subtree queries.";
  }
  return undefined;
};

export const scenarios = [
  {
    name: "Archive then Undo restores path post-unmount",
    description: "Archiving leaves the path and arms Undo which restores it cleanly.",
    steps: ["archivePath", "archiveSucceeded", "undoArchivePostUnmount", "unarchiveSucceeded"],
    expect: (v) => v.pathStatus === "active" && !v.undoAvailable && v.busy === "idle",
  },
  {
    name: "Delete navigates away before removing queries",
    description: "Confirming delete locks dialog, navigates away, then cleans up cache.",
    steps: [
      "openDeleteDialog",
      "confirmDelete",
      "deleteSucceededNavigate",
      "cleanupDeletedQueries",
    ],
    expect: (v) => v.pathStatus === "deleted" && !v.viewingPath && !v.queriesPresent,
  },
  {
    name: "Delete error keeps confirmation dialog open and unlocks cancel",
    description:
      "When permanent delete fails, the dialog stays open so the user sees the error and can cancel.",
    steps: ["openDeleteDialog", "confirmDelete", "deleteFailed", "cancelDeleteDialog"],
    expect: (v) => v.pathStatus === "active" && v.busy === "idle" && !v.deleteDialogOpen,
  },
];

export const preview = (v) => ({
  summary: state(v),
  badges: [
    { label: `status: ${v.pathStatus}`, tone: v.pathStatus === "deleted" ? "alarm" : "neutral" },
    { label: `busy: ${v.busy}`, tone: v.busy === "idle" ? "muted" : "accent" },
  ],
  cards: [
    {
      title: "Path Lifecycle",
      subtitle: String(v.pathStatus),
      tone: v.pathStatus === "deleted" ? "alarm" : "neutral",
      fields: [
        { label: "viewingPath", value: v.viewingPath ? "true" : "false" },
        { label: "queriesPresent", value: v.queriesPresent ? "true" : "false" },
        { label: "undoAvailable", value: v.undoAvailable ? "true" : "false" },
      ],
      actions: [
        { label: "archivePath", action: "archivePath", tone: "neutral" },
        { label: "openDeleteDialog", action: "openDeleteDialog", tone: "alarm" },
        { label: "cleanupDeletedQueries", action: "cleanupDeletedQueries", tone: "muted" },
      ],
    },
  ],
});
