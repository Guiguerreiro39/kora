import type { Edge, Node } from "@xyflow/react";
import {
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ArchitectDraftCheckResult,
  CheckDiagnostic,
  CheckRequest,
  ConcreteActionTransition,
  DiscoveredModel,
  FileConflictResponse,
  FlowModelSnapshot,
  ModelFileRole,
  ModelHealthReport,
  MutantAuditResult,
  PlayableTrace,
  PlayableTraceStep,
  PlayInitialStateItem,
  PlayStepResponse,
  ProjectionRequest,
  QuotientEdge,
  QuotientNode,
  SnapshotInvariant,
  TlcCrossCheckResponse,
  ViewActorDefinition,
} from "../shared/snapshot.ts";
import type { SelectedInspection } from "./components/bucket-inspector-drawer.tsx";
import {
  COMPILED_TLA_TAB_ID,
  CodeEditorPane,
  type EditorTab,
} from "./components/code-editor-pane.tsx";
import { FlowArchitectPane } from "./components/flow-architect-pane.tsx";
import { GraphCanvas, type PlayModeCanvasState } from "./components/graph-canvas.tsx";
import { ModelPickerDialog } from "./components/model-picker-dialog.tsx";
import { type ModelRunSummary, ModelSidebar } from "./components/model-sidebar.tsx";
import {
  type EditorFileDocument,
  type EditorLanguage,
  type EditorSurfaceProps,
  MonacoSurface,
} from "./components/monaco-surface.tsx";
import { PromoteTddModal } from "./components/promote-tdd-modal.tsx";
import { TraceValidateModal } from "./components/trace-validate-modal.tsx";
import { type WorkspaceLayoutMode, WorkspaceToolbar } from "./components/workspace-toolbar.tsx";
import {
  CheckCancelledClientError,
  createApiClient,
  FileConflictClientError,
  type FlowStudioApiClient,
} from "./lib/api-client.ts";
import { type GraphLayoutFn, layoutSnapshotGraph } from "./lib/elk-layout.ts";
import {
  SCRATCH_ENTRY_PATH,
  SCRATCH_MODEL_ID,
  SCRATCH_STARTER_SOURCE,
} from "./lib/scratch-template.ts";
import { useArchitectController } from "./lib/use-architect-controller.ts";

const DEFAULT_MAX_STATES = 10_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_DEBOUNCE_MS = 500;
const DEFAULT_EDITOR_WIDTH_PCT = 44;
const MIN_EDITOR_WIDTH_PCT = 22;
const MAX_EDITOR_WIDTH_PCT = 78;

interface OpenFileBuffer {
  path: string;
  role: ModelFileRole;
  content: string;
  diskContent: string | null;
  mtimeMs: number | null;
  language: EditorLanguage;
}

export interface FlowStudioAppProps {
  apiClient?: FlowStudioApiClient;
  layoutGraph?: GraphLayoutFn;
  EditorSurface?: ComponentType<EditorSurfaceProps>;
  debounceMs?: number;
}

function languageForPath(filePath: string): EditorLanguage {
  if (filePath.endsWith(".tla") || filePath.endsWith(".cfg")) {
    return "tla";
  }
  if (filePath.endsWith(".mjs") || filePath.endsWith(".js")) {
    return "javascript";
  }
  return "typescript";
}

function basenameOf(filePath: string): string {
  return filePath.split("/").pop() ?? filePath;
}

function clampEditorWidth(pct: number): number {
  return Math.min(MAX_EDITOR_WIDTH_PCT, Math.max(MIN_EDITOR_WIDTH_PCT, Math.round(pct * 10) / 10));
}

function isCancelledError(err: unknown): boolean {
  if (err instanceof CheckCancelledClientError) {
    return true;
  }
  return (
    typeof err === "object" &&
    err !== null &&
    "cancelled" in err &&
    (err as { cancelled?: unknown }).cancelled === true
  );
}

function buildCheckRequest(
  model: DiscoveredModel | null,
  isScratch: boolean,
  buffers: OpenFileBuffer[],
  maxStates: number,
  timeoutMs: number,
  projection?: ProjectionRequest,
): CheckRequest | null {
  const hasCustomLimits = maxStates !== DEFAULT_MAX_STATES || timeoutMs !== DEFAULT_TIMEOUT_MS;
  const limits = hasCustomLimits ? { maxStates, timeoutMs } : undefined;

  if (isScratch) {
    const entry = buffers[0];
    if (!entry) {
      return null;
    }
    const files: Record<string, string> = {};
    for (const buf of buffers) {
      files[buf.path] = buf.content;
    }
    return {
      entryPath: entry.path,
      sourceKind: "tla-ts",
      files,
      ...(projection ? { projection } : {}),
      ...(limits ? { limits } : {}),
    };
  }

  if (!model) {
    return null;
  }

  const hasDirty = buffers.some(
    (buf) => buf.diskContent !== null && buf.content !== buf.diskContent,
  );
  if (!hasDirty && !hasCustomLimits && !projection) {
    return { modelId: model.id };
  }

  const files: Record<string, string> = {};
  if (hasDirty) {
    for (const buf of buffers) {
      files[buf.path] = buf.content;
    }
  }

  return {
    modelId: model.id,
    ...(hasDirty ? { files } : {}),
    ...(projection ? { projection } : {}),
    ...(limits ? { limits } : {}),
  };
}

export function FlowStudioApp({
  apiClient: injectedApiClient,
  layoutGraph = layoutSnapshotGraph,
  EditorSurface = MonacoSurface,
  debounceMs = DEFAULT_DEBOUNCE_MS,
}: FlowStudioAppProps = {}) {
  const apiClient = useMemo(() => injectedApiClient ?? createApiClient(), [injectedApiClient]);

  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [isScratch, setIsScratch] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);

  const [layoutMode, setLayoutMode] = useState<WorkspaceLayoutMode>("split");
  const [leftPaneTab, setLeftPaneTab] = useState<"code" | "architect">("code");
  const [editorWidthPct, setEditorWidthPct] = useState(DEFAULT_EDITOR_WIDTH_PCT);
  const [autoRun, setAutoRun] = useState(true);
  const [maxStates, setMaxStates] = useState(DEFAULT_MAX_STATES);
  const [timeoutMs, setTimeoutMs] = useState(DEFAULT_TIMEOUT_MS);

  const [buffers, setBuffers] = useState<OpenFileBuffer[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("");
  const [compiledTla, setCompiledTla] = useState<string | undefined>(undefined);

  const [snapshot, setSnapshot] = useState<FlowModelSnapshot | null>(null);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [diagnostics, setDiagnostics] = useState<CheckDiagnostic[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<string, ModelRunSummary>>({});

  const [saving, setSaving] = useState(false);
  const [saveStatusMessage, setSaveStatusMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<FileConflictResponse | null>(null);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false);

  const [selectedInspection, setSelectedInspection] = useState<SelectedInspection | null>(null);
  const [activeTraceInvariant, setActiveTraceInvariant] = useState<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [projectionOverridden, setProjectionOverridden] = useState(false);
  const [tlcCrossCheck, setTlcCrossCheck] = useState<TlcCrossCheckResponse | null>(null);
  const [tlcCrossCheckLoading, setTlcCrossCheckLoading] = useState(false);
  const [externalDeckTrace, setExternalDeckTrace] = useState<PlayableTrace | null>(null);
  const [externalDeckStepIndex, setExternalDeckStepIndex] = useState(0);
  const [traceValidateOpen, setTraceValidateOpen] = useState(false);

  const [playActive, setPlayActive] = useState(false);
  const [playInitialStates, setPlayInitialStates] = useState<PlayInitialStateItem[]>([]);
  const [playSelectedInitialId, setPlaySelectedInitialId] = useState<string | null>(null);
  const [playHistory, setPlayHistory] = useState<PlayableTraceStep[]>([]);
  const [playCurrentStep, setPlayCurrentStep] = useState<PlayStepResponse | null>(null);
  const [playLoading, setPlayLoading] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [playActiveStepIndex, setPlayActiveStepIndex] = useState<number | null>(null);
  const [playDeckDismissed, setPlayDeckDismissed] = useState(false);
  const [playWitnessMeta, setPlayWitnessMeta] = useState<{
    id: string;
    title: string;
    actors?: ViewActorDefinition[];
  } | null>(null);
  const [enrichedTraceState, setEnrichedTraceState] = useState<{
    key: string;
    trace: PlayableTrace;
  } | null>(null);
  const enrichSeqRef = useRef(0);
  const playSeqRef = useRef(0);

  const [modelHealth, setModelHealth] = useState<ModelHealthReport | null>(null);
  const [modelHealthLoading, setModelHealthLoading] = useState(false);
  const [modelHealthError, setModelHealthError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<MutantAuditResult | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const healthSeqRef = useRef(0);
  const auditSeqRef = useRef(0);

  const checkSequenceRef = useRef(0);
  const fileLoadSeqRef = useRef(0);
  const sessionSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const activeDragCleanupRef = useRef<(() => void) | null>(null);
  const activeProjectionRef = useRef<ProjectionRequest | undefined>(undefined);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  const selectedModel = useMemo(
    () => (isScratch ? null : (models.find((m) => m.id === selectedModelId) ?? null)),
    [models, selectedModelId, isScratch],
  );
  const hasViewFile = Boolean(selectedModel?.viewPath);

  // Refs for latest state in event listeners & debounce timers
  const buffersRef = useRef(buffers);
  buffersRef.current = buffers;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const selectedModelRef = useRef(selectedModel);
  selectedModelRef.current = selectedModel;
  const isScratchRef = useRef(isScratch);
  isScratchRef.current = isScratch;
  const maxStatesRef = useRef(maxStates);
  maxStatesRef.current = maxStates;
  const timeoutMsRef = useRef(timeoutMs);
  timeoutMsRef.current = timeoutMs;
  const autoRunRef = useRef(autoRun);
  autoRunRef.current = autoRun;

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const executeCheck = useCallback(
    async (request: CheckRequest, summaryKey: string) => {
      const seq = checkSequenceRef.current + 1;
      checkSequenceRef.current = seq;
      activeProjectionRef.current = request.projection;

      setLoading(true);
      setError(null);
      setSummaries((prev) => ({
        ...prev,
        [summaryKey]: { ...prev[summaryKey], status: "checking" },
      }));

      try {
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
        setCompiledTla(response.compiledTla);
        setNodes(laidOut.nodes);
        setEdges(laidOut.edges);
        setDiagnostics(response.diagnostics);
        setSelectedInspection(null);
        setTlcCrossCheck(null);
        setTlcCrossCheckLoading(false);
        setExternalDeckTrace(null);
        setExternalDeckStepIndex(0);
        playSeqRef.current += 1;
        setPlayActive(false);
        setPlayInitialStates([]);
        setPlaySelectedInitialId(null);
        setPlayHistory([]);
        setPlayCurrentStep(null);
        setPlayError(null);
        setPlayLoading(false);
        setPlayActiveStepIndex(null);
        setPlayDeckDismissed(false);
        setPlayWitnessMeta(null);
        setEnrichedTraceState(null);
        setAuditResult(null);
        setAuditError(null);
        setAuditLoading(false);
        auditSeqRef.current += 1;

        if (apiClient.fetchModelHealth && response.snapshot.stats.distinctStates > 0) {
          const healthSeq = healthSeqRef.current + 1;
          healthSeqRef.current = healthSeq;
          setModelHealthLoading(true);
          setModelHealthError(null);
          void apiClient
            .fetchModelHealth(response.snapshot.modelId)
            .then((report) => {
              if (healthSeqRef.current === healthSeq && isMountedRef.current) {
                setModelHealth(report);
                setModelHealthLoading(false);
              }
            })
            .catch((healthErr: unknown) => {
              if (healthSeqRef.current === healthSeq && isMountedRef.current) {
                setModelHealth(null);
                setModelHealthError(
                  healthErr instanceof Error ? healthErr.message : String(healthErr),
                );
                setModelHealthLoading(false);
              }
            });
        } else {
          healthSeqRef.current += 1;
          setModelHealth(null);
          setModelHealthError(null);
          setModelHealthLoading(false);
        }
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
          [summaryKey]: {
            status: hasErrorDiag ? "error" : brokenCount > 0 ? "fail" : "pass",
            distinctStates: response.snapshot.stats.distinctStates,
            brokenCount,
          },
        }));
      } catch (err) {
        if (checkSequenceRef.current !== seq || isCancelledError(err)) {
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        setSummaries((prev) => ({
          ...prev,
          [summaryKey]: { ...prev[summaryKey], status: "error" },
        }));
      } finally {
        if (checkSequenceRef.current === seq) {
          setLoading(false);
        }
      }
    },
    [apiClient, layoutGraph],
  );

  const loadFilesForModel = useCallback(
    async (model: DiscoveredModel, seeded?: { path: string; content: string; mtimeMs: number }) => {
      const loadSeq = fileLoadSeqRef.current + 1;
      fileLoadSeqRef.current = loadSeq;

      const initialBuffers: OpenFileBuffer[] = model.files.map((file) => {
        if (seeded && file.path === seeded.path) {
          return {
            path: file.path,
            role: file.role,
            content: seeded.content,
            diskContent: seeded.content,
            mtimeMs: seeded.mtimeMs,
            language: languageForPath(file.path),
          };
        }
        return {
          path: file.path,
          role: file.role,
          content: "",
          diskContent: null,
          mtimeMs: null,
          language: languageForPath(file.path),
        };
      });

      setBuffers(initialBuffers);
      setActiveTabId(seeded?.path ?? model.entryPath);

      if (!apiClient.readFile) {
        return;
      }

      const loaded = await Promise.all(
        model.files.map(async (file): Promise<OpenFileBuffer> => {
          if (seeded && file.path === seeded.path) {
            return {
              path: file.path,
              role: file.role,
              content: seeded.content,
              diskContent: seeded.content,
              mtimeMs: seeded.mtimeMs,
              language: languageForPath(file.path),
            };
          }
          try {
            const res = await apiClient.readFile?.(file.path);
            if (!res) {
              return {
                path: file.path,
                role: file.role,
                content: "",
                diskContent: null,
                mtimeMs: null,
                language: languageForPath(file.path),
              };
            }
            return {
              path: file.path,
              role: file.role,
              content: res.content,
              diskContent: res.content,
              mtimeMs: res.mtimeMs,
              language: languageForPath(file.path),
            };
          } catch {
            return {
              path: file.path,
              role: file.role,
              content: "",
              diskContent: null,
              mtimeMs: null,
              language: languageForPath(file.path),
            };
          }
        }),
      );

      if (fileLoadSeqRef.current !== loadSeq) {
        return;
      }
      setBuffers(loaded);
    },
    [apiClient],
  );

  const openDiscoveredModel = useCallback(
    (model: DiscoveredModel, seeded?: { path: string; content: string; mtimeMs: number }) => {
      clearDebounce();
      sessionSeqRef.current += 1;
      isScratchRef.current = false;
      selectedModelRef.current = model;
      buffersRef.current = [];
      activeProjectionRef.current = undefined;

      setIsScratch(false);
      setSelectedModelId(model.id);
      setSnapshot(null);
      setNodes([]);
      setEdges([]);
      setDiagnostics([]);
      setConflict(null);
      setSaveError(null);
      setSaveStatusMessage(null);
      setSaveAsOpen(false);
      setPromoteOpen(false);
      setCompiledTla(undefined);
      setSelectedInspection(null);
      setActiveTraceInvariant(null);
      setActiveStepIndex(0);
      setProjectionOverridden(false);
      setTlcCrossCheck(null);
      setTlcCrossCheckLoading(false);
      setExternalDeckTrace(null);
      setExternalDeckStepIndex(0);
      playSeqRef.current += 1;
      setPlayActive(false);
      setPlayInitialStates([]);
      setPlaySelectedInitialId(null);
      setPlayHistory([]);
      setPlayCurrentStep(null);
      setPlayError(null);
      setPlayLoading(false);
      setPlayActiveStepIndex(null);
      setPlayDeckDismissed(false);
      setPlayWitnessMeta(null);
      setEnrichedTraceState(null);
      healthSeqRef.current += 1;
      setModelHealth(null);
      setModelHealthError(null);
      setModelHealthLoading(false);
      auditSeqRef.current += 1;
      setAuditResult(null);
      setAuditError(null);
      setAuditLoading(false);

      void loadFilesForModel(model, seeded);

      const req = buildCheckRequest(model, false, [], maxStatesRef.current, timeoutMsRef.current);
      if (req) {
        void executeCheck(req, model.id);
      }
    },
    [clearDebounce, loadFilesForModel, executeCheck],
  );

  // Initial model discovery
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
          openDiscoveredModel(res.models[0]);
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
      clearDebounce();
    };
  }, [apiClient, openDiscoveredModel, clearDebounce]);

  const runCurrentCheck = useCallback(
    (overrideBuffers?: OpenFileBuffer[], overrideProjection?: ProjectionRequest | null) => {
      clearDebounce();
      const targetBuffers = overrideBuffers ?? buffersRef.current;
      const scratch = isScratchRef.current;
      const model = selectedModelRef.current;
      const projection =
        overrideProjection === null
          ? undefined
          : (overrideProjection ?? activeProjectionRef.current);
      const req = buildCheckRequest(
        model,
        scratch,
        targetBuffers,
        maxStatesRef.current,
        timeoutMsRef.current,
        projection,
      );
      if (!req) {
        return;
      }
      const summaryKey = scratch ? SCRATCH_MODEL_ID : (model?.id ?? SCRATCH_MODEL_ID);
      void executeCheck(req, summaryKey);
    },
    [clearDebounce, executeCheck],
  );

  const scheduleDebouncedCheck = useCallback(
    (nextBuffers: OpenFileBuffer[]) => {
      clearDebounce();
      if (!autoRunRef.current) {
        return;
      }
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        runCurrentCheck(nextBuffers);
      }, debounceMs);
    },
    [clearDebounce, debounceMs, runCurrentCheck],
  );

  const activeTrace = useMemo(() => {
    if (!snapshot || !activeTraceInvariant) {
      return null;
    }
    const found = snapshot.invariants.find(
      (inv) => inv.name === activeTraceInvariant && inv.outcome === "broken",
    );
    return found?.counterexample ?? null;
  }, [snapshot, activeTraceInvariant]);

  const baseDeckTrace = useMemo<PlayableTrace | null>(() => {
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
    if (playActive && playHistory.length > 0 && !playDeckDismissed) {
      if (playWitnessMeta) {
        return {
          id: playWitnessMeta.id,
          title: playWitnessMeta.title,
          tone: "witness",
          ...(playWitnessMeta.actors ? { actors: playWitnessMeta.actors } : {}),
          steps: playHistory,
        };
      }
      return {
        id: `play:${snapshot?.modelId ?? "session"}`,
        title: "Play Mode trace",
        tone: "interactive",
        steps: playHistory,
      };
    }
    return null;
  }, [activeTrace, playActive, playHistory, playDeckDismissed, playWitnessMeta, snapshot?.modelId]);

  const deckEnrichKey = useMemo(() => {
    if (!snapshot || !baseDeckTrace) {
      return null;
    }
    const stepSig = baseDeckTrace.steps
      .map((s) => `${s.stepIndex}:${s.concreteStateId}:${s.signature ?? s.action}`)
      .join("|");
    return `${snapshot.modelId}::${baseDeckTrace.id}::${baseDeckTrace.tone}::${stepSig}`;
  }, [snapshot, baseDeckTrace]);

  useEffect(() => {
    if (!snapshot || !baseDeckTrace || !deckEnrichKey || !apiClient.enrichTrace) {
      return;
    }
    if (enrichedTraceState?.key === deckEnrichKey) {
      return;
    }
    const seq = enrichSeqRef.current + 1;
    enrichSeqRef.current = seq;
    void apiClient
      .enrichTrace(snapshot.modelId, baseDeckTrace)
      .then((res) => {
        if (!isMountedRef.current || enrichSeqRef.current !== seq) {
          return;
        }
        setEnrichedTraceState({ key: deckEnrichKey, trace: res.trace });
      })
      .catch(() => {
        // Fall back cleanly to client-side diff narration & derived lanes
      });
  }, [snapshot, baseDeckTrace, deckEnrichKey, apiClient, enrichedTraceState?.key]);

  const effectiveDeckTrace =
    deckEnrichKey && enrichedTraceState?.key === deckEnrichKey
      ? enrichedTraceState.trace
      : baseDeckTrace;

  const effectiveDeckStepIndex = useMemo(() => {
    if (activeTrace) {
      return activeStepIndex;
    }
    if (playActive && playHistory.length > 0) {
      return playActiveStepIndex ?? playHistory.length - 1;
    }
    return 0;
  }, [activeTrace, activeStepIndex, playActive, playHistory.length, playActiveStepIndex]);

  const handleSelectModel = useCallback(
    (modelId: string) => {
      const target = models.find((m) => m.id === modelId);
      if (target) {
        openDiscoveredModel(target);
      }
    },
    [models, openDiscoveredModel],
  );

  const handleNewScratchFlow = useCallback(() => {
    clearDebounce();
    fileLoadSeqRef.current += 1;
    sessionSeqRef.current += 1;
    setIsScratch(true);
    setSelectedModelId(null);
    setSnapshot(null);
    setNodes([]);
    setEdges([]);
    setDiagnostics([]);
    setConflict(null);
    setSaveError(null);
    setSaveStatusMessage("Unsaved scratch flow");
    setSaveAsOpen(false);
    setCompiledTla(undefined);
    setSelectedInspection(null);
    setActiveTraceInvariant(null);
    setActiveStepIndex(0);
    setProjectionOverridden(false);
    activeProjectionRef.current = undefined;

    const scratchBuffers: OpenFileBuffer[] = [
      {
        path: SCRATCH_ENTRY_PATH,
        role: "entry",
        content: SCRATCH_STARTER_SOURCE,
        diskContent: null,
        mtimeMs: null,
        language: "typescript",
      },
    ];
    buffersRef.current = scratchBuffers;
    isScratchRef.current = true;
    selectedModelRef.current = null;

    setBuffers(scratchBuffers);
    setActiveTabId(SCRATCH_ENTRY_PATH);

    const req = buildCheckRequest(
      null,
      true,
      scratchBuffers,
      maxStatesRef.current,
      timeoutMsRef.current,
    );
    if (req) {
      void executeCheck(req, SCRATCH_MODEL_ID);
    }
  }, [clearDebounce, executeCheck]);

  const handleChangeValue = useCallback(
    (nextValue: string) => {
      const currentTab = activeTabIdRef.current;
      if (currentTab === COMPILED_TLA_TAB_ID) {
        return;
      }
      const nextBuffers = buffersRef.current.map((buf) =>
        buf.path === currentTab ? { ...buf, content: nextValue } : buf,
      );
      buffersRef.current = nextBuffers;
      setBuffers(nextBuffers);
      setSaveStatusMessage(null);
      setSaveError(null);
      scheduleDebouncedCheck(nextBuffers);
    },
    [scheduleDebouncedCheck],
  );

  const handleRevert = useCallback(() => {
    const currentTab = activeTabIdRef.current;
    if (currentTab === COMPILED_TLA_TAB_ID) {
      return;
    }
    const target = buffersRef.current.find((b) => b.path === currentTab);
    if (!target || target.diskContent === null || target.content === target.diskContent) {
      return;
    }
    const restoredContent = target.diskContent;
    const nextBuffers = buffersRef.current.map((buf) =>
      buf.path === currentTab ? { ...buf, content: restoredContent } : buf,
    );
    buffersRef.current = nextBuffers;
    setBuffers(nextBuffers);
    setConflict(null);
    setSaveError(null);
    setSaveStatusMessage("Reverted");

    if (autoRunRef.current) {
      runCurrentCheck(nextBuffers);
    }
  }, [runCurrentCheck]);

  const handleSave = useCallback(async () => {
    const currentTab = activeTabIdRef.current;
    if (currentTab === COMPILED_TLA_TAB_ID) {
      return;
    }
    const target = buffersRef.current.find((b) => b.path === currentTab);
    if (!target) {
      return;
    }

    if (isScratchRef.current || target.diskContent === null) {
      setSaveError(null);
      setSaveAsOpen(true);
      return;
    }

    if (target.content === target.diskContent) {
      return;
    }

    if (!apiClient.saveFile) {
      setSaveError("Saving files is unavailable in this client.");
      return;
    }

    const saveSession = sessionSeqRef.current;
    setSaving(true);
    setSaveError(null);
    setConflict(null);

    try {
      const saved = await apiClient.saveFile({
        path: target.path,
        content: target.content,
        expectedMtimeMs: target.mtimeMs,
      });
      if (!isMountedRef.current || sessionSeqRef.current !== saveSession) {
        return;
      }

      const nextBuffers = buffersRef.current.map((buf) =>
        buf.path === target.path
          ? { ...buf, diskContent: target.content, mtimeMs: saved.mtimeMs }
          : buf,
      );
      buffersRef.current = nextBuffers;
      setBuffers(nextBuffers);
      setSaveStatusMessage("Saved");
    } catch (err) {
      if (!isMountedRef.current || sessionSeqRef.current !== saveSession) {
        return;
      }
      if (err instanceof FileConflictClientError) {
        setConflict(err.conflict);
      } else {
        setSaveError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (isMountedRef.current && sessionSeqRef.current === saveSession) {
        setSaving(false);
      }
    }
  }, [apiClient]);

  const handleReloadFromDisk = useCallback(() => {
    if (!conflict) {
      return;
    }
    const nextBuffers = buffersRef.current.map((buf) =>
      buf.path === conflict.path
        ? {
            ...buf,
            content: conflict.diskContent,
            diskContent: conflict.diskContent,
            mtimeMs: conflict.diskMtimeMs,
          }
        : buf,
    );
    buffersRef.current = nextBuffers;
    setBuffers(nextBuffers);
    setConflict(null);
    setSaveError(null);
    setSaveStatusMessage("Reloaded from disk");

    if (autoRunRef.current) {
      runCurrentCheck(nextBuffers);
    }
  }, [conflict, runCurrentCheck]);

  const handleForceOverwrite = useCallback(async () => {
    if (!conflict || !apiClient.saveFile) {
      return;
    }
    const target = buffersRef.current.find((b) => b.path === conflict.path);
    if (!target) {
      return;
    }

    const saveSession = sessionSeqRef.current;
    setSaving(true);
    setSaveError(null);

    try {
      const saved = await apiClient.saveFile({
        path: target.path,
        content: target.content,
        force: true,
      });
      if (!isMountedRef.current || sessionSeqRef.current !== saveSession) {
        return;
      }
      const nextBuffers = buffersRef.current.map((buf) =>
        buf.path === target.path
          ? { ...buf, diskContent: target.content, mtimeMs: saved.mtimeMs }
          : buf,
      );
      buffersRef.current = nextBuffers;
      setBuffers(nextBuffers);
      setConflict(null);
      setSaveStatusMessage("Saved (overwrote disk)");
    } catch (err) {
      if (!isMountedRef.current || sessionSeqRef.current !== saveSession) {
        return;
      }
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      if (isMountedRef.current && sessionSeqRef.current === saveSession) {
        setSaving(false);
      }
    }
  }, [conflict, apiClient]);

  const handleConfirmSaveAs = useCallback(
    async (targetPath: string) => {
      if (!apiClient.saveFile) {
        setSaveError("Saving files is unavailable in this client.");
        return;
      }
      const currentTab = activeTabIdRef.current;
      const target = buffersRef.current.find((b) => b.path === currentTab) ?? buffersRef.current[0];
      if (!target) {
        return;
      }

      const saveSession = sessionSeqRef.current;
      setSaving(true);
      setSaveError(null);
      setConflict(null);

      try {
        const saved = await apiClient.saveFile({
          path: targetPath,
          content: target.content,
          create: true,
        });
        if (!isMountedRef.current || sessionSeqRef.current !== saveSession) {
          return;
        }

        setSaveAsOpen(false);

        const refreshed = await apiClient.fetchModels();
        if (!isMountedRef.current) {
          return;
        }
        setModels(refreshed.models);
        if (sessionSeqRef.current !== saveSession) {
          return;
        }

        const matchedModel = refreshed.models.find(
          (m) => m.entryPath === saved.path || m.files.some((f) => f.path === saved.path),
        );

        if (matchedModel) {
          openDiscoveredModel(matchedModel, {
            path: saved.path,
            content: target.content,
            mtimeMs: saved.mtimeMs,
          });
          setSaveStatusMessage("Saved");
        } else {
          setIsScratch(false);
          const nextBuffers = buffersRef.current.map((buf) =>
            buf.path === target.path
              ? {
                  ...buf,
                  path: saved.path,
                  diskContent: target.content,
                  mtimeMs: saved.mtimeMs,
                  language: languageForPath(saved.path),
                }
              : buf,
          );
          buffersRef.current = nextBuffers;
          setBuffers(nextBuffers);
          setActiveTabId(saved.path);
          setSaveStatusMessage("Saved");
        }
      } catch (err) {
        if (!isMountedRef.current || sessionSeqRef.current !== saveSession) {
          return;
        }
        setSaveError(err instanceof Error ? err.message : String(err));
      } finally {
        if (isMountedRef.current && sessionSeqRef.current === saveSession) {
          setSaving(false);
        }
      }
    },
    [apiClient, openDiscoveredModel],
  );

  // Global keyboard shortcuts: Cmd/Ctrl+S, Cmd/Ctrl+Enter, Cmd/Ctrl+K, and Cmd/Ctrl+B
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || !(event.metaKey || event.ctrlKey)) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const key = event.key.toLowerCase();
      if (key === "k" && !event.shiftKey && target?.closest('[data-slot="model-picker-dialog"]')) {
        event.preventDefault();
        setModelPickerOpen(false);
        return;
      }
      const inNonEditorInput =
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          (target.tagName === "TEXTAREA" && !target.closest('[data-slot="editor-surface"]')));
      if (inNonEditorInput) {
        return;
      }
      if (key === "s") {
        event.preventDefault();
        void handleSave();
      } else if (event.key === "Enter") {
        event.preventDefault();
        runCurrentCheck();
      } else if (key === "k" && !event.shiftKey) {
        event.preventDefault();
        setModelPickerOpen((prev) => !prev);
      } else if (key === "b" && !event.shiftKey) {
        event.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, runCurrentCheck]);

  // Resizable split divider drag handler
  const handleDividerPointerDown = useCallback((event: ReactPointerEvent<HTMLHRElement>) => {
    event.preventDefault();
    const container = splitContainerRef.current;
    if (!container) {
      return;
    }

    activeDragCleanupRef.current?.();

    const onPointerMove = (moveEvent: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) {
        return;
      }
      const nextPct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setEditorWidthPct(clampEditorWidth(nextPct));
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      if (activeDragCleanupRef.current === cleanup) {
        activeDragCleanupRef.current = null;
      }
    };

    activeDragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
  }, []);

  const handleDividerKeyDown = useCallback((event: ReactKeyboardEvent<HTMLHRElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setEditorWidthPct((prev) => clampEditorWidth(prev - 2));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setEditorWidthPct((prev) => clampEditorWidth(prev + 2));
    }
  }, []);

  const showCompiledTlaTab = isScratch || selectedModel?.sourceKind === "tla-ts";

  const tabs = useMemo<EditorTab[]>(() => {
    const fileTabs: EditorTab[] = buffers.map((buf) => ({
      id: buf.path,
      label: basenameOf(buf.path),
      path: buf.path,
      language: buf.language,
      dirty: isScratch || (buf.diskContent !== null && buf.content !== buf.diskContent),
      readOnly: false,
    }));
    if (showCompiledTlaTab && fileTabs.length > 0) {
      fileTabs.push({
        id: COMPILED_TLA_TAB_ID,
        label: "Compiled TLA+",
        path: COMPILED_TLA_TAB_ID,
        language: "tla",
        dirty: false,
        readOnly: true,
      });
    }
    return fileTabs;
  }, [buffers, isScratch, showCompiledTlaTab]);

  const activeBuffer = useMemo(
    () => buffers.find((buf) => buf.path === activeTabId) ?? null,
    [buffers, activeTabId],
  );

  const isViewingCompiledTla = activeTabId === COMPILED_TLA_TAB_ID && showCompiledTlaTab;

  const activeValue = isViewingCompiledTla
    ? (compiledTla ?? "\\* Run model check to inspect compiled TLA+ output.")
    : (activeBuffer?.content ?? "");

  const activeLanguage: EditorLanguage = isViewingCompiledTla
    ? "tla"
    : (activeBuffer?.language ?? "typescript");

  const editorFiles = useMemo<EditorFileDocument[]>(() => {
    const docs: EditorFileDocument[] = buffers.map((buf) => ({
      path: buf.path,
      content: buf.content,
      language: buf.language,
      readOnly: false,
    }));
    if (showCompiledTlaTab) {
      docs.push({
        path: COMPILED_TLA_TAB_ID,
        content: compiledTla ?? "\\* Run model check to inspect compiled TLA+ output.",
        language: "tla",
        readOnly: true,
      });
    }
    return docs;
  }, [buffers, showCompiledTlaTab, compiledTla]);

  const activeTabIsDirty = Boolean(
    activeBuffer &&
      (isScratch ||
        (activeBuffer.diskContent !== null && activeBuffer.content !== activeBuffer.diskContent)),
  );
  const canSave = !isViewingCompiledTla && Boolean(activeBuffer) && activeTabIsDirty;
  const canRevert =
    !isViewingCompiledTla &&
    Boolean(
      activeBuffer &&
        activeBuffer.diskContent !== null &&
        activeBuffer.content !== activeBuffer.diskContent,
    );

  const saveAsDefaultPath = isScratch
    ? SCRATCH_ENTRY_PATH
    : (activeBuffer?.path ?? SCRATCH_ENTRY_PATH);

  const hasActiveModel = isScratch || Boolean(selectedModel);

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
      if ((!selectedModelId && !isScratch) || !snapshot) {
        return;
      }
      const currentSelected =
        snapshot.projection.mode === "variables" ? snapshot.projection.activeVariables : [];
      const nextSelected = currentSelected.includes(varName)
        ? currentSelected.filter((v) => v !== varName)
        : [...currentSelected, varName];

      if (nextSelected.length > 0) {
        setProjectionOverridden(true);
        runCurrentCheck(undefined, {
          mode: "variables",
          variables: nextSelected,
        });
        return;
      }

      setProjectionOverridden(false);
      if (hasViewFile) {
        runCurrentCheck(undefined, { mode: "view" });
      } else {
        runCurrentCheck(undefined, null);
      }
    },
    [selectedModelId, isScratch, snapshot, hasViewFile, runCurrentCheck],
  );

  const handleResetProjection = useCallback(() => {
    if (!selectedModelId && !isScratch) {
      return;
    }
    setProjectionOverridden(false);
    runCurrentCheck(undefined, hasViewFile ? { mode: "view" } : null);
  }, [selectedModelId, isScratch, hasViewFile, runCurrentCheck]);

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

  const handleArchitectDraftChecked = useCallback(
    async (draft: ArchitectDraftCheckResult) => {
      const laidOut = await layoutGraph(draft.snapshot);
      if (!isMountedRef.current) {
        return;
      }
      setSnapshot(draft.snapshot);
      setCompiledTla(draft.compiledTla);
      setNodes(laidOut.nodes);
      setEdges(laidOut.edges);
      setDiagnostics(draft.diagnostics);
      setSelectedInspection(null);
      setActiveTraceInvariant(null);
      setActiveStepIndex(0);
      setExternalDeckTrace(null);
      if (draft.health) {
        setModelHealth(draft.health);
      }
    },
    [layoutGraph],
  );

  const handleArchitectFilesWritten = useCallback(async () => {
    try {
      const refreshed = await apiClient.fetchModels();
      if (isMountedRef.current) {
        setModels(refreshed.models);
      }
    } catch {
      // Ignore refresh failures cleanly
    }
  }, [apiClient]);

  const currentModelKey = isScratch ? SCRATCH_MODEL_ID : (selectedModelId ?? "");
  const leftPaneTabRef = useRef(leftPaneTab);
  leftPaneTabRef.current = leftPaneTab;
  const layoutModeRef = useRef(layoutMode);
  layoutModeRef.current = layoutMode;
  const playActiveRef = useRef(playActive);
  playActiveRef.current = playActive;
  const currentModelKeyRef = useRef(currentModelKey);
  currentModelKeyRef.current = currentModelKey;

  const shouldApplyArchitectDraftLive = useCallback((turnStartModelKey: string | null) => {
    if (
      leftPaneTabRef.current !== "architect" ||
      layoutModeRef.current !== "split" ||
      playActiveRef.current
    ) {
      return false;
    }
    if (turnStartModelKey === null) {
      return true;
    }
    return currentModelKeyRef.current === turnStartModelKey;
  }, []);

  const architectController = useArchitectController({
    apiClient,
    currentModelKey,
    shouldApplyDraftLive: shouldApplyArchitectDraftLive,
    onApplyDraft: (draft) => {
      void handleArchitectDraftChecked(draft);
    },
    onFilesWritten: () => {
      void handleArchitectFilesWritten();
    },
  });

  const architectStatus: "idle" | "running" | "draft_ready" = architectController.streaming
    ? "running"
    : architectController.pendingDraft
      ? "draft_ready"
      : "idle";

  const handleJumpToArchitect = useCallback(() => {
    setLeftPaneTab("architect");
    setLayoutMode("split");
  }, []);

  const { viewPendingDraft } = architectController;
  const handleViewArchitectDraft = useCallback(() => {
    setPlayActive(false);
    setLeftPaneTab("architect");
    setLayoutMode("split");
    setSelectedInspection(null);
    setActiveTraceInvariant(null);
    setActiveStepIndex(0);
    setExternalDeckTrace(null);
    viewPendingDraft();
  }, [viewPendingDraft]);

  const handleRunTlcCrossCheck = useCallback(async () => {
    if (snapshot?.sourceKind !== "tla" || !apiClient.runTlcCrossCheck) {
      return;
    }
    setTlcCrossCheckLoading(true);
    try {
      const res = await apiClient.runTlcCrossCheck(snapshot.modelId);
      if (isMountedRef.current) {
        setTlcCrossCheck(res);
      }
    } catch (err) {
      if (isMountedRef.current) {
        setTlcCrossCheck({
          modelId: snapshot.modelId,
          status: "error",
          comparison: "error",
          tlaTsDistinctStates: snapshot.stats.distinctStates,
          tlaTsBrokenInvariants: [],
          tlcBrokenInvariants: [],
          mismatchReasons: [],
          diagnostic: err instanceof Error ? err.message : String(err),
          durationMs: 0,
        });
      }
    } finally {
      if (isMountedRef.current) {
        setTlcCrossCheckLoading(false);
      }
    }
  }, [snapshot, apiClient]);

  const handleOpenExternalTrace = useCallback((trace: PlayableTrace, initialStep = 0) => {
    setActiveTraceInvariant(null);
    setPlayDeckDismissed(false);
    setExternalDeckTrace(trace);
    setExternalDeckStepIndex(initialStep);
  }, []);

  const handleSelectDeckStep = useCallback(
    (stepIndex: number) => {
      if (activeTrace) {
        setActiveStepIndex(stepIndex);
        return;
      }
      if (playActive) {
        setPlayActiveStepIndex(stepIndex);
      }
    },
    [activeTrace, playActive],
  );

  const handleCloseDeck = useCallback(() => {
    if (activeTrace) {
      handleCloseTrace();
      return;
    }
    if (playActive) {
      setPlayDeckDismissed(true);
    }
  }, [activeTrace, playActive, handleCloseTrace]);

  const loadPlayStep = useCallback(
    async (modelId: string, stateId: string) => {
      if (!apiClient.fetchPlayStep) {
        setPlayError("Play Mode step endpoint is not configured.");
        return null;
      }
      const seq = playSeqRef.current + 1;
      playSeqRef.current = seq;
      setPlayLoading(true);
      setPlayError(null);
      try {
        const detail = await apiClient.fetchPlayStep(modelId, stateId);
        if (!isMountedRef.current || playSeqRef.current !== seq) {
          return null;
        }
        setPlayCurrentStep(detail);
        setPlayLoading(false);
        return detail;
      } catch (err) {
        if (!isMountedRef.current || playSeqRef.current !== seq) {
          return null;
        }
        setPlayError(err instanceof Error ? err.message : String(err));
        setPlayLoading(false);
        return null;
      }
    },
    [apiClient],
  );

  const startPlayAtInitial = useCallback(
    async (modelId: string, preferredStateId?: string) => {
      if (!apiClient.fetchPlayInitial || !apiClient.fetchPlayStep) {
        setPlayError("Play Mode endpoints are not configured.");
        return;
      }
      const seq = playSeqRef.current + 1;
      playSeqRef.current = seq;
      setPlayActive(true);
      setPlayLoading(true);
      setPlayError(null);
      setPlayActiveStepIndex(null);
      setPlayDeckDismissed(false);
      setPlayWitnessMeta(null);
      setActiveTraceInvariant(null);

      try {
        const initialRes = await apiClient.fetchPlayInitial(modelId);
        if (!isMountedRef.current || playSeqRef.current !== seq) {
          return;
        }
        setPlayInitialStates(initialRes.initialStates);
        const chosen =
          (preferredStateId
            ? initialRes.initialStates.find((s) => s.stateId === preferredStateId)
            : undefined) ?? initialRes.initialStates[0];

        if (!chosen) {
          setPlaySelectedInitialId(null);
          setPlayHistory([]);
          setPlayCurrentStep(null);
          setPlayError(
            initialRes.truncated
              ? "No initial states indexed (exploration was truncated)."
              : "No initial states available for Play Mode.",
          );
          setPlayLoading(false);
          return;
        }

        setPlaySelectedInitialId(chosen.stateId);
        setPlayHistory([
          {
            stepIndex: 0,
            action: "Init",
            signature: "Init",
            label: "Initial state",
            quotientNodeId: chosen.bucketId,
            concreteStateId: chosen.stateId,
            vars: chosen.vars,
            changedVars: [],
          },
        ]);

        const detail = await apiClient.fetchPlayStep(modelId, chosen.stateId);
        if (!isMountedRef.current || playSeqRef.current !== seq) {
          return;
        }
        setPlayCurrentStep(detail);
        setPlayLoading(false);
      } catch (err) {
        if (!isMountedRef.current || playSeqRef.current !== seq) {
          return;
        }
        setPlayError(err instanceof Error ? err.message : String(err));
        setPlayLoading(false);
      }
    },
    [apiClient],
  );

  const handleTogglePlayMode = useCallback(() => {
    if (playActive) {
      playSeqRef.current += 1;
      setPlayActive(false);
      setPlayError(null);
      return;
    }
    if (!snapshot) {
      return;
    }
    void startPlayAtInitial(snapshot.modelId);
  }, [playActive, snapshot, startPlayAtInitial]);

  const handleSelectInitialState = useCallback(
    (stateId: string) => {
      if (!snapshot) {
        return;
      }
      const chosen = playInitialStates.find((s) => s.stateId === stateId);
      setPlaySelectedInitialId(stateId);
      setPlayActiveStepIndex(null);
      setPlayDeckDismissed(false);
      setPlayWitnessMeta(null);
      if (chosen) {
        setPlayHistory([
          {
            stepIndex: 0,
            action: "Init",
            signature: "Init",
            label: "Initial state",
            quotientNodeId: chosen.bucketId,
            concreteStateId: chosen.stateId,
            vars: chosen.vars,
            changedVars: [],
          },
        ]);
      }
      void loadPlayStep(snapshot.modelId, stateId);
    },
    [snapshot, playInitialStates, loadPlayStep],
  );

  const handleTakePlayAction = useCallback(
    (transition: ConcreteActionTransition) => {
      if (!snapshot || !playCurrentStep) {
        return;
      }
      const nextStepIndex = playHistory.length;
      const nextVars: Record<string, unknown> = { ...playCurrentStep.vars };
      for (const [key, diff] of Object.entries(transition.previewDiff)) {
        nextVars[key] = diff.after;
      }
      const nextEntry: PlayableTraceStep = {
        stepIndex: nextStepIndex,
        action: transition.action,
        signature: transition.signature,
        label: transition.label,
        actor: transition.actor,
        quotientNodeId: transition.toBucketId,
        concreteStateId: transition.toStateId,
        vars: nextVars,
        changedVars: transition.changedVars,
      };
      setPlayHistory((prev) => [...prev, nextEntry]);
      setPlayActiveStepIndex(null);
      setPlayDeckDismissed(false);
      setPlayWitnessMeta(null);
      void loadPlayStep(snapshot.modelId, transition.toStateId);
    },
    [snapshot, playCurrentStep, playHistory.length, loadPlayStep],
  );

  const handlePlayJumpToStep = useCallback(
    (stepIndex: number) => {
      if (!snapshot) {
        return;
      }
      const target = playHistory[stepIndex];
      if (!target) {
        return;
      }
      setPlayHistory((prev) => prev.slice(0, stepIndex + 1));
      setPlayActiveStepIndex(null);
      setPlayWitnessMeta(null);
      void loadPlayStep(snapshot.modelId, target.concreteStateId);
    },
    [snapshot, playHistory, loadPlayStep],
  );

  const handlePlayUndo = useCallback(() => {
    if (playHistory.length <= 1) {
      return;
    }
    handlePlayJumpToStep(playHistory.length - 2);
  }, [playHistory.length, handlePlayJumpToStep]);

  const handlePlayReset = useCallback(() => {
    if (!snapshot) {
      return;
    }
    void startPlayAtInitial(snapshot.modelId, playSelectedInitialId ?? undefined);
  }, [snapshot, playSelectedInitialId, startPlayAtInitial]);

  const startPlayWithWitness = useCallback(
    async (request: { targetBucketId?: string; targetStateId?: string }) => {
      if (!snapshot || !apiClient.findWitness || !apiClient.fetchPlayStep) {
        return;
      }
      const seq = playSeqRef.current + 1;
      playSeqRef.current = seq;
      setPlayActive(true);
      setPlayLoading(true);
      setPlayError(null);
      setPlayActiveStepIndex(null);
      setPlayDeckDismissed(false);
      setActiveTraceInvariant(null);

      try {
        const [initialRes, witnessRes] = await Promise.all([
          apiClient.fetchPlayInitial
            ? apiClient.fetchPlayInitial(snapshot.modelId)
            : Promise.resolve(null),
          apiClient.findWitness(snapshot.modelId, request),
        ]);
        if (!isMountedRef.current || playSeqRef.current !== seq) {
          return;
        }
        if (initialRes) {
          setPlayInitialStates(initialRes.initialStates);
        }
        if (!witnessRes.found || !witnessRes.trace || witnessRes.trace.steps.length === 0) {
          setPlayHistory([]);
          setPlayCurrentStep(null);
          setPlayWitnessMeta(null);
          setPlayError(witnessRes.reason ?? "No witness path found.");
          setPlayLoading(false);
          return;
        }
        const steps = witnessRes.trace.steps;
        setPlaySelectedInitialId(steps[0].concreteStateId);
        setPlayHistory(steps);
        setPlayWitnessMeta({
          id: witnessRes.trace.id,
          title: witnessRes.trace.title,
          ...(witnessRes.trace.actors ? { actors: witnessRes.trace.actors } : {}),
        });
        const endStep = steps[steps.length - 1];
        const detail = await apiClient.fetchPlayStep(snapshot.modelId, endStep.concreteStateId);
        if (!isMountedRef.current || playSeqRef.current !== seq) {
          return;
        }
        setPlayCurrentStep(detail);
        setPlayLoading(false);
      } catch (err) {
        if (!isMountedRef.current || playSeqRef.current !== seq) {
          return;
        }
        setPlayError(err instanceof Error ? err.message : String(err));
        setPlayLoading(false);
      }
    },
    [snapshot, apiClient],
  );

  const handleWalkShortestPath = useCallback(
    (bucketId: string) => {
      void startPlayWithWitness({ targetBucketId: bucketId });
    },
    [startPlayWithWitness],
  );

  const handlePlayFromState = useCallback(
    (stateId: string) => {
      void startPlayWithWitness({ targetStateId: stateId });
    },
    [startPlayWithWitness],
  );

  const handleShowWitnessTrace = useCallback(
    (target: { targetBucketId?: string; targetStateId?: string }) => {
      void startPlayWithWitness(target);
    },
    [startPlayWithWitness],
  );

  const handleRunVacuityAudit = useCallback(() => {
    if (!snapshot || !apiClient.runVacuityAudit) {
      return;
    }
    const seq = auditSeqRef.current + 1;
    auditSeqRef.current = seq;
    setAuditLoading(true);
    setAuditError(null);

    void apiClient
      .runVacuityAudit(snapshot.modelId)
      .then((result) => {
        if (auditSeqRef.current === seq && isMountedRef.current) {
          setAuditResult(result);
          setAuditLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (auditSeqRef.current === seq && isMountedRef.current) {
          setAuditError(err instanceof Error ? err.message : String(err));
          setAuditLoading(false);
        }
      });
  }, [snapshot, apiClient]);

  const playModeCanvasState = useMemo<PlayModeCanvasState>(
    () => ({
      active: playActive,
      initialStates: playInitialStates,
      selectedInitialStateId: playSelectedInitialId,
      history: playHistory,
      currentStep: playCurrentStep,
      loading: playLoading,
      error: playError,
      onSelectInitialState: handleSelectInitialState,
      onTakeAction: handleTakePlayAction,
      onUndo: handlePlayUndo,
      onJumpToStep: handlePlayJumpToStep,
      onReset: handlePlayReset,
      onClose: handleTogglePlayMode,
    }),
    [
      playActive,
      playInitialStates,
      playSelectedInitialId,
      playHistory,
      playCurrentStep,
      playLoading,
      playError,
      handleSelectInitialState,
      handleTakePlayAction,
      handlePlayUndo,
      handlePlayJumpToStep,
      handlePlayReset,
      handleTogglePlayMode,
    ],
  );

  const activeModelSummaryKey = isScratch ? SCRATCH_MODEL_ID : selectedModel?.id;
  const activeModelStatus = activeModelSummaryKey
    ? (summaries[activeModelSummaryKey]?.status ?? "idle")
    : "idle";
  const activeModelTitle = isScratch ? "Scratch flow" : (selectedModel?.title ?? "Select a model");

  return (
    <div
      data-slot="flow-studio-shell"
      className="bg-paper text-ink flex h-full w-full overflow-hidden"
    >
      <ModelSidebar
        models={models}
        selectedModelId={isScratch ? null : selectedModelId}
        isScratch={isScratch}
        collapsed={sidebarCollapsed}
        modelPickerOpen={modelPickerOpen}
        summaries={summaries}
        snapshot={snapshot}
        loading={loading}
        activeTraceInvariant={activeTraceInvariant}
        hasViewFile={hasViewFile}
        isProjectionOverridden={projectionOverridden}
        modelHealth={modelHealth}
        modelHealthLoading={modelHealthLoading}
        modelHealthError={modelHealthError}
        auditResult={auditResult}
        auditLoading={auditLoading}
        auditError={auditError}
        onOpenModelPicker={() => setModelPickerOpen(true)}
        onSelectInvariant={handleSelectInvariant}
        onToggleVariable={handleToggleVariable}
        onResetProjection={handleResetProjection}
        onShowWitnessTrace={handleShowWitnessTrace}
        onRunVacuityAudit={apiClient.runVacuityAudit ? handleRunVacuityAudit : undefined}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <WorkspaceToolbar
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
          activeModelTitle={activeModelTitle}
          activeModelStatus={activeModelStatus}
          modelPickerOpen={modelPickerOpen}
          onOpenModelPicker={() => setModelPickerOpen(true)}
          autoRun={autoRun}
          onToggleAutoRun={() => setAutoRun((prev) => !prev)}
          onRunCheck={() => runCurrentCheck()}
          loading={loading}
          hasActiveModel={hasActiveModel}
          maxStates={maxStates}
          timeoutMs={timeoutMs}
          onChangeMaxStates={(next) => {
            maxStatesRef.current = next;
            setMaxStates(next);
          }}
          onChangeTimeoutMs={(next) => {
            timeoutMsRef.current = next;
            setTimeoutMs(next);
          }}
          layoutMode={layoutMode}
          onChangeLayoutMode={setLayoutMode}
          playMode={playActive}
          onTogglePlayMode={handleTogglePlayMode}
          canPromoteToTdd={Boolean(snapshot && !loading)}
          onPromoteToTdd={apiClient.generateTddKit ? () => setPromoteOpen(true) : undefined}
          truncated={snapshot?.stats.truncated}
          capReason={snapshot?.stats.capReason}
          distinctStates={snapshot?.stats.distinctStates}
          architectStatus={architectStatus}
          onJumpToArchitect={handleJumpToArchitect}
          onViewArchitectDraft={handleViewArchitectDraft}
        />

        <div
          ref={splitContainerRef}
          data-slot="workspace-panes"
          data-layout-mode={layoutMode}
          className="flex min-h-0 flex-1 overflow-hidden"
        >
          {layoutMode !== "graph" ? (
            <div
              data-slot="editor-pane-wrapper"
              style={layoutMode === "split" ? { width: `${editorWidthPct}%` } : undefined}
              className={
                layoutMode === "split"
                  ? "flex h-full min-w-0 shrink-0 flex-col overflow-hidden"
                  : "flex h-full min-w-0 flex-1 flex-col overflow-hidden"
              }
            >
              <div
                data-slot="left-pane-mode-tabs"
                className="border-rule bg-paper-2 flex shrink-0 items-center justify-between gap-2 border-b px-2 py-1"
              >
                <div
                  role="tablist"
                  aria-label="Left workspace mode"
                  className="flex items-center gap-1"
                >
                  {(["code", "architect"] as const).map((tab) => {
                    const selected = leftPaneTab === tab;
                    const showRunning = tab === "architect" && architectStatus === "running";
                    const showDraftReady = tab === "architect" && architectStatus === "draft_ready";
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setLeftPaneTab(tab)}
                        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-[background-color,border-color,color] duration-150 ${
                          selected
                            ? "border-accent-border bg-accent-wash text-ink"
                            : "text-graphite hover:text-ink border-transparent"
                        }`}
                      >
                        <span>{tab === "code" ? "Code" : "Architect"}</span>
                        {showRunning ? (
                          <span
                            data-slot="architect-tab-running-indicator"
                            className="text-accent flex items-center gap-1 text-xs font-medium"
                          >
                            <span
                              aria-hidden="true"
                              className="bg-accent inline-block h-1.5 w-1.5 rounded-full motion-safe:animate-pulse"
                            />
                            <span className="sr-only">Running</span>
                          </span>
                        ) : null}
                        {showDraftReady ? (
                          <span
                            data-slot="architect-tab-draft-ready-indicator"
                            className="text-accent flex items-center gap-1 text-xs font-medium"
                          >
                            <span
                              aria-hidden="true"
                              className="bg-accent inline-block h-1.5 w-1.5 rounded-full"
                            />
                            <span className="sr-only">Draft ready</span>
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {architectStatus === "draft_ready" ? (
                  <button
                    type="button"
                    onClick={handleViewArchitectDraft}
                    data-slot="architect-tab-draft-ready-button"
                    className="border-accent-border bg-accent-wash text-accent hover:border-accent flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[border-color,background-color] duration-150"
                  >
                    <span
                      aria-hidden="true"
                      className="bg-accent inline-block h-1.5 w-1.5 rounded-full"
                    />
                    <span>Draft ready — View</span>
                  </button>
                ) : null}
              </div>

              <div className="min-h-0 flex-1 overflow-hidden">
                {leftPaneTab === "architect" ? (
                  <FlowArchitectPane controller={architectController} />
                ) : (
                  <CodeEditorPane
                    tabs={tabs}
                    activeTabId={activeTabId}
                    activeValue={activeValue}
                    activeLanguage={activeLanguage}
                    activeReadOnly={isViewingCompiledTla}
                    editorFiles={editorFiles}
                    diagnostics={diagnostics}
                    isScratch={isScratch}
                    canSave={canSave}
                    canRevert={canRevert}
                    saving={saving}
                    saveStatusMessage={saveStatusMessage}
                    saveError={saveError}
                    conflict={conflict}
                    saveAsOpen={saveAsOpen}
                    saveAsDefaultPath={saveAsDefaultPath}
                    onSelectTab={setActiveTabId}
                    onChangeValue={handleChangeValue}
                    onSave={() => void handleSave()}
                    onRevert={handleRevert}
                    onNewScratchFlow={handleNewScratchFlow}
                    onOpenSaveAs={() => {
                      setSaveError(null);
                      setSaveAsOpen(true);
                    }}
                    onCloseSaveAs={() => {
                      setSaveError(null);
                      setSaveAsOpen(false);
                    }}
                    onConfirmSaveAs={(targetPath) => void handleConfirmSaveAs(targetPath)}
                    onReloadFromDisk={handleReloadFromDisk}
                    onForceOverwrite={() => void handleForceOverwrite()}
                    onRunCheck={() => runCurrentCheck()}
                    EditorSurface={EditorSurface}
                  />
                )}
              </div>
            </div>
          ) : null}

          {layoutMode === "split" ? (
            <hr
              aria-orientation="vertical"
              aria-label="Resize editor and graph panes"
              aria-valuemin={MIN_EDITOR_WIDTH_PCT}
              aria-valuemax={MAX_EDITOR_WIDTH_PCT}
              aria-valuenow={Math.round(editorWidthPct)}
              tabIndex={0}
              data-slot="pane-resizer"
              onPointerDown={handleDividerPointerDown}
              onKeyDown={handleDividerKeyDown}
              className="border-rule bg-paper-2 hover:bg-accent-wash focus-visible:bg-accent-wash m-0 h-full w-1.5 shrink-0 cursor-col-resize border-0 border-x transition-[background-color] duration-150"
            />
          ) : null}

          {layoutMode !== "code" ? (
            <div
              data-slot="graph-pane-wrapper"
              className="flex h-full min-w-0 flex-1 flex-col overflow-hidden"
            >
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
                deckTrace={externalDeckTrace ?? effectiveDeckTrace}
                deckActiveStepIndex={
                  externalDeckTrace ? externalDeckStepIndex : effectiveDeckStepIndex
                }
                playMode={playModeCanvasState}
                onRecheck={() => runCurrentCheck()}
                onSelectNode={handleSelectNode}
                onSelectEdge={handleSelectEdge}
                onCloseInspection={handleCloseInspection}
                onSelectTraceStep={setActiveStepIndex}
                onCloseTrace={handleCloseTrace}
                onSelectDeckStep={
                  externalDeckTrace ? setExternalDeckStepIndex : handleSelectDeckStep
                }
                onCloseDeck={externalDeckTrace ? () => setExternalDeckTrace(null) : handleCloseDeck}
                onInspectInvariant={handleInspectInvariantByName}
                onWalkShortestPath={handleWalkShortestPath}
                onPlayFromState={handlePlayFromState}
                tlcCrossCheck={tlcCrossCheck}
                tlcCrossCheckLoading={tlcCrossCheckLoading}
                onRunTlcCrossCheck={
                  apiClient.runTlcCrossCheck ? () => void handleRunTlcCrossCheck() : undefined
                }
                onOpenTlcCounterexample={(trace) => handleOpenExternalTrace(trace, 0)}
                onOpenTraceValidate={
                  apiClient.validateRuntimeTrace ? () => setTraceValidateOpen(true) : undefined
                }
              />
            </div>
          ) : null}
        </div>
      </div>

      {snapshot && apiClient.generateTddKit ? (
        <PromoteTddModal
          open={promoteOpen}
          snapshot={snapshot}
          apiClient={apiClient}
          onClose={() => setPromoteOpen(false)}
        />
      ) : null}

      {snapshot && snapshot.sourceKind === "tla" && apiClient.validateRuntimeTrace ? (
        <TraceValidateModal
          open={traceValidateOpen}
          modelId={snapshot.modelId}
          apiClient={apiClient}
          onClose={() => setTraceValidateOpen(false)}
          onOpenTrace={(trace, stepIdx) => handleOpenExternalTrace(trace, stepIdx)}
        />
      ) : null}
      <ModelPickerDialog
        open={modelPickerOpen}
        models={models}
        selectedModelId={isScratch ? null : selectedModelId}
        isScratch={isScratch}
        summaries={summaries}
        onSelectModel={handleSelectModel}
        onNewScratchFlow={handleNewScratchFlow}
        onClose={() => setModelPickerOpen(false)}
      />
    </div>
  );
}
