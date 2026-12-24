import fs from "node:fs/promises";
import path from "node:path";
import { Hono } from "hono";
import type {
  CheckCancelledResponse,
  CheckRequest,
  DiscoveredModel,
  FileWriteRequest,
  FlowBriefPatch,
  ModelSourceKind,
  ModelsResponse,
  PlayableTrace,
  PlayableTraceStep,
  PreviewEvaluateResponse,
  TddKitRequest,
  TddKitTier,
  TraceTone,
  WitnessPathStep,
  WitnessRequest,
} from "../shared/snapshot.ts";
import { AcpAgentRunner, type AgentRunner, NoAcpProviderError } from "./acp-runner.ts";
import { discoverModels } from "./discovery.ts";
import {
  FileAccessDeniedError,
  FileConflictError,
  FileNotFoundError,
  readAllowedFile,
  resolveAllowedRepoFile,
  writeAllowedFile,
} from "./files.ts";
import { explainDisabledActions } from "./guard-extractor.ts";
import { handleMcpHttpRequest } from "./mcp-server.ts";
import { runMutantAudit } from "./mutant-audit.ts";
import { evaluateStatePreview, validatePlainJsonObject } from "./preview-evaluator.ts";
import { computeModelHealthReport } from "./scenarios-health.ts";
import { StateStore } from "./state-store.ts";
import { BadTddKitRequestError, generateTddKit } from "./tdd-kit.ts";
import { BadNdjsonError, JavaTlcRunner, type TlcRunner } from "./tlc-runner.ts";
import { createFlowStudioToolCore, type FlowStudioToolCore } from "./tool-core.ts";
import { enrichTraceWithView, extractViewActors } from "./view-sandbox.ts";
import { CheckCancelledError, type WorkerCheckJob, WorkerHost } from "./worker-host.ts";

class BadCheckRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadCheckRequestError";
  }
}

const LOOPBACK_HOST_RE = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;

function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOST_RE.test(host.trim());
}

function isLoopbackOrigin(origin: string, expectedHost: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:") {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname !== "127.0.0.1" &&
      hostname !== "localhost" &&
      hostname !== "::1" &&
      hostname !== "[::1]"
    ) {
      return false;
    }
    return parsed.host.toLowerCase() === expectedHost.trim().toLowerCase();
  } catch {
    return false;
  }
}

function isJsonContentType(contentType: string | undefined): boolean {
  if (!contentType) {
    return false;
  }
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface FlowStudioAppOptions {
  repoRoot?: string;
  workerHost?: WorkerHost;
  stateStore?: StateStore;
  distDir?: string;
  agentRunner?: AgentRunner;
  tlcRunner?: TlcRunner;
  mcpUrl?: string;
  env?: NodeJS.ProcessEnv;
  whichFn?: (binary: string, env: NodeJS.ProcessEnv) => string | null;
}

const DEFAULT_REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const ALLOWED_FETCH_SITES = new Set(["same-origin", "none"]);
const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_STATES_CEILING = 200_000;
const MIN_TIMEOUT_MS = 20;
const MAX_TIMEOUT_MS = 60_000;

function validatePlainRecord(raw: unknown, label: string): Record<string, unknown> {
  if (!isPlainObject(raw)) {
    throw new BadCheckRequestError(`${label} must be a JSON object.`);
  }
  const copy: Record<string, unknown> = Object.create(null);
  for (const [key, val] of Object.entries(raw)) {
    if (PROHIBITED_KEYS.has(key)) {
      throw new BadCheckRequestError(`Invalid key in ${label}: ${key}`);
    }
    copy[key] = val;
  }
  return copy;
}

const VALID_TRACE_TONES = new Set<TraceTone>(["counterexample", "witness", "interactive"]);

function validatePlayableTrace(raw: unknown): PlayableTrace {
  if (!isPlainObject(raw)) {
    throw new BadCheckRequestError("`trace` must be a JSON object.");
  }
  if (typeof raw.id !== "string" || raw.id.trim().length === 0) {
    throw new BadCheckRequestError("`trace.id` must be a non-empty string.");
  }
  if (typeof raw.title !== "string") {
    throw new BadCheckRequestError("`trace.title` must be a string.");
  }
  if (typeof raw.tone !== "string" || !VALID_TRACE_TONES.has(raw.tone as TraceTone)) {
    throw new BadCheckRequestError(
      "`trace.tone` must be 'counterexample', 'witness', or 'interactive'.",
    );
  }
  if (raw.invariantName !== undefined && typeof raw.invariantName !== "string") {
    throw new BadCheckRequestError("`trace.invariantName` must be a string.");
  }
  if (
    raw.loopStartIndex !== undefined &&
    (typeof raw.loopStartIndex !== "number" ||
      !Number.isInteger(raw.loopStartIndex) ||
      raw.loopStartIndex < 0)
  ) {
    throw new BadCheckRequestError("`trace.loopStartIndex` must be a non-negative integer.");
  }
  if (!Array.isArray(raw.steps)) {
    throw new BadCheckRequestError("`trace.steps` must be an array.");
  }

  const steps: PlayableTraceStep[] = raw.steps.map((rawStep, idx) => {
    if (!isPlainObject(rawStep)) {
      throw new BadCheckRequestError(`\`trace.steps[${idx}]\` must be a JSON object.`);
    }
    if (typeof rawStep.stepIndex !== "number" || !Number.isInteger(rawStep.stepIndex)) {
      throw new BadCheckRequestError(`\`trace.steps[${idx}].stepIndex\` must be an integer.`);
    }
    for (const reqKey of ["action", "label", "quotientNodeId", "concreteStateId"] as const) {
      if (typeof rawStep[reqKey] !== "string") {
        throw new BadCheckRequestError(`\`trace.steps[${idx}].${reqKey}\` must be a string.`);
      }
    }
    if (
      !Array.isArray(rawStep.changedVars) ||
      !rawStep.changedVars.every((v) => typeof v === "string")
    ) {
      throw new BadCheckRequestError(
        `\`trace.steps[${idx}].changedVars\` must be an array of strings.`,
      );
    }
    const vars = validatePlainRecord(rawStep.vars, `trace.steps[${idx}].vars`);
    const optStrings: Partial<
      Pick<
        PlayableTraceStep,
        "signature" | "actor" | "fromActor" | "toActor" | "message" | "narration"
      >
    > = {};
    for (const optKey of [
      "signature",
      "actor",
      "fromActor",
      "toActor",
      "message",
      "narration",
    ] as const) {
      if (rawStep[optKey] !== undefined) {
        if (typeof rawStep[optKey] !== "string") {
          throw new BadCheckRequestError(`\`trace.steps[${idx}].${optKey}\` must be a string.`);
        }
        optStrings[optKey] = rawStep[optKey];
      }
    }

    return {
      stepIndex: rawStep.stepIndex,
      action: rawStep.action as string,
      label: rawStep.label as string,
      quotientNodeId: rawStep.quotientNodeId as string,
      concreteStateId: rawStep.concreteStateId as string,
      vars,
      changedVars: [...rawStep.changedVars],
      ...optStrings,
    };
  });

  return {
    id: raw.id,
    title: raw.title,
    tone: raw.tone as TraceTone,
    ...(typeof raw.invariantName === "string" ? { invariantName: raw.invariantName } : {}),
    ...(typeof raw.loopStartIndex === "number" ? { loopStartIndex: raw.loopStartIndex } : {}),
    steps,
  };
}

function validateCheckRequest(rawBody: Record<string, unknown>): CheckRequest {
  if (rawBody.modelId !== undefined && typeof rawBody.modelId !== "string") {
    throw new BadCheckRequestError("`modelId` must be a string.");
  }
  if (rawBody.entryPath !== undefined && typeof rawBody.entryPath !== "string") {
    throw new BadCheckRequestError("`entryPath` must be a string.");
  }
  if (
    rawBody.sourceKind !== undefined &&
    rawBody.sourceKind !== "tla" &&
    rawBody.sourceKind !== "tla-ts"
  ) {
    throw new BadCheckRequestError("`sourceKind` must be 'tla' or 'tla-ts'.");
  }
  if (
    rawBody.viewSource !== undefined &&
    rawBody.viewSource !== null &&
    typeof rawBody.viewSource !== "string"
  ) {
    throw new BadCheckRequestError("`viewSource` must be a string or null.");
  }
  if (rawBody.supersede !== undefined && typeof rawBody.supersede !== "boolean") {
    throw new BadCheckRequestError("`supersede` must be a boolean.");
  }

  let files: Record<string, string> | undefined;
  if (rawBody.files !== undefined) {
    if (!isPlainObject(rawBody.files)) {
      throw new BadCheckRequestError("`files` must be a JSON object mapping paths to strings.");
    }
    files = Object.create(null) as Record<string, string>;
    for (const [key, val] of Object.entries(rawBody.files)) {
      if (PROHIBITED_KEYS.has(key) || typeof val !== "string") {
        throw new BadCheckRequestError(`Invalid override entry in \`files\`: ${key}`);
      }
      files[key] = val;
    }
  }

  let projection: CheckRequest["projection"];
  if (rawBody.projection !== undefined) {
    if (!isPlainObject(rawBody.projection)) {
      throw new BadCheckRequestError("`projection` must be a JSON object.");
    }
    const mode = rawBody.projection.mode;
    if (mode !== undefined && mode !== "view" && mode !== "raw" && mode !== "variables") {
      throw new BadCheckRequestError("`projection.mode` must be 'view', 'raw', or 'variables'.");
    }
    const vars = rawBody.projection.variables;
    if (vars !== undefined && (!Array.isArray(vars) || !vars.every((v) => typeof v === "string"))) {
      throw new BadCheckRequestError("`projection.variables` must be an array of strings.");
    }
    projection = {
      ...(mode !== undefined ? { mode } : {}),
      ...(vars !== undefined ? { variables: vars } : {}),
    };
  }

  let limits: CheckRequest["limits"];
  if (rawBody.limits !== undefined) {
    if (!isPlainObject(rawBody.limits)) {
      throw new BadCheckRequestError("`limits` must be a JSON object.");
    }
    const maxStates = rawBody.limits.maxStates;
    if (
      maxStates !== undefined &&
      (typeof maxStates !== "number" ||
        !Number.isInteger(maxStates) ||
        maxStates < 1 ||
        maxStates > MAX_STATES_CEILING)
    ) {
      throw new BadCheckRequestError(
        `\`limits.maxStates\` must be an integer between 1 and ${MAX_STATES_CEILING}.`,
      );
    }
    const timeoutMs = rawBody.limits.timeoutMs;
    if (
      timeoutMs !== undefined &&
      (typeof timeoutMs !== "number" ||
        !Number.isInteger(timeoutMs) ||
        timeoutMs < MIN_TIMEOUT_MS ||
        timeoutMs > MAX_TIMEOUT_MS)
    ) {
      throw new BadCheckRequestError(
        `\`limits.timeoutMs\` must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}.`,
      );
    }
    limits = {
      ...(maxStates !== undefined ? { maxStates } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    };
  }

  return {
    ...(rawBody.modelId !== undefined ? { modelId: rawBody.modelId } : {}),
    ...(rawBody.entryPath !== undefined ? { entryPath: rawBody.entryPath } : {}),
    ...(rawBody.sourceKind !== undefined ? { sourceKind: rawBody.sourceKind } : {}),
    ...(rawBody.viewSource !== undefined ? { viewSource: rawBody.viewSource } : {}),
    ...(rawBody.supersede !== undefined ? { supersede: rawBody.supersede } : {}),
    ...(files !== undefined ? { files } : {}),
    ...(projection !== undefined ? { projection } : {}),
    ...(limits !== undefined ? { limits } : {}),
  };
}

async function readTextIfExists(fullPath: string): Promise<string | undefined> {
  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) {
      return undefined;
    }
    return await fs.readFile(fullPath, "utf8");
  } catch {
    return undefined;
  }
}

export async function resolveCheckJob(
  body: CheckRequest,
  repoRoot: string,
): Promise<WorkerCheckJob> {
  const overrideFiles = body.files ?? {};
  const discovered = await discoverModels(repoRoot);

  let model: DiscoveredModel | undefined;
  if (body.modelId) {
    model = discovered.find((m) => m.id === body.modelId || m.entryPath === body.modelId);
  } else if (body.entryPath) {
    model = discovered.find((m) => m.entryPath === body.entryPath);
  }

  const entryPath = body.entryPath ?? model?.entryPath;
  if (!entryPath) {
    throw new BadCheckRequestError("Check request must specify a valid modelId or entryPath.");
  }

  const sourceKind: ModelSourceKind =
    body.sourceKind ?? model?.sourceKind ?? (entryPath.endsWith(".tla.ts") ? "tla-ts" : "tla");

  const readFileContent = async (relPath: string): Promise<string | undefined> => {
    if (Object.hasOwn(overrideFiles, relPath)) {
      return overrideFiles[relPath];
    }
    const { fullPath } = await resolveAllowedRepoFile(repoRoot, relPath);
    return readTextIfExists(fullPath);
  };

  const entrySource = await readFileContent(entryPath);
  if (entrySource === undefined) {
    throw new BadCheckRequestError(`Model entry file not found: ${entryPath}`);
  }

  const extraFiles: Record<string, string> = Object.create(null);
  let configSource: string | undefined;
  let viewSource: string | null | undefined = body.viewSource;
  let viewPath = model?.viewPath;

  if (model) {
    for (const file of model.files) {
      if (file.role === "entry") {
        continue;
      }
      const content = await readFileContent(file.path);
      if (content === undefined) {
        continue;
      }
      if (file.role === "config") {
        configSource = content;
      } else if (file.role === "view") {
        if (viewSource === undefined) {
          viewSource = content;
        }
      } else if (file.role === "machine") {
        extraFiles[file.path] = content;
      }
    }
  } else if (sourceKind === "tla" && entryPath.endsWith(".tla")) {
    const inferredCfg = entryPath.replace(/\.tla$/, ".cfg");
    configSource = await readFileContent(inferredCfg);
    if (viewSource === undefined) {
      const inferredView = entryPath.replace(/\.tla$/, ".view.mjs");
      const foundView = await readFileContent(inferredView);
      if (foundView !== undefined) {
        viewSource = foundView;
        viewPath = inferredView;
      }
    }
  }

  // Merge any additional override files passed in the request
  for (const [relPath, content] of Object.entries(overrideFiles)) {
    if (PROHIBITED_KEYS.has(relPath) || relPath === entryPath) {
      continue;
    }
    if (sourceKind === "tla" && relPath.endsWith(".cfg")) {
      configSource = content;
    } else if (relPath.endsWith(".view.mjs")) {
      if (viewSource === undefined) {
        viewSource = content;
        viewPath = relPath;
      }
    } else {
      extraFiles[relPath] = content;
    }
  }

  const title = model?.title ?? path.posix.basename(entryPath).replace(/(\.tla\.ts|\.tla)$/, "");

  return {
    modelId: model?.id ?? body.modelId ?? entryPath,
    title,
    sourceKind,
    entryPath,
    entrySource,
    configSource,
    extraFiles,
    viewPath,
    viewSource: viewSource === null ? null : viewSource,
    projection: body.projection,
    limits: body.limits,
  };
}

export function createFlowStudioApp(options: FlowStudioAppOptions = {}): {
  app: Hono;
  workerHost: WorkerHost;
  stateStore: StateStore;
  toolCore: FlowStudioToolCore;
  agentRunner: AgentRunner;
} {
  const repoRoot = path.resolve(options.repoRoot ?? DEFAULT_REPO_ROOT);
  const workerHost = options.workerHost ?? new WorkerHost();
  const stateStore = options.stateStore ?? new StateStore();
  const distDir = options.distDir ?? path.resolve(import.meta.dirname, "../dist");
  const tlcRunner = options.tlcRunner ?? new JavaTlcRunner({ env: options.env });
  const mcpUrl = options.mcpUrl ?? "http://127.0.0.1:4310/mcp";
  let defaultAcpRunner: AcpAgentRunner | null = null;
  const toolCore = createFlowStudioToolCore({
    repoRoot,
    workerHost,
    stateStore,
    callbacks: {
      onBriefUpdated: (brief) => defaultAcpRunner?.handleBriefUpdated(brief),
      onDraftChecked: (draft) =>
        defaultAcpRunner?.handleDraftChecked({
          modelId: draft.modelId,
          snapshot: draft.snapshot,
          diagnostics: draft.diagnostics,
          ...(draft.compiledTla !== undefined ? { compiledTla: draft.compiledTla } : {}),
          ...(draft.health ? { health: draft.health } : {}),
        }),
      onVacuityAudited: (audit) => defaultAcpRunner?.handleVacuityAudited(audit),
      onProposalReady: (proposal) => defaultAcpRunner?.handleProposalReady(proposal),
    },
  });
  let agentRunner: AgentRunner;
  if (options.agentRunner) {
    agentRunner = options.agentRunner;
  } else {
    defaultAcpRunner = new AcpAgentRunner({
      repoRoot,
      toolCore,
      mcpUrl,
      env: options.env,
      whichFn: options.whichFn,
    });
    agentRunner = defaultAcpRunner;
  }

  const app = new Hono();

  // Enforce loopback-only Host header and security hardening headers on all routes.
  app.use("*", async (c, next) => {
    const host = c.req.header("host");
    if (host !== undefined && !isLoopbackHost(host)) {
      return c.json({ error: "Forbidden host header" }, 403);
    }
    await next();
    c.res.headers.set("X-Content-Type-Options", "nosniff");
    c.res.headers.set("Cross-Origin-Resource-Policy", "same-site");
    c.res.headers.set("X-Frame-Options", "DENY");
    c.res.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  });

  // Enforce same-origin / loopback Origin and Sec-Fetch-Site on all API and MCP endpoints.
  const loopbackBoundaryGuard = async (c: import("hono").Context, next: import("hono").Next) => {
    const hostHeader = c.req.header("host");
    const expectedHost = hostHeader ?? new URL(c.req.url).host;
    const origin = c.req.header("origin");
    if (origin !== undefined && !isLoopbackOrigin(origin, expectedHost)) {
      return c.json({ error: "Cross-origin requests are forbidden" }, 403);
    }
    const fetchSite = c.req.header("sec-fetch-site");
    if (fetchSite !== undefined && !ALLOWED_FETCH_SITES.has(fetchSite.toLowerCase())) {
      return c.json({ error: "Cross-site requests are forbidden" }, 403);
    }
    await next();
  };
  app.use("/api/*", loopbackBoundaryGuard);
  app.use("/mcp", loopbackBoundaryGuard);
  app.use("/mcp/*", loopbackBoundaryGuard);

  app.all("/mcp", async (c) => handleMcpHttpRequest(c.req.raw, toolCore));
  app.all("/mcp/*", async (c) => handleMcpHttpRequest(c.req.raw, toolCore));

  app.get("/api/agent/providers", (c) => c.json(agentRunner.listProviders()));

  app.get("/api/agent/sessions", (c) => c.json({ sessions: agentRunner.listSessions() }));

  app.post("/api/agent/sessions", async (c) => {
    const contentType = c.req.header("content-type");
    if (contentType !== undefined && !isJsonContentType(contentType)) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    let body: Record<string, unknown> = {};
    const rawText = await c.req.text();
    if (rawText.trim().length > 0 && !isJsonContentType(contentType)) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    if (rawText.trim().length > 0) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return c.json({ error: "Invalid JSON body" }, 400);
      }
      if (!isPlainObject(parsed)) {
        return c.json({ error: "Body must be a JSON object." }, 400);
      }
      body = parsed;
    }

    try {
      const tier = body.tier === "B" ? "B" : "A";
      const providerId = typeof body.providerId === "string" ? body.providerId : undefined;
      const brief = isPlainObject(body.brief) ? (body.brief as FlowBriefPatch) : undefined;
      const session = agentRunner.createSession({ providerId, tier, brief });
      return c.json(session, 201);
    } catch (err) {
      if (err instanceof NoAcpProviderError) {
        return c.json({ error: err.message, setupHint: err.setupHint }, 503);
      }
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  });

  app.get("/api/agent/sessions/:sessionId", (c) => {
    const session = agentRunner.getSession(c.req.param("sessionId"));
    if (!session) {
      return c.json({ error: "Architect session not found." }, 404);
    }
    return c.json(session);
  });

  app.put("/api/agent/sessions/:sessionId/brief", async (c) => {
    if (!isJsonContentType(c.req.header("content-type"))) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    let parsed: unknown;
    try {
      parsed = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    if (!isPlainObject(parsed)) {
      return c.json({ error: "Brief patch must be a JSON object." }, 400);
    }
    const updated = agentRunner.updateBrief(c.req.param("sessionId"), parsed as FlowBriefPatch);
    if (!updated) {
      return c.json({ error: "Architect session not found." }, 404);
    }
    return c.json(updated);
  });

  const createSseResponse = (
    sessionId: string,
    after: number,
    signal: AbortSignal,
  ): Response | null => {
    if (!agentRunner.getSession(sessionId)) {
      return null;
    }
    const encoder = new TextEncoder();
    let unsubscribe = () => {};
    let closed = false;

    const cleanup = () => {
      if (closed) {
        return;
      }
      closed = true;
      signal.removeEventListener("abort", cleanup);
      unsubscribe();
    };

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const safeClose = () => {
          cleanup();
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        };
        const sub = agentRunner.subscribeEvents(sessionId, {
          after,
          onEvent(event) {
            if (closed) {
              return;
            }
            try {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            } catch {
              cleanup();
            }
          },
          onClose: safeClose,
        });
        if (!sub) {
          safeClose();
          return;
        }
        unsubscribe = sub.unsubscribe;
        if (!sub.activeTurn) {
          safeClose();
          return;
        }
        if (signal.aborted) {
          safeClose();
          return;
        }
        signal.addEventListener("abort", cleanup, { once: true });
      },
      cancel() {
        // Disconnect only unsubscribes this listener; active ACP turns continue running.
        cleanup();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  };

  app.get("/api/agent/sessions/:sessionId/events", (c) => {
    const sessionId = c.req.param("sessionId");
    if (!agentRunner.getSession(sessionId)) {
      return c.json({ error: "Architect session not found." }, 404);
    }
    const rawAfter = c.req.query("after");
    let after = 0;
    if (rawAfter !== undefined && rawAfter.trim().length > 0) {
      const parsedAfter = Number(rawAfter);
      if (!Number.isInteger(parsedAfter) || parsedAfter < 0) {
        return c.json({ error: "`after` must be a non-negative integer." }, 400);
      }
      after = parsedAfter;
    }
    const response = createSseResponse(sessionId, after, c.req.raw.signal);
    if (!response) {
      return c.json({ error: "Architect session not found." }, 404);
    }
    return response;
  });

  app.post("/api/agent/sessions/:sessionId/message", async (c) => {
    if (!isJsonContentType(c.req.header("content-type"))) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    let parsed: unknown;
    try {
      parsed = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    if (!isPlainObject(parsed) || typeof parsed.text !== "string") {
      return c.json({ error: "Message request requires string `text`." }, 400);
    }
    const sessionId = c.req.param("sessionId");
    const current = agentRunner.getSession(sessionId);
    if (!current) {
      return c.json({ error: "Architect session not found." }, 404);
    }
    if (current.activeTurn) {
      return c.json({ error: "A turn is already active for this session." }, 409);
    }
    const mode = parsed.mode === "generate_draft" ? "generate_draft" : "chat";
    let startEventIndex: number;
    try {
      ({ startEventIndex } = agentRunner.startTurn(sessionId, {
        text: parsed.text,
        mode,
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message }, message.includes("already active") ? 409 : 500);
    }

    const response = createSseResponse(sessionId, startEventIndex, c.req.raw.signal);
    if (!response) {
      return c.json({ error: "Architect session not found." }, 404);
    }
    return response;
  });

  app.post("/api/agent/sessions/:sessionId/cancel", async (c) => {
    const ok = await agentRunner.cancelTurn(c.req.param("sessionId"));
    if (!ok) {
      return c.json({ error: "Architect session not found." }, 404);
    }
    return c.json({ cancelled: true });
  });

  app.get("/api/health", (c) => c.json({ status: "ok" }));

  app.get("/api/models", async (c) => {
    const models = await discoverModels(repoRoot);
    const response: ModelsResponse = { models };
    return c.json(response);
  });

  app.get("/api/files", async (c) => {
    const filePath = c.req.query("path");
    if (!filePath) {
      return c.json({ error: "Missing required `path` query parameter." }, 400);
    }

    try {
      const result = await readAllowedFile(repoRoot, filePath);
      return c.json(result);
    } catch (err) {
      if (err instanceof FileAccessDeniedError) {
        return c.json({ error: err.message }, 403);
      }
      if (err instanceof FileNotFoundError) {
        return c.json({ error: err.message }, 404);
      }
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message }, 500);
    }
  });

  app.put("/api/files", async (c) => {
    if (!isJsonContentType(c.req.header("content-type"))) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    if (!isPlainObject(rawBody)) {
      return c.json({ error: "PUT /api/files body must be a JSON object." }, 400);
    }
    if (typeof rawBody.path !== "string" || typeof rawBody.content !== "string") {
      return c.json({ error: "PUT /api/files requires string `path` and `content`." }, 400);
    }
    if (rawBody.force !== undefined && typeof rawBody.force !== "boolean") {
      return c.json({ error: "`force` must be a boolean." }, 400);
    }
    if (rawBody.create !== undefined && typeof rawBody.create !== "boolean") {
      return c.json({ error: "`create` must be a boolean." }, 400);
    }
    if (
      rawBody.expectedMtimeMs !== undefined &&
      rawBody.expectedMtimeMs !== null &&
      (typeof rawBody.expectedMtimeMs !== "number" || !Number.isFinite(rawBody.expectedMtimeMs))
    ) {
      return c.json({ error: "`expectedMtimeMs` must be a finite number or null." }, 400);
    }
    const body: FileWriteRequest = {
      path: rawBody.path,
      content: rawBody.content,
      ...(rawBody.expectedMtimeMs !== undefined
        ? { expectedMtimeMs: rawBody.expectedMtimeMs }
        : {}),
      ...(rawBody.force !== undefined ? { force: rawBody.force } : {}),
      ...(rawBody.create !== undefined ? { create: rawBody.create } : {}),
    };

    try {
      const result = await writeAllowedFile(repoRoot, body);
      return c.json(result);
    } catch (err) {
      if (err instanceof FileAccessDeniedError) {
        return c.json({ error: err.message }, 403);
      }
      if (err instanceof FileNotFoundError) {
        return c.json({ error: err.message }, 404);
      }
      if (err instanceof FileConflictError) {
        return c.json(err.conflict, 409);
      }
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message }, 500);
    }
  });

  app.post("/api/check", async (c) => {
    if (!isJsonContentType(c.req.header("content-type"))) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    if (!isPlainObject(rawBody)) {
      return c.json({ error: "POST /api/check body must be a JSON object." }, 400);
    }

    try {
      const body = validateCheckRequest(rawBody);
      const job = await resolveCheckJob(body, repoRoot);
      const { response, raw, bucketStates, graphIndex } = await workerHost.runCheckWithIndex(job, {
        cancelPrevious: body.supersede !== false,
      });
      if (raw) {
        stateStore.set({
          modelId: response.snapshot.modelId,
          snapshot: response.snapshot,
          bucketStates,
          ...(graphIndex ? { graphIndex } : {}),
          jobContext: {
            sourceKind: job.sourceKind,
            entryPath: job.entryPath,
            entrySource: job.entrySource,
            configSource: job.configSource,
            extraFiles: job.extraFiles,
            viewPath: job.viewPath,
            viewSource: job.viewSource,
            compiledTla: response.compiledTla,
          },
        });
      }
      return c.json(response);
    } catch (err) {
      if (err instanceof CheckCancelledError) {
        const cancelledBody: CheckCancelledResponse = {
          cancelled: true,
          error: err.message,
        };
        return c.json(cancelledBody, 409);
      }
      if (err instanceof FileAccessDeniedError) {
        return c.json({ error: err.message }, 403);
      }
      if (err instanceof BadCheckRequestError) {
        return c.json({ error: err.message }, 400);
      }
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message }, 500);
    }
  });

  app.get("/api/models/:id/buckets/:bucketId/states", (c) => {
    const modelId = c.req.param("id");
    const bucketId = c.req.param("bucketId");
    const offsetParam = c.req.query("offset");
    const limitParam = c.req.query("limit");

    const parsedOffset = offsetParam !== undefined ? Number.parseInt(offsetParam, 10) : 0;
    const parsedLimit = limitParam !== undefined ? Number.parseInt(limitParam, 10) : 20;

    const result = stateStore.getBucketStates(modelId, bucketId, {
      offset: Number.isNaN(parsedOffset) ? 0 : parsedOffset,
      limit: Number.isNaN(parsedLimit) ? 20 : parsedLimit,
    });

    if (!result) {
      return c.json(
        { error: `No concrete states indexed for model "${modelId}" bucket "${bucketId}".` },
        404,
      );
    }

    return c.json(result);
  });

  app.get("/api/models/:id/play/initial", (c) => {
    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry?.graphIndex) {
      return c.json({ error: `No concrete graph indexed for model "${modelId}".` }, 404);
    }
    return c.json(entry.graphIndex.getInitialStates());
  });

  app.get("/api/models/:id/play/step/:stateId", (c) => {
    const modelId = c.req.param("id");
    const stateId = c.req.param("stateId");
    const entry = stateStore.get(modelId);
    if (!entry?.graphIndex) {
      return c.json({ error: `No concrete graph indexed for model "${modelId}".` }, 404);
    }
    const detail = entry.graphIndex.getStepDetail(stateId, undefined, entry.jobContext?.viewSource);
    if (!detail) {
      return c.json(
        { error: `Concrete state "${stateId}" not found for model "${modelId}".` },
        404,
      );
    }
    const disabledActions = entry.jobContext
      ? explainDisabledActions({
          sourceKind: entry.jobContext.sourceKind,
          entryPath: entry.jobContext.entryPath,
          entrySource: entry.jobContext.entrySource,
          configSource: entry.jobContext.configSource,
          viewSource: entry.jobContext.viewSource,
          vars: detail.vars,
          enabledActions: new Set(detail.enabledTransitions.map((t) => t.action)),
        })
      : [];
    const previewEval = evaluateStatePreview(detail.vars, entry.jobContext?.viewSource);
    return c.json({
      ...detail,
      disabledActions,
      preview: previewEval.descriptor,
    });
  });

  app.post("/api/models/:id/preview", async (c) => {
    if (!isJsonContentType(c.req.header("content-type"))) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    if (!isPlainObject(rawBody)) {
      return c.json({ error: "POST /api/models/:id/preview body must be a JSON object." }, 400);
    }

    let vars: Record<string, unknown>;
    try {
      vars = validatePlainJsonObject(rawBody.vars, "vars");
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }

    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry) {
      return c.json({ error: `No check result indexed for model "${modelId}".` }, 404);
    }

    const evaluated = evaluateStatePreview(vars, entry.jobContext?.viewSource);
    const response: PreviewEvaluateResponse = {
      modelId,
      source: evaluated.source,
      descriptor: evaluated.descriptor,
      ...(evaluated.warning ? { warning: evaluated.warning } : {}),
    };
    return c.json(response);
  });

  app.post("/api/models/:id/witness", async (c) => {
    if (!isJsonContentType(c.req.header("content-type"))) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    if (!isPlainObject(rawBody)) {
      return c.json({ error: "POST /api/models/:id/witness body must be a JSON object." }, 400);
    }
    for (const key of [
      "fromStateId",
      "targetBucketId",
      "targetStateId",
      "targetAction",
      "title",
    ] as const) {
      if (rawBody[key] !== undefined && typeof rawBody[key] !== "string") {
        return c.json({ error: `\`${key}\` must be a string.` }, 400);
      }
    }
    if (typeof rawBody.title === "string" && rawBody.title.length > 200) {
      return c.json({ error: "`title` must be at most 200 characters." }, 400);
    }
    if (typeof rawBody.title === "string" && rawBody.title.trim().length === 0) {
      return c.json({ error: "`title` must not be empty." }, 400);
    }

    let concretePath: WitnessPathStep[] | undefined;
    if (rawBody.concretePath !== undefined) {
      if (
        !Array.isArray(rawBody.concretePath) ||
        rawBody.concretePath.length === 0 ||
        rawBody.concretePath.length > 200
      ) {
        return c.json(
          { error: "`concretePath` must be a non-empty array of at most 200 steps." },
          400,
        );
      }
      concretePath = [];
      for (let i = 0; i < rawBody.concretePath.length; i += 1) {
        const item = rawBody.concretePath[i];
        if (!isPlainObject(item)) {
          return c.json({ error: `\`concretePath[${i}]\` must be an object.` }, 400);
        }
        if (
          typeof item.action !== "string" ||
          item.action.length === 0 ||
          item.action.length > 256
        ) {
          return c.json(
            { error: `\`concretePath[${i}].action\` must be a non-empty string (max 256 chars).` },
            400,
          );
        }
        if (
          typeof item.concreteStateId !== "string" ||
          item.concreteStateId.length === 0 ||
          item.concreteStateId.length > 256
        ) {
          return c.json(
            {
              error: `\`concretePath[${i}].concreteStateId\` must be a non-empty string (max 256 chars).`,
            },
            400,
          );
        }
        if (
          item.signature !== undefined &&
          (typeof item.signature !== "string" || item.signature.length > 256)
        ) {
          return c.json(
            { error: `\`concretePath[${i}].signature\` must be a string (max 256 chars).` },
            400,
          );
        }
        concretePath.push({
          action: item.action,
          concreteStateId: item.concreteStateId,
          ...(typeof item.signature === "string" ? { signature: item.signature } : {}),
        });
      }
    }

    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry?.graphIndex) {
      return c.json({ error: `No concrete graph indexed for model "${modelId}".` }, 404);
    }

    const title = typeof rawBody.title === "string" ? rawBody.title : undefined;
    const result = concretePath
      ? entry.graphIndex.buildTraceFromConcretePath(concretePath, title)
      : entry.graphIndex.findShortestWitness({
          ...(typeof rawBody.fromStateId === "string" ? { fromStateId: rawBody.fromStateId } : {}),
          ...(typeof rawBody.targetBucketId === "string"
            ? { targetBucketId: rawBody.targetBucketId }
            : {}),
          ...(typeof rawBody.targetStateId === "string"
            ? { targetStateId: rawBody.targetStateId }
            : {}),
          ...(typeof rawBody.targetAction === "string"
            ? { targetAction: rawBody.targetAction }
            : {}),
          ...(title !== undefined ? { title } : {}),
        } satisfies WitnessRequest);
    if (result.found && result.trace) {
      const resolvedTrace = title !== undefined ? { ...result.trace, title } : result.trace;
      if (entry.jobContext?.viewSource) {
        const actors = extractViewActors(entry.jobContext.viewSource);
        if (actors.length > 0) {
          return c.json({ ...result, trace: { ...resolvedTrace, actors } });
        }
      }
      return c.json({ ...result, trace: resolvedTrace });
    }
    return c.json(result);
  });

  app.post("/api/models/:id/trace/enrich", async (c) => {
    if (!isJsonContentType(c.req.header("content-type"))) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    if (!isPlainObject(rawBody)) {
      return c.json(
        { error: "POST /api/models/:id/trace/enrich body must be a JSON object." },
        400,
      );
    }

    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry) {
      return c.json({ error: `No check result indexed for model "${modelId}".` }, 404);
    }

    try {
      const trace = validatePlayableTrace(rawBody.trace);
      const enriched = enrichTraceWithView(trace, entry.jobContext?.viewSource);
      return c.json(enriched);
    } catch (err) {
      if (err instanceof BadCheckRequestError) {
        return c.json({ error: err.message }, 400);
      }
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message }, 500);
    }
  });

  app.get("/api/models/:id/health", (c) => {
    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry?.graphIndex) {
      return c.json({ error: `No concrete graph indexed for model "${modelId}".` }, 404);
    }
    return c.json(computeModelHealthReport(entry.graphIndex, entry.jobContext));
  });

  app.post("/api/models/:id/audit-vacuity", async (c) => {
    const contentType = c.req.header("content-type");
    if (contentType !== undefined && !isJsonContentType(contentType)) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry?.jobContext) {
      return c.json({ error: `No model context indexed for model "${modelId}".` }, 404);
    }
    const declaredInvariants = entry.snapshot.invariants
      .filter((inv) => inv.kind === "invariant")
      .map((inv) => inv.name);
    const result = await runMutantAudit({
      modelId,
      title: entry.snapshot.title,
      jobContext: entry.jobContext,
      declaredInvariants,
      workerHost,
    });
    return c.json(result);
  });

  app.post("/api/models/:id/tlc-crosscheck", async (c) => {
    const contentType = c.req.header("content-type");
    if (contentType !== undefined && !isJsonContentType(contentType)) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry?.jobContext) {
      return c.json({ error: `No model context indexed for model "${modelId}".` }, 404);
    }
    if (entry.jobContext.sourceKind !== "tla") {
      return c.json(
        { error: "Java TLC cross-check is only supported for Tier B (.tla) models." },
        400,
      );
    }
    const tlaTsBrokenInvariants = entry.snapshot.invariants
      .filter((inv) => inv.outcome === "broken")
      .map((inv) => inv.name)
      .sort();
    const result = await tlcRunner.runCrossCheck({
      modelId,
      jobContext: entry.jobContext,
      tlaTsDistinctStates: entry.snapshot.stats.distinctStates,
      tlaTsBrokenInvariants,
    });
    entry.lastTlcCrossCheck = result;
    return c.json(result);
  });

  app.post("/api/models/:id/trace-validate", async (c) => {
    if (!isJsonContentType(c.req.header("content-type"))) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    let parsed: unknown;
    try {
      parsed = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    if (!isPlainObject(parsed) || typeof parsed.ndjson !== "string") {
      return c.json(
        { error: "POST /api/models/:id/trace-validate requires string `ndjson`." },
        400,
      );
    }
    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry?.jobContext) {
      return c.json({ error: `No model context indexed for model "${modelId}".` }, 404);
    }
    if (entry.jobContext.sourceKind !== "tla") {
      return c.json(
        { error: "NDJSON trace validation is only supported for Tier B (.tla) models." },
        400,
      );
    }
    try {
      const result = await tlcRunner.runTraceValidation({
        modelId,
        jobContext: entry.jobContext,
        ndjson: parsed.ndjson,
      });
      return c.json(result);
    } catch (err) {
      if (err instanceof BadNdjsonError) {
        return c.json({ error: err.message }, 400);
      }
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  });

  app.post("/api/models/:id/tdd-kit", async (c) => {
    const contentType = c.req.header("content-type");
    if (contentType !== undefined && !isJsonContentType(contentType)) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }

    let request: TddKitRequest = {};
    const rawText = await c.req.text();
    if (rawText.trim().length > 0 && !isJsonContentType(contentType)) {
      return c.json({ error: "Content-Type must be application/json." }, 415);
    }
    if (rawText.trim().length > 0) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return c.json({ error: "Invalid JSON body" }, 400);
      }
      if (!isPlainObject(parsed)) {
        return c.json({ error: "POST /api/models/:id/tdd-kit body must be a JSON object." }, 400);
      }
      if (parsed.tier !== undefined && parsed.tier !== "A" && parsed.tier !== "B") {
        return c.json({ error: "`tier` must be 'A' or 'B'." }, 400);
      }
      if (parsed.targetDir !== undefined && typeof parsed.targetDir !== "string") {
        return c.json({ error: "`targetDir` must be a string." }, 400);
      }
      if (parsed.baseName !== undefined && typeof parsed.baseName !== "string") {
        return c.json({ error: "`baseName` must be a string." }, 400);
      }
      if (
        parsed.includePropertyAdapter !== undefined &&
        typeof parsed.includePropertyAdapter !== "boolean"
      ) {
        return c.json({ error: "`includePropertyAdapter` must be a boolean." }, 400);
      }
      request = {
        ...(parsed.tier !== undefined ? { tier: parsed.tier as TddKitTier } : {}),
        ...(parsed.targetDir !== undefined ? { targetDir: parsed.targetDir } : {}),
        ...(parsed.baseName !== undefined ? { baseName: parsed.baseName } : {}),
        ...(parsed.includePropertyAdapter !== undefined
          ? { includePropertyAdapter: parsed.includePropertyAdapter }
          : {}),
      };
    }

    const modelId = c.req.param("id");
    const entry = stateStore.get(modelId);
    if (!entry?.graphIndex) {
      return c.json({ error: `No concrete graph indexed for model "${modelId}".` }, 404);
    }

    try {
      const kit = await generateTddKit({
        repoRoot,
        modelId,
        snapshot: entry.snapshot,
        graphIndex: entry.graphIndex,
        jobContext: entry.jobContext,
        tlcCrossCheck: entry.lastTlcCrossCheck,
        request,
      });
      return c.json(kit);
    } catch (err) {
      if (err instanceof BadTddKitRequestError) {
        return c.json({ error: err.message }, 400);
      }
      if (err instanceof FileAccessDeniedError) {
        return c.json({ error: err.message }, 403);
      }
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message }, 500);
    }
  });

  // Static production UI fallback when dist/ exists
  app.get("*", async (c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.json({ error: "Not found" }, 404);
    }
    const cleanPath = c.req.path === "/" ? "index.html" : c.req.path.replace(/^\/+/, "");
    const resolvedDist = path.resolve(distDir);
    const candidate = path.resolve(resolvedDist, cleanPath);
    if (!candidate.startsWith(`${resolvedDist}${path.sep}`)) {
      return c.text("Forbidden", 403);
    }

    try {
      const realDist = await fs.realpath(resolvedDist);
      const realCandidate = await fs.realpath(candidate);
      if (!realCandidate.startsWith(`${realDist}${path.sep}`)) {
        return c.text("Forbidden", 403);
      }
      const stat = await fs.stat(realCandidate);
      if (stat.isFile()) {
        const data = await fs.readFile(realCandidate);
        const ext = path.extname(realCandidate).toLowerCase();
        return new Response(data, {
          status: 200,
          headers: { "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream" },
        });
      }
    } catch {
      // Fallback to index.html for SPA routes if built
    }

    try {
      const html = await fs.readFile(path.join(resolvedDist, "index.html"), "utf8");
      return c.html(html);
    } catch {
      return c.text("Kora Flow Studio UI is not built yet. Run `pnpm dev` or `pnpm build`.", 404);
    }
  });

  return { app, workerHost, stateStore, toolCore, agentRunner };
}
