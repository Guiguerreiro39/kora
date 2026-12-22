import type { Edge, Node } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CheckDiagnostic, DiscoveredModel, FlowModelSnapshot } from "../shared/snapshot.ts";
import { GraphCanvas } from "./components/graph-canvas.tsx";
import { type ModelRunSummary, ModelSidebar } from "./components/model-sidebar.tsx";
import { createApiClient, type FlowStudioApiClient } from "./lib/api-client.ts";
import { type GraphLayoutFn, layoutSnapshotGraph } from "./lib/elk-layout.ts";

export interface FlowStudioAppProps {
  apiClient?: FlowStudioApiClient;
  layoutGraph?: GraphLayoutFn;
}

export function FlowStudioApp({
  apiClient: injectedApiClient,
  layoutGraph = layoutSnapshotGraph,
}: FlowStudioAppProps = {}) {
  const apiClient = useMemo(() => injectedApiClient ?? createApiClient(), [injectedApiClient]);

  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [snapshot, setSnapshot] = useState<FlowModelSnapshot | null>(null);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [diagnostics, setDiagnostics] = useState<CheckDiagnostic[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<string, ModelRunSummary>>({});

  const checkSequenceRef = useRef(0);

  const runModelCheck = useCallback(
    async (modelId: string) => {
      const seq = checkSequenceRef.current + 1;
      checkSequenceRef.current = seq;

      setLoading(true);
      setError(null);
      setSummaries((prev) => ({
        ...prev,
        [modelId]: { ...prev[modelId], status: "checking" },
      }));

      try {
        const response = await apiClient.runCheck({ modelId });
        if (checkSequenceRef.current !== seq) {
          return;
        }

        const laidOut = await layoutGraph(response.snapshot);
        if (checkSequenceRef.current !== seq) {
          return;
        }

        const brokenCount = response.snapshot.invariants.filter(
          (inv) => inv.outcome === "broken",
        ).length;
        const hasErrorDiag = response.diagnostics.some((d) => d.severity === "error");

        setSnapshot(response.snapshot);
        setNodes(laidOut.nodes);
        setEdges(laidOut.edges);
        setDiagnostics(response.diagnostics);
        setSummaries((prev) => ({
          ...prev,
          [modelId]: {
            status: hasErrorDiag ? "error" : brokenCount > 0 ? "fail" : "pass",
            distinctStates: response.snapshot.stats.distinctStates,
            brokenCount,
          },
        }));
      } catch (err) {
        if (checkSequenceRef.current !== seq) {
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        setSummaries((prev) => ({
          ...prev,
          [modelId]: { ...prev[modelId], status: "error" },
        }));
      } finally {
        if (checkSequenceRef.current === seq) {
          setLoading(false);
        }
      }
    },
    [apiClient, layoutGraph],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    apiClient
      .fetchModels()
      .then((res) => {
        if (!active) {
          return;
        }
        setModels(res.models);
        if (res.models.length > 0) {
          const firstId = res.models[0].id;
          setSelectedModelId(firstId);
          void runModelCheck(firstId);
        } else {
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [apiClient, runModelCheck]);

  const handleSelectModel = useCallback(
    (modelId: string) => {
      setSelectedModelId(modelId);
      void runModelCheck(modelId);
    },
    [runModelCheck],
  );

  const handleRecheck = useCallback(() => {
    if (selectedModelId) {
      void runModelCheck(selectedModelId);
    }
  }, [selectedModelId, runModelCheck]);

  return (
    <div
      data-slot="flow-studio-shell"
      className="bg-paper text-ink flex h-full w-full overflow-hidden"
    >
      <ModelSidebar
        models={models}
        selectedModelId={selectedModelId}
        collapsed={sidebarCollapsed}
        summaries={summaries}
        onSelectModel={handleSelectModel}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />
      <GraphCanvas
        snapshot={snapshot}
        nodes={nodes}
        edges={edges}
        diagnostics={diagnostics}
        loading={loading}
        error={error}
        onRecheck={handleRecheck}
      />
    </div>
  );
}
