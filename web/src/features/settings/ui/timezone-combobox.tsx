import * as React from "react";
import { hasNavigationModifier } from "@/shared/lib/keyboard";
import { cn } from "@/shared/lib/utils";

export interface TimezoneComboboxProps {
  id: string;
  name?: string;
  value: string;
  timeZones: readonly string[];
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  onChange: (zone: string) => void;
}

function normalizeZoneText(text: string): string {
  return text.toLowerCase().replace(/[_/]+/g, " ").trim();
}

function matchesZone(zone: string, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return true;
  }
  if (zone.toLowerCase().includes(query)) {
    return true;
  }
  const normalizedQuery = normalizeZoneText(query);
  if (!normalizedQuery) {
    return true;
  }
  return normalizeZoneText(zone).includes(normalizedQuery);
}

export function TimezoneCombobox({
  id,
  name = "timezone",
  value,
  timeZones,
  disabled = false,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  onChange,
}: TimezoneComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [inputValue, setInputValue] = React.useState(value);
  const [isFiltering, setIsFiltering] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);

  const listboxId = `${id}-listbox`;
  const containerRef = React.useRef<HTMLDivElement>(null);
  const optionRefs = React.useRef<Map<number, HTMLButtonElement>>(new Map());

  React.useEffect(() => {
    setInputValue(value);
    setIsFiltering(false);
  }, [value]);

  const filteredZones = React.useMemo(() => {
    if (!isFiltering) {
      return timeZones;
    }
    return timeZones.filter((zone) => matchesZone(zone, inputValue));
  }, [timeZones, inputValue, isFiltering]);

  const selectZone = React.useCallback(
    (zone: string) => {
      setInputValue(zone);
      setIsFiltering(false);
      setOpen(false);
      setActiveIndex(-1);
      if (zone !== value) {
        onChange(zone);
      }
    },
    [onChange, value],
  );

  const openList = React.useCallback(
    (filtering: boolean) => {
      if (disabled) return;
      setOpen(true);
      if (!filtering) {
        const selectedIndex = timeZones.indexOf(value);
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : timeZones.length > 0 ? 0 : -1);
      }
    },
    [disabled, timeZones, value],
  );

  const closeAndRestore = React.useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
    setInputValue(value);
    setIsFiltering(false);
  }, [value]);

  React.useEffect(() => {
    if (!open) return;
    if (filteredZones.length === 0) {
      setActiveIndex(-1);
      return;
    }
    setActiveIndex((prev) => {
      if (prev >= 0 && prev < filteredZones.length) {
        return prev;
      }
      return 0;
    });
  }, [open, filteredZones]);

  React.useEffect(() => {
    if (!open || activeIndex < 0) return;
    const node = optionRefs.current.get(activeIndex);
    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIndex]);

  const activeOptionId =
    open && activeIndex >= 0 && activeIndex < filteredZones.length
      ? `${id}-option-${activeIndex}`
      : undefined;

  function handleInputBlur(event: React.FocusEvent<HTMLInputElement>) {
    const nextFocus = event.relatedTarget;
    if (nextFocus instanceof Node && containerRef.current?.contains(nextFocus)) {
      return;
    }

    if (isFiltering) {
      const trimmed = inputValue.trim().toLowerCase();
      const exactMatch = timeZones.find((zone) => zone.toLowerCase() === trimmed);
      if (exactMatch) {
        selectZone(exactMatch);
        return;
      }
    }

    closeAndRestore();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled || event.defaultPrevented || hasNavigationModifier(event)) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        openList(isFiltering);
        return;
      }
      if (filteredZones.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredZones.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openList(isFiltering);
        return;
      }
      if (filteredZones.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? filteredZones.length - 1 : prev - 1));
      }
      return;
    }

    if (event.key === "Home" && open && filteredZones.length > 0) {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (event.key === "End" && open && filteredZones.length > 0) {
      event.preventDefault();
      setActiveIndex(filteredZones.length - 1);
      return;
    }

    if (event.key === "Escape") {
      if (open || isFiltering) {
        event.preventDefault();
        closeAndRestore();
      }
      return;
    }

    if (event.key === "Enter" && open) {
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      const chosen = activeIndex >= 0 ? filteredZones[activeIndex] : filteredZones[0];
      if (chosen) {
        selectZone(chosen);
      } else {
        closeAndRestore();
      }
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <input
        aria-activedescendant={activeOptionId}
        aria-autocomplete="list"
        aria-controls={listboxId}
        aria-describedby={ariaDescribedBy}
        aria-expanded={open}
        aria-invalid={ariaInvalid}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        className="border-rule-strong bg-paper text-ink placeholder:text-pencil aria-invalid:border-alarm flex h-[var(--hit)] w-full rounded-md border pr-9 pl-3 text-[16px] transition-[border-color,background-color] duration-[var(--t-press)] ease-out disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
        disabled={disabled}
        id={id}
        name={name}
        onBlur={handleInputBlur}
        onChange={(event) => {
          setInputValue(event.target.value);
          setIsFiltering(true);
          setOpen(true);
          setActiveIndex(0);
        }}
        onClick={() => {
          if (!open) {
            openList(isFiltering);
          }
        }}
        onKeyDown={handleKeyDown}
        placeholder="Search timezones (e.g. Europe/Lisbon)…"
        role="combobox"
        spellCheck={false}
        type="text"
        value={inputValue}
      />

      <svg
        aria-hidden="true"
        className={cn(
          "text-pencil pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
          open && "rotate-180",
        )}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>

      {open ? (
        <div
          aria-label="Timezone options"
          className="border-rule-strong bg-paper text-ink absolute top-full left-0 z-30 mt-1 max-h-60 w-full overflow-y-auto overscroll-contain rounded-md border p-1"
          id={listboxId}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          role="listbox"
        >
          {filteredZones.length === 0 ? (
            <p className="text-pencil px-2.5 py-2 text-sm">No matching timezones.</p>
          ) : (
            filteredZones.map((zone, index) => {
              const isSelected = zone === value;
              const isActive = index === activeIndex;
              return (
                <button
                  aria-selected={isSelected}
                  className={cn(
                    "flex min-h-[36px] w-full cursor-pointer items-center justify-between gap-2 rounded-[4px] border-0 bg-transparent px-2.5 py-1.5 text-left text-sm transition-colors duration-[var(--t-press)] ease-out select-none [contain-intrinsic-size:auto_36px] [content-visibility:auto] motion-reduce:transition-none",
                    isActive
                      ? "bg-accent-wash text-accent font-medium"
                      : isSelected
                        ? "text-ink hover:bg-paper-2 font-medium"
                        : "text-ink hover:bg-paper-2",
                  )}
                  id={`${id}-option-${index}`}
                  key={zone}
                  onClick={() => {
                    selectZone(zone);
                  }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                  }}
                  onMouseEnter={() => {
                    setActiveIndex(index);
                  }}
                  ref={(node) => {
                    if (node) {
                      optionRefs.current.set(index, node);
                    } else {
                      optionRefs.current.delete(index);
                    }
                  }}
                  role="option"
                  tabIndex={-1}
                  type="button"
                >
                  <span className="min-w-0 truncate">{zone}</span>
                  {isSelected ? (
                    <svg
                      aria-hidden="true"
                      className="text-accent size-3.5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.8}
                      viewBox="0 0 24 24"
                    >
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}
