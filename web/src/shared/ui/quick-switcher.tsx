import { useNavigate, useParams } from "@tanstack/react-router";
import * as React from "react";
import { useGetApiV1Paths, useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";
import { type Appearance, useAppearance } from "@/shared/lib/appearance";
import { hasNavigationModifier } from "@/shared/lib/keyboard";
import { cn } from "@/shared/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";

export interface DraftPathNavItem {
  id: string;
  title: string;
  generationStatus: "idle" | "generating" | "failed";
  hasDraftPath: boolean;
}

export type DraftNavStatus = "clarifying" | "generating" | "ready" | "failed";

export function getDraftNavStatus(
  draft: Pick<DraftPathNavItem, "generationStatus" | "hasDraftPath">,
): DraftNavStatus {
  if (draft.generationStatus === "generating") return "generating";
  if (draft.generationStatus === "failed") return "failed";
  if (draft.hasDraftPath) return "ready";
  return "clarifying";
}

export function getDraftStatusLabel(status: DraftNavStatus): string {
  switch (status) {
    case "generating":
      return "Generating";
    case "failed":
      return "Failed";
    case "ready":
      return "Ready";
    case "clarifying":
      return "Clarifying";
  }
}

export interface QuickSwitcherProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draftPaths?: readonly DraftPathNavItem[];
}

type ItemGroup = "Paths" | "Drafts" | "Chapters & Steps" | "Destinations" | "Appearance";

interface QuickSwitcherItem {
  id: string;
  group: ItemGroup;
  label: string;
  meta?: string;
  badge?: string;
  monoBadge?: boolean;
  keywords: string;
  onSelect: () => void;
}

const APPEARANCE_OPTIONS: readonly { mode: Appearance; label: string; keywords: string }[] = [
  { mode: "dark", label: "Appearance: Dark", keywords: "theme appearance dark night default" },
  { mode: "light", label: "Appearance: Light", keywords: "theme appearance light bright day" },
  { mode: "system", label: "Appearance: System", keywords: "theme appearance system auto device" },
];

const GROUP_ORDER: readonly ItemGroup[] = [
  "Paths",
  "Drafts",
  "Chapters & Steps",
  "Destinations",
  "Appearance",
];

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function matchesQuery(item: QuickSwitcherItem, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return true;
  }
  const haystack =
    `${item.label} ${item.meta ?? ""} ${item.badge ?? ""} ${item.group} ${item.keywords}`.toLowerCase();
  return trimmed.split(/\s+/).every((token) => haystack.includes(token));
}

export function QuickSwitcher({ open, onOpenChange, draftPaths = [] }: QuickSwitcherProps) {
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { pathId?: string };
  const routePathId = params.pathId;

  const { data: pathList } = useGetApiV1Paths();
  const { data: currentPath } = useGetApiV1PathsPathId(routePathId ?? "", {
    query: { enabled: Boolean(routePathId) },
  });
  const { appearance, setAppearance } = useAppearance();

  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);

  const inputId = React.useId();
  const listboxId = React.useId();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const close = React.useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  React.useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const activePaths = pathList?.paths ?? [];
  const targetPathId = routePathId ?? activePaths[0]?.id;

  const allItems = React.useMemo<QuickSwitcherItem[]>(() => {
    const list: QuickSwitcherItem[] = [];

    for (const item of activePaths) {
      const branchMeta =
        item.openBranchCount >= 2 ? ` · ${item.openBranchCount} open Branches` : "";
      list.push({
        id: `path:${item.id}`,
        group: "Paths",
        label: item.title,
        meta: `${item.id === routePathId ? "Current Path" : "Active Path"}${branchMeta}`,
        badge: `${item.done}/${item.total}`,
        monoBadge: true,
        keywords: `path ${item.description}`,
        onSelect: () => {
          close();
          void navigate({ params: { pathId: item.id }, to: "/paths/$pathId" });
        },
      });
    }

    for (const draft of draftPaths) {
      const status = getDraftNavStatus(draft);
      const statusLabel = getDraftStatusLabel(status);
      list.push({
        id: `draft-path:${draft.id}`,
        group: "Drafts",
        label: draft.title,
        meta: status === "clarifying" ? "Intake draft" : "Draft Path",
        badge: statusLabel,
        keywords: `draft intake ${status === "clarifying" ? "clarifying" : "path"} ${statusLabel}`,
        onSelect: () => {
          close();
          void navigate({ search: { intakeId: draft.id }, to: "/new" });
        },
      });
    }

    if (currentPath && routePathId) {
      for (const chapter of currentPath.chapters) {
        list.push({
          id: `chapter:${chapter.id}`,
          group: "Chapters & Steps",
          label: chapter.title,
          meta: currentPath.path.title,
          badge: `${chapter.done}/${chapter.total}`,
          monoBadge: true,
          keywords: `chapter ${chapter.number} plan outline ${chapter.description}`,
          onSelect: () => {
            close();
            void navigate({
              params: { pathId: routePathId },
              search: { open: chapter.id },
              to: "/paths/$pathId/plan",
            });
          },
        });

        for (const step of chapter.steps) {
          const isCurrent = currentPath.current?.stepId === step.id;
          let statusLabel = "Unlocked";
          if (step.completedAt !== null) {
            statusLabel = "Done";
          } else if (isCurrent) {
            statusLabel = "Current";
          } else if (step.lockState === "locked") {
            statusLabel = "Locked";
          }

          list.push({
            id: `step:${step.id}`,
            group: "Chapters & Steps",
            label: `${String(step.number).padStart(2, "0")} ${step.title}`,
            meta: chapter.title,
            badge: statusLabel,
            keywords: `step ${statusLabel} ${chapter.title}`,
            onSelect: () => {
              close();
              void navigate({
                params: { pathId: routePathId, stepId: step.id },
                to: "/paths/$pathId/steps/$stepId",
              });
            },
          });
        }
      }
    }

    list.push({
      id: "dest:home",
      group: "Destinations",
      label: "Home",
      meta: "Cross-Path overview and Continue studying",
      keywords: "home dashboard overview start",
      onSelect: () => {
        close();
        void navigate({ to: "/" });
      },
    });

    list.push({
      id: "dest:new-path",
      group: "Destinations",
      label: "New Path",
      meta: "Start an Intake conversation",
      keywords: "new create intake start path",
      onSelect: () => {
        close();
        void navigate({ to: "/new" });
      },
    });

    if (targetPathId) {
      list.push({
        id: "dest:path-notes",
        group: "Destinations",
        label: "Path Notes",
        meta: "All saved Notes in this Path",
        keywords: "notes markdown review",
        onSelect: () => {
          close();
          void navigate({ params: { pathId: targetPathId }, to: "/paths/$pathId/notes" });
        },
      });
      list.push({
        id: "dest:badges",
        group: "Destinations",
        label: "Badges",
        meta: "Milestones in this Path",
        keywords: "badges milestones awards",
        onSelect: () => {
          close();
          void navigate({ params: { pathId: targetPathId }, to: "/paths/$pathId/badges" });
        },
      });
    }

    if (currentPath?.path.intakeId && routePathId) {
      list.push({
        id: "dest:original-intake",
        group: "Destinations",
        label: "Original Intake",
        meta: "Conversation that shaped this Path",
        keywords: "original intake transcript conversation",
        onSelect: () => {
          close();
          void navigate({ params: { pathId: routePathId }, to: "/paths/$pathId/intake" });
        },
      });
    }

    list.push({
      id: "dest:settings",
      group: "Destinations",
      label: "Settings",
      meta: "Appearance, timezone, AI quotas, archived Paths",
      keywords: "settings account timezone quotas archived",
      onSelect: () => {
        close();
        void navigate({ to: "/settings" });
      },
    });

    for (const option of APPEARANCE_OPTIONS) {
      list.push({
        id: `appearance:${option.mode}`,
        group: "Appearance",
        label: option.label,
        badge: appearance === option.mode ? "Active" : undefined,
        keywords: option.keywords,
        onSelect: () => {
          setAppearance(option.mode);
          close();
        },
      });
    }

    return list;
  }, [
    activePaths,
    appearance,
    close,
    currentPath,
    draftPaths,
    navigate,
    routePathId,
    setAppearance,
    targetPathId,
  ]);

  const filteredItems = React.useMemo(
    () => allItems.filter((item) => matchesQuery(item, query)),
    [allItems, query],
  );

  const clampedActiveIndex =
    filteredItems.length === 0 ? -1 : Math.min(activeIndex, filteredItems.length - 1);
  const activeItem = clampedActiveIndex >= 0 ? filteredItems[clampedActiveIndex] : undefined;
  const activeOptionId = activeItem ? `${listboxId}-${activeItem.id}` : undefined;

  const groupedSections = React.useMemo(() => {
    const sections: Array<{
      group: ItemGroup;
      entries: Array<{ item: QuickSwitcherItem; flatIndex: number }>;
    }> = [];

    for (const group of GROUP_ORDER) {
      const entries: Array<{ item: QuickSwitcherItem; flatIndex: number }> = [];
      filteredItems.forEach((item, flatIndex) => {
        if (item.group === group) {
          entries.push({ item, flatIndex });
        }
      });
      if (entries.length > 0) {
        sections.push({ group, entries });
      }
    }
    return sections;
  }, [filteredItems]);

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.defaultPrevented || hasNavigationModifier(event)) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredItems.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
      }
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex(filteredItems.length - 1);
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      if (event.nativeEvent.isComposing || event.keyCode === 229) {
        return;
      }
      activeItem?.onSelect();
    }
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className="max-w-xl gap-0 overflow-hidden p-0"
        flush
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Quick Switcher</DialogTitle>
        <DialogDescription className="sr-only">
          Filter active Paths, Drafts, Chapters, Steps, global destinations, or switch Appearance.
        </DialogDescription>

        <div className="group border-rule focus-within:border-rule-strong flex items-center gap-2.5 border-b px-4 py-2 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none">
          <SearchIcon className="text-pencil group-focus-within:text-ink size-4 shrink-0 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none" />
          <label className="sr-only" htmlFor={inputId}>
            Jump to Path, Chapter, Step, destination, or Appearance
          </label>
          <input
            ref={inputRef}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-controls={listboxId}
            aria-expanded="true"
            autoComplete="off"
            className="text-ink placeholder:text-pencil h-[var(--hit)] min-w-0 flex-1 rounded-[4px] border-0 bg-transparent px-1 text-base ring-0 outline-none focus:ring-0 focus:outline-none focus-visible:ring-0 focus-visible:outline-none md:h-10 md:text-sm"
            id={inputId}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to Path, Step, or action…"
            role="combobox"
            spellCheck={false}
            type="search"
            value={query}
          />
          <button
            aria-label="Close Quick Switcher"
            className="text-pencil hover:bg-paper-2 hover:text-ink grid size-8 shrink-0 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent font-mono text-xs transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
            onClick={close}
            type="button"
          >
            Esc
          </button>
        </div>

        <div
          aria-label="Quick Switcher results"
          className="max-h-[min(56dvh,420px)] overflow-y-auto overscroll-contain py-2"
          id={listboxId}
          role="listbox"
        >
          {groupedSections.length === 0 ? (
            <p className="text-graphite px-4 py-8 text-center text-sm">
              No matching Paths, Steps, or actions.
            </p>
          ) : (
            groupedSections.map((section, sectionIndex) => (
              <div
                key={section.group}
                className={cn(sectionIndex > 0 && "border-rule mt-2 border-t pt-2")}
                role="presentation"
              >
                <div className="text-pencil px-4 py-1 text-xs font-medium">{section.group}</div>
                <div className="flex flex-col px-2" role="presentation">
                  {section.entries.map(({ item, flatIndex }) => {
                    const isSelected = flatIndex === clampedActiveIndex;
                    return (
                      <button
                        key={item.id}
                        aria-selected={isSelected}
                        className={cn(
                          "flex min-h-[var(--hit)] w-full cursor-pointer items-center justify-between gap-3 rounded-[4px] border-0 px-2.5 py-2 text-left text-sm transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-9 md:py-1.5",
                          isSelected
                            ? "bg-accent-wash text-ink font-medium"
                            : "text-ink hover:bg-paper-2 bg-transparent",
                        )}
                        id={`${listboxId}-${item.id}`}
                        onClick={item.onSelect}
                        onMouseEnter={() => {
                          setActiveIndex(flatIndex);
                        }}
                        role="option"
                        tabIndex={-1}
                        type="button"
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{item.label}</span>
                          {item.meta ? (
                            <span className="text-pencil truncate text-xs font-normal">
                              {item.meta}
                            </span>
                          ) : null}
                        </span>
                        {item.badge ? (
                          <span
                            className={cn(
                              "shrink-0 text-xs",
                              item.badge === "Current" || item.badge === "Active"
                                ? "text-accent font-medium"
                                : item.badge === "Failed"
                                  ? "text-alarm font-medium"
                                  : "text-pencil",
                              item.monoBadge && "font-mono font-medium tabular-nums",
                            )}
                          >
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="border-rule text-pencil hidden items-center justify-between border-t px-4 py-2 text-xs sm:flex">
          <span className="flex items-center gap-3">
            <span>
              <kbd className="font-mono">Up/Down</kbd> Navigate
            </span>
            <span>
              <kbd className="font-mono">Enter</kbd> Open
            </span>
          </span>
          <kbd className="font-mono">⌘&nbsp;K</kbd>
        </div>
      </DialogContent>
    </Dialog>
  );
}
