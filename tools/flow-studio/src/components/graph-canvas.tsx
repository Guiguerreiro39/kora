import {
  Controls,
  type Edge,
  type EdgeTypes,
  MiniMap,
  type Node,
  type NodeTypes,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { useEffect } from "react";
import type { CheckDiagnostic, FlowModelSnapshot } from "../../shared/snapshot.ts";
import { OrthogonalEdge } from "./orthogonal-edge.tsx";
import { PhaseGroupNode } from "./phase-group-node.tsx";
import { QuotientNodeCard } from "./quotient-node.tsx";

const NODE_TYPES: NodeTypes = {
  phaseGroup: PhaseGroupNode,
  quotientStage: QuotientNodeCard,
};

const EDGE_TYPES: EdgeTypes = {
  orthogonalEdge: OrthogonalEdge,
};

export interface GraphCanvasProps {
  snapshot: FlowModelSnapshot | null;
  nodes: Node[];
  edges: Edge[];
  diagnostics: CheckDiagnostic[];
  loading: boolean;
  error: string | null;
  onRecheck: () => void;
}

function GraphCanvasInner({
  snapshot,
  nodes,
  edges,
  diagnostics,
  loading,
  error,
  onRecheck,
}: GraphCanvasProps) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (nodes.length > 0) {
      const frame = requestAnimationFrame(() => {
        void fitView({ padding: 0.14, duration: 180 });
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [nodes, fitView]);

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
            <div className="text-pencil flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono tabular-nums">
                {snapshot.stats.distinctStates.toLocaleString()}{" "}
                <span className="font-sans">states</span>
              </span>
              <span aria-hidden="true" className="text-rule-strong">
                ·
              </span>
              <span className="font-mono tabular-nums">
                {snapshot.quotientNodes.length}{" "}
                <span className="font-sans">
                  {snapshot.quotientNodes.length === 1 ? "stage" : "stages"}
                </span>
              </span>
              <span aria-hidden="true" className="text-rule-strong">
                ·
              </span>
              <span className="font-mono tabular-nums">
                {snapshot.quotientEdges.length}{" "}
                <span className="font-sans">
                  {snapshot.quotientEdges.length === 1 ? "edge" : "edges"}
                </span>
              </span>
              <span aria-hidden="true" className="text-rule-strong">
                ·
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

        <div className="flex items-center gap-2">
          {snapshot && totalInvariants > 0 ? (
            <span
              data-slot="invariant-summary"
              className={`rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums ${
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

          <button
            type="button"
            onClick={() => void fitView({ padding: 0.14, duration: 180 })}
            disabled={nodes.length === 0}
            className="border-rule-strong text-graphite hover:border-ink hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
          >
            Fit view
          </button>

          <button
            type="button"
            onClick={onRecheck}
            disabled={loading || !snapshot}
            aria-busy={loading}
            className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1 text-xs font-medium transition-[background-color] duration-150 disabled:opacity-45"
          >
            {loading ? "Checking…" : "Re-check"}
          </button>
        </div>
      </header>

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
              <span className="font-mono uppercase">{diag.severity}</span>: {diag.message}
            </div>
          ))}
        </div>
      ) : null}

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
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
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
            <MiniMap
              nodeColor={(n) => (n.type === "phaseGroup" ? "transparent" : "var(--rule-strong)")}
              maskColor="color-mix(in srgb, var(--paper) 78%, transparent)"
            />
          </ReactFlow>
        )}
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
