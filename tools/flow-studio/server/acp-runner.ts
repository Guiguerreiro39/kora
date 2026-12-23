import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import {
  type ActiveSession,
  AGENT_METHODS,
  CLIENT_METHODS,
  ClientApp,
  type ClientConnection,
  ndJsonStream,
  PROTOCOL_VERSION,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
} from "@agentclientprotocol/sdk";
import type {
  AcpProviderInfo,
  AcpProvidersResponse,
  ArchitectDraftCheckResult,
  ArchitectMessage,
  ArchitectSessionState,
  ArchitectSessionSummary,
  ArchitectStreamEvent,
  DraftVacuityAuditResponse,
  FlowBrief,
  FlowBriefPatch,
  ProposeSaveResponse,
} from "../shared/architect.ts";
import type { TddKitTier } from "../shared/snapshot.ts";
import { FLOW_STUDIO_MCP_TOOL_NAMES, type FlowStudioToolCore } from "./tool-core.ts";

export interface CreateAgentSessionOptions {
  providerId?: string;
  tier?: TddKitTier;
  brief?: FlowBriefPatch;
}

export interface SendAgentMessageOptions {
  text: string;
  mode?: "chat" | "generate_draft";
}

export interface SubscribeAgentEventsOptions {
  after?: number;
  onEvent: (event: ArchitectStreamEvent, index: number) => void;
  onClose: () => void;
}

export interface SubscribeAgentEventsResult {
  unsubscribe: () => void;
  activeTurn: boolean;
}

export interface AgentRunner {
  listProviders(): AcpProvidersResponse;
  listSessions(): ArchitectSessionSummary[];
  createSession(options?: CreateAgentSessionOptions): ArchitectSessionState;
  getSession(sessionId: string): ArchitectSessionState | undefined;
  updateBrief(sessionId: string, patch: FlowBriefPatch): ArchitectSessionState | undefined;
  startTurn(sessionId: string, options: SendAgentMessageOptions): { startEventIndex: number };
  subscribeEvents(
    sessionId: string,
    options: SubscribeAgentEventsOptions,
  ): SubscribeAgentEventsResult | undefined;
  sendMessage(
    sessionId: string,
    options: SendAgentMessageOptions,
    onEvent: (event: ArchitectStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void>;
  cancelTurn(sessionId: string): Promise<boolean>;
  dispose(): Promise<void>;
}

export class NoAcpProviderError extends Error {
  readonly status = 503 as const;
  readonly setupHint: string;

  constructor(message: string, setupHint: string) {
    super(message);
    this.name = "NoAcpProviderError";
    this.setupHint = setupHint;
  }
}

export const ACP_SETUP_HINT =
  "Install a local ACP CLI (Antigravity `agy`, Cursor `agent`, or Gemini CLI `gemini`) or set `FLOW_STUDIO_ACP_COMMAND` (e.g. `agy acp`). Zero API keys are required; Phase 1 verification and loopback `/mcp` remain available without an ACP CLI.";

const SAFE_MCP_TOOL_SET = new Set<string>(FLOW_STUDIO_MCP_TOOL_NAMES);
const SAFE_TOOL_KINDS = new Set(["", "other", "read", "mcp", "fetch", "search"]);
const BLOCKED_TOOL_KINDS = new Set(["execute", "edit", "delete", "move", "write", "terminal"]);
const MAX_SESSIONS = 30;
const MAX_EVENTS_PER_SESSION = 5_000;
export const DEFAULT_ACP_TURN_TIMEOUT_MS = 300_000;

function parseTurnTimeoutMs(env: NodeJS.ProcessEnv, explicit?: number): number {
  if (typeof explicit === "number" && Number.isFinite(explicit) && explicit > 0) {
    return Math.floor(explicit);
  }
  const raw = env.FLOW_STUDIO_ACP_TURN_TIMEOUT_MS?.trim();
  if (!raw) {
    return DEFAULT_ACP_TURN_TIMEOUT_MS;
  }
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.floor(parsed);
  }
  return DEFAULT_ACP_TURN_TIMEOUT_MS;
}

function waitForAbort(signal: AbortSignal): Promise<"aborted"> {
  if (signal.aborted) {
    return Promise.resolve("aborted");
  }
  return new Promise((resolve) => {
    signal.addEventListener("abort", () => resolve("aborted"), { once: true });
  });
}

/** Tokenize a command string safely without invoking a shell. */
export function tokenizeCommand(commandLine: string): { command: string; args: string[] } | null {
  const tokens: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  let escaping = false;

  for (const ch of commandLine.trim()) {
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escaping = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (quote !== null || escaping) {
    return null;
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  if (tokens.length === 0) {
    return null;
  }
  return { command: tokens[0], args: tokens.slice(1) };
}

function defaultWhich(binary: string, env: NodeJS.ProcessEnv): string | null {
  if (!binary) {
    return null;
  }
  if (binary.includes(path.sep)) {
    try {
      fs.accessSync(binary, fs.constants.X_OK);
      return binary;
    } catch {
      return null;
    }
  }
  const pathEnv = env.PATH ?? "";
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) {
      continue;
    }
    const candidate = path.join(dir, binary);
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      }
    } catch {
      // Continue searching PATH
    }
  }
  return null;
}

export interface DetectAcpProvidersOptions {
  env?: NodeJS.ProcessEnv;
  whichFn?: (binary: string, env: NodeJS.ProcessEnv) => string | null;
}

export function detectAcpProviders(options: DetectAcpProvidersOptions = {}): AcpProvidersResponse {
  const env = options.env ?? process.env;
  const whichFn = options.whichFn ?? defaultWhich;
  const providers: AcpProviderInfo[] = [];

  const envOverride = env.FLOW_STUDIO_ACP_COMMAND?.trim();
  if (envOverride) {
    const parsed = tokenizeCommand(envOverride);
    if (parsed) {
      const resolved = whichFn(parsed.command, env);
      providers.push({
        id: "env",
        label: `Custom (${path.basename(parsed.command)})`,
        command: resolved ?? parsed.command,
        args: parsed.args,
        available: resolved !== null,
        source: "env",
        ...(resolved === null
          ? { reason: `Command "${parsed.command}" was not found or is not executable.` }
          : {}),
      });
    } else {
      providers.push({
        id: "env",
        label: "Custom (FLOW_STUDIO_ACP_COMMAND)",
        command: envOverride,
        args: [],
        available: false,
        source: "env",
        reason: "Could not parse FLOW_STUDIO_ACP_COMMAND (unterminated quote or escape).",
      });
    }
  }

  const builtins: Array<{ id: string; label: string; binary: string; args: string[] }> = [
    { id: "agy", label: "Antigravity (agy acp)", binary: "agy", args: ["acp"] },
    { id: "cursor", label: "Cursor (agent acp)", binary: "agent", args: ["acp"] },
    { id: "gemini", label: "Gemini CLI (gemini --acp)", binary: "gemini", args: ["--acp"] },
  ];

  for (const spec of builtins) {
    const resolved = whichFn(spec.binary, env);
    providers.push({
      id: spec.id,
      label: spec.label,
      command: resolved ?? spec.binary,
      args: spec.args,
      available: resolved !== null,
      source: "auto",
      ...(resolved === null ? { reason: `"${spec.binary}" not found on PATH.` } : {}),
    });
  }

  const firstAvailable = providers.find((p) => p.available) ?? null;
  return {
    providers,
    defaultProviderId: firstAvailable?.id ?? null,
    hasAvailableProvider: firstAvailable !== null,
    setupHint: ACP_SETUP_HINT,
  };
}

function normalizeToolName(rawName: string): string {
  let cleaned = rawName.trim();
  const prefixes = [
    "mcp__kora-flow-studio__",
    "mcp__kora_flow_studio__",
    "kora-flow-studio__",
    "kora_flow_studio__",
    "kora-flow-studio/",
    "kora-flow-studio:",
  ];
  for (const prefix of prefixes) {
    if (cleaned.startsWith(prefix)) {
      cleaned = cleaned.slice(prefix.length);
      break;
    }
  }
  return cleaned;
}

export interface PermissionDecision {
  allowed: boolean;
  toolName: string;
  reason: string;
  response: RequestPermissionResponse;
}

function pickOption(
  request: RequestPermissionRequest,
  preferredKinds: string[],
): RequestPermissionResponse {
  for (const kind of preferredKinds) {
    const found = request.options.find((opt) => opt.kind === kind);
    if (found) {
      return { outcome: { outcome: "selected", optionId: found.optionId } };
    }
  }
  return { outcome: { outcome: "cancelled" } };
}

/**
 * Pure permission sandbox policy for embedded ACP turns:
 * - Auto-approve ONLY Flow Studio's 7 non-destructive in-memory MCP tools.
 * - Explicitly deny shell/terminal execution and direct filesystem write/edit/delete requests.
 */
export function evaluateAcpPermission(request: RequestPermissionRequest): PermissionDecision {
  const toolCall = request.toolCall;
  const rawName =
    typeof toolCall.name === "string" && toolCall.name.trim().length > 0
      ? toolCall.name.trim()
      : "";
  const normalized = rawName ? normalizeToolName(rawName) : "unknown";
  const kind = typeof toolCall.kind === "string" ? toolCall.kind.trim().toLowerCase() : "";

  if (BLOCKED_TOOL_KINDS.has(kind) || !SAFE_TOOL_KINDS.has(kind)) {
    return {
      allowed: false,
      toolName: normalized,
      reason: `Denied "${normalized}": tool kind "${kind}" is blocked inside Flow Studio ACP sandbox.`,
      response: pickOption(request, ["reject_once", "reject_always"]),
    };
  }

  if (rawName && SAFE_MCP_TOOL_SET.has(normalized)) {
    return {
      allowed: true,
      toolName: normalized,
      reason: `Auto-approved safe in-memory Flow Studio MCP tool "${normalized}".`,
      response: pickOption(request, ["allow_once", "allow_always"]),
    };
  }

  return {
    allowed: false,
    toolName: normalized,
    reason: `Denied "${normalized}": only Flow Studio's safe in-memory MCP tools are auto-approved. Use propose_save_and_tdd_kit for human-approved disk writes.`,
    response: pickOption(request, ["reject_once", "reject_always"]),
  };
}

function buildArchitectPrompt(
  session: ArchitectSessionState,
  userText: string,
  mode: "chat" | "generate_draft",
): string {
  const briefJson = JSON.stringify(session.brief, null, 2);
  const directive =
    mode === "generate_draft"
      ? "Generate the formal model draft now using `check_draft`, run `audit_draft_vacuity` (up to 3 repair iterations to clear dead actions/failed scenarios/vacuous invariants), then call `propose_save_and_tdd_kit`."
      : "If requirements have underspecified edge cases (actors, concurrent triggers, failure/abort/unmount modes, invariants, must-reach journeys), ask 2–4 concise Socratic questions and call `update_flow_brief`. Once sufficient, draft with `check_draft`, run `audit_draft_vacuity`, and call `propose_save_and_tdd_kit`.";

  return [
    "You are Kora Flow Studio's Flow Architect.",
    `Target tier: Tier ${session.tier} (${session.tier === "A" ? "pure TypeScript state machine *.machine.ts + *.tla.ts + *.view.mjs + *.machine.test.ts" : "raw TLA+ *.tla + *.cfg + *.view.mjs + *.model.test.ts"}).`,
    "Use ONLY Flow Studio's MCP tools (`list_models`, `read_model`, `update_flow_brief`, `check_draft`, `audit_draft_vacuity`, `simulate_trace`, `propose_save_and_tdd_kit`). Never run shell commands or write files directly.",
    "Every `.view.mjs` you draft MUST export plain-English `stateDescriptions`, `actionDescriptions`, and `invariantDescriptions` (as `{ [name]: string }` lookup maps or functions) written for non-technical readers, covering every state bucket, action, and invariant.",
    `Current FlowBrief:\n${briefJson}`,
    `Mode instruction: ${directive}`,
    `User message: ${userText}`,
  ].join("\n\n");
}

interface SessionEventSubscriber {
  onEvent: (event: ArchitectStreamEvent, index: number) => void;
  onClose: () => void;
}

interface InternalSession {
  state: ArchitectSessionState;
  updatedAt: number;
  process: ChildProcessWithoutNullStreams | null;
  connection: ClientConnection | null;
  acpSession: ActiveSession | null;
  activeAbort: AbortController | null;
  activeTurnPromise: Promise<void> | null;
  activeAssistantMsg: ArchitectMessage | null;
  activeTurnTimeout: ReturnType<typeof setTimeout> | null;
  cancelReason: "user" | "timeout" | "teardown" | null;
  events: ArchitectStreamEvent[];
  eventOffset: number;
  subscribers: Set<SessionEventSubscriber>;
}

export interface AcpAgentRunnerOptions {
  repoRoot: string;
  toolCore: FlowStudioToolCore;
  mcpUrl: string;
  env?: NodeJS.ProcessEnv;
  whichFn?: (binary: string, env: NodeJS.ProcessEnv) => string | null;
  turnTimeoutMs?: number;
}

export class AcpAgentRunner implements AgentRunner {
  private readonly repoRoot: string;
  private readonly toolCore: FlowStudioToolCore;
  private readonly mcpUrl: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly whichFn?: (binary: string, env: NodeJS.ProcessEnv) => string | null;
  private readonly turnTimeoutMs: number;
  private readonly sessions = new Map<string, InternalSession>();
  private readonly activeSessionIds = new Set<string>();

  constructor(options: AcpAgentRunnerOptions) {
    this.repoRoot = options.repoRoot;
    this.toolCore = options.toolCore;
    this.mcpUrl = options.mcpUrl;
    this.env = options.env ?? process.env;
    this.whichFn = options.whichFn;
    this.turnTimeoutMs = parseTurnTimeoutMs(this.env, options.turnTimeoutMs);
  }

  listProviders(): AcpProvidersResponse {
    return detectAcpProviders({ env: this.env, whichFn: this.whichFn });
  }

  listSessions(): ArchitectSessionSummary[] {
    return [...this.sessions.values()]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((s) => ({
        sessionId: s.state.sessionId,
        providerId: s.state.providerId,
        tier: s.state.tier,
        brief: { title: s.state.brief.title },
        activeTurn: s.state.activeTurn,
        hasDraft: Boolean(s.state.lastDraftCheck),
        hasProposal: Boolean(s.state.lastProposal),
        updatedAt: s.updatedAt,
      }));
  }

  private nextEventIndex(internal: InternalSession): number {
    return internal.eventOffset + internal.events.length;
  }

  private snapshotSession(internal: InternalSession): ArchitectSessionState {
    return structuredClone({
      ...internal.state,
      eventOffset: internal.eventOffset,
      eventCount: this.nextEventIndex(internal),
      updatedAt: internal.updatedAt,
    });
  }

  private emitTerminalCancelEvent(internal: InternalSession, assistantMsg: ArchitectMessage): void {
    if (internal.cancelReason === "timeout") {
      this.resetAcpTransport(internal);
      this.emitEvent(internal, {
        type: "error",
        message: `Architect turn timed out after ${this.turnTimeoutMs}ms.`,
      });
      return;
    }
    this.emitEvent(internal, {
      type: "done",
      messageId: assistantMsg.id,
      stopReason: "cancelled",
    });
  }

  private emitEvent(internal: InternalSession, event: ArchitectStreamEvent): number {
    const index = this.nextEventIndex(internal);
    internal.events.push(event);
    if (internal.events.length > MAX_EVENTS_PER_SESSION) {
      const overflow = internal.events.length - MAX_EVENTS_PER_SESSION;
      internal.events.splice(0, overflow);
      internal.eventOffset += overflow;
    }
    internal.updatedAt = Date.now();
    internal.state.eventCount = this.nextEventIndex(internal);
    internal.state.updatedAt = internal.updatedAt;

    if (event.type === "permission" && internal.activeAssistantMsg) {
      internal.activeAssistantMsg.permissions = internal.activeAssistantMsg.permissions ?? [];
      internal.activeAssistantMsg.permissions.push({
        toolName: event.toolName,
        allowed: event.allowed,
        reason: event.reason,
      });
    }

    for (const sub of [...internal.subscribers]) {
      try {
        sub.onEvent(event, index);
      } catch {
        // Ignore broken subscriber listeners so background turn continues cleanly
      }
    }
    return index;
  }

  private closeAllSubscribers(internal: InternalSession): void {
    const subs = [...internal.subscribers];
    internal.subscribers.clear();
    for (const sub of subs) {
      try {
        sub.onClose();
      } catch {
        // Ignore close errors
      }
    }
  }

  private getProviderOrThrow(requestedId?: string): AcpProviderInfo {
    const info = this.listProviders();
    const chosen = requestedId
      ? info.providers.find((p) => p.id === requestedId)
      : info.defaultProviderId
        ? info.providers.find((p) => p.id === info.defaultProviderId)
        : undefined;

    if (!chosen?.available) {
      throw new NoAcpProviderError(
        requestedId
          ? `ACP provider "${requestedId}" is not available.`
          : "No local ACP CLI detected.",
        info.setupHint,
      );
    }
    return chosen;
  }

  createSession(options: CreateAgentSessionOptions = {}): ArchitectSessionState {
    const provider = this.getProviderOrThrow(options.providerId);
    const sessionId = `arch-${crypto.randomUUID()}`;
    const tier: TddKitTier = options.tier === "B" ? "B" : "A";
    const brief = this.toolCore.updateFlowBrief({
      sessionId,
      patch: { ...(options.brief ?? {}), tier },
    });

    const now = Date.now();
    const state: ArchitectSessionState = {
      sessionId,
      providerId: provider.id,
      tier,
      brief,
      messages: [],
      activeTurn: false,
      eventCount: 0,
      updatedAt: now,
    };

    const internal: InternalSession = {
      state,
      updatedAt: now,
      process: null,
      connection: null,
      acpSession: null,
      activeAbort: null,
      activeTurnPromise: null,
      activeAssistantMsg: null,
      activeTurnTimeout: null,
      cancelReason: null,
      events: [],
      eventOffset: 0,
      subscribers: new Set(),
    };

    this.sessions.set(sessionId, internal);
    while (this.sessions.size > MAX_SESSIONS) {
      let evictKey: string | undefined;
      for (const [key, candidate] of this.sessions) {
        if (!candidate.state.activeTurn) {
          evictKey = key;
          break;
        }
      }
      if (!evictKey) {
        evictKey = this.sessions.keys().next().value;
      }
      if (!evictKey) {
        break;
      }
      const old = this.sessions.get(evictKey);
      this.sessions.delete(evictKey);
      if (old) {
        void this.teardownSession(old);
      }
    }

    return this.snapshotSession(internal);
  }

  getSession(sessionId: string): ArchitectSessionState | undefined {
    const found = this.sessions.get(sessionId);
    return found ? this.snapshotSession(found) : undefined;
  }

  updateBrief(sessionId: string, patch: FlowBriefPatch): ArchitectSessionState | undefined {
    const found = this.sessions.get(sessionId);
    if (!found) {
      return undefined;
    }
    const updated = this.toolCore.updateFlowBrief({ sessionId, patch });
    found.state.brief = updated;
    if (patch.tier === "A" || patch.tier === "B") {
      found.state.tier = patch.tier;
    }
    found.updatedAt = Date.now();
    found.state.updatedAt = found.updatedAt;
    return this.snapshotSession(found);
  }

  /** Forward side-effect updates from ToolCore callbacks to whichever session is active. */
  handleBriefUpdated(brief: FlowBrief): void {
    const target = this.sessions.get(brief.sessionId);
    if (!target) {
      return;
    }
    target.state.brief = brief;
    this.emitEvent(target, { type: "brief_updated", brief });
  }

  private resolveCallbackTarget(sessionId?: string): InternalSession | undefined {
    if (sessionId) {
      return this.sessions.get(sessionId);
    }
    // Only route untagged callbacks when exactly one session turn is active (avoid cross-session leaks)
    if (this.activeSessionIds.size === 1) {
      const [onlyId] = this.activeSessionIds;
      return onlyId ? this.sessions.get(onlyId) : undefined;
    }
    return undefined;
  }

  handleDraftChecked(draft: ArchitectDraftCheckResult, sessionId?: string): void {
    const target = this.resolveCallbackTarget(sessionId);
    if (!target) {
      return;
    }
    target.state.lastDraftCheck = draft;
    this.emitEvent(target, { type: "draft_checked", draft });
  }

  handleVacuityAudited(audit: DraftVacuityAuditResponse, sessionId?: string): void {
    const target = this.resolveCallbackTarget(sessionId);
    if (!target) {
      return;
    }
    target.state.lastAudit = audit;
    this.emitEvent(target, { type: "vacuity_audited", audit });
  }

  handleProposalReady(proposal: ProposeSaveResponse, sessionId?: string): void {
    const target = this.resolveCallbackTarget(sessionId);
    if (!target) {
      return;
    }
    target.state.lastProposal = proposal;
    this.emitEvent(target, { type: "proposal_ready", proposal });
  }

  private async ensureConnected(internal: InternalSession): Promise<ActiveSession> {
    if (internal.acpSession && internal.connection) {
      return internal.acpSession;
    }
    const provider = this.getProviderOrThrow(internal.state.providerId);
    const child = spawn(provider.command, provider.args, {
      cwd: this.repoRoot,
      env: this.env,
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
    });
    internal.process = child;

    const clientApp = new ClientApp({ name: "kora-flow-studio" });
    clientApp.onRequest(CLIENT_METHODS.session_request_permission, (ctx) => {
      const decision = evaluateAcpPermission(ctx.params);
      this.emitEvent(internal, {
        type: "permission",
        toolName: decision.toolName,
        allowed: decision.allowed,
        reason: decision.reason,
      });
      return decision.response;
    });

    const writable = Writable.toWeb(child.stdin) as WritableStream<Uint8Array>;
    const readable = Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>;
    const stream = ndJsonStream(writable, readable);
    const connection = clientApp.connect(stream);
    internal.connection = connection;

    await connection.agent.request(AGENT_METHODS.initialize, {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      },
      clientInfo: {
        name: "kora-flow-studio",
        version: "0.1.0",
      },
    });

    const acpSession = await connection.agent
      .buildSession(this.repoRoot)
      .withMcpServer({
        type: "http",
        name: "kora-flow-studio",
        url: this.mcpUrl,
        headers: [],
      })
      .start();

    internal.acpSession = acpSession;
    return acpSession;
  }

  private resetAcpTransport(internal: InternalSession): void {
    internal.acpSession?.dispose();
    internal.connection?.close();
    if (internal.process && !internal.process.killed) {
      internal.process.kill("SIGTERM");
    }
    internal.acpSession = null;
    internal.connection = null;
    internal.process = null;
  }

  private async sendSessionCancel(internal: InternalSession): Promise<void> {
    if (internal.connection && internal.acpSession) {
      try {
        await internal.connection.agent.notify(AGENT_METHODS.session_cancel, {
          sessionId: internal.acpSession.sessionId,
        });
      } catch {
        // Ignore cancel failures on dead processes
      }
    }
  }

  subscribeEvents(
    sessionId: string,
    options: SubscribeAgentEventsOptions,
  ): SubscribeAgentEventsResult | undefined {
    const internal = this.sessions.get(sessionId);
    if (!internal) {
      return undefined;
    }
    const requestedAfter =
      typeof options.after === "number" && Number.isInteger(options.after) && options.after >= 0
        ? options.after
        : 0;
    const startIdx = Math.max(0, requestedAfter - internal.eventOffset);
    for (let i = startIdx; i < internal.events.length; i += 1) {
      const event = internal.events[i];
      if (event) {
        try {
          options.onEvent(event, internal.eventOffset + i);
        } catch {
          // Ignore subscriber errors during replay
        }
      }
    }

    if (!internal.state.activeTurn) {
      try {
        options.onClose();
      } catch {
        // Ignore close errors
      }
      return { unsubscribe: () => {}, activeTurn: false };
    }

    const subscriber: SessionEventSubscriber = {
      onEvent: options.onEvent,
      onClose: options.onClose,
    };
    internal.subscribers.add(subscriber);
    return {
      unsubscribe: () => {
        internal.subscribers.delete(subscriber);
      },
      activeTurn: true,
    };
  }

  startTurn(sessionId: string, options: SendAgentMessageOptions): { startEventIndex: number } {
    const internal = this.sessions.get(sessionId);
    if (!internal) {
      throw new Error(`Architect session "${sessionId}" not found.`);
    }
    if (internal.state.activeTurn) {
      throw new Error("A turn is already active for this session.");
    }

    const startEventIndex = this.nextEventIndex(internal);
    const now = Date.now();
    const userMsg: ArchitectMessage = {
      id: `msg-${crypto.randomUUID()}`,
      role: "user",
      text: options.text,
      createdAt: now,
    };
    internal.state.messages.push(userMsg);

    const assistantMsg: ArchitectMessage = {
      id: `msg-${crypto.randomUUID()}`,
      role: "assistant",
      text: "",
      thoughts: [],
      toolEvents: [],
      permissions: [],
      createdAt: now,
    };
    internal.state.messages.push(assistantMsg);

    const turnAbort = new AbortController();
    internal.state.activeTurn = true;
    internal.state.activeTurnStartEventIndex = startEventIndex;
    internal.updatedAt = now;
    internal.state.updatedAt = now;
    internal.activeAbort = turnAbort;
    internal.activeAssistantMsg = assistantMsg;
    internal.cancelReason = null;
    this.activeSessionIds.add(sessionId);

    internal.activeTurnTimeout = setTimeout(() => {
      if (internal.activeAbort !== turnAbort || turnAbort.signal.aborted) {
        return;
      }
      internal.cancelReason = "timeout";
      turnAbort.abort();
      void this.sendSessionCancel(internal);
      this.resetAcpTransport(internal);
    }, this.turnTimeoutMs);
    internal.activeTurnTimeout.unref?.();

    const turnPromise = this.runTurnLoop(sessionId, internal, assistantMsg, options, turnAbort);
    internal.activeTurnPromise = turnPromise;

    return { startEventIndex };
  }

  private async runTurnLoop(
    sessionId: string,
    internal: InternalSession,
    assistantMsg: ArchitectMessage,
    options: SendAgentMessageOptions,
    turnAbort: AbortController,
  ): Promise<void> {
    const aborted = waitForAbort(turnAbort.signal);
    try {
      const connOutcome = await Promise.race([
        this.ensureConnected(internal).then(
          (acpSession) => ({ kind: "connected" as const, acpSession }),
          (err: unknown) => ({ kind: "error" as const, err }),
        ),
        aborted.then(() => ({ kind: "aborted" as const })),
      ]);
      if (connOutcome.kind === "aborted" || turnAbort.signal.aborted) {
        this.emitTerminalCancelEvent(internal, assistantMsg);
        return;
      }
      if (connOutcome.kind === "error") {
        throw connOutcome.err;
      }

      const acpSession = connOutcome.acpSession;
      const promptText = buildArchitectPrompt(internal.state, options.text, options.mode ?? "chat");
      const promptPromise = acpSession.prompt(promptText);
      // Prevent unhandled rejection when cancelled or timed out mid-turn
      promptPromise.catch(() => {});

      let stopReason: string | undefined;
      while (!turnAbort.signal.aborted) {
        const outcome = await Promise.race([
          acpSession.nextUpdate().then(
            (msg) => ({ kind: "update" as const, msg }),
            (err: unknown) => ({ kind: "error" as const, err }),
          ),
          aborted.then(() => ({ kind: "aborted" as const })),
        ]);
        if (outcome.kind === "aborted" || turnAbort.signal.aborted) {
          break;
        }
        if (outcome.kind === "error") {
          throw outcome.err;
        }
        const msg = outcome.msg;
        if (msg.kind === "stop") {
          stopReason = msg.stopReason;
          break;
        }
        const update = msg.update;
        if (update.sessionUpdate === "agent_message_chunk") {
          if (update.content.type === "text") {
            assistantMsg.text += update.content.text;
            this.emitEvent(internal, { type: "text", text: update.content.text });
          }
        } else if (update.sessionUpdate === "agent_thought_chunk") {
          if (update.content.type === "text") {
            assistantMsg.thoughts?.push(update.content.text);
            this.emitEvent(internal, { type: "thought", text: update.content.text });
          }
        } else if (
          update.sessionUpdate === "tool_call" ||
          update.sessionUpdate === "tool_call_update"
        ) {
          const toolName = update.title ?? update.toolCallId;
          const status =
            update.status === "completed"
              ? "completed"
              : update.status === "failed"
                ? "error"
                : "running";
          assistantMsg.toolEvents?.push({ toolName, status });
          this.emitEvent(internal, { type: "tool_call", toolName, status });
        }
      }

      if (turnAbort.signal.aborted) {
        this.emitTerminalCancelEvent(internal, assistantMsg);
        return;
      }

      await promptPromise.catch(() => {});
      this.emitEvent(internal, { type: "done", messageId: assistantMsg.id, stopReason });
    } catch (err) {
      if (
        internal.cancelReason === "timeout" ||
        internal.cancelReason === "user" ||
        internal.cancelReason === "teardown"
      ) {
        this.emitTerminalCancelEvent(internal, assistantMsg);
      } else {
        const message = err instanceof Error ? err.message : String(err);
        this.emitEvent(internal, { type: "error", message });
      }
    } finally {
      if (internal.activeTurnTimeout !== null) {
        clearTimeout(internal.activeTurnTimeout);
        internal.activeTurnTimeout = null;
      }
      internal.state.activeTurn = false;
      internal.state.activeTurnStartEventIndex = undefined;
      internal.activeAbort = null;
      internal.activeAssistantMsg = null;
      internal.activeTurnPromise = null;
      internal.cancelReason = null;
      internal.updatedAt = Date.now();
      internal.state.updatedAt = internal.updatedAt;
      this.activeSessionIds.delete(sessionId);
      this.closeAllSubscribers(internal);
    }
  }

  /**
   * Starts a decoupled background turn and subscribes this caller until completion or abort.
   * Aborting `signal` only unsubscribes this listener without cancelling the server turn.
   */
  async sendMessage(
    sessionId: string,
    options: SendAgentMessageOptions,
    onEvent: (event: ArchitectStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const { startEventIndex } = this.startTurn(sessionId, options);
    await new Promise<void>((resolve) => {
      let settled = false;
      let sub: SubscribeAgentEventsResult | undefined;
      const finish = () => {
        if (settled) {
          return;
        }
        settled = true;
        signal?.removeEventListener("abort", finish);
        sub?.unsubscribe();
        resolve();
      };
      if (signal?.aborted) {
        finish();
        return;
      }
      signal?.addEventListener("abort", finish, { once: true });
      sub = this.subscribeEvents(sessionId, {
        after: startEventIndex,
        onEvent: (event) => onEvent(event),
        onClose: finish,
      });
      if (!sub) {
        finish();
      }
    });
  }

  async cancelTurn(sessionId: string): Promise<boolean> {
    const internal = this.sessions.get(sessionId);
    if (!internal) {
      return false;
    }
    if (internal.state.activeTurn && internal.activeAbort && !internal.activeAbort.signal.aborted) {
      internal.cancelReason = "user";
      internal.activeAbort.abort();
    }
    if (!internal.acpSession) {
      this.resetAcpTransport(internal);
      return true;
    }
    await this.sendSessionCancel(internal);
    return true;
  }

  private async teardownSession(internal: InternalSession): Promise<void> {
    this.activeSessionIds.delete(internal.state.sessionId);
    if (internal.activeTurnTimeout !== null) {
      clearTimeout(internal.activeTurnTimeout);
      internal.activeTurnTimeout = null;
    }
    if (internal.activeAbort && !internal.activeAbort.signal.aborted) {
      internal.cancelReason = "teardown";
      internal.activeAbort.abort();
    }
    this.resetAcpTransport(internal);
    this.closeAllSubscribers(internal);
  }

  async dispose(): Promise<void> {
    const all = [...this.sessions.values()];
    this.sessions.clear();
    await Promise.all(all.map((s) => this.teardownSession(s)));
  }
}
