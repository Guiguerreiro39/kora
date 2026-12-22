import { type ComponentType, type FormEvent, useEffect, useState } from "react";
import type { CheckDiagnostic, FileConflictResponse } from "../../shared/snapshot.ts";
import type { EditorFileDocument, EditorLanguage, EditorSurfaceProps } from "./monaco-surface.tsx";

export const COMPILED_TLA_TAB_ID = "__compiled_tla__";

export interface EditorTab {
  id: string;
  label: string;
  path: string;
  language: EditorLanguage;
  dirty: boolean;
  readOnly: boolean;
}

export interface CodeEditorPaneProps {
  tabs: EditorTab[];
  activeTabId: string;
  activeValue: string;
  activeLanguage: EditorLanguage;
  activeReadOnly: boolean;
  editorFiles: EditorFileDocument[];
  diagnostics: CheckDiagnostic[];
  isScratch: boolean;
  canSave: boolean;
  canRevert: boolean;
  saving: boolean;
  saveStatusMessage: string | null;
  saveError: string | null;
  conflict: FileConflictResponse | null;
  saveAsOpen: boolean;
  saveAsDefaultPath: string;
  onSelectTab: (tabId: string) => void;
  onChangeValue: (nextValue: string) => void;
  onSave: () => void;
  onRevert: () => void;
  onNewScratchFlow: () => void;
  onOpenSaveAs: () => void;
  onCloseSaveAs: () => void;
  onConfirmSaveAs: (targetPath: string) => void;
  onReloadFromDisk: () => void;
  onForceOverwrite: () => void;
  onRunCheck: () => void;
  EditorSurface: ComponentType<EditorSurfaceProps>;
}

export function CodeEditorPane({
  tabs,
  activeTabId,
  activeValue,
  activeLanguage,
  activeReadOnly,
  editorFiles,
  diagnostics,
  isScratch,
  canSave,
  canRevert,
  saving,
  saveStatusMessage,
  saveError,
  conflict,
  saveAsOpen,
  saveAsDefaultPath,
  onSelectTab,
  onChangeValue,
  onSave,
  onRevert,
  onNewScratchFlow,
  onOpenSaveAs,
  onCloseSaveAs,
  onConfirmSaveAs,
  onReloadFromDisk,
  onForceOverwrite,
  onRunCheck,
  EditorSurface,
}: CodeEditorPaneProps) {
  const [saveAsPath, setSaveAsPath] = useState(saveAsDefaultPath);

  useEffect(() => {
    if (saveAsOpen) {
      setSaveAsPath(saveAsDefaultPath);
    }
  }, [saveAsOpen, saveAsDefaultPath]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const handleSaveAsSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = saveAsPath.trim();
    if (!trimmed) {
      return;
    }
    onConfirmSaveAs(trimmed);
  };

  return (
    <section
      aria-label="Code editor"
      data-slot="code-editor-pane"
      className="bg-paper flex h-full min-w-0 flex-col overflow-hidden"
    >
      {/* Top action bar */}
      <div className="border-rule bg-paper-2 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNewScratchFlow}
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,color] duration-150"
          >
            + New Scratch Flow
          </button>
          {isScratch ? (
            <span
              data-slot="scratch-badge"
              className="border-accent-border bg-accent-wash text-accent rounded-[3px] border px-1.5 py-0.5 font-mono text-xs whitespace-nowrap"
            >
              Scratch (in memory)
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRevert}
            disabled={!canRevert || saving}
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Revert
          </button>

          <button
            type="button"
            onClick={onOpenSaveAs}
            disabled={saving || activeReadOnly || tabs.length === 0}
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Save As…
          </button>

          <button
            type="button"
            onClick={onSave}
            disabled={!canSave || saving}
            aria-busy={saving}
            title="Save to disk (Cmd/Ctrl+S)"
            className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 disabled:opacity-45 ${
              canSave
                ? "border-accent-border bg-accent-wash text-accent hover:border-accent"
                : "border-rule text-pencil"
            }`}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      {/* Multi-file tab strip */}
      <div
        role="tablist"
        aria-label="Model files"
        data-slot="editor-tab-bar"
        className="border-rule bg-paper-2 flex shrink-0 items-center overflow-x-auto border-b px-2"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab?.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-slot="editor-tab"
              data-tab-id={tab.id}
              data-dirty={tab.dirty ? "true" : "false"}
              title={tab.path}
              onClick={() => onSelectTab(tab.id)}
              className={`relative flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-[color,border-color] duration-150 ${
                isActive
                  ? "border-accent text-ink bg-paper"
                  : "text-graphite hover:text-ink border-transparent"
              }`}
            >
              <span className={tab.readOnly ? "font-sans" : "font-mono"}>{tab.label}</span>
              {tab.dirty ? (
                <span
                  data-slot="dirty-dot"
                  role="img"
                  aria-label="Unsaved changes"
                  title="Unsaved changes"
                  className="text-accent text-xs leading-none"
                >
                  ●
                </span>
              ) : null}
              {tab.readOnly ? (
                <span className="border-rule text-pencil rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none">
                  RO
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Inline Save As… panel */}
      {saveAsOpen ? (
        <form
          onSubmit={handleSaveAsSubmit}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              onCloseSaveAs();
            }
          }}
          data-slot="save-as-panel"
          className="border-rule bg-paper-2 flex shrink-0 flex-col gap-2 border-b px-3 py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="flow-studio-save-as-path" className="text-ink text-xs font-medium">
              Save As (repo-relative path)
            </label>
            <span className="text-pencil font-mono text-xs">
              api/src, web/src, .agents/skills, tools/flow-studio
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="flow-studio-save-as-path"
              type="text"
              value={saveAsPath}
              onChange={(event) => setSaveAsPath(event.target.value)}
              placeholder="web/src/features/progress/model/my-flow.tla.ts"
              spellCheck={false}
              className="border-rule-strong bg-paper text-ink focus:border-accent min-w-0 flex-1 rounded-md border px-2.5 py-1.5 font-mono text-xs"
            />
            <button
              type="submit"
              disabled={saving || saveAsPath.trim().length === 0}
              className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1.5 text-xs font-medium transition-[background-color] duration-150 disabled:opacity-45"
            >
              {saving ? "Saving…" : "Save File"}
            </button>
            <button
              type="button"
              onClick={onCloseSaveAs}
              className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1.5 text-xs font-medium transition-[border-color,color] duration-150"
            >
              Cancel
            </button>
          </div>
          {saveError ? (
            <div role="alert" className="text-alarm text-xs">
              {saveError}
            </div>
          ) : null}
        </form>
      ) : null}

      {/* 409 External Modification Conflict banner */}
      {conflict ? (
        <div
          role="alert"
          data-slot="file-conflict-banner"
          className="border-alarm bg-alarm-wash text-alarm flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs"
        >
          <div className="min-w-0 flex-1">
            <span className="font-medium">Conflict:</span> <span>{conflict.error}</span>{" "}
            <span className="font-mono">({conflict.path})</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onReloadFromDisk}
              className="border-rule-strong bg-paper text-ink hover:border-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color] duration-150"
            >
              Reload from Disk
            </button>
            <button
              type="button"
              onClick={onForceOverwrite}
              disabled={saving}
              className="border-alarm bg-paper text-alarm hover:bg-alarm-wash rounded-md border px-2.5 py-1 text-xs font-medium transition-[background-color] duration-150 disabled:opacity-45"
            >
              Force Overwrite
            </button>
          </div>
        </div>
      ) : null}

      {/* Non-conflict save error banner */}
      {saveError && !saveAsOpen && !conflict ? (
        <div
          role="alert"
          data-slot="save-error-banner"
          className="border-alarm bg-alarm-wash text-alarm shrink-0 border-b px-3 py-2 text-xs"
        >
          {saveError}
        </div>
      ) : null}

      {/* File path metadata bar */}
      <div className="border-rule bg-paper flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1 text-xs">
        <span className="text-pencil truncate font-mono">
          {activeTab
            ? activeTab.id === COMPILED_TLA_TAB_ID
              ? "Compiled TLA+ output (read-only)"
              : activeTab.path
            : "No file selected"}
        </span>
        {saveStatusMessage ? (
          <span data-slot="save-status" className="text-accent shrink-0 font-mono">
            {saveStatusMessage}
          </span>
        ) : null}
      </div>

      {/* Editor surface */}
      <div data-slot="editor-surface" className="min-h-0 flex-1 overflow-hidden">
        {activeTab ? (
          <EditorSurface
            activePath={activeTab.path}
            value={activeValue}
            language={activeLanguage}
            readOnly={activeReadOnly}
            files={editorFiles}
            diagnostics={diagnostics}
            onChange={onChangeValue}
            onSave={onSave}
            onRunCheck={onRunCheck}
          />
        ) : (
          <div className="text-pencil flex h-full items-center justify-center p-4 text-xs">
            Select a model from the sidebar or start a new scratch flow.
          </div>
        )}
      </div>
    </section>
  );
}
