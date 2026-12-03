import * as React from "react";
import {
  useArchivedPaths,
  useDeleteArchivedPath,
  useUnarchivePath,
} from "@/features/settings/api/archived-paths";
import { decodeApiError } from "@/shared/api/contracts";
import { Button } from "@/shared/ui/button";

export function ArchivedPathsSection() {
  const archivedQuery = useArchivedPaths();
  const unarchivePath = useUnarchivePath();
  const deletePath = useDeleteArchivedPath();

  const [confirmingDeleteId, setConfirmingDeleteId] = React.useState<string | null>(null);
  const [busyPathId, setBusyPathId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const archivedPaths = archivedQuery.data?.paths ?? [];

  async function handleUnarchive(pathId: string, title: string) {
    setNotice(null);
    setErrorMessage(null);
    setConfirmingDeleteId(null);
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
      setConfirmingDeleteId(null);
      setNotice(`“${title}” permanently deleted.`);
    } catch (err) {
      const decoded = decodeApiError(err);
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
        <p className="text-pencil mt-4 text-sm">Loading archived Paths…</p>
      ) : archivedPaths.length === 0 ? (
        <p className="text-pencil mt-4 text-sm">No archived Paths.</p>
      ) : (
        <ul className="border-rule divide-rule mt-4 list-none divide-y border-y p-0">
          {archivedPaths.map((item) => {
            const isBusy = busyPathId === item.id;
            const isConfirmingDelete = confirmingDeleteId === item.id;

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
                        setConfirmingDeleteId(isConfirmingDelete ? null : item.id);
                      }}
                      type="button"
                      variant="text"
                    >
                      Delete
                    </Button>
                  </div>
                </div>

                {isConfirmingDelete ? (
                  <section
                    aria-label={`Confirm deletion of ${item.title}`}
                    className="bg-alarm-wash border-alarm/30 mt-3 rounded-md border px-3 py-3"
                  >
                    <p className="text-ink text-sm font-medium">
                      Delete “{item.title}” permanently?
                    </p>
                    <p className="text-graphite mt-1 text-sm text-pretty">
                      Deleting permanently removes this Path, its Chapters, Steps, Resources,
                      Completions, and earned XP, and recalculates your global XP and Streak. This
                      cannot be undone.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button
                        busy={isBusy && deletePath.isPending}
                        className="border-alarm text-alarm hover:bg-paper"
                        disabled={busyPathId !== null}
                        onClick={() => {
                          void handleConfirmDelete(item.id, item.title);
                        }}
                        type="button"
                        variant="line"
                      >
                        Delete permanently
                      </Button>
                      <Button
                        disabled={busyPathId !== null}
                        onClick={() => {
                          setConfirmingDeleteId(null);
                        }}
                        type="button"
                        variant="text"
                      >
                        Cancel
                      </Button>
                    </div>
                  </section>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
