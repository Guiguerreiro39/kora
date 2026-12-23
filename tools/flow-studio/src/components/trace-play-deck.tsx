import { useEffect, useMemo, useRef, useState } from "react";
import { buildFallbackPreview } from "../../shared/preview-fallback.ts";
import type { DomainPreviewDescriptor, PlayableTrace } from "../../shared/snapshot.ts";
import type { FlowStudioApiClient } from "../lib/api-client.ts";
import { formatStateValue } from "../lib/format-value.ts";
import { ActorSequenceDiagram } from "./actor-sequence-diagram.tsx";
import { DomainPreviewCard } from "./domain-preview-card.tsx";
import { StoryCardsView } from "./story-cards-view.tsx";

export type TraceDeckMode = "diff" | "sequence" | "story";

export interface TracePlayDeckProps {
  trace: PlayableTrace;
  activeStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
  onClose: () => void;
  initialMode?: TraceDeckMode;
  invariantDescription?: string;
  modelId?: string;
  apiClient?: FlowStudioApiClient;
}

const DECK_MODES: ReadonlyArray<{ id: TraceDeckMode; label: string }> = [
  { id: "diff", label: "Diff Table" },
  { id: "sequence", label: "Actor Sequence Diagram" },
  { id: "story", label: "Story Cards" },
];

export function TracePlayDeck({
  trace,
  activeStepIndex,
  onSelectStep,
  onClose,
  initialMode = "diff",
  invariantDescription,
  modelId,
  apiClient,
}: TracePlayDeckProps) {
  const [mode, setMode] = useState<TraceDeckMode>(initialMode);
  const [changedOnly, setChangedOnly] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [resolvedPreview, setResolvedPreview] = useState<{
    key: string;
    source: "view" | "fallback";
    descriptor: DomainPreviewDescriptor;
    warning?: string;
  } | null>(null);
  const previewCacheRef = useRef(
    new Map<
      string,
      { source: "view" | "fallback"; descriptor: DomainPreviewDescriptor; warning?: string }
    >(),
  );
  const previewSeqRef = useRef(0);

  const steps = trace.steps;
  const clampedIndex = Math.max(0, Math.min(activeStepIndex, Math.max(0, steps.length - 1)));
  const currentStep = steps[clampedIndex];
  const prevStep = clampedIndex > 0 ? steps[clampedIndex - 1] : undefined;

  const previewKey = useMemo(() => {
    if (!currentStep) {
      return null;
    }
    let varsKey = "";
    try {
      varsKey = JSON.stringify(currentStep.vars);
    } catch {
      varsKey = String(currentStep.concreteStateId);
    }
    return `${modelId ?? "local"}::${currentStep.concreteStateId}::${varsKey}`;
  }, [modelId, currentStep]);

  const fallbackDescriptor = useMemo<DomainPreviewDescriptor | null>(
    () => (currentStep ? buildFallbackPreview(currentStep.vars) : null),
    [currentStep],
  );

  useEffect(() => {
    if (!previewOpen || !currentStep || !previewKey || !modelId || !apiClient?.evaluatePreview) {
      return;
    }
    const cached = previewCacheRef.current.get(previewKey);
    if (cached) {
      setResolvedPreview({ key: previewKey, ...cached });
      return;
    }
    const seq = previewSeqRef.current + 1;
    previewSeqRef.current = seq;
    let active = true;
    void apiClient
      .evaluatePreview(modelId, { vars: currentStep.vars })
      .then((res) => {
        if (!active || previewSeqRef.current !== seq) {
          return;
        }
        const entry = {
          source: res.source,
          descriptor: res.descriptor,
          ...(res.warning ? { warning: res.warning } : {}),
        };
        previewCacheRef.current.set(previewKey, entry);
        setResolvedPreview({ key: previewKey, ...entry });
      })
      .catch(() => {
        // Gracefully stay on client-side auto-grouped fallback
      });
    return () => {
      active = false;
    };
  }, [previewOpen, currentStep, previewKey, modelId, apiClient]);

  if (!currentStep) {
    return null;
  }

  const activePreview =
    previewKey && resolvedPreview?.key === previewKey
      ? resolvedPreview
      : fallbackDescriptor
        ? { source: "fallback" as const, descriptor: fallbackDescriptor, warning: undefined }
        : null;

  const isAlarm = trace.tone === "counterexample";
  const isWitness = trace.tone === "witness";
  const regionLabel = isAlarm
    ? "Counterexample trace scrubber"
    : isWitness
      ? "Witness trace deck"
      : "Interactive trace deck";
  const closeLabel = isAlarm ? "Close trace scrubber" : "Close trace deck";
  const headingText = trace.invariantName ?? trace.title;

  const changedSet = new Set(currentStep.changedVars);
  const allVarKeys = Array.from(
    new Set([...Object.keys(currentStep.vars), ...(prevStep ? Object.keys(prevStep.vars) : [])]),
  ).sort();

  const visibleVarKeys = changedOnly ? allVarKeys.filter((k) => changedSet.has(k)) : allVarKeys;
  const isFinalStep = clampedIndex === steps.length - 1;

  return (
    <section
      aria-label={regionLabel}
      data-slot="trace-scrubber"
      data-trace-tone={trace.tone}
      data-deck-mode={mode}
      className="border-rule bg-paper flex max-h-[46%] shrink-0 flex-col border-t"
    >
      <div className="border-rule bg-paper-2 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block size-2 shrink-0 rounded-[1px] ${
              isAlarm ? "bg-alarm" : "bg-accent"
            }`}
          />
          <span
            data-slot="trace-invariant-name"
            className={`truncate font-mono text-xs font-semibold ${
              isAlarm ? "text-alarm" : "text-accent"
            }`}
          >
            {headingText}
          </span>
          <span
            data-slot="trace-step-counter"
            className="text-graphite font-mono text-xs tabular-nums"
          >
            Step {currentStep.stepIndex} / {Math.max(0, steps.length - 1)}
          </span>
          {trace.loopStartIndex !== undefined ? (
            <span
              data-slot="lasso-loop-badge"
              className="border-alarm bg-alarm-wash text-alarm rounded-[3px] border px-1.5 py-0.5 font-mono text-xs"
            >
              Loops back to step {trace.loopStartIndex}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="tablist"
            aria-label="Trace view mode"
            className="border-rule bg-paper flex items-center rounded-md border p-0.5"
          >
            {DECK_MODES.map((item) => {
              const selected = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-slot={`deck-mode-${item.id}`}
                  onClick={() => setMode(item.id)}
                  className={`rounded-[4px] px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[background-color,color] duration-150 ${
                    selected
                      ? isAlarm
                        ? "bg-alarm-wash text-alarm"
                        : "bg-accent-wash text-accent"
                      : "text-graphite hover:text-ink"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {mode === "diff" ? (
            <button
              type="button"
              onClick={() => setChangedOnly((v) => !v)}
              aria-pressed={changedOnly}
              className={`rounded-md border px-2 py-1 text-xs font-medium transition-[background-color,border-color,color] duration-150 ${
                changedOnly
                  ? "border-accent-border bg-accent-wash text-accent"
                  : "border-rule-strong text-graphite hover:border-ink hover:text-ink"
              }`}
            >
              {changedOnly ? "Changed only" : "All variables"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => onSelectStep(Math.max(0, clampedIndex - 1))}
            disabled={clampedIndex <= 0}
            aria-label="Previous trace step"
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Prev
          </button>

          <button
            type="button"
            onClick={() => onSelectStep(Math.min(steps.length - 1, clampedIndex + 1))}
            disabled={clampedIndex >= steps.length - 1}
            aria-label="Next trace step"
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Next
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="border-rule text-graphite hover:border-rule-strong hover:text-ink flex size-7 items-center justify-center rounded-md border transition-[border-color,color] duration-150"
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
        {isAlarm && invariantDescription ? (
          <p
            data-slot="trace-invariant-description"
            className="text-graphite w-full text-xs leading-snug"
          >
            {invariantDescription}
          </p>
        ) : null}
      </div>

      <div
        data-slot="trace-step-strip"
        className="border-rule flex shrink-0 items-center gap-1 overflow-x-auto border-b px-4 py-1.5"
      >
        {steps.map((step, index) => {
          const isActive = index === clampedIndex;
          const isLoopStart = trace.loopStartIndex === step.stepIndex;
          const activePillClass = isAlarm
            ? "border-alarm bg-alarm-wash text-alarm font-medium"
            : "border-accent bg-accent-wash text-accent font-medium";

          return (
            <div
              key={`${step.stepIndex}-${step.concreteStateId}`}
              className="flex shrink-0 items-center gap-1"
            >
              {index > 0 ? (
                <span aria-hidden="true" className="text-pencil font-mono text-xs">
                  →
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => onSelectStep(index)}
                aria-current={isActive ? "step" : undefined}
                data-slot="trace-step-pill"
                data-step-index={step.stepIndex}
                data-loop-start={isLoopStart ? "true" : "false"}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-xs transition-[background-color,border-color,color] duration-150 ${
                  isActive
                    ? activePillClass
                    : "border-rule bg-paper text-graphite hover:border-rule-strong hover:text-ink"
                }`}
              >
                <span>
                  {step.stepIndex}: {step.action}
                </span>
                {isLoopStart ? (
                  <span
                    data-slot="lasso-step-marker"
                    className="border-alarm bg-alarm-wash text-alarm rounded-[3px] border px-1 py-0.25 text-xs leading-none"
                  >
                    ↻ loop
                  </span>
                ) : null}
              </button>
            </div>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2">
        {activePreview ? (
          <div
            data-slot="trace-domain-preview-section"
            className="border-rule bg-paper-2 mb-2 rounded-md border px-2.5 py-1.5"
          >
            <button
              type="button"
              aria-expanded={previewOpen}
              onClick={() => setPreviewOpen((prev) => !prev)}
              className="text-ink hover:text-accent flex w-full items-center justify-between gap-2 text-left text-xs font-semibold transition-[color] duration-150"
            >
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="text-pencil font-mono text-xs">
                  {previewOpen ? "▾" : "▸"}
                </span>
                <span>Domain Preview</span>
              </span>
              <span className="text-pencil font-mono text-xs font-normal">
                {previewOpen && activePreview.source === "view"
                  ? "view"
                  : `step ${currentStep.stepIndex}`}
              </span>
            </button>
            {previewOpen ? (
              <div className="border-rule mt-2 border-t pt-2">
                <DomainPreviewCard
                  descriptor={activePreview.descriptor}
                  source={activePreview.source}
                  warning={activePreview.warning}
                  compact
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {mode === "sequence" ? (
          <ActorSequenceDiagram
            trace={trace}
            activeStepIndex={clampedIndex}
            onSelectStep={onSelectStep}
          />
        ) : mode === "story" ? (
          <StoryCardsView
            trace={trace}
            activeStepIndex={clampedIndex}
            onSelectStep={onSelectStep}
          />
        ) : (
          <>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <span className="text-pencil">Stage</span>
                  <span className="text-ink truncate font-medium">
                    {currentStep.quotientNodeId}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-pencil">Action</span>
                  <span className="text-ink font-mono">
                    {currentStep.signature ?? currentStep.action}
                  </span>
                </span>
                {currentStep.actor ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-pencil">Actor</span>
                    <span className="text-ink font-medium">{currentStep.actor}</span>
                  </span>
                ) : null}
              </div>
              <span className="text-pencil font-mono tabular-nums">
                {currentStep.changedVars.length}{" "}
                <span className="font-sans">
                  {currentStep.changedVars.length === 1 ? "variable changed" : "variables changed"}
                </span>
              </span>
            </div>

            {visibleVarKeys.length === 0 ? (
              <div className="text-pencil py-2 text-xs">
                {clampedIndex === 0
                  ? "Initial state — no prior variable changes."
                  : "No variable changes in this step."}
              </div>
            ) : (
              <table className="border-rule w-full border-collapse border font-mono text-xs">
                <thead>
                  <tr className="border-rule bg-paper-2 text-pencil border-b text-left">
                    <th className="w-[34%] px-2.5 py-1.5 font-sans font-medium">Variable</th>
                    <th className="px-2.5 py-1.5 font-sans font-medium">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-rule divide-y">
                  {visibleVarKeys.map((key) => {
                    const isChanged = changedSet.has(key);
                    const currVal = formatStateValue(currentStep.vars[key]);
                    const prevVal = prevStep ? formatStateValue(prevStep.vars[key]) : undefined;
                    const rowHighlight = isChanged
                      ? isAlarm && isFinalStep
                        ? "bg-alarm-wash text-alarm"
                        : "bg-accent-wash text-accent"
                      : "bg-paper text-graphite";

                    return (
                      <tr
                        key={key}
                        data-slot="trace-var-row"
                        data-var-name={key}
                        data-changed={isChanged ? "true" : "false"}
                        className={rowHighlight}
                      >
                        <td className="px-2.5 py-1.5 align-top font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            {isChanged ? (
                              <span
                                aria-hidden="true"
                                className={`inline-block size-1.5 shrink-0 rounded-[1px] ${
                                  isAlarm && isFinalStep ? "bg-alarm" : "bg-accent"
                                }`}
                              />
                            ) : null}
                            <span>{key}</span>
                          </span>
                        </td>
                        <td className="break-all px-2.5 py-1.5 align-top">
                          {isChanged && prevVal !== undefined ? (
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <span className="text-pencil line-through">{prevVal}</span>
                              <span aria-hidden="true">→</span>
                              <span className="font-semibold">{currVal}</span>
                            </span>
                          ) : (
                            <span className="text-ink">{currVal}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    </section>
  );
}
