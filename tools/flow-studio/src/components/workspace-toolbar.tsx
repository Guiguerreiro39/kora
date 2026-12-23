export type WorkspaceLayoutMode = "split" | "code" | "graph";

export interface WorkspaceToolbarProps {
  autoRun: boolean;
  onToggleAutoRun: () => void;
  onRunCheck: () => void;
  loading: boolean;
  hasActiveModel: boolean;
  maxStates: number;
  timeoutMs: number;
  onChangeMaxStates: (next: number) => void;
  onChangeTimeoutMs: (next: number) => void;
  layoutMode: WorkspaceLayoutMode;
  onChangeLayoutMode: (mode: WorkspaceLayoutMode) => void;
  playMode?: boolean;
  onTogglePlayMode?: () => void;
  canPromoteToTdd?: boolean;
  onPromoteToTdd?: () => void;
  truncated?: boolean;
  capReason?: "state_limit" | "timeout";
  distinctStates?: number;
  architectStatus?: "idle" | "running" | "draft_ready";
  onJumpToArchitect?: () => void;
  onViewArchitectDraft?: () => void;
}

export function WorkspaceToolbar({
  autoRun,
  onToggleAutoRun,
  onRunCheck,
  loading,
  hasActiveModel,
  maxStates,
  timeoutMs,
  onChangeMaxStates,
  onChangeTimeoutMs,
  layoutMode,
  onChangeLayoutMode,
  playMode = false,
  onTogglePlayMode,
  canPromoteToTdd = false,
  onPromoteToTdd,
  truncated = false,
  capReason,
  distinctStates,
  architectStatus = "idle",
  onJumpToArchitect,
  onViewArchitectDraft,
}: WorkspaceToolbarProps) {
  return (
    <div data-slot="workspace-toolbar-container" className="shrink-0">
      <div
        role="toolbar"
        aria-label="Workspace controls"
        data-slot="workspace-toolbar"
        className="border-rule bg-paper-2 flex flex-wrap items-center justify-between gap-3 border-b px-3 py-2"
      >
        {/* Left: Auto-run toggle + Run */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={autoRun}
            onClick={onToggleAutoRun}
            data-slot="auto-run-toggle"
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-[background-color,border-color,color] duration-150 ${
              autoRun
                ? "border-accent-border bg-accent-wash text-ink"
                : "border-rule-strong bg-paper text-graphite hover:border-ink hover:text-ink"
            }`}
          >
            <span>Auto-run</span>
            <span className="font-mono text-xs">{autoRun ? "ON" : "OFF"}</span>
          </button>

          <button
            type="button"
            onClick={onRunCheck}
            disabled={loading || !hasActiveModel}
            aria-busy={loading}
            data-slot="toolbar-run-button"
            title="Run model check (Cmd/Ctrl+Enter)"
            className="bg-accent text-on-accent hover:bg-accent-hover flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-[background-color] duration-150 disabled:opacity-45"
          >
            <span>{loading ? "Running…" : "Run"}</span>
            <kbd className="font-mono text-xs opacity-80">⌘↵</kbd>
          </button>
        </div>

        {/* Middle: Safety cap controls */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="text-graphite flex items-center gap-1.5">
            <span>Max states</span>
            <input
              type="number"
              aria-label="Max states"
              min={1}
              max={500000}
              step={1000}
              value={maxStates}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  onChangeMaxStates(parsed);
                }
              }}
              className="border-rule-strong bg-paper text-ink focus:border-accent w-24 rounded-md border px-2 py-0.5 font-mono text-xs tabular-nums"
            />
          </label>

          <label className="text-graphite flex items-center gap-1.5">
            <span>Timeout (ms)</span>
            <input
              type="number"
              aria-label="Timeout (ms)"
              min={100}
              max={120000}
              step={1000}
              value={timeoutMs}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                if (Number.isFinite(parsed) && parsed >= 20) {
                  onChangeTimeoutMs(parsed);
                }
              }}
              className="border-rule-strong bg-paper text-ink focus:border-accent w-24 rounded-md border px-2 py-0.5 font-mono text-xs tabular-nums"
            />
          </label>
        </div>

        {/* Right: Architect jump-back pill (Focus Graph) + Promote to TDD + Play toggle + Layout mode switcher */}
        <div className="flex items-center gap-2">
          {layoutMode === "graph" && architectStatus === "running" && onJumpToArchitect ? (
            <button
              type="button"
              onClick={onJumpToArchitect}
              data-slot="architect-toolbar-pill"
              className="border-accent-border bg-accent-wash text-ink hover:border-accent flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,background-color] duration-150"
            >
              <span
                aria-hidden="true"
                className="bg-accent inline-block h-1.5 w-1.5 rounded-full motion-safe:animate-pulse"
              />
              <span>Architect running</span>
            </button>
          ) : null}

          {layoutMode === "graph" && architectStatus === "draft_ready" && onViewArchitectDraft ? (
            <button
              type="button"
              onClick={onViewArchitectDraft}
              data-slot="architect-toolbar-draft-ready"
              className="border-accent-border bg-accent-wash text-accent hover:border-accent flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,background-color] duration-150"
            >
              <span
                aria-hidden="true"
                className="bg-accent inline-block h-1.5 w-1.5 rounded-full"
              />
              <span>Draft ready — View</span>
            </button>
          ) : null}

          {onPromoteToTdd ? (
            <button
              type="button"
              onClick={onPromoteToTdd}
              disabled={!canPromoteToTdd}
              data-slot="promote-to-tdd-button"
              className="border-rule-strong bg-paper text-ink hover:border-accent hover:text-accent rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 disabled:opacity-45"
            >
              Promote to TDD
            </button>
          ) : null}

          {onTogglePlayMode ? (
            <button
              type="button"
              onClick={onTogglePlayMode}
              disabled={!hasActiveModel}
              aria-pressed={playMode}
              data-slot="play-mode-toggle"
              className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 disabled:opacity-45 ${
                playMode
                  ? "border-accent bg-accent text-on-accent"
                  : "border-rule-strong bg-paper text-graphite hover:border-ink hover:text-ink"
              }`}
            >
              {playMode ? "Exit Play" : "Play"}
            </button>
          ) : null}

          <fieldset
            aria-label="Workspace layout"
            className="border-rule-strong bg-paper m-0 inline-flex overflow-hidden rounded-md border p-0"
          >
            {(
              [
                { id: "split", label: "Split" },
                { id: "code", label: "Focus Code" },
                { id: "graph", label: "Focus Graph" },
              ] as const
            ).map((mode, idx) => {
              const active = layoutMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeLayoutMode(mode.id)}
                  className={`px-2.5 py-1 text-xs font-medium transition-[background-color,color] duration-150 ${
                    idx > 0 ? "border-rule border-l" : ""
                  } ${
                    active
                      ? "bg-accent-wash text-accent"
                      : "text-graphite hover:bg-paper-2 hover:text-ink"
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </fieldset>
        </div>
      </div>

      {/* Truncation guardrail banner */}
      {truncated ? (
        <div
          role="status"
          data-slot="truncated-banner"
          className="border-accent-border bg-accent-wash text-ink flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
        >
          <span>
            <span className="text-accent font-mono font-medium uppercase">
              {capReason === "timeout" ? "Timeout cap" : "State cap"}
            </span>{" "}
            {capReason === "timeout"
              ? `Exploration stopped after ${timeoutMs.toLocaleString()}ms. Increase Timeout (ms) in the toolbar or narrow the model.`
              : `Exploration capped at ${(distinctStates ?? maxStates).toLocaleString()} distinct states (limit ${maxStates.toLocaleString()}). Increase Max states in the toolbar to explore further.`}
          </span>
        </div>
      ) : null}
    </div>
  );
}
