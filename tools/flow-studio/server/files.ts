import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  FileConflictResponse,
  FileReadResponse,
  FileWriteRequest,
  FileWriteResponse,
} from "../shared/snapshot.ts";

export const ALLOWED_DIRECTORIES = [
  "api/src",
  "web/src",
  ".agents/skills",
  "tools/flow-studio",
] as const;

export const ALLOWED_EXTENSIONS = [".tla.ts", ".machine.ts", ".tla", ".cfg", ".view.mjs"] as const;

export class FileAccessDeniedError extends Error {
  readonly status = 403 as const;

  constructor(message: string) {
    super(message);
    this.name = "FileAccessDeniedError";
  }
}

export class FileNotFoundError extends Error {
  readonly status = 404 as const;

  constructor(message: string) {
    super(message);
    this.name = "FileNotFoundError";
  }
}

export class FileConflictError extends Error {
  readonly status = 409 as const;
  readonly conflict: FileConflictResponse;

  constructor(conflict: FileConflictResponse) {
    super(conflict.error);
    this.name = "FileConflictError";
    this.conflict = conflict;
  }
}

function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

function isInAllowedDirectory(posixRelPath: string): boolean {
  return ALLOWED_DIRECTORIES.some((dir) => posixRelPath.startsWith(`${dir}/`));
}

function hasAllowedExtension(posixRelPath: string): boolean {
  const baseName = path.posix.basename(posixRelPath);
  if (!baseName || baseName.startsWith(".")) {
    return false;
  }
  return ALLOWED_EXTENSIONS.some((ext) => baseName.endsWith(ext) && baseName.length > ext.length);
}

function normalizeAndValidateRawPath(rawPath: string): string {
  if (typeof rawPath !== "string" || rawPath.trim().length === 0) {
    throw new FileAccessDeniedError("Path must be a non-empty repo-relative path.");
  }
  if (rawPath.includes("\0")) {
    throw new FileAccessDeniedError("Path contains invalid null byte.");
  }
  if (rawPath.includes("\\")) {
    throw new FileAccessDeniedError("Path must use forward slashes.");
  }
  if (rawPath.endsWith("/")) {
    throw new FileAccessDeniedError(`Path must not end with a trailing slash: ${rawPath}`);
  }
  if (rawPath.startsWith("/") || /^[A-Za-z]:/.test(rawPath) || path.isAbsolute(rawPath)) {
    throw new FileAccessDeniedError(`Absolute paths are not allowed: ${rawPath}`);
  }

  const rawSegments = rawPath.split("/");
  for (const seg of rawSegments) {
    if (seg === "..") {
      throw new FileAccessDeniedError(`Path traversal is not allowed: ${rawPath}`);
    }
  }

  const normalized = path.posix.normalize(rawPath).replace(/^\.\//, "");
  if (
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.startsWith("/")
  ) {
    throw new FileAccessDeniedError(`Path escapes repository root: ${rawPath}`);
  }

  if (!isInAllowedDirectory(normalized)) {
    throw new FileAccessDeniedError(
      `Directory is outside the allowed Flow Studio roots (${ALLOWED_DIRECTORIES.join(", ")}): ${normalized}`,
    );
  }

  if (!hasAllowedExtension(normalized)) {
    throw new FileAccessDeniedError(
      `File extension is not allowed (${ALLOWED_EXTENSIONS.join(", ")}): ${normalized}`,
    );
  }

  return normalized;
}

async function resolveRealpathThroughAncestors(targetPath: string): Promise<string> {
  const remaining: string[] = [];
  let current = targetPath;

  while (true) {
    try {
      const real = await fs.realpath(current);
      return remaining.length > 0 ? path.join(real, ...remaining.reverse()) : real;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") {
        throw err;
      }
      // Reject dangling symlinks (fs.realpath throws ENOENT even though lstat detects a symlink)
      try {
        const lstat = await fs.lstat(current);
        if (lstat.isSymbolicLink()) {
          throw new FileAccessDeniedError(`Symlink target cannot be resolved: ${targetPath}`);
        }
      } catch (lstatErr) {
        if (lstatErr instanceof FileAccessDeniedError) {
          throw lstatErr;
        }
      }
      const parent = path.dirname(current);
      if (parent === current) {
        throw new FileAccessDeniedError("Could not resolve target path ancestor.");
      }
      remaining.push(path.basename(current));
      current = parent;
    }
  }
}

export async function resolveAllowedRepoFile(
  repoRoot: string,
  rawPath: string,
): Promise<{ normalizedPath: string; fullPath: string }> {
  const normalizedPath = normalizeAndValidateRawPath(rawPath);
  const realRepoRoot = await fs.realpath(path.resolve(repoRoot));
  const candidatePath = path.resolve(realRepoRoot, normalizedPath);

  if (!candidatePath.startsWith(`${realRepoRoot}${path.sep}`)) {
    throw new FileAccessDeniedError(`Path escapes repository root: ${rawPath}`);
  }

  // Verify symlink resolution of the target or its nearest existing ancestor cannot escape
  // repoRoot or redirect into a disallowed directory / disallowed file extension.
  const effectiveRealPath = await resolveRealpathThroughAncestors(candidatePath);
  if (!effectiveRealPath.startsWith(`${realRepoRoot}${path.sep}`)) {
    throw new FileAccessDeniedError(`Symlink escapes repository root: ${rawPath}`);
  }

  const effectiveRelPosix = toPosixPath(path.relative(realRepoRoot, effectiveRealPath));
  if (!isInAllowedDirectory(effectiveRelPosix)) {
    throw new FileAccessDeniedError(`Resolved symlink targets a disallowed directory: ${rawPath}`);
  }
  if (!hasAllowedExtension(effectiveRelPosix)) {
    throw new FileAccessDeniedError(
      `Resolved symlink targets a disallowed file extension: ${rawPath}`,
    );
  }

  return { normalizedPath, fullPath: effectiveRealPath };
}

export async function readAllowedFile(
  repoRoot: string,
  rawPath: string,
): Promise<FileReadResponse> {
  const { normalizedPath, fullPath } = await resolveAllowedRepoFile(repoRoot, rawPath);

  let stat: import("node:fs").Stats;
  try {
    stat = await fs.stat(fullPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new FileNotFoundError(`File not found: ${normalizedPath}`);
    }
    throw err;
  }

  if (!stat.isFile()) {
    throw new FileAccessDeniedError(`Target is not a regular file: ${normalizedPath}`);
  }

  const content = await fs.readFile(fullPath, "utf8");
  return {
    path: normalizedPath,
    content,
    mtimeMs: stat.mtimeMs,
  };
}

export async function writeAllowedFile(
  repoRoot: string,
  request: FileWriteRequest,
): Promise<FileWriteResponse> {
  const resolved = await resolveAllowedRepoFile(repoRoot, request.path);
  const { normalizedPath } = resolved;
  let { fullPath } = resolved;

  let existingStat: import("node:fs").Stats | null = null;
  try {
    existingStat = await fs.stat(fullPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      throw err;
    }
  }

  if (existingStat) {
    if (!existingStat.isFile()) {
      throw new FileAccessDeniedError(`Target is not a regular file: ${normalizedPath}`);
    }

    if (request.force !== true) {
      const mtimeMatches =
        typeof request.expectedMtimeMs === "number" &&
        Number.isFinite(request.expectedMtimeMs) &&
        Math.abs(existingStat.mtimeMs - request.expectedMtimeMs) <= 1;

      if (request.create === true || !mtimeMatches) {
        const diskContent = await fs.readFile(fullPath, "utf8");
        throw new FileConflictError({
          error:
            request.create === true
              ? `File already exists on disk: ${normalizedPath}`
              : "File changed on disk since it was loaded",
          path: normalizedPath,
          diskContent,
          diskMtimeMs: existingStat.mtimeMs,
        });
      }
    }
  } else {
    if (request.create !== true && request.force !== true) {
      throw new FileNotFoundError(`File not found on disk: ${normalizedPath}`);
    }
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    // Re-verify after directory creation to guarantee realpath stays within allowed roots
    const verified = await resolveAllowedRepoFile(repoRoot, normalizedPath);
    fullPath = verified.fullPath;
  }

  // Atomic write in the target directory
  const dir = path.dirname(fullPath);
  const tmpName = `.flow-studio-${process.pid}-${crypto.randomBytes(6).toString("hex")}.tmp`;
  const tmpPath = path.join(dir, tmpName);

  try {
    await fs.writeFile(tmpPath, request.content, "utf8");
    await fs.rename(tmpPath, fullPath);
  } catch (err) {
    try {
      await fs.rm(tmpPath, { force: true });
    } catch {
      // Ignore cleanup errors
    }
    throw err;
  }

  const nextStat = await fs.stat(fullPath);
  return {
    path: normalizedPath,
    mtimeMs: nextStat.mtimeMs,
  };
}
