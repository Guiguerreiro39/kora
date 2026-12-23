import type {
  DiscoveredModel,
  FlowModelSnapshot,
  ModelHealthReport,
  MutantAuditResult,
  SnapshotInvariant,
} from "../../shared/snapshot.ts";
import { SCRATCH_ENTRY_PATH, SCRATCH_MODEL_ID } from "../lib/scratch-template.ts";
import { type ModelRunSummary, ModelStatusDot, shortPathForModel } from "./model-status-dot.tsx";
import { ScenariosHealthPanel } from "./scenarios-health-panel.tsx";

export type { ModelRunSummary };

export interface ModelSidebarProps {
  models: DiscoveredModel[];
  selectedModelId: string | null;
  isScratch?: boolean;
  collapsed: boolean;
  modelPickerOpen?: boolean;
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
  onOpenModelPicker: () => void;
  onSelectInvariant?: (invariant: SnapshotInvariant) => void;
  onToggleVariable?: (variableName: string) => void;
  onResetProjection?: () => void;
  onShowWitnessTrace?: (target: { targetBucketId?: string; targetStateId?: string }) => void;
  onRunVacuityAudit?: () => void;
}

export function ModelSidebar({
  models,
  selectedModelId,
  isScratch = false,
  collapsed,
  modelPickerOpen = false,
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
  onOpenModelPicker,
  onSelectInvariant,
  onToggleVariable,
  onResetProjection,
  onShowWitnessTrace,
  onRunVacuityAudit,
}: ModelSidebarProps) {
  const activeModel = isScratch ? null : (models.find((m) => m.id === selectedModelId) ?? null);
  const activeSummaryKey = isScratch ? SCRATCH_MODEL_ID : activeModel?.id;
  const activeSummary = activeSummaryKey
    ? (summaries[activeSummaryKey] ?? { status: "idle" as const })
    : { status: "idle" as const };
  const activeTitle = isScratch ? "Scratch flow" : (activeModel?.title ?? "Select a model");
  const activeFormat = isScratch
    ? ".tla.ts"
    : activeModel
      ? activeModel.sourceKind === "tla-ts"
        ? ".tla.ts"
        : ".tla"
      : null;
  const activeSubtitle = isScratch
    ? shortPathForModel(SCRATCH_ENTRY_PATH)
    : activeModel
      ? shortPathForModel(activeModel.entryPath)
      : "Press ⌘K to browse models";

  return (
    <aside
      aria-label="Models sidebar"
      aria-hidden={collapsed || undefined}
      inert={collapsed || undefined}
      data-slot="model-sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      className={`bg-paper-2 flex h-full shrink-0 flex-col overflow-hidden transition-[width,border-color] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none ${
        collapsed ? "pointer-events-none w-0 border-r-0" : "border-rule w-[264px] border-r"
      }`}
    >
      <div className="flex h-full w-[264px] flex-col">
        <div className="border-rule shrink-0 border-b px-3 py-3">
          <div className="mb-2.5 flex items-baseline justify-between gap-2 px-1">
            <div className="text-ink text-sm font-semibold tracking-[-0.01em]">
              Kora Flow Studio
            </div>
            <div className="text-pencil font-mono text-xs tabular-nums">
              {models.length} {models.length === 1 ? "model" : "models"}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenModelPicker}
            aria-haspopup="dialog"
            aria-expanded={modelPickerOpen}
            aria-label={`Switch model: ${activeTitle}`}
            data-slot="sidebar-model-switcher"
            className="border-rule-strong bg-paper hover:border-ink flex w-full flex-col gap-1 rounded-md border px-2.5 py-2 text-left transition-[border-color,background-color] duration-150"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <ModelStatusDot status={activeSummary.status} />
                <span className="text-ink truncate text-sm font-medium">{activeTitle}</span>
              </span>
              {activeFormat ? (
                <span className="border-rule text-pencil shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none">
                  {activeFormat}
                </span>
              ) : null}
            </div>
            <div className="flex w-full items-center justify-between gap-2 text-xs">
              <span className="text-pencil truncate font-mono">{activeSubtitle}</span>
              <kbd className="border-rule bg-paper-2 text-pencil shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none">
                ⌘K
              </kbd>
            </div>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          {snapshot && snapshot.invariants.length > 0 ? (
            <section
              aria-label="Invariants"
              data-slot="sidebar-invariants"
              className="shrink-0 px-3 py-3"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-ink text-xs font-semibold">Invariants</h2>
                <span className="text-pencil font-mono text-xs tabular-nums">
                  {snapshot.invariants.filter((i) => i.outcome === "holds").length}/
                  {snapshot.invariants.length}
                </span>
              </div>

              <ul className="flex flex-col gap-1.5">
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
                          title={inv.description || undefined}
                          className={`flex w-full flex-col gap-1 rounded-md border px-2 py-1.5 text-left text-xs transition-[background-color,border-color] duration-150 ${
                            isActive
                              ? "border-alarm bg-alarm-wash text-alarm ring-1 ring-alarm"
                              : "border-alarm/60 bg-alarm-wash/60 text-alarm hover:border-alarm hover:bg-alarm-wash"
                          }`}
                        >
                          <span className="flex w-full items-center justify-between gap-2">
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
                          </span>
                          {inv.description ? (
                            <span
                              data-slot="invariant-description"
                              className="text-alarm line-clamp-2 text-xs leading-snug"
                            >
                              {inv.description}
                            </span>
                          ) : null}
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
                      title={inv.description || undefined}
                      className="flex flex-col gap-0.5 rounded-md px-2 py-1 text-xs"
                    >
                      <span className="flex w-full items-center justify-between gap-2">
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
                      </span>
                      {inv.description ? (
                        <span
                          data-slot="invariant-description"
                          className="text-pencil line-clamp-2 text-xs leading-snug"
                        >
                          {inv.description}
                        </span>
                      ) : null}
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
      </div>
    </aside>
  );
}
