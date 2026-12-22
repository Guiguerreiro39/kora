import fs from "node:fs/promises";
import path from "node:path";
import type { DiscoveredModel, ModelFileEntry, ModelSourceKind } from "../shared/snapshot.ts";

const IGNORED_DIRS = new Set(["node_modules", ".git", "dist", "coverage", ".worktrees"]);

const RELATIVE_IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["'](\.[^"']+)["']/g;

const VIEW_TITLE_RE = /export\s+const\s+title\s*=\s*(["'`])((?:\\.|(?!\1).)*)\1/;

function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function collectFilesRecursive(
  dir: string,
  predicate: (relName: string) => boolean,
): Promise<string[]> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const results: string[] = [];
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await collectFilesRecursive(fullPath, predicate);
      results.push(...nested);
    } else if (entry.isFile() && predicate(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

async function collectSkillTlaModels(repoRoot: string): Promise<string[]> {
  const skillsDir = path.join(repoRoot, ".agents", "skills");
  let skillEntries: import("node:fs").Dirent[];
  try {
    skillEntries = await fs.readdir(skillsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const results: string[] = [];
  for (const entry of skillEntries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const modelDir = path.join(skillsDir, entry.name, "model");
    let modelEntries: import("node:fs").Dirent[];
    try {
      modelEntries = await fs.readdir(modelDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const file of modelEntries) {
      if (file.isFile() && file.name.endsWith(".tla")) {
        results.push(path.join(modelDir, file.name));
      }
    }
  }
  return results;
}

async function resolveRelativeTsImport(
  fromFile: string,
  specifier: string,
  repoRoot: string,
): Promise<string | null> {
  const baseDir = path.dirname(fromFile);
  const rawTarget = path.resolve(baseDir, specifier);
  const realRepoRoot = await fs.realpath(path.resolve(repoRoot));

  const candidates = [
    rawTarget,
    `${rawTarget}.ts`,
    `${rawTarget}.tsx`,
    rawTarget.replace(/\.js$/, ".ts"),
    rawTarget.replace(/\.mjs$/, ".ts"),
    path.join(rawTarget, "index.ts"),
  ];

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    try {
      const stat = await fs.stat(resolved);
      if (!stat.isFile()) {
        continue;
      }
      const realResolved = await fs.realpath(resolved);
      if (!realResolved.startsWith(`${realRepoRoot}${path.sep}`)) {
        continue;
      }
      return realResolved;
    } catch {
      // Candidate does not exist
    }
  }
  return null;
}

async function collectImportedLocalFiles(
  entryFullPath: string,
  repoRoot: string,
): Promise<string[]> {
  const visited = new Set<string>([path.resolve(entryFullPath)]);
  const queue = [path.resolve(entryFullPath)];
  const imported: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      continue;
    }
    let source: string;
    try {
      source = await fs.readFile(current, "utf8");
    } catch {
      continue;
    }
    RELATIVE_IMPORT_RE.lastIndex = 0;
    for (const match of source.matchAll(RELATIVE_IMPORT_RE)) {
      const specifier = match[1];
      if (!specifier) {
        continue;
      }
      const resolved = await resolveRelativeTsImport(current, specifier, repoRoot);
      if (resolved && !visited.has(resolved)) {
        visited.add(resolved);
        imported.push(resolved);
        queue.push(resolved);
      }
    }
  }

  return imported.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

async function extractTitleFromView(viewFullPath: string): Promise<string | undefined> {
  try {
    const content = await fs.readFile(viewFullPath, "utf8");
    const match = VIEW_TITLE_RE.exec(content);
    return match?.[2]?.trim() || undefined;
  } catch {
    return undefined;
  }
}

function defaultTitleForEntry(entryPath: string, sourceKind: ModelSourceKind): string {
  const base = path.posix.basename(entryPath);
  if (sourceKind === "tla-ts") {
    return base.replace(/\.tla\.ts$/, "");
  }
  return base.replace(/\.tla$/, "");
}

async function buildDiscoveredModel(
  entryFullPath: string,
  sourceKind: ModelSourceKind,
  repoRoot: string,
): Promise<DiscoveredModel> {
  const entryPath = toPosixPath(path.relative(repoRoot, entryFullPath));
  const files: ModelFileEntry[] = [{ path: entryPath, role: "entry", editable: true }];

  let cfgPath: string | undefined;
  let viewPath: string | undefined;

  if (sourceKind === "tla") {
    const candidateCfg = entryFullPath.replace(/\.tla$/, ".cfg");
    if (await pathExists(candidateCfg)) {
      cfgPath = toPosixPath(path.relative(repoRoot, candidateCfg));
      files.push({ path: cfgPath, role: "config", editable: true });
    }
    const candidateView = entryFullPath.replace(/\.tla$/, ".view.mjs");
    if (await pathExists(candidateView)) {
      viewPath = toPosixPath(path.relative(repoRoot, candidateView));
      files.push({ path: viewPath, role: "view", editable: true });
    }
  } else {
    const candidateView = entryFullPath.replace(/\.tla\.ts$/, ".view.mjs");
    if (await pathExists(candidateView)) {
      viewPath = toPosixPath(path.relative(repoRoot, candidateView));
      files.push({ path: viewPath, role: "view", editable: true });
    }
    const imported = await collectImportedLocalFiles(entryFullPath, repoRoot);
    for (const full of imported) {
      const rel = toPosixPath(path.relative(repoRoot, full));
      files.push({ path: rel, role: "machine", editable: true });
    }
  }

  const viewTitle = viewPath
    ? await extractTitleFromView(path.join(repoRoot, viewPath))
    : undefined;
  const title = viewTitle ?? defaultTitleForEntry(entryPath, sourceKind);

  return {
    id: entryPath,
    title,
    sourceKind,
    entryPath,
    cfgPath,
    viewPath,
    files,
  };
}

export async function discoverModels(repoRoot: string): Promise<DiscoveredModel[]> {
  const resolvedRoot = await fs.realpath(path.resolve(repoRoot));
  const [apiModels, webModels, studioModels, skillModels] = await Promise.all([
    collectFilesRecursive(path.join(resolvedRoot, "api", "src"), (name) =>
      name.endsWith(".tla.ts"),
    ),
    collectFilesRecursive(path.join(resolvedRoot, "web", "src"), (name) =>
      name.endsWith(".tla.ts"),
    ),
    collectFilesRecursive(path.join(resolvedRoot, "tools", "flow-studio"), (name) =>
      name.endsWith(".tla.ts"),
    ),
    collectSkillTlaModels(resolvedRoot),
  ]);

  const discovered = await Promise.all([
    ...apiModels.map((p) => buildDiscoveredModel(p, "tla-ts", resolvedRoot)),
    ...webModels.map((p) => buildDiscoveredModel(p, "tla-ts", resolvedRoot)),
    ...studioModels.map((p) => buildDiscoveredModel(p, "tla-ts", resolvedRoot)),
    ...skillModels.map((p) => buildDiscoveredModel(p, "tla", resolvedRoot)),
  ]);

  return discovered.sort((a, b) =>
    a.entryPath < b.entryPath ? -1 : a.entryPath > b.entryPath ? 1 : 0,
  );
}

export function resolveSafeRepoPath(repoRoot: string, repoRelativePath: string): string {
  const normalizedRoot = path.resolve(repoRoot);
  const resolved = path.resolve(normalizedRoot, repoRelativePath);
  if (resolved !== normalizedRoot && !resolved.startsWith(`${normalizedRoot}${path.sep}`)) {
    throw new Error(`Path escapes repository root: ${repoRelativePath}`);
  }
  return resolved;
}
