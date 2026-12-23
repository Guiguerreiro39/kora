import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ConcreteActionTransition,
  PlayableTraceStep,
  PlayInitialStateItem,
  PlayStepResponse,
  PreviewAction,
} from "../../shared/snapshot.ts";
import { formatStateValue } from "../lib/format-value.ts";
import { DomainPreviewCard } from "./domain-preview-card.tsx";

export interface PlayModeDrawerProps {
  initialStates: PlayInitialStateItem[];
  selectedInitialStateId: string | null;
  history: PlayableTraceStep[];
  currentStep: PlayStepResponse | null;
  loading: boolean;
  error: string | null;
  truncated?: boolean;
  capReason?: "state_limit" | "timeout";
  onSelectInitialState: (stateId: string) => void;
  onTakeAction: (transition: ConcreteActionTransition) => void;
  onUndo: () => void;
  onJumpToStep: (stepIndex: number) => void;
  onReset: () => void;
  onClose: () => void;
}

function buildScenarioSnippet(history: PlayableTraceStep[]): string {
  const actions = history.slice(1).map((step) => step.signature ?? step.action);
  const endStep = history[history.length - 1];
  const targetBucket = endStep?.quotientNodeId ?? "State";
  const name = `Journey to ${targetBucket}`;
  return [
    "{",
    `  name: ${JSON.stringify(name)},`,
    `  steps: ${JSON.stringify(actions)},`,
    `  expectBucket: ${JSON.stringify(targetBucket)},`,
    "},",
  ].join("\n");
}

export function PlayModeDrawer({
  initialStates,
  selectedInitialStateId,
  history,
  currentStep,
  loading,
  error,
  truncated = false,
  capReason,
  onSelectInitialState,
  onTakeAction,
  onUndo,
  onJumpToStep,
  onReset,
  onClose,
}: PlayModeDrawerProps) {
  const [hoveredTransitionId, setHoveredTransitionId] = useState<string | null>(null);
  const [whyBlockedOpen, setWhyBlockedOpen] = useState(false);
  const [highlightedBlockedAction, setHighlightedBlockedAction] = useState<string | null>(null);
  const [scenarioSnippet, setScenarioSnippet] = useState<string | null>(null);
  const [copiedScenario, setCopiedScenario] = useState(false);
  const whyBlockedRef = useRef<HTMLElement | null>(null);

  const currentStateId = currentStep?.stateId ?? null;
  useEffect(() => {
    void currentStateId;
    setHighlightedBlockedAction(null);
  }, [currentStateId]);

  const disabledActions = currentStep?.disabledActions ?? [];

  const enabledActionsMap = useMemo(() => {
    const map = new Map<string, ConcreteActionTransition>();
    for (const tr of currentStep?.enabledTransitions ?? []) {
      map.set(tr.signature, tr);
      if (!map.has(tr.action)) {
        map.set(tr.action, tr);
      }
    }
    return map;
  }, [currentStep?.enabledTransitions]);

  const handleFirePreviewAction = (action: PreviewAction, matched?: ConcreteActionTransition) => {
    if (matched) {
      onTakeAction(matched);
      return;
    }
    setWhyBlockedOpen(true);
    setHighlightedBlockedAction(action.action);
    whyBlockedRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  };

  const canUndo = history.length > 1;
  const canSaveScenario = history.length > 1;
  const activeStep = history[history.length - 1];

  const handleSaveTraceAsScenario = () => {
    const snippet = buildScenarioSnippet(history);
    setScenarioSnippet(snippet);
    setCopiedScenario(false);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(snippet)
        .then(() => {
          setCopiedScenario(true);
        })
        .catch(() => {
          // Clipboard may be unavailable in headless contexts; snippet remains visible to copy
        });
    }
  };
  const hoveredTransition =
    hoveredTransitionId !== null
      ? (currentStep?.enabledTransitions.find((t) => t.transitionId === hoveredTransitionId) ??
        null)
      : null;

  return (
    <aside
      aria-label="Interactive Play Mode"
      data-slot="play-mode-drawer"
      className="border-rule bg-paper flex h-full w-[360px] shrink-0 flex-col overflow-hidden border-l"
    >
      <div className="border-rule bg-paper-2 flex items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-1.5">
            <span className="bg-accent text-on-accent rounded-[3px] px-1.5 py-0.5 font-mono text-xs leading-none font-medium">
              PLAY
            </span>
            <span className="text-pencil font-mono text-xs tabular-nums">
              Step {Math.max(0, history.length - 1)}
            </span>
            {truncated ? (
              <span
                data-slot="play-truncated-badge"
                className="border-accent-border bg-accent-wash text-accent rounded-[3px] border px-1.5 py-0.5 font-mono text-xs leading-none"
              >
                bounded ({capReason ?? "limit"})
              </span>
            ) : null}
          </div>
          <h2 className="text-ink break-words text-sm font-semibold tracking-[-0.01em]">
            {currentStep?.bucketId ?? activeStep?.quotientNodeId ?? "Interactive walkthrough"}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Exit Play Mode"
          className="border-rule text-graphite hover:border-rule-strong hover:text-ink flex size-7 shrink-0 items-center justify-center rounded-md border transition-[border-color,color] duration-150"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            aria-hidden="true"
          >
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
      </div>

      {/* Controls: initial state selector + Undo + Reset */}
      <div className="border-rule bg-paper flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 text-xs">
        {initialStates.length > 1 ? (
          <label className="text-pencil flex min-w-0 flex-1 items-center gap-1.5">
            <span className="shrink-0">Start</span>
            <select
              aria-label="Initial state"
              value={selectedInitialStateId ?? initialStates[0]?.stateId ?? ""}
              onChange={(event) => onSelectInitialState(event.target.value)}
              className="border-rule-strong bg-paper text-ink min-w-0 flex-1 rounded-md border px-1.5 py-1 font-mono text-xs"
            >
              {initialStates.map((item, idx) => (
                <option key={item.stateId} value={item.stateId}>
                  #{idx + 1}: {item.bucketId}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo || loading}
          data-slot="play-undo-button"
          className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={onReset}
          disabled={loading}
          data-slot="play-reset-button"
          className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={handleSaveTraceAsScenario}
          disabled={!canSaveScenario || loading}
          data-slot="save-trace-scenario-button"
          className="border-accent-border bg-accent-wash text-accent hover:border-accent rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,background-color] duration-150 disabled:opacity-45"
        >
          Save trace as scenario
        </button>
      </div>

      {scenarioSnippet ? (
        <div
          data-slot="scenario-snippet-panel"
          className="border-rule bg-paper-2 shrink-0 border-b px-4 py-2.5 text-xs"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-ink font-medium">
              {copiedScenario ? "Scenario snippet copied" : "Scenario snippet (.view.mjs)"}
            </span>
            <button
              type="button"
              onClick={() => {
                setScenarioSnippet(null);
                setCopiedScenario(false);
              }}
              aria-label="Dismiss scenario snippet"
              className="text-pencil hover:text-ink text-xs"
            >
              Close
            </button>
          </div>
          <pre className="border-rule bg-paper text-ink overflow-x-auto rounded-md border p-2 font-mono text-xs">
            <code>{scenarioSnippet}</code>
          </pre>
        </div>
      ) : null}

      {/* Clickable history breadcrumb trail (click any earlier step to fork) */}
      {history.length > 0 ? (
        <nav
          aria-label="Walked path history"
          data-slot="play-history-breadcrumbs"
          className="border-rule bg-paper-2 flex shrink-0 flex-wrap items-center gap-1 border-b px-4 py-2 text-xs"
        >
          {history.map((step, idx) => {
            const isCurrent = idx === history.length - 1;
            return (
              <span
                key={`${step.stepIndex}-${step.concreteStateId}`}
                className="inline-flex items-center gap-1"
              >
                {idx > 0 ? (
                  <span aria-hidden="true" className="text-pencil">
                    →
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => onJumpToStep(idx)}
                  aria-current={isCurrent ? "step" : undefined}
                  title={
                    isCurrent
                      ? `Current step ${idx}: ${step.signature ?? step.action}`
                      : `Jump back to step ${idx} to fork from here`
                  }
                  className={`rounded-[3px] border px-1.5 py-0.5 font-mono text-xs transition-[background-color,border-color,color] duration-150 ${
                    isCurrent
                      ? "border-accent bg-accent-wash text-accent font-semibold"
                      : "border-rule bg-paper text-graphite hover:border-ink hover:text-ink"
                  }`}
                >
                  {idx}:{step.signature ?? step.action}
                </button>
              </span>
            );
          })}
        </nav>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {error ? (
          <div className="px-4 py-3 text-xs">
            <div
              role="alert"
              className="border-alarm bg-alarm-wash text-alarm rounded-md border p-2.5"
            >
              {error}
            </div>
          </div>
        ) : null}

        {loading && !currentStep ? (
          <div className="text-pencil px-4 py-4 text-xs">Loading concrete state…</div>
        ) : currentStep ? (
          <>
            {currentStep.brokenInvariants.length > 0 ? (
              <div
                data-slot="play-broken-banner"
                className="border-alarm bg-alarm-wash text-alarm border-b px-4 py-2 text-xs"
              >
                Violates:{" "}
                <span className="font-mono font-semibold">
                  {currentStep.brokenInvariants.join(", ")}
                </span>
              </div>
            ) : null}

            {currentStep.preview ? (
              <section
                aria-label="Domain UI preview"
                data-slot="play-domain-preview-section"
                className="border-rule border-b px-4 py-3"
              >
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-ink text-xs font-semibold">Domain preview</h3>
                </div>
                <DomainPreviewCard
                  descriptor={currentStep.preview}
                  enabledActions={enabledActionsMap}
                  onFireAction={handleFirePreviewAction}
                />
              </section>
            ) : null}

            {/* Enabled actions grouped by actor */}
            <section className="border-rule border-b px-4 py-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-ink text-xs font-semibold">Enabled actions</h3>
                <span className="text-pencil font-mono text-xs tabular-nums">
                  {currentStep.enabledTransitions.length}
                </span>
              </div>

              {currentStep.enabledTransitions.length === 0 ? (
                <p className="text-pencil text-xs">
                  {truncated
                    ? "No outgoing transitions indexed from this state (exploration was capped)."
                    : "No enabled actions from this state (terminal / deadlock state)."}
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {currentStep.enabledByActor.map((group) => (
                    <div key={group.actor} data-slot="play-actor-group" data-actor={group.actor}>
                      <div className="text-pencil mb-1 font-mono text-xs font-medium">
                        {group.actor}
                      </div>
                      <ul className="flex flex-col gap-1.5">
                        {group.transitions.map((tr) => (
                          <li key={tr.transitionId}>
                            <button
                              type="button"
                              onClick={() => onTakeAction(tr)}
                              onMouseEnter={() => setHoveredTransitionId(tr.transitionId)}
                              onMouseLeave={() => setHoveredTransitionId(null)}
                              onFocus={() => setHoveredTransitionId(tr.transitionId)}
                              onBlur={() => setHoveredTransitionId(null)}
                              data-slot="play-action-button"
                              data-signature={tr.signature}
                              className="border-rule-strong bg-paper hover:border-accent hover:bg-accent-wash focus-visible:border-accent focus-visible:bg-accent-wash flex w-full flex-col gap-1 rounded-md border px-2.5 py-2 text-left transition-[border-color,background-color] duration-150"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-ink truncate font-mono text-xs font-medium">
                                  {tr.signature}
                                </span>
                                <span className="text-pencil shrink-0 text-xs">
                                  → {tr.toBucketId}
                                </span>
                              </div>
                              {tr.label !== tr.action ? (
                                <div className="text-graphite truncate text-xs">{tr.label}</div>
                              ) : null}
                              {tr.description ? (
                                <p
                                  data-slot="play-action-description"
                                  className="text-graphite text-xs leading-snug"
                                >
                                  {tr.description}
                                </p>
                              ) : null}
                              {tr.changedVars.length > 0 ? (
                                <div className="text-pencil font-mono text-xs">
                                  changes: {tr.changedVars.join(", ")}
                                </div>
                              ) : (
                                <div className="text-pencil font-mono text-xs">
                                  stutter (no var change)
                                </div>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              {hoveredTransition && hoveredTransition.changedVars.length > 0 ? (
                <div
                  data-slot="play-hover-diff"
                  className="border-accent-border bg-accent-wash mt-3 rounded-md border px-2.5 py-2 text-xs"
                >
                  <div className="text-accent mb-1 font-mono font-semibold">
                    Preview: {hoveredTransition.signature}
                  </div>
                  <dl className="flex flex-col gap-0.5 font-mono text-xs">
                    {hoveredTransition.changedVars.map((key) => {
                      const entry = hoveredTransition.previewDiff[key];
                      return (
                        <div key={key} className="flex flex-wrap items-baseline gap-1">
                          <dt className="text-ink font-medium">{key}:</dt>
                          <dd className="text-pencil break-all">
                            {formatStateValue(entry?.before)}
                          </dd>
                          <span aria-hidden="true" className="text-accent">
                            →
                          </span>
                          <dd className="text-accent break-all font-medium">
                            {formatStateValue(entry?.after)}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              ) : null}
            </section>

            {/* Disabled actions / guard explanations */}
            {disabledActions.length > 0 ? (
              <section
                ref={whyBlockedRef}
                data-slot="why-blocked-section"
                data-highlighted={highlightedBlockedAction !== null ? "true" : "false"}
                className={`border-rule border-b px-4 py-3 transition-[background-color,border-color] duration-150 ${
                  highlightedBlockedAction !== null ? "bg-accent-wash" : ""
                }`}
              >
                <button
                  type="button"
                  aria-expanded={whyBlockedOpen}
                  onClick={() => {
                    setWhyBlockedOpen((prev) => {
                      const next = !prev;
                      if (!next) {
                        setHighlightedBlockedAction(null);
                      }
                      return next;
                    });
                  }}
                  className="text-ink hover:text-accent flex w-full items-center justify-between gap-2 text-left text-xs font-semibold transition-[color] duration-150"
                >
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="text-pencil font-mono text-xs">
                      {whyBlockedOpen ? "▾" : "▸"}
                    </span>
                    <span>Why blocked?</span>
                  </span>
                  <span className="border-rule bg-paper-2 text-graphite rounded-md border px-1.5 py-0.5 font-mono text-xs leading-none tabular-nums">
                    {disabledActions.length}
                  </span>
                </button>

                {whyBlockedOpen ? (
                  <ul className="mt-2.5 flex flex-col gap-2.5">
                    {disabledActions.map((item) => {
                      const isHighlighted = highlightedBlockedAction === item.action;
                      return (
                        <li
                          key={item.action}
                          data-slot="disabled-action-item"
                          data-action={item.action}
                          data-highlighted={isHighlighted ? "true" : "false"}
                          className={`rounded-md border px-2.5 py-2 ${
                            isHighlighted
                              ? "border-accent-border bg-accent-wash"
                              : "border-rule bg-paper-2"
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-ink break-words font-mono text-xs font-medium">
                              {item.action}
                            </span>
                            {item.actor ? (
                              <span className="text-pencil shrink-0 font-mono text-xs">
                                {item.actor}
                              </span>
                            ) : null}
                          </div>

                          {item.customReason ? (
                            <p
                              data-slot="disabled-action-reason"
                              className="text-graphite mt-1 text-xs leading-snug"
                            >
                              {item.customReason}
                            </p>
                          ) : null}

                          {item.guards.length > 0 ? (
                            <ul className="mt-1.5 flex flex-col gap-1.5">
                              {item.guards.map((guard) => {
                                const liveEntries = Object.entries(guard.liveValues).sort(
                                  ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0),
                                );
                                const badge =
                                  guard.satisfied === false
                                    ? {
                                        label: "blocked",
                                        className: "border-alarm bg-alarm-wash text-alarm",
                                      }
                                    : guard.satisfied === true
                                      ? {
                                          label: "ok",
                                          className:
                                            "border-accent-border bg-accent-wash text-accent",
                                        }
                                      : {
                                          label: "unknown",
                                          className: "border-rule bg-paper text-graphite",
                                        };

                                return (
                                  <li
                                    key={guard.expression}
                                    data-slot="disabled-action-guard"
                                    className="border-rule border-t pt-1.5 first:border-t-0 first:pt-0"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <code className="text-ink break-all font-mono text-xs leading-snug">
                                        {guard.expression}
                                      </code>
                                      <span
                                        className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-xs leading-none font-medium ${badge.className}`}
                                      >
                                        {badge.label}
                                      </span>
                                    </div>
                                    {liveEntries.length > 0 ? (
                                      <div className="text-pencil mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-xs">
                                        {liveEntries.map(([key, value]) => (
                                          <span key={key} className="break-all">
                                            {key}={formatStateValue(value)}
                                          </span>
                                        ))}
                                      </div>
                                    ) : null}
                                  </li>
                                );
                              })}
                            </ul>
                          ) : !item.customReason ? (
                            <p className="text-pencil mt-1 text-xs">
                              No guard predicates extracted.
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </section>
            ) : null}

            {/* Current concrete state variables */}
            <section className="px-4 py-3">
              <h3 className="text-ink mb-2 text-xs font-semibold">Current variables</h3>
              <dl className="divide-rule border-rule divide-y rounded-md border font-mono text-xs">
                {Object.entries(currentStep.vars)
                  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
                  .map(([key, value]) => (
                    <div
                      key={key}
                      className="bg-paper-2 flex items-baseline justify-between gap-2 px-2.5 py-1.5"
                    >
                      <dt className="text-pencil shrink-0">{key}</dt>
                      <dd className="text-ink break-all text-right">{formatStateValue(value)}</dd>
                    </div>
                  ))}
              </dl>
            </section>
          </>
        ) : null}
      </div>
    </aside>
  );
}
