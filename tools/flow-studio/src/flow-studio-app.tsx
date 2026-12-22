import type { Edge, Node } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CheckDiagnostic,
  CheckRequest,
  DiscoveredModel,
  FlowModelSnapshot,
  ProjectionRequest,
  QuotientEdge,
  QuotientNode,
  SnapshotInvariant,
} from "../shared/snapshot.ts";
import type { SelectedInspection } from "./components/bucket-inspector-drawer.tsx";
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

  const [selectedInspection, setSelectedInspection] = useState<SelectedInspection | null>(null);
  const [activeTraceInvariant, setActiveTraceInvariant] = useState<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [projectionOverridden, setProjectionOverridden] = useState(false);

  const checkSequenceRef = useRef(0);
  const activeProjectionRef = useRef<ProjectionRequest | undefined>(undefined);

  const runModelCheck = useCallback(
    async (modelId: string, projection?: ProjectionRequest) => {
      const seq = checkSequenceRef.current + 1;
      checkSequenceRef.current = seq;
      activeProjectionRef.current = projection;

      setLoading(true);
      setError(null);
      setSummaries((prev) => ({
        ...prev,
        [modelId]: { ...prev[modelId], status: "checking" },
      }));

      try {
        const request: CheckRequest = projection ? { modelId, projection } : { modelId };
        const response = await apiClient.runCheck(request);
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
        setSelectedInspection(null);
        setActiveTraceInvariant((prevInv) => {
          if (!prevInv) {
            return null;
          }
          const stillBroken = response.snapshot.invariants.some(
            (inv) => inv.name === prevInv && inv.outcome === "broken" && inv.counterexample,
          );
          return stillBroken ? prevInv : null;
        });
        setActiveStepIndex(0);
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

  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) ?? null,
    [models, selectedModelId],
  );
  const hasViewFile = Boolean(selectedModel?.viewPath);

  const activeTrace = useMemo(() => {
    if (!snapshot || !activeTraceInvariant) {
      return null;
    }
    const found = snapshot.invariants.find(
      (inv) => inv.name === activeTraceInvariant && inv.outcome === "broken",
    );
    return found?.counterexample ?? null;
  }, [snapshot, activeTraceInvariant]);

  const handleSelectModel = useCallback(
    (modelId: string) => {
      setSelectedModelId(modelId);
      setSelectedInspection(null);
      setActiveTraceInvariant(null);
      setActiveStepIndex(0);
      setProjectionOverridden(false);
      void runModelCheck(modelId);
    },
    [runModelCheck],
  );

  const handleRecheck = useCallback(() => {
    if (selectedModelId) {
      void runModelCheck(selectedModelId, activeProjectionRef.current);
    }
  }, [selectedModelId, runModelCheck]);

  const handleSelectInvariant = useCallback((invariant: SnapshotInvariant) => {
    if (invariant.outcome !== "broken" || !invariant.counterexample) {
      return;
    }
    setActiveTraceInvariant((prev) => (prev === invariant.name ? null : invariant.name));
    setActiveStepIndex(0);
  }, []);

  const handleInspectInvariantByName = useCallback(
    (invariantName: string) => {
      const found = snapshot?.invariants.find(
        (inv) => inv.name === invariantName && inv.outcome === "broken" && inv.counterexample,
      );
      if (!found) {
        return;
      }
      setActiveTraceInvariant(found.name);
      setActiveStepIndex(0);
    },
    [snapshot],
  );

  const handleToggleVariable = useCallback(
    (varName: string) => {
      if (!selectedModelId || !snapshot) {
        return;
      }
      const currentSelected =
        snapshot.projection.mode === "variables" ? snapshot.projection.activeVariables : [];
      const nextSelected = currentSelected.includes(varName)
        ? currentSelected.filter((v) => v !== varName)
        : [...currentSelected, varName];

      if (nextSelected.length > 0) {
        setProjectionOverridden(true);
        void runModelCheck(selectedModelId, {
          mode: "variables",
          variables: nextSelected,
        });
        return;
      }

      setProjectionOverridden(false);
      if (hasViewFile) {
        void runModelCheck(selectedModelId, { mode: "view" });
      } else if (snapshot.stats.distinctStates <= 60) {
        void runModelCheck(selectedModelId, { mode: "raw" });
      } else {
        void runModelCheck(selectedModelId);
      }
    },
    [selectedModelId, snapshot, hasViewFile, runModelCheck],
  );

  const handleResetProjection = useCallback(() => {
    if (!selectedModelId) {
      return;
    }
    setProjectionOverridden(false);
    void runModelCheck(selectedModelId, hasViewFile ? { mode: "view" } : undefined);
  }, [selectedModelId, hasViewFile, runModelCheck]);

  const handleSelectNode = useCallback((node: QuotientNode) => {
    setSelectedInspection({ kind: "node", node });
  }, []);

  const handleSelectEdge = useCallback((edge: QuotientEdge) => {
    setSelectedInspection({ kind: "edge", edge });
  }, []);

  const handleCloseInspection = useCallback(() => {
    setSelectedInspection(null);
  }, []);

  const handleCloseTrace = useCallback(() => {
    setActiveTraceInvariant(null);
    setActiveStepIndex(0);
  }, []);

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
        snapshot={snapshot}
        loading={loading}
        activeTraceInvariant={activeTraceInvariant}
        hasViewFile={hasViewFile}
        isProjectionOverridden={projectionOverridden}
        onSelectModel={handleSelectModel}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onSelectInvariant={handleSelectInvariant}
        onToggleVariable={handleToggleVariable}
        onResetProjection={handleResetProjection}
      />
      <GraphCanvas
        snapshot={snapshot}
        nodes={nodes}
        edges={edges}
        diagnostics={diagnostics}
        loading={loading}
        error={error}
        apiClient={apiClient}
        selectedInspection={selectedInspection}
        activeTrace={activeTrace}
        activeStepIndex={activeStepIndex}
        onRecheck={handleRecheck}
        onSelectNode={handleSelectNode}
        onSelectEdge={handleSelectEdge}
        onCloseInspection={handleCloseInspection}
        onSelectTraceStep={setActiveStepIndex}
        onCloseTrace={handleCloseTrace}
        onInspectInvariant={handleInspectInvariantByName}
      />
    </div>
  );
}
