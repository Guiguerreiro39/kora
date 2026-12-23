import { useEffect, useMemo, useRef, useState } from "react";
import type { DiscoveredModel } from "../../shared/snapshot.ts";
import { SCRATCH_ENTRY_PATH, SCRATCH_MODEL_ID } from "../lib/scratch-template.ts";
import {
  groupLabelForModel,
  type ModelRunSummary,
  ModelStatusDot,
  shortPathForModel,
} from "./model-status-dot.tsx";
import { RegistrationMark } from "./registration-mark.tsx";

const GROUP_ORDER = ["api/", "web/", "skills", "studio"];
const SCRATCH_TITLE = "Scratch flow";
const SCRATCH_SHORT_PATH = shortPathForModel(SCRATCH_ENTRY_PATH);
const NEW_SCRATCH_ACTION_ID = "__action__:new-scratch-flow";

export interface ModelPickerDialogProps {
  open: boolean;
  models: DiscoveredModel[];
  selectedModelId: string | null;
  isScratch: boolean;
  summaries: Record<string, ModelRunSummary>;
  onSelectModel: (modelId: string) => void;
  onNewScratchFlow: () => void;
  onClose: () => void;
}

type PickerEntry =
  | {
      kind: "active-scratch";
      optionId: string;
      key: string;
      summary: ModelRunSummary;
    }
  | {
      kind: "model";
      optionId: string;
      key: string;
      model: DiscoveredModel;
      summary: ModelRunSummary;
    }
  | {
      kind: "new-scratch";
      optionId: string;
      key: string;
    };

interface PickerGroup {
  label: string;
  labelId: string;
  entries: PickerEntry[];
}

function compareGroupLabels(a: string, b: string): number {
  const idxA = GROUP_ORDER.indexOf(a);
  const idxB = GROUP_ORDER.indexOf(b);
  if (idxA !== -1 && idxB !== -1) {
    return idxA - idxB;
  }
  if (idxA !== -1) {
    return -1;
  }
  if (idxB !== -1) {
    return 1;
  }
  return a.localeCompare(b);
}

function sanitizeIdPart(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, "-");
}

function groupModels(
  models: DiscoveredModel[],
  normalizedQuery = "",
): Array<{ label: string; models: DiscoveredModel[] }> {
  const groupedMap = new Map<string, DiscoveredModel[]>();
  for (const model of models) {
    const label = groupLabelForModel(model.entryPath);
    if (
      normalizedQuery.length > 0 &&
      !model.title.toLowerCase().includes(normalizedQuery) &&
      !model.entryPath.toLowerCase().includes(normalizedQuery) &&
      !label.toLowerCase().includes(normalizedQuery)
    ) {
      continue;
    }
    const list = groupedMap.get(label) ?? [];
    list.push(model);
    groupedMap.set(label, list);
  }
  return Array.from(groupedMap.keys())
    .sort(compareGroupLabels)
    .map((label) => ({ label, models: groupedMap.get(label) ?? [] }));
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = container.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
  );
  return Array.from(candidates).filter((el) => el.tabIndex >= 0);
}

interface ModelPickerRowProps {
  entry: Extract<PickerEntry, { kind: "active-scratch" | "model" }>;
  isHighlighted: boolean;
  isCurrent: boolean;
  onRef: (el: HTMLButtonElement | null) => void;
  onHover: () => void;
  onCommit: () => void;
}

function ModelPickerRow({
  entry,
  isHighlighted,
  isCurrent,
  onRef,
  onHover,
  onCommit,
}: ModelPickerRowProps) {
  const isScratchEntry = entry.kind === "active-scratch";
  const title = isScratchEntry ? SCRATCH_TITLE : entry.model.title;
  const shortPath = isScratchEntry ? SCRATCH_SHORT_PATH : shortPathForModel(entry.model.entryPath);
  const formatBadge = isScratchEntry
    ? ".tla.ts"
    : entry.model.sourceKind === "tla-ts"
      ? ".tla.ts"
      : ".tla";

  const surfaceClass = isScratchEntry
    ? isHighlighted
      ? "border-accent-border bg-accent-wash text-ink"
      : "border-accent-border/60 bg-accent-wash/50 text-ink"
    : isHighlighted
      ? "border-accent-border bg-accent-wash text-ink"
      : isCurrent
        ? "border-rule bg-paper-2 text-ink"
        : "hover:bg-paper-2 border-transparent text-graphite hover:text-ink";

  return (
    <button
      type="button"
      tabIndex={-1}
      ref={onRef}
      id={entry.optionId}
      role="option"
      aria-selected={isHighlighted}
      data-slot="model-picker-item"
      data-model-id={isScratchEntry ? SCRATCH_MODEL_ID : entry.model.id}
      data-current={isScratchEntry || isCurrent ? "true" : undefined}
      onMouseEnter={onHover}
      onClick={onCommit}
      className={`flex w-full flex-col gap-1 rounded-md border px-2.5 py-2 text-left transition-[background-color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${surfaceClass}`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <ModelStatusDot status={entry.summary.status} />
          <span className="text-ink truncate text-sm font-medium">{title}</span>
          {isScratchEntry ? (
            <span className="border-accent-border text-accent shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none">
              unsaved
            </span>
          ) : null}
        </span>
        <span className="border-rule text-pencil shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none">
          {formatBadge}
        </span>
      </div>
      <div className="flex w-full items-center justify-between gap-2 text-xs">
        <span className="text-pencil truncate font-mono">{shortPath}</span>
        {entry.summary.distinctStates !== undefined ? (
          <span
            data-slot="model-state-count"
            className="text-graphite shrink-0 font-mono tabular-nums"
          >
            {entry.summary.distinctStates.toLocaleString()}
          </span>
        ) : null}
      </div>
    </button>
  );
}

export function ModelPickerDialog({
  open,
  models,
  selectedModelId,
  isScratch,
  summaries,
  onSelectModel,
  onNewScratchFlow,
  onClose,
}: ModelPickerDialogProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const optionRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const normalizedQuery = query.trim().toLowerCase();

  const { groups, flatEntries, entryIndexMap, showNewScratchOption } = useMemo(() => {
    const builtGroups: PickerGroup[] = [];
    const ordered: PickerEntry[] = [];
    const indexMap = new Map<string, number>();

    const pushOrdered = (entry: PickerEntry) => {
      indexMap.set(entry.key, ordered.length);
      ordered.push(entry);
    };

    if (isScratch) {
      const scratchMatches =
        normalizedQuery.length === 0 ||
        SCRATCH_TITLE.toLowerCase().includes(normalizedQuery) ||
        SCRATCH_ENTRY_PATH.toLowerCase().includes(normalizedQuery) ||
        "scratch".includes(normalizedQuery) ||
        "unsaved".includes(normalizedQuery);
      if (scratchMatches) {
        const scratchEntry: PickerEntry = {
          kind: "active-scratch",
          optionId: `model-picker-option-${sanitizeIdPart(SCRATCH_MODEL_ID)}`,
          key: SCRATCH_MODEL_ID,
          summary: summaries[SCRATCH_MODEL_ID] ?? { status: "idle" },
        };
        builtGroups.push({
          label: "Scratch",
          labelId: "model-picker-group-scratch",
          entries: [scratchEntry],
        });
        pushOrdered(scratchEntry);
      }
    }

    for (const group of groupModels(models, normalizedQuery)) {
      const entries: PickerEntry[] = group.models.map((model) => {
        const entry: PickerEntry = {
          kind: "model",
          optionId: `model-picker-option-${sanitizeIdPart(model.id)}`,
          key: model.id,
          model,
          summary: summaries[model.id] ?? { status: "idle" },
        };
        pushOrdered(entry);
        return entry;
      });
      builtGroups.push({
        label: group.label,
        labelId: `model-picker-group-${sanitizeIdPart(group.label)}`,
        entries,
      });
    }

    const newScratchMatches =
      normalizedQuery.length === 0 ||
      "new scratch flow".includes(normalizedQuery) ||
      "scratch".includes(normalizedQuery);

    if (newScratchMatches) {
      const newScratchEntry: PickerEntry = {
        kind: "new-scratch",
        optionId: `model-picker-option-${sanitizeIdPart(NEW_SCRATCH_ACTION_ID)}`,
        key: NEW_SCRATCH_ACTION_ID,
      };
      pushOrdered(newScratchEntry);
      return {
        groups: builtGroups,
        flatEntries: ordered,
        entryIndexMap: indexMap,
        showNewScratchOption: true,
      };
    }

    return {
      groups: builtGroups,
      flatEntries: ordered,
      entryIndexMap: indexMap,
      showNewScratchOption: false,
    };
  }, [models, isScratch, summaries, normalizedQuery]);

  const initialSelectionRef = useRef<{
    selectedModelId: string | null;
    isScratch: boolean;
    models: DiscoveredModel[];
  }>({ selectedModelId, isScratch, models });
  initialSelectionRef.current = { selectedModelId, isScratch, models };

  // Reset search, select active model index, and focus input whenever dialog opens
  useEffect(() => {
    if (!open) {
      const toRestore = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (toRestore?.isConnected) {
        toRestore.focus();
      }
      return;
    }

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");

    const snap = initialSelectionRef.current;
    if (snap.isScratch) {
      setActiveIndex(0);
    } else if (snap.selectedModelId) {
      const orderedIds = groupModels(snap.models).flatMap((group) =>
        group.models.map((model) => model.id),
      );
      const foundIdx = orderedIds.indexOf(snap.selectedModelId);
      setActiveIndex(Math.max(foundIdx, 0));
    } else {
      setActiveIndex(0);
    }

    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const safeActiveIndex =
    flatEntries.length === 0 ? -1 : Math.min(activeIndex, flatEntries.length - 1);
  const activeEntry = safeActiveIndex >= 0 ? flatEntries[safeActiveIndex] : null;

  useEffect(() => {
    if (!open || !activeEntry) {
      return;
    }
    const el = optionRefs.current[activeEntry.key];
    el?.scrollIntoView?.({ block: "nearest" });
  }, [open, activeEntry]);

  // Escape dismissal and Tab/Shift+Tab focus trap while open
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusable = getFocusableElements(dialogRef.current);
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;
        const inside = active !== null && dialogRef.current.contains(active);
        if (event.shiftKey) {
          if (!inside || active === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!inside || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const commitEntry = (entry: PickerEntry) => {
    if (entry.kind === "model") {
      onSelectModel(entry.model.id);
    } else if (entry.kind === "new-scratch") {
      onNewScratchFlow();
    }
    onClose();
  };

  const handleComboboxKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatEntries.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatEntries.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatEntries.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatEntries.length) % flatEntries.length);
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (activeEntry) {
        commitEntry(activeEntry);
      }
    }
  };

  const hasMatches = groups.length > 0;
  const newScratchEntry = showNewScratchOption
    ? flatEntries.find((entry) => entry.kind === "new-scratch")
    : undefined;

  return (
    <div
      data-slot="model-picker-backdrop"
      className="fixed inset-0 z-50 flex items-start justify-center overscroll-contain px-4 pt-[12vh]"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Dismiss model picker"
        onClick={onClose}
        className="bg-ink/35 fixed inset-0 border-0 p-0"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Switch model"
        data-slot="model-picker-dialog"
        className="border-rule-strong bg-paper text-ink relative z-10 w-full max-w-lg overflow-hidden rounded-md border"
      >
        <RegistrationMark className="absolute top-1 left-1" />
        <RegistrationMark className="absolute top-1 right-1" />
        <RegistrationMark className="absolute bottom-1 left-1" />
        <RegistrationMark className="absolute right-1 bottom-1" />

        {/* Search input header */}
        <div className="border-rule flex items-center gap-2.5 border-b px-3.5 py-2.5">
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            aria-hidden="true"
            className="text-pencil shrink-0"
          >
            <circle cx="6" cy="6" r="4.25" />
            <path d="M9.2 9.2L12.5 12.5" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={true}
            aria-controls="model-picker-listbox"
            aria-activedescendant={activeEntry?.optionId}
            aria-label="Search models"
            placeholder="Search models by title or path…"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleComboboxKeyDown}
            className="text-ink placeholder:text-pencil min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close model picker"
            className="border-rule text-pencil hover:border-rule-strong hover:text-ink shrink-0 rounded-[3px] border px-1.5 py-0.5 font-mono text-xs leading-none transition-[border-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
          >
            Esc
          </button>
        </div>

        {/* Grouped model listbox */}
        <div
          id="model-picker-listbox"
          role="listbox"
          aria-label="Models"
          className="max-h-[52vh] overflow-y-auto overscroll-contain p-2"
        >
          {hasMatches ? (
            <div className="flex flex-col gap-3">
              {groups.map((group) => (
                // biome-ignore lint/a11y/useSemanticElements: WAI-ARIA listbox requires role="group" children rather than <fieldset>
                <div
                  key={group.label}
                  role="group"
                  aria-label={group.label}
                  aria-labelledby={group.labelId}
                  className="m-0 border-0 p-0"
                >
                  <div
                    id={group.labelId}
                    className="text-pencil px-2 pb-1 font-mono text-xs font-medium"
                  >
                    {group.label}
                  </div>
                  <div className="flex flex-col gap-1">
                    {group.entries.map((entry) => {
                      if (entry.kind === "new-scratch") {
                        return null;
                      }
                      const entryIdx = entryIndexMap.get(entry.key) ?? -1;
                      const isHighlighted = entryIdx === safeActiveIndex;
                      const isCurrent =
                        entry.kind === "active-scratch" ||
                        (!isScratch && entry.model.id === selectedModelId);
                      return (
                        <ModelPickerRow
                          key={entry.key}
                          entry={entry}
                          isHighlighted={isHighlighted}
                          isCurrent={isCurrent}
                          onRef={(el) => {
                            optionRefs.current[entry.key] = el;
                          }}
                          onHover={() => setActiveIndex(entryIdx)}
                          onCommit={() => commitEntry(entry)}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-pencil px-3 py-6 text-center text-xs">
              {models.length === 0
                ? "No .tla or .tla.ts models discovered in this repository."
                : `No models match "${query.trim()}".`}
            </div>
          )}

          {newScratchEntry ? (
            <div className="border-rule mt-2 border-t pt-2">
              <button
                type="button"
                tabIndex={-1}
                ref={(el) => {
                  optionRefs.current[newScratchEntry.key] = el;
                }}
                id={newScratchEntry.optionId}
                role="option"
                aria-selected={activeEntry?.key === newScratchEntry.key}
                data-slot="model-picker-new-scratch"
                onMouseEnter={() => {
                  const idx = entryIndexMap.get(newScratchEntry.key);
                  if (idx !== undefined) {
                    setActiveIndex(idx);
                  }
                }}
                onClick={() => commitEntry(newScratchEntry)}
                className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-sm font-medium transition-[background-color,border-color,color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${
                  activeEntry?.key === newScratchEntry.key
                    ? "border-accent-border bg-accent-wash text-accent"
                    : "hover:bg-paper-2 border-transparent text-graphite hover:text-ink"
                }`}
              >
                <span>+ New scratch flow</span>
                <span className="text-pencil font-mono text-xs font-normal">.tla.ts</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Footer keyboard hints + fallback scratch action when filtered out */}
        <div className="border-rule bg-paper-2 flex items-center justify-between gap-2 border-t px-3.5 py-2 text-xs">
          <div className="text-pencil flex items-center gap-3 font-mono">
            <span>↑↓ navigate</span>
            <span>↵ select</span>
            <span>Esc close</span>
          </div>
          {!showNewScratchOption ? (
            <button
              type="button"
              onClick={() => {
                onNewScratchFlow();
                onClose();
              }}
              className="text-accent hover:text-accent-hover shrink-0 font-medium whitespace-nowrap transition-[color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
            >
              + New scratch flow
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
