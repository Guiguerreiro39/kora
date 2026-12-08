// THROWAWAY PROTOTYPE (#98): Container orchestrating the 3 Skill-Tree Path variants
// plus in-memory #96 state controls (topology presets, upstream untick demo, light/dark toggle).

import * as React from "react";
import {
  deriveSkillTreeState,
  getUpstreamUntickDemoStepIds,
  SKILL_TREE_PRESETS,
  SKILL_TREE_VARIANTS,
  type SkillTreePresetKey,
  type SkillTreeVariantKey,
} from "@/features/progress/ui/prototype/skill-tree-prototype-data";
import { VariantATreeInspector } from "@/features/progress/ui/prototype/variant-a-tree-inspector";
import { VariantBHorizontalRail } from "@/features/progress/ui/prototype/variant-b-horizontal-rail";
import { VariantCTierLedger } from "@/features/progress/ui/prototype/variant-c-tier-ledger";
import { cn } from "@/shared/lib/utils";
import { PrototypeSwitcher } from "@/shared/ui/prototype-switcher";

export interface SkillTreePrototypeProps {
  variant: SkillTreeVariantKey;
  onVariantChange: (variant: SkillTreeVariantKey) => void;
  onSnapshotChange?: (snapshot: { pathTitle: string; done: number; total: number }) => void;
}

type ThemeOverride = "system" | "light" | "dark";

export function SkillTreePrototype({
  variant,
  onVariantChange,
  onSnapshotChange,
}: SkillTreePrototypeProps) {
  const [presetKey, setPresetKey] = React.useState<SkillTreePresetKey>("diamond");
  const [completedStepIds, setCompletedStepIds] = React.useState<Set<string>>(
    () => new Set(SKILL_TREE_PRESETS.diamond.defaultCompletedStepIds),
  );
  const [selectedChapterId, setSelectedChapterId] = React.useState<string>("ch-crypto");
  const [themeOverride, setThemeOverride] = React.useState<ThemeOverride>("system");

  const preset = SKILL_TREE_PRESETS[presetKey];
  const state = React.useMemo(
    () => deriveSkillTreeState(preset, completedStepIds),
    [preset, completedStepIds],
  );

  React.useEffect(() => {
    onSnapshotChange?.({
      pathTitle: state.preset.pathTitle,
      done: state.totals.done,
      total: state.totals.total,
    });
  }, [onSnapshotChange, state.preset.pathTitle, state.totals.done, state.totals.total]);

  React.useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    const root = document.documentElement;
    const prevAttr = root.getAttribute("data-theme");
    if (themeOverride === "system") {
      root.removeAttribute("data-theme");
    } else {
      root.setAttribute("data-theme", themeOverride);
    }
    return () => {
      if (prevAttr === null) {
        root.removeAttribute("data-theme");
      } else {
        root.setAttribute("data-theme", prevAttr);
      }
    };
  }, [themeOverride]);

  const handleSelectPreset = React.useCallback((nextKey: SkillTreePresetKey) => {
    const nextPreset = SKILL_TREE_PRESETS[nextKey];
    setPresetKey(nextKey);
    setCompletedStepIds(new Set(nextPreset.defaultCompletedStepIds));
    const defaultFocus =
      nextKey === "diamond" ? "ch-crypto" : nextKey === "dual-root" ? "ch-linux" : "ch-net-2";
    setSelectedChapterId(defaultFocus);
  }, []);

  const handleToggleStep = React.useCallback((stepId: string) => {
    setCompletedStepIds((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) {
        next.delete(stepId);
      } else {
        next.add(stepId);
      }
      return next;
    });
  }, []);

  const handleResetProgress = React.useCallback(() => {
    setCompletedStepIds(new Set(preset.defaultCompletedStepIds));
  }, [preset.defaultCompletedStepIds]);

  const handleCompleteAll = React.useCallback(() => {
    const allIds = preset.chapters.flatMap((ch) => ch.steps.map((s) => s.id));
    setCompletedStepIds(new Set(allIds));
  }, [preset.chapters]);

  const handleSimulateUpstreamUntick = React.useCallback(() => {
    setPresetKey("diamond");
    setCompletedStepIds(new Set(getUpstreamUntickDemoStepIds()));
    setSelectedChapterId("ch-chaining");
  }, []);

  const validSelectedId = state.chapterById[selectedChapterId]
    ? selectedChapterId
    : (state.chapters[0]?.id ?? "");

  const stateSummary = `${preset.label} · ${state.totals.done}/${state.totals.total} · ${state.totals.unlockedChapters} open`;

  return (
    <>
      {variant === "A" ? (
        <VariantATreeInspector
          onSelectChapter={setSelectedChapterId}
          onToggleStep={handleToggleStep}
          selectedChapterId={validSelectedId}
          state={state}
        />
      ) : null}

      {variant === "B" ? (
        <VariantBHorizontalRail
          onSelectChapter={setSelectedChapterId}
          onToggleStep={handleToggleStep}
          selectedChapterId={validSelectedId}
          state={state}
        />
      ) : null}

      {variant === "C" ? (
        <VariantCTierLedger
          onSelectChapter={setSelectedChapterId}
          onToggleStep={handleToggleStep}
          selectedChapterId={validSelectedId}
          state={state}
        />
      ) : null}

      <PrototypeSwitcher
        controls={
          <div className="flex flex-col gap-3">
            <div>
              <div className="text-graphite mb-1.5 text-xs font-medium">Topology preset</div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(SKILL_TREE_PRESETS) as SkillTreePresetKey[]).map((key) => {
                  const item = SKILL_TREE_PRESETS[key];
                  const active = key === presetKey;
                  return (
                    <button
                      key={key}
                      aria-pressed={active}
                      className={cn(
                        "cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-[var(--t-press)]",
                        active
                          ? "border-accent bg-accent-wash text-ink"
                          : "border-rule text-graphite hover:border-rule-strong hover:text-ink bg-paper",
                      )}
                      onClick={() => {
                        handleSelectPreset(key);
                      }}
                      type="button"
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-graphite mb-1.5 text-xs font-medium">Graph actions</div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  className="border-rule text-ink hover:bg-paper-2 cursor-pointer rounded-md border bg-paper px-2.5 py-1 text-xs font-medium"
                  onClick={handleResetProgress}
                  type="button"
                >
                  Reset preset
                </button>
                <button
                  className="border-rule text-ink hover:bg-paper-2 cursor-pointer rounded-md border bg-paper px-2.5 py-1 text-xs font-medium"
                  onClick={handleSimulateUpstreamUntick}
                  type="button"
                >
                  Test upstream untick
                </button>
                <button
                  className="border-rule text-ink hover:bg-paper-2 cursor-pointer rounded-md border bg-paper px-2.5 py-1 text-xs font-medium"
                  onClick={handleCompleteAll}
                  type="button"
                >
                  Complete all
                </button>
              </div>
            </div>

            <div>
              <div className="text-graphite mb-1.5 text-xs font-medium">Appearance</div>
              <div className="flex flex-wrap gap-1.5">
                {(["system", "light", "dark"] as const).map((mode) => (
                  <button
                    key={mode}
                    aria-pressed={themeOverride === mode}
                    className={cn(
                      "cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium capitalize",
                      themeOverride === mode
                        ? "border-accent bg-accent-wash text-ink"
                        : "border-rule text-graphite hover:border-rule-strong hover:text-ink bg-paper",
                    )}
                    onClick={() => {
                      setThemeOverride(mode);
                    }}
                    type="button"
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>
        }
        current={variant}
        onChange={(nextKey) => {
          if (nextKey === "A" || nextKey === "B" || nextKey === "C") {
            onVariantChange(nextKey);
          }
        }}
        stateSummary={stateSummary}
        variants={SKILL_TREE_VARIANTS}
      />
    </>
  );
}
