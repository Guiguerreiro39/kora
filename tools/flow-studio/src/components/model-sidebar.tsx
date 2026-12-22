import type {
  DiscoveredModel,
  FlowModelSnapshot,
  ModelHealthReport,
  MutantAuditResult,
  SnapshotInvariant,
} from "../../shared/snapshot.ts";
import { ScenariosHealthPanel } from "./scenarios-health-panel.tsx";

export interface ModelRunSummary {
  status: "idle" | "checking" | "pass" | "fail" | "error";
  distinctStates?: number;
  brokenCount?: number;
}

export interface ModelSidebarProps {
  models: DiscoveredModel[];
  selectedModelId: string | null;
  collapsed: boolean;
  summaries: Record<string, ModelRunSummary>;
  snapshot?: FlowModelSnapshot | null;
  loading?: boolean;
  activeTraceInvariant?: string | null;
  hasViewFile?: boolean;
  isProjectionOverridden?: boolean;
  modelHealth?: ModelHealthReport | null;
  modelHealthLoading?: boolean;
  modelHealthError?: string | null;
  auditResult?: MutantAuditResult | null;
  auditLoading?: boolean;
  auditError?: string | null;
  onSelectModel: (modelId: string) => void;
  onToggleCollapse: () => void;
  onSelectInvariant?: (invariant: SnapshotInvariant) => void;
  onToggleVariable?: (variableName: string) => void;
  onResetProjection?: () => void;
  onShowWitnessTrace?: (target: { targetBucketId?: string; targetStateId?: string }) => void;
  onRunVacuityAudit?: () => void;
}

function StatusDot({ status }: { status: ModelRunSummary["status"] }) {
  if (status === "pass") {
    return (
      <span
        role="img"
        aria-label="All invariants hold"
        title="All invariants hold"
        className="bg-accent inline-block size-2 shrink-0 rounded-[1px]"
      />
    );
  }
  if (status === "fail" || status === "error") {
    return (
      <span
        role="img"
        aria-label="Violations or error"
        title="Violations or error"
        className="bg-alarm inline-block size-2 shrink-0 rounded-[1px]"
      />
    );
  }
  if (status === "checking") {
    return (
      <span
        role="img"
        aria-label="Checking"
        title="Checking"
        className="border-accent inline-block size-2 shrink-0 rounded-[1px] border"
      />
    );
  }
  return (
    <span
      role="img"
      aria-label="Not checked"
      title="Not checked"
      className="bg-rule-strong inline-block size-2 shrink-0 rounded-[1px]"
    />
  );
}

export function ModelSidebar({
  models,
  selectedModelId,
  collapsed,
  summaries,
  snapshot = null,
  loading = false,
  activeTraceInvariant = null,
  hasViewFile = false,
  isProjectionOverridden = false,
  modelHealth = null,
  modelHealthLoading = false,
  modelHealthError = null,
  auditResult = null,
  auditLoading = false,
  auditError = null,
  onSelectModel,
  onToggleCollapse,
  onSelectInvariant,
  onToggleVariable,
  onResetProjection,
  onShowWitnessTrace,
  onRunVacuityAudit,
}: ModelSidebarProps) {
  if (collapsed) {
    return (
      <aside
        aria-label="Models sidebar"
        data-slot="model-sidebar"
        data-collapsed="true"
        className="border-rule bg-paper-2 flex h-full w-11 shrink-0 flex-col items-center border-r py-3"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Expand model sidebar"
          aria-expanded={false}
          className="border-rule-strong text-graphite hover:border-ink hover:text-ink flex size-7 items-center justify-center rounded-md border transition-[border-color,color] duration-150"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            aria-hidden="true"
          >
            <path d="M5 3l4 4-4 4" />
          </svg>
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Models sidebar"
      data-slot="model-sidebar"
      data-collapsed="false"
      className="border-rule bg-paper-2 flex h-full w-[264px] shrink-0 flex-col border-r"
    >
      <div className="border-rule flex items-center justify-between border-b px-4 py-3">
        <div>
          <div className="text-ink text-sm font-semibold tracking-[-0.01em]">Kora Flow Studio</div>
          <div className="text-pencil font-mono text-xs tabular-nums">
            {models.length} {models.length === 1 ? "model" : "models"}
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Collapse model sidebar"
          aria-expanded={true}
          className="border-rule text-graphite hover:border-rule-strong hover:text-ink flex size-7 items-center justify-center rounded-md border transition-[border-color,color] duration-150"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            aria-hidden="true"
          >
            <path d="M9 3L5 7l4 4" />
          </svg>
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        <nav className="shrink-0 p-2" aria-label="Discovered formal models">
          {models.length === 0 ? (
            <div className="text-pencil px-2 py-4 text-xs">
              No `.tla` or `.tla.ts` models discovered in this repository.
            </div>
          ) : (
            <ul className="flex flex-col gap-1">
              {models.map((model) => {
                const isSelected = model.id === selectedModelId;
                const summary = summaries[model.id] ?? { status: "idle" as const };
                const shortPath = model.entryPath.split("/").slice(-2).join("/");

                return (
                  <li key={model.id}>
                    <button
                      type="button"
                      onClick={() => onSelectModel(model.id)}
                      aria-current={isSelected ? "page" : undefined}
                      data-slot="model-list-item"
                      data-model-id={model.id}
                      className={`flex w-full flex-col gap-1 rounded-md border px-2.5 py-2 text-left transition-[background-color,border-color] duration-150 ${
                        isSelected
                          ? "border-accent-border bg-accent-wash text-ink"
                          : "hover:bg-paper border-transparent text-graphite hover:text-ink"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <StatusDot status={summary.status} />
                          <span className="text-ink truncate text-sm font-medium">
                            {model.title}
                          </span>
                        </span>
                        <span className="border-rule text-pencil shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none">
                          {model.sourceKind === "tla-ts" ? ".tla.ts" : ".tla"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-pencil truncate font-mono">{shortPath}</span>
                        {summary.distinctStates !== undefined ? (
                          <span
                            data-slot="model-state-count"
                            className="text-graphite shrink-0 font-mono tabular-nums"
                          >
                            {summary.distinctStates.toLocaleString()}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>

        {snapshot && snapshot.invariants.length > 0 ? (
          <section
            aria-label="Invariants"
            data-slot="sidebar-invariants"
            className="border-rule shrink-0 border-t px-3 py-3"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-ink text-xs font-semibold">Invariants</h2>
              <span className="text-pencil font-mono text-xs tabular-nums">
                {snapshot.invariants.filter((i) => i.outcome === "holds").length}/
                {snapshot.invariants.length}
              </span>
            </div>

            <ul className="flex flex-col gap-1">
              {snapshot.invariants.map((inv) => {
                const isBroken = inv.outcome === "broken";
                const isActive = isBroken && activeTraceInvariant === inv.name;

                if (isBroken) {
                  return (
                    <li key={inv.name}>
                      <button
                        type="button"
                        onClick={() => onSelectInvariant?.(inv)}
                        aria-pressed={isActive}
                        data-slot="invariant-item"
                        data-invariant-name={inv.name}
                        data-outcome={inv.outcome}
                        className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-xs transition-[background-color,border-color] duration-150 ${
                          isActive
                            ? "border-alarm bg-alarm-wash text-alarm ring-1 ring-alarm"
                            : "border-alarm/60 bg-alarm-wash/60 text-alarm hover:border-alarm hover:bg-alarm-wash"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="bg-alarm inline-block size-1.5 shrink-0 rounded-[1px]"
                          />
                          <span className="truncate font-mono">{inv.name}</span>
                        </span>
                        <span className="shrink-0 font-mono text-xs">
                          {inv.kind === "deadlock" ? "deadlock" : "broken"}
                        </span>
                      </button>
                    </li>
                  );
                }

                return (
                  <li
                    key={inv.name}
                    data-slot="invariant-item"
                    data-invariant-name={inv.name}
                    data-outcome={inv.outcome}
                    className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="bg-accent inline-block size-1.5 shrink-0 rounded-[1px]"
                      />
                      <span className="text-graphite truncate font-mono">{inv.name}</span>
                    </span>
                    <span className="text-pencil shrink-0 font-mono text-xs">
                      {inv.outcome === "not_checked" ? "skip" : "pass"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {snapshot ? (
          <ScenariosHealthPanel
            health={modelHealth}
            healthLoading={modelHealthLoading}
            healthError={modelHealthError}
            auditResult={auditResult}
            auditLoading={auditLoading}
            auditError={auditError}
            onShowWitnessTrace={onShowWitnessTrace}
            onRunVacuityAudit={onRunVacuityAudit}
          />
        ) : null}

        {snapshot && snapshot.projection.availableVariables.length > 0 ? (
          <section
            aria-label="Group by variables"
            data-slot="sidebar-projection"
            className="border-rule shrink-0 border-t px-3 py-3"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h2 className="text-ink text-xs font-semibold">Group by variables</h2>
                <span
                  data-slot="projection-mode-badge"
                  className="border-rule bg-paper text-pencil rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none"
                >
                  {snapshot.projection.mode}
                </span>
              </div>
              {(hasViewFile && snapshot.projection.mode !== "view") ||
              (!hasViewFile && isProjectionOverridden) ? (
                <button
                  type="button"
                  onClick={() => onResetProjection?.()}
                  disabled={loading}
                  className="text-accent hover:text-accent-hover text-xs font-medium disabled:opacity-45"
                >
                  {hasViewFile ? "Use view.mjs" : "Reset"}
                </button>
              ) : null}
            </div>

            {snapshot.projection.mode === "view" ? (
              <p className="text-pencil mb-2 text-xs">
                Using view projection. Check variables to group directly.
              </p>
            ) : null}

            <ul className="flex flex-col gap-1">
              {snapshot.projection.availableVariables.map((varName) => {
                const checked =
                  snapshot.projection.mode === "variables" &&
                  snapshot.projection.activeVariables.includes(varName);
                return (
                  <li key={varName}>
                    <label className="hover:bg-paper flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs transition-[background-color] duration-150">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={loading}
                        onChange={() => onToggleVariable?.(varName)}
                        aria-label={`Group by ${varName}`}
                        className="border-rule-strong size-3.5 rounded-[4px] accent-[var(--accent)]"
                      />
                      <span className="text-ink truncate font-mono">{varName}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
    </aside>
  );
}
