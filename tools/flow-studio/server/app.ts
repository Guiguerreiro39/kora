import fs from "node:fs/promises";
import path from "node:path";
import { Hono } from "hono";
import type {
  CheckCancelledResponse,
  CheckRequest,
  DiscoveredModel,
  FileWriteRequest,
  ModelSourceKind,
  ModelsResponse,
} from "../shared/snapshot.ts";
import { discoverModels } from "./discovery.ts";
import {
  FileAccessDeniedError,
  FileConflictError,
  FileNotFoundError,
  readAllowedFile,
  resolveAllowedRepoFile,
  writeAllowedFile,
} from "./files.ts";
import { StateStore } from "./state-store.ts";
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

function isLoopbackOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return (
      hostname === "127.0.0.1" ||
      hostname === "localhost" ||
      hostname === "::1" ||
      hostname === "[::1]"
    );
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

async function readTextIfExists(fullPath: string): Promise<string | undefined> {
  try {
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

  const extraFiles: Record<string, string> = {};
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
  } else if (sourceKind === "tla") {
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
    if (relPath === entryPath) {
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
} {
  const repoRoot = path.resolve(options.repoRoot ?? DEFAULT_REPO_ROOT);
  const workerHost = options.workerHost ?? new WorkerHost();
  const stateStore = options.stateStore ?? new StateStore();
  const distDir = options.distDir ?? path.resolve(import.meta.dirname, "../dist");

  const app = new Hono();

  // Enforce loopback-only Host & Origin headers on all API endpoints to block DNS rebinding
  // and cross-site requests from arbitrary browser tabs.
  app.use("/api/*", async (c, next) => {
    const host = c.req.header("host");
    if (host !== undefined && !isLoopbackHost(host)) {
      return c.json({ error: "Forbidden host header" }, 403);
    }
    const origin = c.req.header("origin");
    if (origin !== undefined && !isLoopbackOrigin(origin)) {
      return c.json({ error: "Cross-origin requests are forbidden" }, 403);
    }
    await next();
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
    const body = rawBody as unknown as FileWriteRequest;

    if (typeof body.path !== "string" || typeof body.content !== "string") {
      return c.json({ error: "PUT /api/files requires string `path` and `content`." }, 400);
    }

    try {
      const result = await writeAllowedFile(repoRoot, body);
      return c.json(result);
    } catch (err) {
      if (err instanceof FileAccessDeniedError) {
        return c.json({ error: err.message }, 403);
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
    const body = rawBody as CheckRequest;

    try {
      const job = await resolveCheckJob(body, repoRoot);
      const { response, raw, bucketStates } = await workerHost.runCheckWithIndex(job, {
        cancelPrevious: body.supersede !== false,
      });
      if (raw) {
        stateStore.set({
          modelId: response.snapshot.modelId,
          raw,
          snapshot: response.snapshot,
          bucketStates,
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
      const stat = await fs.stat(candidate);
      if (stat.isFile()) {
        const data = await fs.readFile(candidate);
        const ext = path.extname(candidate).toLowerCase();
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

  return { app, workerHost, stateStore };
}
