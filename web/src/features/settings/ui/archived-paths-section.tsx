import * as React from "react";
import {
  useArchivedPaths,
  useDeleteArchivedPath,
  useUnarchivePath,
} from "@/features/settings/api/archived-paths";
import { decodeApiError } from "@/shared/api/contracts";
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
import { Button } from "@/shared/ui/button";
import { SkeletonBar, SkeletonRegion, useDelayedPending } from "@/shared/ui/skeleton";

const ARCHIVED_SKELETON_ROWS = [
  { id: "row-1", titleWidth: "w-44", metaWidth: "w-28" },
  { id: "row-2", titleWidth: "w-36", metaWidth: "w-24" },
] as const;

export function ArchivedPathsSection() {
  const archivedQuery = useArchivedPaths();
  const showSkeleton = useDelayedPending(archivedQuery.isPending);
  const unarchivePath = useUnarchivePath();
  const deletePath = useDeleteArchivedPath();

  const [pendingDeletePath, setPendingDeletePath] = React.useState<{
    id: string;
    title: string;
  } | null>(null);
  const [busyPathId, setBusyPathId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const archivedPaths = archivedQuery.data?.paths ?? [];

  async function handleUnarchive(pathId: string, title: string) {
    setNotice(null);
    setErrorMessage(null);
    setPendingDeletePath(null);
    setBusyPathId(pathId);

    try {
      await unarchivePath.mutateAsync(pathId);
      setNotice(`“${title}” restored to your active Paths.`);
    } catch (err) {
      const decoded = decodeApiError(err);
      setErrorMessage(decoded.message || "Could not unarchive Path.");
    } finally {
      setBusyPathId(null);
    }
  }

  async function handleConfirmDelete(pathId: string, title: string) {
    setNotice(null);
    setErrorMessage(null);
    setBusyPathId(pathId);

    try {
      await deletePath.mutateAsync(pathId);
      setPendingDeletePath(null);
      setNotice(`“${title}” permanently deleted.`);
    } catch (err) {
      const decoded = decodeApiError(err);
      setPendingDeletePath(null);
      setErrorMessage(decoded.message || "Could not delete Path.");
    } finally {
      setBusyPathId(null);
    }
  }

  return (
    <section className="border-rule border-t pt-6">
      <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Archived Paths</h2>
      <p className="text-graphite mt-1 text-sm text-pretty">
        Archived Paths stay hidden from your active sidebar while keeping their Completions, XP,
        Streak history, and Notes. Unarchive any Path to resume, or delete it permanently.
      </p>

      {errorMessage ? (
        <p className="text-alarm mt-3 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {notice ? (
        <p aria-live="polite" className="text-graphite mt-3 text-sm" role="status">
          {notice}
        </p>
      ) : null}

      {archivedQuery.isError ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-alarm text-sm" role="alert">
            Couldn’t load archived Paths.
          </p>
          <Button
            onClick={() => {
              void archivedQuery.refetch();
            }}
            type="button"
            variant="line"
          >
            Reload
          </Button>
        </div>
      ) : archivedQuery.isPending ? (
        showSkeleton ? (
          <SkeletonRegion
            className="border-rule divide-rule mt-4 divide-y border-y"
            label="Loading archived Paths…"
          >
            {ARCHIVED_SKELETON_ROWS.map((row) => (
              <div className="flex flex-wrap items-center justify-between gap-3 py-3" key={row.id}>
                <div className="space-y-2">
                  <SkeletonBar className={`h-4 ${row.titleWidth}`} />
                  <SkeletonBar className={`h-3 ${row.metaWidth}`} />
                </div>
                <div className="flex items-center gap-2">
                  <SkeletonBar className="h-9 w-24 rounded-md" />
                  <SkeletonBar className="h-9 w-16 rounded-md" />
                </div>
              </div>
            ))}
          </SkeletonRegion>
        ) : null
      ) : archivedPaths.length === 0 ? (
        <p className="text-pencil mt-4 text-sm">No archived Paths.</p>
      ) : (
        <ul className="border-rule divide-rule mt-4 list-none divide-y border-y p-0">
          {archivedPaths.map((item) => {
            const isBusy = busyPathId === item.id;

            return (
              <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-ink truncate text-base font-medium">{item.title}</p>
                    <p className="text-pencil mt-0.5 flex items-center gap-3 text-xs">
                      <span className="font-mono font-medium tabular-nums">
                        {item.done}/{item.total}
                      </span>
                      <span>Steps</span>
                      <span className="font-mono font-medium tabular-nums">{item.xp} XP</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      busy={isBusy && unarchivePath.isPending}
                      disabled={busyPathId !== null}
                      onClick={() => {
                        void handleUnarchive(item.id, item.title);
                      }}
                      type="button"
                      variant="line"
                    >
                      Unarchive
                    </Button>
                    <Button
                      disabled={busyPathId !== null}
                      onClick={() => {
                        setNotice(null);
                        setErrorMessage(null);
                        setPendingDeletePath({ id: item.id, title: item.title });
                      }}
                      type="button"
                      variant="text"
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !deletePath.isPending) {
            setPendingDeletePath(null);
          }
        }}
        open={pendingDeletePath !== null}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete “{pendingDeletePath?.title ?? ""}” permanently?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Deleting permanently removes this Path, its Chapters, Steps, Resources, Completions,
              and earned XP, and recalculates your global XP and Streak. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyPathId !== null}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              aria-busy={deletePath.isPending || undefined}
              disabled={busyPathId !== null}
              onClick={(event) => {
                event.preventDefault();
                if (pendingDeletePath) {
                  void handleConfirmDelete(pendingDeletePath.id, pendingDeletePath.title);
                }
              }}
              tone="alarm"
            >
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
