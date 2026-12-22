import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  FlowModelSnapshot,
  TddKitFileProposal,
  TddKitResponse,
  TddKitTier,
} from "../../shared/snapshot.ts";
import { FileConflictClientError, type FlowStudioApiClient } from "../lib/api-client.ts";

export interface PromoteTddModalProps {
  open: boolean;
  snapshot: FlowModelSnapshot;
  apiClient: FlowStudioApiClient;
  onClose: () => void;
  onFilesWritten?: (paths: string[]) => void;
}

interface WriteOutcome {
  written: string[];
  errors: Array<{ path: string; message: string; isConflict: boolean }>;
}

function defaultBaseNameFromModelId(modelId: string): string {
  const base = modelId.split("/").pop() ?? modelId;
  const stripped = base.replace(/\.(tla\.ts|tla)$/, "");
  return stripped || "flow-model";
}

function defaultTargetDirFromModelId(modelId: string, baseName: string): string {
  if (modelId.startsWith("api/src/") || modelId.startsWith("web/src/")) {
    const idx = modelId.lastIndexOf("/");
    if (idx > 0) {
      return modelId.slice(0, idx);
    }
  }
  const slug =
    baseName
      .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "flow-model";
  return `web/src/features/flows/${slug}`;
}

function fileBadge(file: TddKitFileProposal): { label: string; className: string } {
  if (file.exportOnly) {
    return {
      label: "EXPORT-ONLY",
      className: "border-rule-strong bg-paper-2 text-graphite",
    };
  }
  if (!file.writable) {
    return {
      label: "READ-ONLY",
      className: "border-rule-strong bg-paper-2 text-pencil",
    };
  }
  if (file.existsOnDisk) {
    return {
      label: "EXISTS",
      className: "border-alarm bg-alarm-wash text-alarm",
    };
  }
  return {
    label: "NEW",
    className: "border-accent-border bg-accent-wash text-accent",
  };
}

function renderDiffLineClass(line: string): string {
  if (line.startsWith("@@")) {
    return "bg-paper-2 text-accent";
  }
  if (line.startsWith("+++") || line.startsWith("---")) {
    return "text-graphite font-semibold";
  }
  if (line.startsWith("+")) {
    return "bg-accent-wash text-ink";
  }
  if (line.startsWith("-")) {
    return "bg-alarm-wash text-alarm";
  }
  return "text-graphite";
}

function buildKeyedDiffLines(filePath: string, diff: string): Array<{ key: string; line: string }> {
  const seen = new Map<string, number>();
  return diff.split("\n").map((line) => {
    const count = seen.get(line) ?? 0;
    seen.set(line, count + 1);
    return { key: `${filePath}::${line}::${count}`, line };
  });
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function PromoteTddModal({
  open,
  snapshot,
  apiClient,
  onClose,
  onFilesWritten,
}: PromoteTddModalProps) {
  const initialTier: TddKitTier = snapshot.sourceKind === "tla-ts" ? "A" : "B";
  const initialBaseName = defaultBaseNameFromModelId(snapshot.modelId);
  const initialTargetDir = defaultTargetDirFromModelId(snapshot.modelId, initialBaseName);

  const [tier, setTier] = useState<TddKitTier>(initialTier);
  const [targetDir, setTargetDir] = useState(initialTargetDir);
  const [baseName, setBaseName] = useState(initialBaseName);
  const [includePropertyAdapter, setIncludePropertyAdapter] = useState(true);

  const [kit, setKit] = useState<TddKitResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<"diff" | "handoff">("diff");
  const [checkedPaths, setCheckedPaths] = useState<Set<string>>(new Set());

  const [writing, setWriting] = useState(false);
  const [writeOutcome, setWriteOutcome] = useState<WriteOutcome | null>(null);
  const [copiedHandoff, setCopiedHandoff] = useState(false);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const targetDirRef = useRef(targetDir);
  targetDirRef.current = targetDir;
  const baseNameRef = useRef(baseName);
  baseNameRef.current = baseName;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Reset form defaults when modal opens for a snapshot
  useEffect(() => {
    if (!open) {
      return;
    }
    const nextTier: TddKitTier = snapshot.sourceKind === "tla-ts" ? "A" : "B";
    const nextBase = defaultBaseNameFromModelId(snapshot.modelId);
    const nextDir = defaultTargetDirFromModelId(snapshot.modelId, nextBase);
    setTier(nextTier);
    setBaseName(nextBase);
    setTargetDir(nextDir);
    setIncludePropertyAdapter(true);
    setPreviewTab("diff");
    setWriteOutcome(null);
    setError(null);
    setCopiedHandoff(false);
    setCopiedFile(null);
  }, [open, snapshot.modelId, snapshot.sourceKind]);

  const fetchPreview = useCallback(
    async (opts: {
      nextTier: TddKitTier;
      nextTargetDir: string;
      nextBaseName: string;
      nextIncludePropertyAdapter: boolean;
    }) => {
      if (!apiClient.generateTddKit) {
        setError("TDD kit generation is unavailable in this client.");
        return;
      }
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setLoading(true);
      setError(null);

      try {
        const result = await apiClient.generateTddKit(snapshot.modelId, {
          tier: opts.nextTier,
          targetDir: opts.nextTargetDir,
          baseName: opts.nextBaseName,
          includePropertyAdapter: opts.nextIncludePropertyAdapter,
        });
        if (!isMountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        setKit(result);
        setCheckedPaths(
          new Set(
            result.files
              .filter((file) => file.writable && !file.exportOnly && !file.existsOnDisk)
              .map((file) => file.path),
          ),
        );
        setSelectedPath((prev) =>
          prev && result.files.some((file) => file.path === prev)
            ? prev
            : (result.files[0]?.path ?? null),
        );
      } catch (err) {
        if (!isMountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (isMountedRef.current && requestSeqRef.current === seq) {
          setLoading(false);
        }
      }
    },
    [apiClient, snapshot.modelId],
  );

  // Trigger preview whenever modal opens or tier/property adapter toggles
  useEffect(() => {
    if (!open) {
      return;
    }
    void fetchPreview({
      nextTier: tier,
      nextTargetDir: targetDirRef.current,
      nextBaseName: baseNameRef.current,
      nextIncludePropertyAdapter: includePropertyAdapter,
    });
  }, [open, tier, includePropertyAdapter, fetchPreview]);

  // Escape key closes modal without writing any files
  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const activeFile = useMemo(
    () => kit?.files.find((file) => file.path === selectedPath) ?? kit?.files[0] ?? null,
    [kit, selectedPath],
  );

  const selectedWritableFiles = useMemo(
    () =>
      (kit?.files ?? []).filter(
        (file) => file.writable && !file.exportOnly && checkedPaths.has(file.path),
      ),
    [kit, checkedPaths],
  );

  const handleToggleFileCheck = useCallback((file: TddKitFileProposal) => {
    if (!file.writable || file.exportOnly) {
      return;
    }
    setCheckedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(file.path)) {
        next.delete(file.path);
      } else {
        next.add(file.path);
      }
      return next;
    });
  }, []);

  const handleCopyHandoff = useCallback(async () => {
    if (!kit) {
      return;
    }
    try {
      await navigator.clipboard?.writeText(kit.handoffMarkdown);
    } catch {
      // Fallback safely when clipboard API is blocked
    }
    setCopiedHandoff(true);
    setPreviewTab("handoff");
    setTimeout(() => {
      if (isMountedRef.current) {
        setCopiedHandoff(false);
      }
    }, 2000);
  }, [kit]);

  const handleCopyFileContent = useCallback(async (file: TddKitFileProposal) => {
    try {
      await navigator.clipboard?.writeText(file.content);
    } catch {
      // Fallback safely when clipboard API is blocked
    }
    setCopiedFile(file.path);
    setTimeout(() => {
      if (isMountedRef.current) {
        setCopiedFile(null);
      }
    }, 2000);
  }, []);

  const handleApproveAndWrite = useCallback(async () => {
    if (!apiClient.saveFile || selectedWritableFiles.length === 0) {
      return;
    }
    setWriting(true);
    setWriteOutcome(null);
    setError(null);

    const written: string[] = [];
    const errors: Array<{ path: string; message: string; isConflict: boolean }> = [];

    for (const file of selectedWritableFiles) {
      try {
        await apiClient.saveFile({
          path: file.path,
          content: file.content,
          create: true,
        });
        written.push(file.path);
      } catch (err) {
        if (err instanceof FileConflictClientError) {
          errors.push({
            path: file.path,
            message: err.conflict.error || "File already exists on disk (409 Conflict).",
            isConflict: true,
          });
        } else {
          errors.push({
            path: file.path,
            message: err instanceof Error ? err.message : String(err),
            isConflict: false,
          });
        }
      }
    }

    if (!isMountedRef.current) {
      return;
    }

    setWriting(false);
    setWriteOutcome({ written, errors });
    if (written.length > 0) {
      onFilesWritten?.(written);
      void fetchPreview({
        nextTier: tier,
        nextTargetDir: targetDir,
        nextBaseName: baseName,
        nextIncludePropertyAdapter: includePropertyAdapter,
      });
    }
  }, [
    apiClient,
    selectedWritableFiles,
    onFilesWritten,
    fetchPreview,
    tier,
    targetDir,
    baseName,
    includePropertyAdapter,
  ]);

  if (!open) {
    return null;
  }

  return (
    <div
      data-slot="promote-tdd-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="promote-tdd-title"
        data-slot="promote-tdd-modal"
        className="border-rule-strong bg-paper text-ink flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-md border"
      >
        {/* Header */}
        <header className="border-rule bg-paper-2 flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 id="promote-tdd-title" className="text-ink text-sm font-semibold">
              Promote to TDD Kit
            </h2>
            <p className="text-graphite truncate font-mono text-xs">{snapshot.modelId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Promote to TDD modal"
            className="border-rule-strong bg-paper text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium"
          >
            Close
          </button>
        </header>

        {/* Configuration bar */}
        <div className="border-rule bg-paper-2 flex shrink-0 flex-wrap items-end gap-3 border-b px-4 py-3 text-xs">
          <fieldset className="m-0 border-0 p-0">
            <legend className="text-graphite mb-1 text-xs font-medium">Tier</legend>
            <div className="border-rule-strong bg-paper inline-flex overflow-hidden rounded-md border">
              {(
                [
                  { id: "A", label: "Tier A (TS Machine)" },
                  { id: "B", label: "Tier B (TLA+ Driver)" },
                ] as const
              ).map((option, idx) => {
                const active = tier === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTier(option.id)}
                    className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      idx > 0 ? "border-rule border-l" : ""
                    } ${
                      active
                        ? "bg-accent-wash text-accent"
                        : "text-graphite hover:bg-paper-2 hover:text-ink"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="text-graphite flex min-w-52 flex-1 flex-col gap-1">
            <span className="font-medium">Target directory</span>
            <input
              type="text"
              aria-label="Target directory"
              value={targetDir}
              onChange={(event) => setTargetDir(event.target.value)}
              spellCheck={false}
              className="border-rule-strong bg-paper text-ink focus:border-accent rounded-md border px-2 py-1 font-mono text-xs"
            />
          </label>

          <label className="text-graphite flex w-48 flex-col gap-1">
            <span className="font-medium">Base name</span>
            <input
              type="text"
              aria-label="Base name"
              value={baseName}
              onChange={(event) => setBaseName(event.target.value)}
              spellCheck={false}
              className="border-rule-strong bg-paper text-ink focus:border-accent rounded-md border px-2 py-1 font-mono text-xs"
            />
          </label>

          {tier === "A" ? (
            <label className="text-graphite flex items-center gap-1.5 pb-1.5">
              <input
                type="checkbox"
                checked={includePropertyAdapter}
                onChange={(event) => setIncludePropertyAdapter(event.target.checked)}
                className="accent-accent"
              />
              <span>Include fast-check stub</span>
            </label>
          ) : null}

          <button
            type="button"
            onClick={() =>
              void fetchPreview({
                nextTier: tier,
                nextTargetDir: targetDir,
                nextBaseName: baseName,
                nextIncludePropertyAdapter: includePropertyAdapter,
              })
            }
            disabled={loading}
            className="border-rule-strong bg-paper text-ink hover:border-accent hover:text-accent rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-45"
          >
            {loading ? "Generating…" : "Refresh Preview"}
          </button>
        </div>

        {/* Alerts */}
        {error ? (
          <div
            role="alert"
            data-slot="promote-tdd-error"
            className="border-alarm bg-alarm-wash text-alarm shrink-0 border-b px-4 py-2 text-xs"
          >
            {error}
          </div>
        ) : null}

        {writeOutcome ? (
          <div
            role={writeOutcome.errors.length > 0 ? "alert" : "status"}
            data-slot="promote-tdd-outcome"
            className={`shrink-0 border-b px-4 py-2 text-xs ${
              writeOutcome.errors.length > 0
                ? "border-alarm bg-alarm-wash text-alarm"
                : "border-accent-border bg-accent-wash text-ink"
            }`}
          >
            {writeOutcome.written.length > 0 ? (
              <div>
                Wrote {writeOutcome.written.length} file
                {writeOutcome.written.length === 1 ? "" : "s"}:{" "}
                <span className="font-mono">{writeOutcome.written.join(", ")}</span>
              </div>
            ) : null}
            {writeOutcome.errors.length > 0 ? (
              <ul className="mt-1 flex flex-col gap-0.5">
                {writeOutcome.errors.map((err) => (
                  <li key={err.path}>
                    <span className="font-mono">{err.path}</span>: {err.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {/* Body: File list + diff / handoff viewer */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          {/* File list */}
          <aside
            aria-label="Proposed files"
            className="border-rule bg-paper-2 flex max-h-56 shrink-0 flex-col overflow-y-auto border-b p-3 md:max-h-none md:w-72 md:border-r md:border-b-0"
          >
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="text-graphite font-medium">Proposed files</span>
              {kit ? (
                <span className="text-pencil font-mono tabular-nums">
                  {kit.coveringTraces.length} traces
                </span>
              ) : null}
            </div>

            {loading && !kit ? (
              <div className="text-pencil py-4 text-xs">Generating TDD kit preview…</div>
            ) : kit ? (
              <ul className="flex flex-col gap-1.5">
                {kit.files.map((file) => {
                  const badge = fileBadge(file);
                  const isSelected = activeFile?.path === file.path && previewTab === "diff";
                  const canCheck = file.writable && !file.exportOnly;
                  const checked = canCheck && checkedPaths.has(file.path);
                  const fileName = file.path.split("/").pop() ?? file.path;

                  return (
                    <li
                      key={file.path}
                      data-slot="tdd-kit-file-item"
                      data-file-path={file.path}
                      className={`rounded-md border p-2 text-xs ${
                        isSelected
                          ? "border-accent-border bg-paper"
                          : "border-rule bg-paper hover:border-rule-strong"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          aria-label={`Include ${fileName}`}
                          checked={checked}
                          disabled={!canCheck}
                          onChange={() => handleToggleFileCheck(file)}
                          className="accent-accent mt-0.5 shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPath(file.path);
                            setPreviewTab("diff");
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-ink truncate font-mono font-medium">
                              {fileName}
                            </span>
                            <span
                              className={`shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-[10px] leading-none ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="text-graphite mt-0.5 truncate">{file.label}</div>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="text-pencil py-4 text-xs">No files proposed yet.</div>
            )}
          </aside>

          {/* Right pane: diff or spec handoff */}
          <section className="bg-paper flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="border-rule bg-paper-2 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={previewTab === "diff"}
                  onClick={() => setPreviewTab("diff")}
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                    previewTab === "diff"
                      ? "border-accent-border bg-accent-wash text-accent"
                      : "border-rule bg-paper text-graphite hover:text-ink"
                  }`}
                >
                  Unified Diff
                </button>
                <button
                  type="button"
                  aria-pressed={previewTab === "handoff"}
                  onClick={() => setPreviewTab("handoff")}
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                    previewTab === "handoff"
                      ? "border-accent-border bg-accent-wash text-accent"
                      : "border-rule bg-paper text-graphite hover:text-ink"
                  }`}
                >
                  Spec Handoff
                </button>
              </div>

              {previewTab === "diff" && activeFile ? (
                <div className="flex items-center gap-2">
                  <span className="text-pencil truncate font-mono">{activeFile.path}</span>
                  {activeFile.exportOnly ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleCopyFileContent(activeFile)}
                        className="border-rule-strong bg-paper text-ink hover:border-accent rounded-md border px-2 py-0.5 text-xs font-medium"
                      >
                        {copiedFile === activeFile.path ? "Copied" : "Copy JSON"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            activeFile.path.split("/").pop() ?? "covering-traces.json",
                            activeFile.content,
                          )
                        }
                        className="border-rule-strong bg-paper text-ink hover:border-accent rounded-md border px-2 py-0.5 text-xs font-medium"
                      >
                        Download
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">
              {previewTab === "handoff" ? (
                <pre
                  data-slot="tdd-kit-handoff-preview"
                  className="text-ink m-0 whitespace-pre-wrap"
                >
                  {kit?.handoffMarkdown ?? "Loading spec handoff…"}
                </pre>
              ) : activeFile ? (
                activeFile.writeRestrictionReason ? (
                  <div className="flex flex-col gap-2">
                    <div className="border-rule-strong bg-paper-2 text-graphite rounded-md border px-3 py-2 font-sans text-xs">
                      {activeFile.writeRestrictionReason}
                    </div>
                    <pre
                      data-slot="tdd-kit-diff-viewer"
                      className="border-rule bg-paper m-0 overflow-x-auto rounded-md border p-2"
                    >
                      {buildKeyedDiffLines(activeFile.path, activeFile.diff).map((entry) => (
                        <div
                          key={entry.key}
                          className={`whitespace-pre px-1 ${renderDiffLineClass(entry.line)}`}
                        >
                          {entry.line}
                        </div>
                      ))}
                    </pre>
                  </div>
                ) : activeFile.diff.length === 0 ? (
                  <div className="text-graphite font-sans text-xs">
                    Identical to existing file on disk.
                  </div>
                ) : (
                  <pre
                    data-slot="tdd-kit-diff-viewer"
                    className="border-rule bg-paper m-0 overflow-x-auto rounded-md border p-2"
                  >
                    {buildKeyedDiffLines(activeFile.path, activeFile.diff).map((entry) => (
                      <div
                        key={entry.key}
                        className={`whitespace-pre px-1 ${renderDiffLineClass(entry.line)}`}
                      >
                        {entry.line}
                      </div>
                    ))}
                  </pre>
                )
              ) : (
                <div className="text-pencil font-sans text-xs">
                  Select a proposed file to inspect its unified diff.
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <footer className="border-rule bg-paper-2 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyHandoff()}
              disabled={!kit}
              className="border-rule-strong bg-paper text-ink hover:border-accent hover:text-accent rounded-md border px-3 py-1.5 text-xs font-medium disabled:opacity-45"
            >
              {copiedHandoff ? "Copied Spec Handoff" : "Copy Spec Handoff"}
            </button>
            <span className="text-graphite font-mono tabular-nums">
              {selectedWritableFiles.length} selected to write
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="border-rule-strong bg-paper text-graphite hover:border-ink hover:text-ink rounded-md border px-3 py-1.5 text-xs font-medium"
            >
              Deny / Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleApproveAndWrite()}
              disabled={
                writing || loading || selectedWritableFiles.length === 0 || !apiClient.saveFile
              }
              className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-45"
            >
              {writing ? "Writing…" : "Approve & Write Files"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
