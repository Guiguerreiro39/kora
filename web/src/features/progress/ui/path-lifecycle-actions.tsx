import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import * as React from "react";
import {
  restoreArchivedPath,
  useDeletePath,
  useUpdatePathStatus,
} from "@/features/progress/model/path-lifecycle-mutations";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import { decodeApiError } from "@/shared/api/contracts";
import type { PathMetadataView } from "@/shared/api/generated/models/pathMetadataView";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

export interface PathLifecycleActionsProps {
  path: PathMetadataView;
}

function MoreHorizontalIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <circle cx="5" cy="12" fill="currentColor" r="1.2" stroke="none" />
      <circle cx="12" cy="12" fill="currentColor" r="1.2" stroke="none" />
      <circle cx="19" cy="12" fill="currentColor" r="1.2" stroke="none" />
    </svg>
  );
}

export function PathLifecycleActions({ path }: PathLifecycleActionsProps) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { notify } = useSessionFeedback();
  const updateStatus = useUpdatePathStatus();
  const deletePath = useDeletePath();

  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [deleteErrorMessage, setDeleteErrorMessage] = React.useState<string | null>(null);

  const isBusy = updateStatus.isPending || deletePath.isPending;
  const isArchived = path.status === "archived";

  React.useEffect(() => {
    void path.id;
    setDeleteDialogOpen(false);
    setErrorMessage(null);
    setDeleteErrorMessage(null);
  }, [path.id]);

  async function navigateAway(removedPathId: string, refreshIds: () => Promise<string[]>) {
    const activeIds = await refreshIds();
    const nextPathId = activeIds.find((id) => id !== removedPathId);
    if (nextPathId) {
      await router.navigate({
        params: { pathId: nextPathId },
        replace: true,
        to: "/paths/$pathId",
      });
      return;
    }
    await router.navigate({ replace: true, to: "/" });
  }

  async function handleArchive() {
    setErrorMessage(null);
    const archivedPathId = path.id;
    try {
      await updateStatus.mutateAsync({ pathId: archivedPathId, status: "archived" });
      notify({
        message: "Path archived",
        undoLabel: "Undo",
        onUndo: () => {
          void (async () => {
            try {
              await restoreArchivedPath(queryClient, archivedPathId);
              await router.navigate({
                params: { pathId: archivedPathId },
                to: "/paths/$pathId",
              });
            } catch {
              notify({ message: "Could not restore Path." });
            }
          })();
        },
      });
      await navigateAway(archivedPathId, updateStatus.refreshActivePathIds);
    } catch (err) {
      const decoded = decodeApiError(err);
      setErrorMessage(decoded.message || "Could not archive Path.");
    }
  }

  async function handleUnarchive() {
    setErrorMessage(null);
    try {
      await updateStatus.mutateAsync({ pathId: path.id, status: "active" });
      notify({ message: "Path restored" });
    } catch (err) {
      const decoded = decodeApiError(err);
      setErrorMessage(decoded.message || "Could not unarchive Path.");
    }
  }

  async function handleConfirmDelete() {
    setDeleteErrorMessage(null);
    const deletedPathId = path.id;
    try {
      await deletePath.mutateAsync(deletedPathId);
      setDeleteDialogOpen(false);
      await navigateAway(deletedPathId, deletePath.refreshActivePathIds);
      deletePath.removeDeletedPathQueries(deletedPathId);
    } catch (err) {
      const decoded = decodeApiError(err);
      setDeleteErrorMessage(decoded.message || "Could not delete Path.");
    }
  }

  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <p className="text-graphite truncate text-sm font-medium">{path.title}</p>
          {isArchived ? (
            <span className="border-rule text-pencil rounded-md border px-1.5 py-0.5 text-xs">
              Archived
            </span>
          ) : null}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              aria-label="Path actions"
              className="text-graphite hover:bg-paper-2 hover:text-ink grid size-[var(--hit)] shrink-0 cursor-pointer place-items-center rounded-md border border-transparent bg-transparent transition-colors duration-[var(--t-press)] ease-out disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none md:size-9"
              disabled={isBusy}
              type="button"
            >
              <MoreHorizontalIcon className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {isArchived ? (
              <DropdownMenuItem
                disabled={isBusy}
                onSelect={() => {
                  void handleUnarchive();
                }}
              >
                Unarchive Path
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                disabled={isBusy}
                onSelect={() => {
                  void handleArchive();
                }}
              >
                Archive Path
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={isBusy}
              onSelect={() => {
                setDeleteErrorMessage(null);
                setDeleteDialogOpen(true);
              }}
              tone="alarm"
            >
              Delete Path
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {errorMessage ? (
        <p className="text-alarm mb-3 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <AlertDialog
        onOpenChange={(nextOpen) => {
          if (!deletePath.isPending) {
            setDeleteDialogOpen(nextOpen);
            if (!nextOpen) {
              setDeleteErrorMessage(null);
            }
          }
        }}
        open={deleteDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{path.title}” permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              Deleting permanently removes this Path, its Chapters, Steps, Resources, Completions,
              and earned XP, and recalculates your global XP and Streak. Unlike archiving, this
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {deleteErrorMessage ? (
            <p className="text-alarm mt-3 text-sm" role="alert">
              {deleteErrorMessage}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletePath.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletePath.isPending}
              onClick={(event) => {
                event.preventDefault();
                void handleConfirmDelete();
              }}
              tone="alarm"
            >
              {deletePath.isPending ? "Deleting…" : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
