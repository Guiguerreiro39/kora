import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import {
  useDeletePath,
  useUpdatePathStatus,
} from "@/features/progress/model/path-lifecycle-mutations";
import { decodeApiError } from "@/shared/api/contracts";
import type { PathMetadataView } from "@/shared/api/generated/models/pathMetadataView";
import { Button } from "@/shared/ui/button";

export interface PathLifecycleActionsProps {
  path: PathMetadataView;
}

type PendingAction = "archive" | "delete" | null;

export function PathLifecycleActions({ path }: PathLifecycleActionsProps) {
  const navigate = useNavigate();
  const updateStatus = useUpdatePathStatus();
  const deletePath = useDeletePath();

  const [pendingAction, setPendingAction] = React.useState<PendingAction>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const isBusy = updateStatus.isPending || deletePath.isPending;
  const isArchived = path.status === "archived";

  React.useEffect(() => {
    void path.id;
    setPendingAction(null);
    setErrorMessage(null);
  }, [path.id]);

  React.useEffect(() => {
    if (!pendingAction) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isBusy) {
        setPendingAction(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pendingAction, isBusy]);

  async function navigateAway(removedPathId: string, refreshIds: () => Promise<string[]>) {
    const activeIds = await refreshIds();
    const nextPathId = activeIds.find((id) => id !== removedPathId);
    if (nextPathId) {
      await navigate({ params: { pathId: nextPathId }, replace: true, to: "/paths/$pathId" });
      return;
    }
    await navigate({ replace: true, to: "/" });
  }

  async function handleConfirmArchive() {
    setErrorMessage(null);
    try {
      await updateStatus.mutateAsync({ pathId: path.id, status: "archived" });
      setPendingAction(null);
      await navigateAway(path.id, updateStatus.refreshActivePathIds);
    } catch (err) {
      const decoded = decodeApiError(err);
      setErrorMessage(decoded.message || "Could not archive Path.");
    }
  }

  async function handleUnarchive() {
    setErrorMessage(null);
    setPendingAction(null);
    try {
      await updateStatus.mutateAsync({ pathId: path.id, status: "active" });
    } catch (err) {
      const decoded = decodeApiError(err);
      setErrorMessage(decoded.message || "Could not unarchive Path.");
    }
  }

  async function handleConfirmDelete() {
    setErrorMessage(null);
    try {
      await deletePath.mutateAsync(path.id);
      setPendingAction(null);
      await navigateAway(path.id, deletePath.refreshActivePathIds);
    } catch (err) {
      const decoded = decodeApiError(err);
      setErrorMessage(decoded.message || "Could not delete Path.");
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

        <div className="flex items-center gap-1">
          {isArchived ? (
            <Button
              busy={updateStatus.isPending}
              className="h-8 text-xs md:h-8 md:text-xs"
              disabled={isBusy}
              onClick={() => {
                void handleUnarchive();
              }}
              type="button"
              variant="text"
            >
              Unarchive
            </Button>
          ) : (
            <Button
              aria-expanded={pendingAction === "archive"}
              className="h-8 text-xs md:h-8 md:text-xs"
              disabled={isBusy}
              onClick={() => {
                setErrorMessage(null);
                setPendingAction(pendingAction === "archive" ? null : "archive");
              }}
              type="button"
              variant="text"
            >
              Archive
            </Button>
          )}
          <Button
            aria-expanded={pendingAction === "delete"}
            className="hover:text-alarm h-8 text-xs md:h-8 md:text-xs"
            disabled={isBusy}
            onClick={() => {
              setErrorMessage(null);
              setPendingAction(pendingAction === "delete" ? null : "delete");
            }}
            type="button"
            variant="text"
          >
            Delete
          </Button>
        </div>
      </div>

      {errorMessage ? (
        <p className="text-alarm mb-3 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {pendingAction === "archive" ? (
        <section
          aria-label={`Archive ${path.title}`}
          className="border-rule bg-paper-2 mb-4 rounded-md border px-3 py-3"
        >
          <p className="text-ink text-sm font-medium">Archive “{path.title}”?</p>
          <p className="text-graphite mt-1 text-sm text-pretty">
            Archiving hides this Path from your active sidebar while keeping all of its Completions,
            XP, Streak history, and Notes. You can unarchive it anytime from Settings.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              busy={updateStatus.isPending}
              disabled={isBusy}
              onClick={() => {
                void handleConfirmArchive();
              }}
              type="button"
              variant="line"
            >
              Archive Path
            </Button>
            <Button
              disabled={isBusy}
              onClick={() => {
                setPendingAction(null);
              }}
              type="button"
              variant="text"
            >
              Cancel
            </Button>
          </div>
        </section>
      ) : null}

      {pendingAction === "delete" ? (
        <section
          aria-label={`Confirm deletion of ${path.title}`}
          className="bg-alarm-wash border-alarm/30 mb-4 rounded-md border px-3 py-3"
        >
          <p className="text-ink text-sm font-medium">Delete “{path.title}” permanently?</p>
          <p className="text-graphite mt-1 text-sm text-pretty">
            Deleting permanently removes this Path, its Chapters, Steps, Resources, Completions, and
            earned XP, and recalculates your global XP and Streak. Unlike archiving, this cannot be
            undone.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              busy={deletePath.isPending}
              className="border-alarm text-alarm hover:bg-paper"
              disabled={isBusy}
              onClick={() => {
                void handleConfirmDelete();
              }}
              type="button"
              variant="line"
            >
              Delete permanently
            </Button>
            <Button
              disabled={isBusy}
              onClick={() => {
                setPendingAction(null);
              }}
              type="button"
              variant="text"
            >
              Cancel
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
