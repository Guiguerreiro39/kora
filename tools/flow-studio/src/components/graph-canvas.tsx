import {
  Controls,
  type Edge,
  type EdgeTypes,
  type Node,
  type NodeChange,
  type NodeTypes,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CheckDiagnostic,
  ConcreteActionTransition,
  CounterexampleTrace,
  FlowModelSnapshot,
  PlayableTrace,
  PlayableTraceStep,
  PlayInitialStateItem,
  PlayStepResponse,
  QuotientEdge,
  QuotientNode,
  TlcCrossCheckResponse,
  TraceTone,
} from "../../shared/snapshot.ts";
import type { FlowStudioApiClient } from "../lib/api-client.ts";
import type {
  OrthogonalEdgeData,
  QuotientNodeData,
  TraceHighlightState,
} from "../lib/elk-layout.ts";
import { BucketInspectorDrawer, type SelectedInspection } from "./bucket-inspector-drawer.tsx";
import { OrthogonalEdge } from "./orthogonal-edge.tsx";
import { PhaseGroupNode } from "./phase-group-node.tsx";
import { PlayModeDrawer } from "./play-mode-drawer.tsx";
import { QuotientNodeCard } from "./quotient-node.tsx";
import { TracePlayDeck } from "./trace-play-deck.tsx";

const NODE_TYPES: NodeTypes = {
  phaseGroup: PhaseGroupNode,
  quotientStage: QuotientNodeCard,
};

const EDGE_TYPES: EdgeTypes = {
  orthogonalEdge: OrthogonalEdge,
};

export interface PlayModeCanvasState {
  active: boolean;
  initialStates: PlayInitialStateItem[];
  selectedInitialStateId: string | null;
  history: PlayableTraceStep[];
  currentStep: PlayStepResponse | null;
  loading: boolean;
  error: string | null;
  onSelectInitialState: (stateId: string) => void;
  onTakeAction: (transition: ConcreteActionTransition) => void;
  onUndo: () => void;
  onJumpToStep: (stepIndex: number) => void;
  onReset: () => void;
  onClose: () => void;
}

export interface GraphCanvasProps {
  snapshot: FlowModelSnapshot | null;
  nodes: Node[];
  edges: Edge[];
  diagnostics: CheckDiagnostic[];
  loading: boolean;
  error: string | null;
  apiClient: FlowStudioApiClient;
  selectedInspection: SelectedInspection | null;
  activeTrace: CounterexampleTrace | null;
  activeStepIndex: number;
  deckTrace?: PlayableTrace | null;
  deckActiveStepIndex?: number;
  playMode?: PlayModeCanvasState;
  onRecheck: () => void;
  onSelectNode: (node: QuotientNode) => void;
  onSelectEdge: (edge: QuotientEdge) => void;
  onCloseInspection: () => void;
  onSelectTraceStep: (stepIndex: number) => void;
  onCloseTrace: () => void;
  onSelectDeckStep?: (stepIndex: number) => void;
  onCloseDeck?: () => void;
  onInspectInvariant: (invariantName: string) => void;
  onWalkShortestPath?: (bucketId: string) => void;
  onPlayFromState?: (stateId: string) => void;
  tlcCrossCheck?: TlcCrossCheckResponse | null;
  tlcCrossCheckLoading?: boolean;
  onRunTlcCrossCheck?: () => void;
  onOpenTlcCounterexample?: (trace: PlayableTrace) => void;
  onOpenTraceValidate?: () => void;
}

function GraphCanvasInner({
  snapshot,
  nodes,
  edges,
  diagnostics,
  loading,
  error,
  apiClient,
  selectedInspection,
  activeTrace,
  activeStepIndex,
  deckTrace,
  deckActiveStepIndex,
  playMode,
  onRecheck,
  onSelectNode,
  onSelectEdge,
  onCloseInspection,
  onSelectTraceStep,
  onCloseTrace,
  onSelectDeckStep,
  onCloseDeck,
  onInspectInvariant,
  onWalkShortestPath,
  onPlayFromState,
  tlcCrossCheck = null,
  tlcCrossCheckLoading = false,
  onRunTlcCrossCheck,
  onOpenTlcCounterexample,
  onOpenTraceValidate,
}: GraphCanvasProps) {
  const { fitView } = useReactFlow();
  const [measuredById, setMeasuredById] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const prevNodesRef = useRef<Node[]>(nodes);

  useEffect(() => {
    if (prevNodesRef.current !== nodes) {
      prevNodesRef.current = nodes;
      setMeasuredById({});
    }
  }, [nodes]);

  const handleNodesChange = useCallback((changes: NodeChange[]) => {
    setMeasuredById((prev) => {
      let next: Record<string, { width: number; height: number }> | null = null;
      for (const change of changes) {
        if (
          change.type === "dimensions" &&
          change.dimensions &&
          change.dimensions.width > 0 &&
          change.dimensions.height > 0
        ) {
          const existing = prev[change.id];
          if (
            existing &&
            existing.width === change.dimensions.width &&
            existing.height === change.dimensions.height
          ) {
            continue;
          }
          if (!next) {
            next = { ...prev };
          }
          next[change.id] = {
            width: change.dimensions.width,
            height: change.dimensions.height,
          };
        }
      }
      return next ?? prev;
    });
  }, []);

  const getFitViewDuration = useCallback(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return 0;
    }
    return 180;
  }, []);

  useEffect(() => {
    if (nodes.length > 0) {
      const frame = requestAnimationFrame(() => {
        void fitView({ padding: 0.14, duration: getFitViewDuration() });
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [nodes, fitView, getFitViewDuration]);

  const resolvedDeckTrace = useMemo<PlayableTrace | null>(() => {
    if (deckTrace && deckTrace.steps.length > 0) {
      return deckTrace;
    }
    if (activeTrace && activeTrace.steps.length > 0) {
      return {
        id: `counterexample:${activeTrace.invariantName}`,
        title: activeTrace.invariantName,
        tone: "counterexample",
        invariantName: activeTrace.invariantName,
        ...(activeTrace.loopStartIndex !== undefined
          ? { loopStartIndex: activeTrace.loopStartIndex }
          : {}),
        steps: activeTrace.steps,
      };
    }
    if (playMode?.active && playMode.history.length > 0) {
      return {
        id: `play:${snapshot?.modelId ?? "session"}`,
        title: "Play Mode trace",
        tone: "interactive",
        steps: playMode.history,
      };
    }
    return null;
  }, [deckTrace, activeTrace, playMode, snapshot?.modelId]);

  const resolvedDeckStepIndex = useMemo(() => {
    if (!resolvedDeckTrace || resolvedDeckTrace.steps.length === 0) {
      return 0;
    }
    const raw =
      deckActiveStepIndex !== undefined
        ? deckActiveStepIndex
        : activeTrace
          ? activeStepIndex
          : resolvedDeckTrace.steps.length - 1;
    return Math.max(0, Math.min(raw, resolvedDeckTrace.steps.length - 1));
  }, [resolvedDeckTrace, deckActiveStepIndex, activeTrace, activeStepIndex]);

  const resolvedInvariantDescription = useMemo(() => {
    if (!snapshot || !resolvedDeckTrace?.invariantName) {
      return undefined;
    }
    return snapshot.invariants.find((inv) => inv.name === resolvedDeckTrace.invariantName)
      ?.description;
  }, [snapshot, resolvedDeckTrace?.invariantName]);

  const decoratedNodes = useMemo(() => {
    const selectedNodeId = selectedInspection?.kind === "node" ? selectedInspection.node.id : null;
    const isPlayHighlighting = Boolean(
      !activeTrace && playMode?.active && playMode.history.length > 0,
    );
    const activeStep = activeTrace?.steps[activeStepIndex];
    const traceNodeIds = activeTrace
      ? new Set(activeTrace.steps.map((step) => step.quotientNodeId))
      : null;

    const playSteps = isPlayHighlighting && playMode ? playMode.history : [];
    const playHighlightIdx =
      playSteps.length > 0
        ? deckActiveStepIndex !== undefined
          ? Math.max(0, Math.min(deckActiveStepIndex, playSteps.length - 1))
          : playSteps.length - 1
        : 0;
    const playActiveStep = playSteps.length > 0 ? playSteps[playHighlightIdx] : undefined;
    const playNodeIds = isPlayHighlighting
      ? new Set(playSteps.map((step) => step.quotientNodeId))
      : null;
    const nonPlayDeck =
      !activeTrace && !isPlayHighlighting && resolvedDeckTrace ? resolvedDeckTrace : null;
    const deckActiveStep = nonPlayDeck?.steps[resolvedDeckStepIndex];
    const deckNodeIds = nonPlayDeck
      ? new Set(nonPlayDeck.steps.map((step) => step.quotientNodeId))
      : null;

    const resolveMeasured = (node: Node): { width: number; height: number } | undefined => {
      const tracked = measuredById[node.id];
      if (tracked && tracked.width > 0 && tracked.height > 0) {
        return tracked;
      }
      if (
        node.measured &&
        typeof node.measured.width === "number" &&
        node.measured.width > 0 &&
        typeof node.measured.height === "number" &&
        node.measured.height > 0
      ) {
        return { width: node.measured.width, height: node.measured.height };
      }
      const fallbackWidth =
        typeof node.width === "number"
          ? node.width
          : typeof node.style?.width === "number"
            ? node.style.width
            : undefined;
      const fallbackHeight =
        typeof node.height === "number"
          ? node.height
          : typeof node.style?.height === "number"
            ? node.style.height
            : undefined;
      if (fallbackWidth && fallbackWidth > 0 && fallbackHeight && fallbackHeight > 0) {
        return { width: fallbackWidth, height: fallbackHeight };
      }
      return undefined;
    };

    return nodes.map((node) => {
      const resolvedMeasured = resolveMeasured(node);
      if (node.type !== "quotientStage") {
        if (!node.measured && resolvedMeasured) {
          return {
            ...node,
            measured: resolvedMeasured,
          };
        }
        return node;
      }
      const baseData = node.data as QuotientNodeData;
      let traceHighlight: TraceHighlightState | undefined;
      let traceTone: TraceTone | undefined;
      let traceStepIndex: number | undefined;

      if (activeTrace && activeStep && traceNodeIds) {
        traceTone = "counterexample";
        if (activeStep.quotientNodeId === node.id) {
          traceHighlight = "active";
          traceStepIndex = activeStep.stepIndex;
        } else if (traceNodeIds.has(node.id)) {
          traceHighlight = "path";
        } else {
          traceHighlight = "dimmed";
        }
      } else if (isPlayHighlighting && playActiveStep && playNodeIds) {
        traceTone = resolvedDeckTrace?.tone === "witness" ? "witness" : "interactive";
        if (playActiveStep.quotientNodeId === node.id) {
          traceHighlight = "active";
          traceStepIndex = playActiveStep.stepIndex;
        } else if (playNodeIds.has(node.id)) {
          traceHighlight = "path";
        } else {
          traceHighlight = "dimmed";
        }
      } else if (nonPlayDeck && deckActiveStep && deckNodeIds) {
        traceTone = nonPlayDeck.tone;
        if (deckActiveStep.quotientNodeId === node.id) {
          traceHighlight = "active";
          traceStepIndex = deckActiveStep.stepIndex;
        } else if (deckNodeIds.has(node.id)) {
          traceHighlight = "path";
        } else {
          traceHighlight = "dimmed";
        }
      }

      return {
        ...node,
        ...(resolvedMeasured ? { measured: resolvedMeasured } : {}),
        selected: selectedNodeId === node.id,
        data: {
          ...baseData,
          traceHighlight,
          traceTone,
          traceStepIndex,
        },
      };
    });
  }, [
    nodes,
    measuredById,
    selectedInspection,
    activeTrace,
    activeStepIndex,
    playMode,
    deckActiveStepIndex,
    resolvedDeckTrace,
    resolvedDeckStepIndex,
  ]);

  const decoratedEdges = useMemo(() => {
    const selectedEdgeId = selectedInspection?.kind === "edge" ? selectedInspection.edge.id : null;
    const isPlayHighlighting = Boolean(
      !activeTrace && playMode?.active && playMode.history.length > 0,
    );
    const activeStep = activeTrace?.steps[activeStepIndex];
    const prevStep =
      activeTrace && activeStepIndex > 0 ? activeTrace.steps[activeStepIndex - 1] : undefined;

    const playEdgePairs = new Set<string>();
    const playSteps = isPlayHighlighting && playMode ? playMode.history : [];
    for (let i = 1; i < playSteps.length; i += 1) {
      const from = playSteps[i - 1];
      const to = playSteps[i];
      if (from && to && from.quotientNodeId !== to.quotientNodeId) {
        playEdgePairs.add(`${from.quotientNodeId}\0${to.quotientNodeId}`);
      }
    }
    const playHighlightIdx =
      playSteps.length > 0
        ? deckActiveStepIndex !== undefined
          ? Math.max(0, Math.min(deckActiveStepIndex, playSteps.length - 1))
          : playSteps.length - 1
        : 0;
    const playPrev = playHighlightIdx >= 1 ? playSteps[playHighlightIdx - 1] : undefined;
    const playCurr = playSteps.length >= 1 ? playSteps[playHighlightIdx] : undefined;

    return edges.map((edge) => {
      const baseData = edge.data as OrthogonalEdgeData | undefined;
      if (!baseData?.edge) {
        return edge;
      }
      const qEdge = baseData.edge;
      let traceHighlight: TraceHighlightState | undefined;
      let traceTone: TraceTone | undefined;

      if (activeTrace) {
        traceTone = "counterexample";
        const isOnTrace = qEdge.onCounterexampleOf.includes(activeTrace.invariantName);
        const isEnteringActive = Boolean(
          prevStep &&
            activeStep &&
            prevStep.quotientNodeId !== activeStep.quotientNodeId &&
            qEdge.source === prevStep.quotientNodeId &&
            qEdge.target === activeStep.quotientNodeId &&
            (qEdge.actions.includes(activeStep.action) ||
              qEdge.label === activeStep.label ||
              isOnTrace),
        );

        if (isEnteringActive) {
          traceHighlight = "active";
        } else if (isOnTrace) {
          traceHighlight = "path";
        } else {
          traceHighlight = "dimmed";
        }
      } else if (isPlayHighlighting) {
        traceTone = resolvedDeckTrace?.tone === "witness" ? "witness" : "interactive";
        const pairKey = `${qEdge.source}\0${qEdge.target}`;
        const isEnteringPlay = Boolean(
          playPrev &&
            playCurr &&
            playPrev.quotientNodeId !== playCurr.quotientNodeId &&
            qEdge.source === playPrev.quotientNodeId &&
            qEdge.target === playCurr.quotientNodeId,
        );
        if (isEnteringPlay) {
          traceHighlight = "active";
        } else if (playEdgePairs.has(pairKey)) {
          traceHighlight = "path";
        } else {
          traceHighlight = "dimmed";
        }
      }

      return {
        ...edge,
        selected: selectedEdgeId === edge.id,
        data: {
          ...baseData,
          traceHighlight,
          traceTone,
          onSelectEdge,
        },
      };
    });
  }, [
    edges,
    selectedInspection,
    activeTrace,
    activeStepIndex,
    playMode,
    deckActiveStepIndex,
    resolvedDeckTrace,
    onSelectEdge,
  ]);

  const brokenInvariants = snapshot?.invariants.filter((inv) => inv.outcome === "broken") ?? [];
  const totalInvariants = snapshot?.invariants.length ?? 0;
  const holdingInvariants = totalInvariants - brokenInvariants.length;

  return (
    <main className="relative flex h-full min-w-0 flex-1 flex-col bg-paper">
      <header className="border-rule bg-paper flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5">
        <div className="min-w-0">
          <h1 className="text-ink truncate text-base font-semibold tracking-[-0.015em]">
            {snapshot?.title ?? "Select a formal model"}
          </h1>
          {snapshot ? (
            <div className="text-pencil flex flex-wrap items-center gap-4 text-xs">
              <span className="font-mono tabular-nums">
                {snapshot.stats.distinctStates.toLocaleString()}{" "}
                <span className="font-sans">states</span>
              </span>
              <span className="font-mono tabular-nums">
                {snapshot.quotientNodes.length}{" "}
                <span className="font-sans">
                  {snapshot.quotientNodes.length === 1 ? "stage" : "stages"}
                </span>
              </span>
              <span className="font-mono tabular-nums">
                {snapshot.quotientEdges.length}{" "}
                <span className="font-sans">
                  {snapshot.quotientEdges.length === 1 ? "edge" : "edges"}
                </span>
              </span>
              <span className="font-mono tabular-nums">{snapshot.stats.durationMs}ms</span>
              {snapshot.stats.truncated ? (
                <span className="border-accent-border bg-accent-wash text-accent rounded-[3px] border px-1.5 py-0.5 font-mono">
                  capped ({snapshot.stats.capReason ?? "limit"})
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {snapshot && totalInvariants > 0 ? (
            <span
              data-slot="invariant-summary"
              className={`rounded-md border px-2.5 py-1 font-mono text-xs whitespace-nowrap tabular-nums ${
                brokenInvariants.length > 0
                  ? "border-alarm bg-alarm-wash text-alarm"
                  : "border-accent-border bg-accent-wash text-accent"
              }`}
            >
              {brokenInvariants.length > 0
                ? `${brokenInvariants.length}/${totalInvariants} broken`
                : `${holdingInvariants}/${totalInvariants} invariants hold`}
            </span>
          ) : null}

          {snapshot?.sourceKind === "tla" && onRunTlcCrossCheck ? (
            <button
              type="button"
              onClick={onRunTlcCrossCheck}
              disabled={tlcCrossCheckLoading || loading}
              aria-busy={tlcCrossCheckLoading}
              data-slot="tlc-crosscheck-button"
              className="border-rule-strong bg-paper text-graphite hover:border-accent hover:text-accent rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,color] duration-150 disabled:opacity-45"
            >
              {tlcCrossCheckLoading ? "Running TLC…" : "Java TLC Cross-Check"}
            </button>
          ) : null}

          {snapshot?.sourceKind === "tla" && onOpenTraceValidate ? (
            <button
              type="button"
              onClick={onOpenTraceValidate}
              disabled={loading}
              data-slot="trace-validate-button"
              className="border-rule-strong bg-paper text-graphite hover:border-accent hover:text-accent rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,color] duration-150 disabled:opacity-45"
            >
              Validate Trace
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => void fitView({ padding: 0.14, duration: getFitViewDuration() })}
            disabled={nodes.length === 0}
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Fit view
          </button>

          <button
            type="button"
            onClick={onRecheck}
            disabled={loading || !snapshot}
            aria-busy={loading}
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            {loading ? "Checking…" : "Re-check"}
          </button>
        </div>
      </header>

      {tlcCrossCheck ? (
        <div
          data-slot="tlc-crosscheck-banner"
          data-comparison={tlcCrossCheck.comparison}
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
            tlcCrossCheck.comparison === "match"
              ? "border-accent-border bg-accent-wash text-accent"
              : tlcCrossCheck.comparison === "mismatch" || tlcCrossCheck.comparison === "error"
                ? "border-alarm bg-alarm-wash text-alarm"
                : "border-rule bg-paper-2 text-graphite"
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono font-semibold">TLC: {tlcCrossCheck.comparison}</span>
            <span className="font-mono tabular-nums">
              tla-ts={tlcCrossCheck.tlaTsDistinctStates.toLocaleString()}
              {tlcCrossCheck.tlcDistinctStates !== undefined
                ? ` vs TLC=${tlcCrossCheck.tlcDistinctStates.toLocaleString()}`
                : ""}
            </span>
            {tlcCrossCheck.diagnostic ? <span>{tlcCrossCheck.diagnostic}</span> : null}
            {tlcCrossCheck.mismatchReasons.length > 0 ? (
              <span>{tlcCrossCheck.mismatchReasons.join(" ")}</span>
            ) : null}
          </div>
          {tlcCrossCheck.counterexample && onOpenTlcCounterexample ? (
            <button
              type="button"
              onClick={() => {
                if (tlcCrossCheck.counterexample) {
                  onOpenTlcCounterexample(tlcCrossCheck.counterexample);
                }
              }}
              data-slot="open-tlc-trace-button"
              className="border-alarm bg-paper text-alarm rounded-md border px-2 py-0.5 font-medium"
            >
              Open TLC Trace
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="border-alarm bg-alarm-wash text-alarm border-b px-4 py-2 text-xs"
        >
          {error}
        </div>
      ) : null}

      {diagnostics.length > 0 ? (
        <div
          data-slot="diagnostics-banner"
          className="border-rule bg-paper-2 border-b px-4 py-2 text-xs"
        >
          {diagnostics.map((diag) => (
            <div
              key={`${diag.file ?? "diag"}-${diag.line ?? 0}-${diag.column ?? 0}-${diag.severity}-${diag.message}`}
              className={diag.severity === "error" ? "text-alarm" : "text-graphite"}
            >
              <span className="font-mono">{diag.severity}</span>: {diag.message}
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="relative min-h-0 flex-1">
            <div
              aria-hidden="true"
              className="kora-drafting-grid-soft pointer-events-none absolute inset-0"
            />

            {loading && nodes.length === 0 ? (
              <div className="relative z-10 flex h-full items-center justify-center">
                <div className="border-rule-strong bg-paper rounded-md border px-5 py-3 text-sm text-graphite">
                  Model checking state space…
                </div>
              </div>
            ) : nodes.length === 0 ? (
              <div className="relative z-10 flex h-full items-center justify-center">
                <div className="border-rule bg-paper rounded-md border px-5 py-3 text-sm text-pencil">
                  No quotient stages to render.
                </div>
              </div>
            ) : (
              <ReactFlow
                nodes={decoratedNodes}
                edges={decoratedEdges}
                onNodesChange={handleNodesChange}
                nodeTypes={NODE_TYPES}
                edgeTypes={EDGE_TYPES}
                nodesDraggable={false}
                nodesConnectable={false}
                onNodeClick={(_event, node) => {
                  if (node.type === "quotientStage") {
                    const nodeData = node.data as QuotientNodeData;
                    onSelectNode(nodeData.node);
                  }
                }}
                onEdgeClick={(_event, edge) => {
                  const edgeData = edge.data as OrthogonalEdgeData | undefined;
                  if (edgeData?.edge) {
                    onSelectEdge(edgeData.edge);
                  }
                }}
                fitView
                minZoom={0.2}
                maxZoom={2}
                proOptions={{ hideAttribution: true }}
              >
                <svg width="0" height="0" aria-hidden="true" className="absolute">
                  <defs>
                    <marker
                      id="flow-arrow-default"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--rule-strong)" />
                    </marker>
                    <marker
                      id="flow-arrow-accent"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--accent)" />
                    </marker>
                    <marker
                      id="flow-arrow-alarm"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--alarm)" />
                    </marker>
                  </defs>
                </svg>
                <Controls showInteractive={false} />
              </ReactFlow>
            )}
          </div>

          {resolvedDeckTrace ? (
            <TracePlayDeck
              trace={resolvedDeckTrace}
              activeStepIndex={resolvedDeckStepIndex}
              onSelectStep={onSelectDeckStep ?? onSelectTraceStep}
              onClose={onCloseDeck ?? onCloseTrace}
              invariantDescription={resolvedInvariantDescription}
              modelId={snapshot?.modelId}
              apiClient={apiClient}
            />
          ) : null}
        </div>

        {snapshot && playMode?.active ? (
          <PlayModeDrawer
            initialStates={playMode.initialStates}
            selectedInitialStateId={playMode.selectedInitialStateId}
            history={playMode.history}
            currentStep={playMode.currentStep}
            loading={playMode.loading}
            error={playMode.error}
            truncated={snapshot.stats.truncated}
            capReason={snapshot.stats.capReason}
            onSelectInitialState={playMode.onSelectInitialState}
            onTakeAction={playMode.onTakeAction}
            onUndo={playMode.onUndo}
            onJumpToStep={playMode.onJumpToStep}
            onReset={playMode.onReset}
            onClose={playMode.onClose}
          />
        ) : snapshot && selectedInspection ? (
          <BucketInspectorDrawer
            snapshot={snapshot}
            selection={selectedInspection}
            apiClient={apiClient}
            onClose={onCloseInspection}
            onInspectInvariant={onInspectInvariant}
            onWalkShortestPath={onWalkShortestPath}
            onPlayFromState={onPlayFromState}
          />
        ) : null}
      </div>
    </main>
  );
}

export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
