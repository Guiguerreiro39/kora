import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AcpProvidersResponse,
  ArchitectDraftCheckResult,
  ArchitectMessage,
  ArchitectSessionState,
  ArchitectStreamEvent,
  ArchitectToolEvent,
  DraftVacuityAuditResponse,
  FlowBrief,
  FlowBriefPatch,
  ProposeSaveResponse,
  TddKitTier,
} from "../../shared/snapshot.ts";
import { ApiStatusError, type FlowStudioApiClient } from "./api-client.ts";

export const ARCHITECT_SESSION_STORAGE_KEY = "kora.flowStudio.architectSessionId";

export interface ArchitectTurnPermission {
  id: number;
  toolName: string;
  allowed: boolean;
  reason: string;
}

export interface ArchitectTurnMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  thoughts: string[];
  toolEvents: ArchitectToolEvent[];
  permissions: ArchitectTurnPermission[];
  createdAt: number;
}

function readStoredSessionId(): string | null {
  try {
    return window.sessionStorage.getItem(ARCHITECT_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredSessionId(sessionId: string): void {
  try {
    window.sessionStorage.setItem(ARCHITECT_SESSION_STORAGE_KEY, sessionId);
  } catch {
    // Ignore storage quota/privacy failures
  }
}

function clearStoredSessionId(): void {
  try {
    window.sessionStorage.removeItem(ARCHITECT_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage privacy failures
  }
}

function isNotFoundError(err: unknown): boolean {
  if (err instanceof ApiStatusError) {
    return err.status === 404;
  }
  return (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    (err as { status?: unknown }).status === 404
  );
}

function createLocalBlankBrief(tier: TddKitTier): FlowBrief {
  return {
    sessionId: "local-draft",
    title: "New Flow",
    tier,
    actors: [],
    states: [],
    triggers: [],
    failureModes: [],
    invariants: [],
    mustReachJourneys: [],
    openQuestions: [],
    notes: "",
    updatedAt: Date.now(),
  };
}

function toBriefPatch(brief: FlowBrief, tier: TddKitTier): FlowBriefPatch {
  return {
    title: brief.title,
    tier,
    actors: brief.actors,
    states: brief.states,
    triggers: brief.triggers,
    failureModes: brief.failureModes,
    invariants: brief.invariants,
    mustReachJourneys: brief.mustReachJourneys,
  };
}

function toTurnMessages(
  serverMessages: ArchitectMessage[],
  nextPermId: () => number,
): ArchitectTurnMessage[] {
  return serverMessages.map((msg) => ({
    id: msg.id,
    role: msg.role,
    text: msg.text,
    thoughts: [...(msg.thoughts ?? [])],
    toolEvents: [...(msg.toolEvents ?? [])],
    permissions: (msg.permissions ?? []).map((p) => ({
      id: nextPermId(),
      toolName: p.toolName,
      allowed: p.allowed,
      reason: p.reason,
    })),
    createdAt: msg.createdAt,
  }));
}

export interface UseArchitectControllerOptions {
  apiClient: FlowStudioApiClient;
  /** Returns true when the user is actively viewing Architect in Split mode on the same model context. */
  shouldApplyDraftLive: (turnStartModelKey: string | null) => boolean;
  /** Identifier for the model currently displayed on the graph canvas. */
  currentModelKey: string;
  onApplyDraft: (draft: ArchitectDraftCheckResult) => void;
  onFilesWritten: () => void;
}

export interface ArchitectController {
  providersResp: AcpProvidersResponse | null;
  selectedProviderId: string;
  tier: TddKitTier;
  session: ArchitectSessionState | null;
  brief: FlowBrief;
  promptText: string;
  streaming: boolean;
  error: string | null;
  permissions: ArchitectTurnPermission[];
  thoughts: string[];
  messages: ArchitectTurnMessage[];
  audit: DraftVacuityAuditResponse | null;
  proposal: ProposeSaveResponse | null;
  pendingDraft: ArchitectDraftCheckResult | null;
  overrideVacuity: boolean;
  diffModalOpen: boolean;
  writing: boolean;
  writeMessage: string | null;
  writeError: string | null;
  setPromptText: (text: string) => void;
  setSelectedProviderId: (providerId: string) => void;
  setOverrideVacuity: (next: boolean) => void;
  setDiffModalOpen: (open: boolean) => void;
  setWriteError: (message: string | null) => void;
  syncBriefPatch: (patch: FlowBriefPatch) => Promise<void>;
  runTurn: (text: string, mode: "chat" | "generate_draft") => Promise<void>;
  cancelTurn: () => void;
  startNewSession: () => void;
  viewPendingDraft: () => void;
  approveWrite: () => Promise<void>;
}

const FALLBACK_SETUP_HINT =
  "Install a local ACP CLI (Antigravity `agy`, Cursor `agent`, or Gemini CLI `gemini`) or set `FLOW_STUDIO_ACP_COMMAND`. Phase 1 features and loopback `/mcp` remain available.";

export function useArchitectController({
  apiClient,
  shouldApplyDraftLive,
  currentModelKey,
  onApplyDraft,
  onFilesWritten,
}: UseArchitectControllerOptions): ArchitectController {
  const [providersResp, setProvidersResp] = useState<AcpProvidersResponse | null>(null);
  const [selectedProviderId, setSelectedProviderIdState] = useState<string>("");
  const [tier, setTier] = useState<TddKitTier>("A");
  const [session, setSession] = useState<ArchitectSessionState | null>(null);
  const [brief, setBrief] = useState<FlowBrief>(() => createLocalBlankBrief("A"));
  const [promptText, setPromptText] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<ArchitectTurnPermission[]>([]);
  const [thoughts, setThoughts] = useState<string[]>([]);
  const [messages, setMessages] = useState<ArchitectTurnMessage[]>([]);
  const [audit, setAudit] = useState<DraftVacuityAuditResponse | null>(null);
  const [proposal, setProposal] = useState<ProposeSaveResponse | null>(null);
  const [pendingDraft, setPendingDraft] = useState<ArchitectDraftCheckResult | null>(null);
  const [overrideVacuity, setOverrideVacuity] = useState(false);
  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [writeMessage, setWriteMessage] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const permSeqRef = useRef(0);
  const hydrationSeqRef = useRef(0);
  const tierRef = useRef(tier);
  tierRef.current = tier;
  const currentModelKeyRef = useRef(currentModelKey);
  currentModelKeyRef.current = currentModelKey;
  const shouldApplyDraftLiveRef = useRef(shouldApplyDraftLive);
  shouldApplyDraftLiveRef.current = shouldApplyDraftLive;
  const onApplyDraftRef = useRef(onApplyDraft);
  onApplyDraftRef.current = onApplyDraft;
  const onFilesWrittenRef = useRef(onFilesWritten);
  onFilesWrittenRef.current = onFilesWritten;

  const nextPermId = useCallback(() => {
    const id = permSeqRef.current + 1;
    permSeqRef.current = id;
    return id;
  }, []);

  const applyHydratedSessionBase = useCallback(
    (
      hydrated: ArchitectSessionState,
      nextMessages: ArchitectTurnMessage[],
      nextThoughts: string[],
      nextPermissions: ArchitectTurnPermission[],
      isStreaming: boolean,
    ) => {
      activeSessionIdRef.current = hydrated.sessionId;
      setSession(hydrated);
      setSelectedProviderIdState(hydrated.providerId);
      setTier(hydrated.tier);
      setBrief(hydrated.brief);
      setMessages(nextMessages);
      setThoughts(nextThoughts);
      setPermissions(nextPermissions);
      setAudit(hydrated.lastAudit ?? null);
      setProposal(hydrated.lastProposal ?? null);
      setPendingDraft(hydrated.lastDraftCheck ?? null);
      setStreaming(isStreaming);
    },
    [],
  );

  const resetToBlankSession = useCallback((targetTier: TddKitTier) => {
    activeSessionIdRef.current = null;
    clearStoredSessionId();
    setSession(null);
    setBrief(createLocalBlankBrief(targetTier));
    setPromptText("");
    setError(null);
    setPermissions([]);
    setThoughts([]);
    setMessages([]);
    setAudit(null);
    setProposal(null);
    setPendingDraft(null);
    setOverrideVacuity(false);
    setDiffModalOpen(false);
    setWriteMessage(null);
    setWriteError(null);
    setStreaming(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Unmounting only closes the local SSE listener; server turns stay alive.
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  // Load available local ACP providers once per apiClient
  useEffect(() => {
    if (!apiClient.fetchAgentProviders) {
      setProvidersResp({
        providers: [],
        defaultProviderId: null,
        hasAvailableProvider: false,
        setupHint: FALLBACK_SETUP_HINT,
      });
      return;
    }
    let active = true;
    apiClient
      .fetchAgentProviders()
      .then((res) => {
        if (!active) {
          return;
        }
        setProvidersResp(res);
        setSelectedProviderIdState(
          (prev) => prev || res.defaultProviderId || res.providers[0]?.id || "",
        );
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [apiClient]);

  const applyStreamEvent = useCallback(
    (event: ArchitectStreamEvent, assistantId: string, turnStartModelKey: string | null) => {
      if (!mountedRef.current) {
        return;
      }
      switch (event.type) {
        case "thought":
          setThoughts((prev) => [...prev.slice(-5), event.text]);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, thoughts: [...m.thoughts, event.text] } : m,
            ),
          );
          break;
        case "tool_call":
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    toolEvents: [
                      ...m.toolEvents,
                      {
                        toolName: event.toolName,
                        status: event.status,
                        ...(event.detail !== undefined ? { detail: event.detail } : {}),
                      },
                    ],
                  }
                : m,
            ),
          );
          break;
        case "text":
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, text: m.text + event.text } : m)),
          );
          break;
        case "permission": {
          const entry: ArchitectTurnPermission = {
            id: nextPermId(),
            toolName: event.toolName,
            allowed: event.allowed,
            reason: event.reason,
          };
          setPermissions((prev) => [...prev.slice(-7), entry]);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, permissions: [...m.permissions, entry] } : m,
            ),
          );
          break;
        }
        case "brief_updated":
          setBrief(event.brief);
          setTier(event.brief.tier);
          break;
        case "draft_checked":
          if (shouldApplyDraftLiveRef.current(turnStartModelKey)) {
            setPendingDraft(null);
            onApplyDraftRef.current(event.draft);
          } else {
            setPendingDraft(event.draft);
          }
          break;
        case "vacuity_audited":
          setAudit(event.audit);
          setOverrideVacuity(false);
          break;
        case "proposal_ready":
          setProposal(event.proposal);
          break;
        case "error":
          setError(event.message);
          break;
        case "done":
          break;
      }
    },
    [nextPermId],
  );

  // Hydrate persisted sessionId from sessionStorage and re-attach if activeTurn === true
  useEffect(() => {
    const storedId = readStoredSessionId();
    const fetchSession = apiClient.fetchAgentSession;
    if (!storedId || !fetchSession) {
      return;
    }
    const seq = hydrationSeqRef.current + 1;
    hydrationSeqRef.current = seq;
    let cancelled = false;

    const hydrate = async () => {
      try {
        const hydrated = await fetchSession(storedId);
        if (cancelled || !mountedRef.current || hydrationSeqRef.current !== seq) {
          return;
        }
        const mapped = toTurnMessages(hydrated.messages, nextPermId);
        const lastAssistant = [...mapped].reverse().find((m) => m.role === "assistant");

        if (hydrated.activeTurn && apiClient.streamAgentEvents && lastAssistant) {
          const startEventIndex = hydrated.activeTurnStartEventIndex ?? 0;
          const eventOffset = hydrated.eventOffset ?? 0;
          const eventsEvicted = eventOffset > startEventIndex;
          // Replay from the turn's start index when fully buffered; if early turn events were
          // evicted from the ring buffer, keep the server-persisted assistant prefix and only
          // subscribe to new live events past eventCount.
          const nextMessages = eventsEvicted
            ? mapped
            : mapped.map((m) =>
                m.id === lastAssistant.id
                  ? { ...m, text: "", thoughts: [], toolEvents: [], permissions: [] }
                  : m,
              );
          applyHydratedSessionBase(
            hydrated,
            nextMessages,
            eventsEvicted ? lastAssistant.thoughts.slice(-6) : [],
            eventsEvicted ? lastAssistant.permissions.slice(-8) : [],
            true,
          );

          const abort = new AbortController();
          abortRef.current = abort;
          const after = eventsEvicted ? (hydrated.eventCount ?? eventOffset) : startEventIndex;

          try {
            await apiClient.streamAgentEvents(hydrated.sessionId, {
              after,
              signal: abort.signal,
              onEvent: (event) => applyStreamEvent(event, lastAssistant.id, null),
            });
          } catch (streamErr) {
            if (isNotFoundError(streamErr)) {
              if (mountedRef.current && hydrationSeqRef.current === seq) {
                resetToBlankSession(tierRef.current);
              } else {
                clearStoredSessionId();
              }
            } else if (!abort.signal.aborted && mountedRef.current) {
              setError(streamErr instanceof Error ? streamErr.message : String(streamErr));
            }
          } finally {
            if (abortRef.current === abort) {
              abortRef.current = null;
            }
            if (mountedRef.current && hydrationSeqRef.current === seq) {
              setStreaming(false);
            }
          }
          return;
        }

        // Completed/idle session hydration
        applyHydratedSessionBase(
          hydrated,
          mapped,
          lastAssistant?.thoughts.slice(-6) ?? [],
          lastAssistant?.permissions.slice(-8) ?? [],
          false,
        );
      } catch (err) {
        if (cancelled || !mountedRef.current || hydrationSeqRef.current !== seq) {
          return;
        }
        if (isNotFoundError(err)) {
          // Stale session after server restart: silently clear storage and stay on blank state.
          resetToBlankSession(tierRef.current);
          return;
        }
        setError(err instanceof Error ? err.message : String(err));
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [apiClient, applyStreamEvent, applyHydratedSessionBase, resetToBlankSession, nextPermId]);

  const setSelectedProviderId = useCallback(
    (providerId: string) => {
      const prevSessionId = activeSessionIdRef.current;
      const hadActiveTurn = Boolean(abortRef.current);
      hydrationSeqRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      if (prevSessionId && hadActiveTurn && apiClient.cancelAgentTurn) {
        void apiClient.cancelAgentTurn(prevSessionId).catch(() => {});
      }
      setSelectedProviderIdState(providerId);
      resetToBlankSession(tierRef.current);
    },
    [apiClient, resetToBlankSession],
  );

  const ensureSession = useCallback(async (): Promise<ArchitectSessionState | null> => {
    if (session) {
      activeSessionIdRef.current = session.sessionId;
      return session;
    }
    if (!apiClient.createAgentSession) {
      setError("Architect session API is not configured.");
      return null;
    }
    const created = await apiClient.createAgentSession({
      ...(selectedProviderId ? { providerId: selectedProviderId } : {}),
      tier,
      brief: toBriefPatch(brief, tier),
    });
    activeSessionIdRef.current = created.sessionId;
    writeStoredSessionId(created.sessionId);
    if (mountedRef.current) {
      setSession(created);
      setBrief(created.brief);
    }
    return created;
  }, [session, apiClient, selectedProviderId, tier, brief]);

  const syncBriefPatch = useCallback(
    async (patch: FlowBriefPatch) => {
      setBrief((prev) => ({
        ...prev,
        ...patch,
        updatedAt: Date.now(),
      }));
      if (patch.tier === "A" || patch.tier === "B") {
        setTier(patch.tier);
      }
      if (session && apiClient.updateAgentBrief) {
        try {
          const updated = await apiClient.updateAgentBrief(session.sessionId, patch);
          if (mountedRef.current) {
            setSession(updated);
            setBrief(updated.brief);
          }
        } catch (err) {
          if (mountedRef.current) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }
      }
    },
    [session, apiClient],
  );

  const runTurn = useCallback(
    async (text: string, mode: "chat" | "generate_draft") => {
      if (!apiClient.sendAgentMessage) {
        setError("Architect streaming endpoint is not configured.");
        return;
      }
      hydrationSeqRef.current += 1;
      setError(null);
      setWriteMessage(null);
      setStreaming(true);
      setThoughts([]);

      const now = Date.now();
      const userId = `u-${now}`;
      const assistantId = `a-${now}`;
      setMessages((prev) => [
        ...prev,
        {
          id: userId,
          role: "user",
          text,
          thoughts: [],
          toolEvents: [],
          permissions: [],
          createdAt: now,
        },
        {
          id: assistantId,
          role: "assistant",
          text: "",
          thoughts: [],
          toolEvents: [],
          permissions: [],
          createdAt: now,
        },
      ]);
      if (mode === "chat") {
        setPromptText("");
      }

      const turnStartModelKey = currentModelKeyRef.current;
      const abort = new AbortController();
      abortRef.current = abort;

      try {
        const activeSession = await ensureSession();
        if (!activeSession) {
          if (mountedRef.current) {
            setStreaming(false);
          }
          return;
        }
        if (apiClient.updateAgentBrief) {
          await apiClient.updateAgentBrief(activeSession.sessionId, toBriefPatch(brief, tier));
        }

        await apiClient.sendAgentMessage(
          activeSession.sessionId,
          { text, mode },
          (event) => applyStreamEvent(event, assistantId, turnStartModelKey),
          abort.signal,
        );
      } catch (err) {
        if (!abort.signal.aborted && mountedRef.current) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (abortRef.current === abort) {
          abortRef.current = null;
        }
        if (mountedRef.current) {
          setStreaming(false);
        }
      }
    },
    [apiClient, ensureSession, brief, tier, applyStreamEvent],
  );

  const cancelTurn = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    const sessionId = activeSessionIdRef.current ?? session?.sessionId;
    if (sessionId && apiClient.cancelAgentTurn) {
      void apiClient.cancelAgentTurn(sessionId);
    }
    setStreaming(false);
  }, [session, apiClient]);

  const startNewSession = useCallback(() => {
    if (streaming) {
      return;
    }
    hydrationSeqRef.current += 1;
    resetToBlankSession(tier);
  }, [streaming, tier, resetToBlankSession]);

  const viewPendingDraft = useCallback(() => {
    if (!pendingDraft) {
      return;
    }
    const draft = pendingDraft;
    setPendingDraft(null);
    onApplyDraftRef.current(draft);
  }, [pendingDraft]);

  const approveWrite = useCallback(async () => {
    if (!proposal || !apiClient.saveFile) {
      setWriteError("File save API is not available.");
      return;
    }
    setWriting(true);
    setWriteError(null);
    setWriteMessage(null);
    try {
      const targets = proposal.files.filter((file) => file.writable && !file.exportOnly);
      for (const file of targets) {
        await apiClient.saveFile({ path: file.path, content: file.content, create: true });
      }
      setWriteMessage(`Saved ${targets.length} file(s) to disk.`);
      setDiffModalOpen(false);
      onFilesWrittenRef.current();
    } catch (err) {
      setWriteError(err instanceof Error ? err.message : String(err));
    } finally {
      setWriting(false);
    }
  }, [proposal, apiClient]);

  return {
    providersResp,
    selectedProviderId,
    tier,
    session,
    brief,
    promptText,
    streaming,
    error,
    permissions,
    thoughts,
    messages,
    audit,
    proposal,
    pendingDraft,
    overrideVacuity,
    diffModalOpen,
    writing,
    writeMessage,
    writeError,
    setPromptText,
    setSelectedProviderId,
    setOverrideVacuity,
    setDiffModalOpen,
    setWriteError,
    syncBriefPatch,
    runTurn,
    cancelTurn,
    startNewSession,
    viewPendingDraft,
    approveWrite,
  };
}
