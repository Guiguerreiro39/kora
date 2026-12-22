import type { DiscoveredModel } from "../../shared/snapshot.ts";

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
  onSelectModel: (modelId: string) => void;
  onToggleCollapse: () => void;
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
  onSelectModel,
  onToggleCollapse,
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

      <nav className="flex-1 overflow-y-auto p-2" aria-label="Discovered formal models">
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
                        <span className="text-ink truncate text-sm font-medium">{model.title}</span>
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
    </aside>
  );
}
