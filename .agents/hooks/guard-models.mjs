import fs from "node:fs";
import path from "node:path";

const FILE_EDIT_TOOLS = new Set([
  "edit_file",
  "write_file",
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
]);

function normalizeRelativePath(rawPath, roots) {
  if (typeof rawPath !== "string" || rawPath.trim() === "") {
    return "";
  }
  let normalized = rawPath.replace(/\\/g, "/");
  for (const root of roots) {
    if (typeof root !== "string" || root.trim() === "") {
      continue;
    }
    const cleanRoot = root.replace(/\\/g, "/").replace(/\/+$/, "");
    if (normalized === cleanRoot) {
      normalized = "";
      break;
    }
    if (normalized.startsWith(`${cleanRoot}/`)) {
      normalized = normalized.slice(cleanRoot.length + 1);
      break;
    }
  }
  normalized = normalized.replace(/^\.\//, "");
  normalized = path.posix.normalize(normalized);
  if (normalized === ".") {
    return "";
  }
  normalized = normalized.replace(/^\.\//, "");
  normalized = normalized.replace(/(^|\/)\.worktrees\/[^/]+\//, "$1");
  return normalized;
}

function isProtectedModelPath(relPath) {
  if (!relPath) {
    return false;
  }
  if (/(^|\/)node_modules\//.test(relPath) || /(^|\/)tools\/flow-studio\/tests\//.test(relPath)) {
    return false;
  }
  return (
    /(^|\/)[^/]+\.(tla\.ts|machine\.ts|view\.mjs|tla)$/.test(relPath) ||
    /(^|\/)model\/[^/]+\.cfg$/.test(relPath)
  );
}

function isGuardConfigPath(relPath) {
  if (!relPath) {
    return false;
  }
  return (
    /(^|\/)\.agents\/hooks\.json$/.test(relPath) ||
    /(^|\/)\.agents\/hooks\/guard-models\.mjs$/.test(relPath) ||
    /(^|\/)scripts\/check-model-edits\.sh$/.test(relPath) ||
    /(^|\/)lefthook\.yml$/.test(relPath)
  );
}

function emit(result) {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

let raw = "";
try {
  raw = fs.readFileSync(0, "utf8");
} catch {
  emit({ decision: "allow" });
  process.exit(0);
}

let payload;
try {
  payload = JSON.parse(raw);
} catch {
  emit({ decision: "allow" });
  process.exit(0);
}

const toolCall = payload?.toolCall ?? {};
const toolName = typeof toolCall.name === "string" ? toolCall.name : "";
const args = toolCall.args && typeof toolCall.args === "object" ? toolCall.args : {};

if (FILE_EDIT_TOOLS.has(toolName)) {
  const rawPath = args.Path ?? args.TargetFile ?? args.FilePath ?? args.path ?? args.filePath;
  const roots = [
    ...(Array.isArray(payload.workspacePaths) ? payload.workspacePaths : []),
    payload.cwd,
  ];
  const relPath = normalizeRelativePath(rawPath, roots);

  if (isProtectedModelPath(relPath)) {
    emit({
      decision: "force_ask",
      reason: `Protected formal model file (${relPath}). Formal models are human-gated — confirm you explicitly want this file modified.`,
    });
    process.exit(0);
  }

  if (isGuardConfigPath(relPath)) {
    emit({
      decision: "force_ask",
      reason: `Protected model-guard configuration (${relPath}). Confirm you explicitly want to change the guard.`,
    });
    process.exit(0);
  }

  emit({ decision: "allow" });
  process.exit(0);
}

if (toolName === "run_command") {
  const cmd = String(args.CommandLine ?? args.command ?? "");

  if (
    /\bALLOW_MODEL_EDIT\s*=|\bLEFTHOOK\s*=\s*0\b|--no-verify\b|\bcore\.hooksPath\b|\bgit\s+(?:commit|merge|rebase|cherry-pick)\b[^\n;&|]*\s-[a-zA-Z]*n\b/.test(
      cmd,
    )
  ) {
    emit({
      decision: "force_ask",
      reason:
        "Command attempts to bypass or authorize protected formal-model commit guards. Confirm you explicitly want to run it.",
    });
    process.exit(0);
  }

  const tokens = cmd
    .split(/[\s;&|()<>'"`]+/)
    .map((token) => normalizeRelativePath(token, [
      ...(Array.isArray(payload.workspacePaths) ? payload.workspacePaths : []),
      payload.cwd,
    ]))
    .filter(Boolean);
  const hasProtectedRef = tokens.some(
    (token) => isProtectedModelPath(token) || isGuardConfigPath(token),
  );
  const hasMutationOp =
    /(?:^|[\s;&|])(?:rm|mv|cp|touch|truncate|tee|chmod|git\s+checkout\s+--|git\s+restore|git\s+rm)\b|\bsed\s+-i|\bperl\s+-[^\s]*i|\bnode\s+-e|\bpython3?\s+-c|(?<![0-9=<])>>?(?![=&])/.test(
      cmd,
    );

  if (hasProtectedRef && hasMutationOp) {
    emit({
      decision: "force_ask",
      reason:
        "Shell command appears to modify a protected formal model or guard file. Confirm you explicitly want to run it.",
    });
    process.exit(0);
  }

  emit({ decision: "allow" });
  process.exit(0);
}

emit({ decision: "allow" });
