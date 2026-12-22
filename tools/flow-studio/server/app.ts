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
import { discoverModels, resolveSafeRepoPath } from "./discovery.ts";
import {
  FileAccessDeniedError,
  FileConflictError,
  FileNotFoundError,
  readAllowedFile,
  writeAllowedFile,
} from "./files.ts";
import { StateStore } from "./state-store.ts";
import { CheckCancelledError, type WorkerCheckJob, WorkerHost } from "./worker-host.ts";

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
    throw new Error("Check request must specify a valid modelId or entryPath.");
  }

  const sourceKind: ModelSourceKind =
    body.sourceKind ?? model?.sourceKind ?? (entryPath.endsWith(".tla.ts") ? "tla-ts" : "tla");

  const readFileContent = async (relPath: string): Promise<string | undefined> => {
    if (Object.hasOwn(overrideFiles, relPath)) {
      return overrideFiles[relPath];
    }
    const safePath = resolveSafeRepoPath(repoRoot, relPath);
    return readTextIfExists(safePath);
  };

  const entrySource = await readFileContent(entryPath);
  if (entrySource === undefined) {
    throw new Error(`Model entry file not found: ${entryPath}`);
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
    let body: FileWriteRequest;
    try {
      body = (await c.req.json()) as FileWriteRequest;
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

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
    let body: CheckRequest;
    try {
      body = (await c.req.json()) as CheckRequest;
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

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
      const message = err instanceof Error ? err.message : String(err);
      const status = message.includes("escapes repository root")
        ? 403
        : message.includes("not found") || message.includes("must specify")
          ? 400
          : 500;
      return c.json({ error: message }, status);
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
