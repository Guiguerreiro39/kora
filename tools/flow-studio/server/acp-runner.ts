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

export interface AgentRunner {
  listProviders(): AcpProvidersResponse;
  createSession(options?: CreateAgentSessionOptions): ArchitectSessionState;
  getSession(sessionId: string): ArchitectSessionState | undefined;
  updateBrief(sessionId: string, patch: FlowBriefPatch): ArchitectSessionState | undefined;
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

interface InternalSession {
  state: ArchitectSessionState;
  process: ChildProcessWithoutNullStreams | null;
  connection: ClientConnection | null;
  acpSession: ActiveSession | null;
  activeEmit: ((event: ArchitectStreamEvent) => void) | null;
  activeAbort: AbortController | null;
}

export interface AcpAgentRunnerOptions {
  repoRoot: string;
  toolCore: FlowStudioToolCore;
  mcpUrl: string;
  env?: NodeJS.ProcessEnv;
  whichFn?: (binary: string, env: NodeJS.ProcessEnv) => string | null;
}

export class AcpAgentRunner implements AgentRunner {
  private readonly repoRoot: string;
  private readonly toolCore: FlowStudioToolCore;
  private readonly mcpUrl: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly whichFn?: (binary: string, env: NodeJS.ProcessEnv) => string | null;
  private readonly sessions = new Map<string, InternalSession>();
  private readonly activeSessionIds = new Set<string>();

  constructor(options: AcpAgentRunnerOptions) {
    this.repoRoot = options.repoRoot;
    this.toolCore = options.toolCore;
    this.mcpUrl = options.mcpUrl;
    this.env = options.env ?? process.env;
    this.whichFn = options.whichFn;
  }

  listProviders(): AcpProvidersResponse {
    return detectAcpProviders({ env: this.env, whichFn: this.whichFn });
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

    const state: ArchitectSessionState = {
      sessionId,
      providerId: provider.id,
      tier,
      brief,
      messages: [],
      activeTurn: false,
    };

    const internal: InternalSession = {
      state,
      process: null,
      connection: null,
      acpSession: null,
      activeEmit: null,
      activeAbort: null,
    };

    this.sessions.set(sessionId, internal);
    while (this.sessions.size > MAX_SESSIONS) {
      const oldestKey = this.sessions.keys().next().value;
      if (!oldestKey) {
        break;
      }
      const old = this.sessions.get(oldestKey);
      this.sessions.delete(oldestKey);
      if (old) {
        void this.teardownSession(old);
      }
    }

    return structuredClone(state);
  }

  getSession(sessionId: string): ArchitectSessionState | undefined {
    const found = this.sessions.get(sessionId);
    return found ? structuredClone(found.state) : undefined;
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
    return structuredClone(found.state);
  }

  /** Forward side-effect updates from ToolCore callbacks to whichever session is active. */
  handleBriefUpdated(brief: FlowBrief): void {
    const target = this.sessions.get(brief.sessionId);
    if (!target) {
      return;
    }
    target.state.brief = brief;
    target.activeEmit?.({ type: "brief_updated", brief });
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
    target.activeEmit?.({ type: "draft_checked", draft });
  }

  handleVacuityAudited(audit: DraftVacuityAuditResponse, sessionId?: string): void {
    const target = this.resolveCallbackTarget(sessionId);
    if (!target) {
      return;
    }
    target.state.lastAudit = audit;
    target.activeEmit?.({ type: "vacuity_audited", audit });
  }

  handleProposalReady(proposal: ProposeSaveResponse, sessionId?: string): void {
    const target = this.resolveCallbackTarget(sessionId);
    if (!target) {
      return;
    }
    target.state.lastProposal = proposal;
    target.activeEmit?.({ type: "proposal_ready", proposal });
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
      internal.activeEmit?.({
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

  async sendMessage(
    sessionId: string,
    options: SendAgentMessageOptions,
    onEvent: (event: ArchitectStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const internal = this.sessions.get(sessionId);
    if (!internal) {
      throw new Error(`Architect session "${sessionId}" not found.`);
    }
    if (internal.state.activeTurn) {
      throw new Error("A turn is already active for this session.");
    }

    const userMsg: ArchitectMessage = {
      id: `msg-${crypto.randomUUID()}`,
      role: "user",
      text: options.text,
      createdAt: Date.now(),
    };
    internal.state.messages.push(userMsg);

    const assistantMsg: ArchitectMessage = {
      id: `msg-${crypto.randomUUID()}`,
      role: "assistant",
      text: "",
      thoughts: [],
      toolEvents: [],
      createdAt: Date.now(),
    };
    internal.state.messages.push(assistantMsg);

    const turnAbort = new AbortController();
    const onExternalAbort = () => {
      turnAbort.abort();
      void this.cancelTurn(sessionId);
    };
    signal?.addEventListener("abort", onExternalAbort, { once: true });

    internal.state.activeTurn = true;
    internal.activeEmit = onEvent;
    internal.activeAbort = turnAbort;
    this.activeSessionIds.add(sessionId);

    try {
      const acpSession = await this.ensureConnected(internal);
      const promptText = buildArchitectPrompt(internal.state, options.text, options.mode ?? "chat");
      const promptPromise = acpSession.prompt(promptText);

      let stopReason: string | undefined;
      while (!turnAbort.signal.aborted) {
        const msg = await acpSession.nextUpdate();
        if (msg.kind === "stop") {
          stopReason = msg.stopReason;
          break;
        }
        const update = msg.update;
        if (update.sessionUpdate === "agent_message_chunk") {
          if (update.content.type === "text") {
            assistantMsg.text += update.content.text;
            onEvent({ type: "text", text: update.content.text });
          }
        } else if (update.sessionUpdate === "agent_thought_chunk") {
          if (update.content.type === "text") {
            assistantMsg.thoughts?.push(update.content.text);
            onEvent({ type: "thought", text: update.content.text });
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
          onEvent({ type: "tool_call", toolName, status });
        }
      }

      await promptPromise.catch(() => {});
      onEvent({ type: "done", messageId: assistantMsg.id, stopReason });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onEvent({ type: "error", message });
    } finally {
      signal?.removeEventListener("abort", onExternalAbort);
      internal.state.activeTurn = false;
      internal.activeEmit = null;
      internal.activeAbort = null;
      this.activeSessionIds.delete(sessionId);
    }
  }

  async cancelTurn(sessionId: string): Promise<boolean> {
    const internal = this.sessions.get(sessionId);
    if (!internal) {
      return false;
    }
    internal.activeAbort?.abort();
    if (internal.connection && internal.acpSession) {
      try {
        await internal.connection.agent.notify(AGENT_METHODS.session_cancel, {
          sessionId: internal.acpSession.sessionId,
        });
      } catch {
        // Ignore cancel failures on dead processes
      }
    }
    return true;
  }

  private async teardownSession(internal: InternalSession): Promise<void> {
    internal.activeAbort?.abort();
    internal.acpSession?.dispose();
    internal.connection?.close();
    if (internal.process && !internal.process.killed) {
      internal.process.kill("SIGTERM");
    }
    internal.acpSession = null;
    internal.connection = null;
    internal.process = null;
  }

  async dispose(): Promise<void> {
    const all = [...this.sessions.values()];
    this.sessions.clear();
    await Promise.all(all.map((s) => this.teardownSession(s)));
  }
}
