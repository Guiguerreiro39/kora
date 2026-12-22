import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type {
  PlayableTrace,
  PlayableTraceStep,
  TlcCrossCheckResponse,
  TraceValidationResponse,
} from "../shared/snapshot.ts";
import type { StoredJobContext } from "./state-store.ts";
import { canonicalJson } from "./tla-value.mjs";
import { enrichTraceWithView } from "./view-sandbox.ts";

const execFileAsync = promisify(execFile);

const TLC_TOOL =
  "http:tla2tools[url=https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar,checksum=sha256:936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88]@1.7.4";
const JAVA_TOOL = "java@temurin-25";
const DEFAULT_TLC_TIMEOUT_MS = 60_000;
const MAX_NDJSON_LINES = 500;
const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export interface TlcCrossCheckInput {
  modelId: string;
  jobContext: StoredJobContext;
  tlaTsDistinctStates: number;
  tlaTsBrokenInvariants: string[];
}

export interface TlcTraceValidationInput {
  modelId: string;
  jobContext: StoredJobContext;
  ndjson: string;
}

export interface TlcRunner {
  runCrossCheck(input: TlcCrossCheckInput): Promise<TlcCrossCheckResponse>;
  runTraceValidation(input: TlcTraceValidationInput): Promise<TraceValidationResponse>;
}

export interface ParsedTlcOutput {
  status: "holds" | "broken" | "error";
  distinctStates?: number;
  generatedStates?: number;
  depth?: number;
  brokenInvariants: string[];
  counterexampleSteps: Array<{
    stepIndex: number;
    action: string;
    vars: Record<string, unknown>;
  }>;
  errorMessage?: string;
}

export class BadNdjsonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadNdjsonError";
  }
}

export function parseTlcScalar(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "TRUE") {
    return true;
  }
  if (trimmed === "FALSE") {
    return false;
  }
  if (/^-?\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

export function parseTlcOutput(
  stdout: string,
  stderr: string,
  _moduleName: string,
): ParsedTlcOutput {
  const combined = `${stdout}\n${stderr}`;
  const brokenInvariants: string[] = [];

  for (const match of combined.matchAll(/Invariant\s+([A-Za-z_][\w]*)\s+is violated\./g)) {
    const name = match[1];
    if (name && !brokenInvariants.includes(name)) {
      brokenInvariants.push(name);
    }
  }
  if (/Deadlock reached\./.test(combined) && !brokenInvariants.includes("Deadlock")) {
    brokenInvariants.push("Deadlock");
  }

  let distinctStates: number | undefined;
  let generatedStates: number | undefined;
  let depth: number | undefined;

  const statsMatch = /([\d,]+)\s+states generated,\s*([\d,]+)\s+distinct states found/.exec(
    combined,
  );
  if (statsMatch) {
    generatedStates = Number.parseInt(statsMatch[1].replace(/,/g, ""), 10);
    distinctStates = Number.parseInt(statsMatch[2].replace(/,/g, ""), 10);
  }
  const depthMatch = /The depth of the complete state graph search is\s+(\d+)\./.exec(combined);
  if (depthMatch) {
    depth = Number.parseInt(depthMatch[1], 10);
  }

  // Parse counterexample trace steps if present
  const counterexampleSteps: ParsedTlcOutput["counterexampleSteps"] = [];
  const stateRegex =
    /State\s+(\d+):\s*<([^>]+)>[\s\S]*?(?=(?:\nState\s+\d+:)|(?:\n\d[\d,]*\s+states generated)|(?:\nFinished in)|$)/g;
  for (const match of stdout.matchAll(stateRegex)) {
    const stepNum = Number.parseInt(match[1], 10) - 1;
    const rawHeader = match[2].trim();
    const actionName = rawHeader.split(/\s+/)[0] ?? rawHeader;
    const body = match[0];
    const vars: Record<string, unknown> = {};
    for (const line of body.split("\n")) {
      const trimmedLine = line.trim();
      if (trimmedLine.startsWith("State ")) {
        continue;
      }
      const varMatch = /^(?:\/\\\s*)?([A-Za-z_][\w]*)\s*=\s*(.+)$/.exec(trimmedLine);
      if (varMatch) {
        vars[varMatch[1]] = parseTlcScalar(varMatch[2]);
      }
    }
    counterexampleSteps.push({
      stepIndex: Math.max(0, stepNum),
      action: actionName === "Initial" ? "Init" : actionName,
      vars,
    });
  }

  let status: ParsedTlcOutput["status"];
  let errorMessage: string | undefined;
  if (brokenInvariants.length > 0) {
    status = "broken";
  } else if (/Model checking completed\.\s*No error has been found\./.test(combined)) {
    status = "holds";
  } else {
    status = "error";
    const errLine = combined
      .split("\n")
      .map((l) => l.trim())
      .find((l) => /^Error:/i.test(l) || /Exception/i.test(l));
    errorMessage = errLine ?? "Java TLC exited without a recognized completion verdict.";
  }

  return {
    status,
    ...(distinctStates !== undefined ? { distinctStates } : {}),
    ...(generatedStates !== undefined ? { generatedStates } : {}),
    ...(depth !== undefined ? { depth } : {}),
    brokenInvariants,
    counterexampleSteps,
    ...(errorMessage ? { errorMessage } : {}),
  };
}

function computeChangedVars(
  prev: Record<string, unknown> | undefined,
  curr: Record<string, unknown>,
): string[] {
  if (!prev) {
    return [];
  }
  const keys = new Set([...Object.keys(prev), ...Object.keys(curr)]);
  const changed: string[] = [];
  for (const key of [...keys].sort()) {
    if (canonicalJson(prev[key]) !== canonicalJson(curr[key])) {
      changed.push(key);
    }
  }
  return changed;
}

function buildTraceFromSteps(
  id: string,
  title: string,
  tone: PlayableTrace["tone"],
  rawSteps: Array<{ stepIndex: number; action: string; vars: Record<string, unknown> }>,
  viewSource?: string | null,
  invariantName?: string,
): PlayableTrace {
  const steps: PlayableTraceStep[] = rawSteps.map((step, idx) => {
    const prev = idx > 0 ? rawSteps[idx - 1]?.vars : undefined;
    const label = step.action;
    const bucket =
      typeof step.vars.status === "string"
        ? step.vars.status
        : typeof step.vars.dbStatus === "string"
          ? step.vars.dbStatus
          : `Step ${idx}`;
    return {
      stepIndex: idx,
      action: step.action,
      signature: step.action,
      label,
      quotientNodeId: bucket,
      concreteStateId: `tlc-step-${idx}`,
      vars: step.vars,
      changedVars: computeChangedVars(prev, step.vars),
    };
  });

  const base: PlayableTrace = {
    id,
    title,
    tone,
    ...(invariantName ? { invariantName } : {}),
    steps,
  };
  return viewSource ? enrichTraceWithView(base, viewSource).trace : base;
}

function compareCrossCheck(
  input: TlcCrossCheckInput,
  parsed: ParsedTlcOutput,
  durationMs: number,
): TlcCrossCheckResponse {
  const tlcSorted = [...parsed.brokenInvariants].sort();
  const tsSorted = [...input.tlaTsBrokenInvariants].sort();
  const mismatchReasons: string[] = [];

  if (parsed.status === "error") {
    return {
      modelId: input.modelId,
      status: "error",
      comparison: "error",
      tlaTsDistinctStates: input.tlaTsDistinctStates,
      tlcDistinctStates: parsed.distinctStates,
      tlcGeneratedStates: parsed.generatedStates,
      tlcDepth: parsed.depth,
      tlaTsBrokenInvariants: tsSorted,
      tlcBrokenInvariants: tlcSorted,
      mismatchReasons: [],
      diagnostic: parsed.errorMessage,
      durationMs,
    };
  }

  if (parsed.distinctStates !== undefined && parsed.distinctStates !== input.tlaTsDistinctStates) {
    mismatchReasons.push(
      `Distinct state count differs: tla-ts=${input.tlaTsDistinctStates}, Java TLC=${parsed.distinctStates}.`,
    );
  }
  if (JSON.stringify(tlcSorted) !== JSON.stringify(tsSorted)) {
    mismatchReasons.push(
      `Invariant verdicts differ: tla-ts=[${tsSorted.join(", ") || "none"}], Java TLC=[${tlcSorted.join(", ") || "none"}].`,
    );
  }

  const counterexample =
    parsed.counterexampleSteps.length > 0
      ? buildTraceFromSteps(
          `tlc-ce:${input.modelId}`,
          `Java TLC: ${tlcSorted[0] ?? "Counterexample"}`,
          "counterexample",
          parsed.counterexampleSteps,
          input.jobContext.viewSource,
          tlcSorted[0],
        )
      : undefined;

  return {
    modelId: input.modelId,
    status: parsed.status,
    comparison: mismatchReasons.length === 0 ? "match" : "mismatch",
    tlaTsDistinctStates: input.tlaTsDistinctStates,
    ...(parsed.distinctStates !== undefined ? { tlcDistinctStates: parsed.distinctStates } : {}),
    ...(parsed.generatedStates !== undefined ? { tlcGeneratedStates: parsed.generatedStates } : {}),
    ...(parsed.depth !== undefined ? { tlcDepth: parsed.depth } : {}),
    tlaTsBrokenInvariants: tsSorted,
    tlcBrokenInvariants: tlcSorted,
    mismatchReasons,
    durationMs,
    ...(counterexample ? { counterexample } : {}),
  };
}

const MAX_NDJSON_DEPTH = 32;
const TLA_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CFG_DIRECTIVE_RE =
  /^\s*(?:INVARIANT|INVARIANTS|SPECIFICATION|INIT|NEXT|PROPERTY|PROPERTIES|CHECK_DEADLOCK|CONSTRAINT|ACTION_CONSTRAINT|ALIAS|SYMMETRY|VIEW|POSTCONDITION|CONSTANTS?)\b/i;

function assertTlaIdentifier(name: string, kind: string): string {
  if (!TLA_IDENT_RE.test(name)) {
    throw new BadNdjsonError(`Invalid TLA+ ${kind}: "${name}". Must match ${TLA_IDENT_RE}.`);
  }
  return name;
}

function escapeTlaString(value: string): string {
  let out = '"';
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    const code = value.charCodeAt(i);
    if (ch === "\\") {
      out += "\\\\";
    } else if (ch === '"') {
      out += '\\"';
    } else if (ch === "\n") {
      out += "\\n";
    } else if (ch === "\r") {
      out += "\\r";
    } else if (ch === "\t") {
      out += "\\t";
    } else if (ch === "\f") {
      out += "\\f";
    } else if (code < 0x20 || code === 0x7f) {
      throw new BadNdjsonError(
        `Unsupported control character (0x${code.toString(16)}) in NDJSON string literal.`,
      );
    } else {
      out += ch;
    }
  }
  out += '"';
  return out;
}

function extractCfgConstantsBlock(configSource: string): string | undefined {
  const withoutComments = configSource.replace(/\(\*[\s\S]*?\*\)/g, "").replace(/\\\*[^\n]*/g, "");
  const lines = withoutComments.split(/\r?\n/);
  const collected: string[] = [];
  let inConstants = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inConstants) {
      if (/^CONSTANTS?\b/i.test(trimmed)) {
        inConstants = true;
        collected.push(line);
      }
      continue;
    }
    if (trimmed.length > 0 && CFG_DIRECTIVE_RE.test(trimmed)) {
      break;
    }
    collected.push(line);
  }

  const block = collected.join("\n").trim();
  return block.length > 0 ? block : undefined;
}

function hasPrototypeKey(obj: unknown, depth = 0): boolean {
  if (depth > MAX_NDJSON_DEPTH) {
    throw new BadNdjsonError(`NDJSON trace exceeds maximum nesting depth of ${MAX_NDJSON_DEPTH}.`);
  }
  if (typeof obj !== "object" || obj === null) {
    return false;
  }
  if (Array.isArray(obj)) {
    return obj.some((item) => hasPrototypeKey(item, depth + 1));
  }
  for (const key of Object.keys(obj)) {
    if (PROHIBITED_KEYS.has(key)) {
      return true;
    }
    if (hasPrototypeKey((obj as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export interface NdjsonTraceEntry {
  action?: string;
  vars: Record<string, unknown>;
}

export function parseNdjsonTrace(rawText: string): NdjsonTraceEntry[] {
  const lines = rawText.split(/\r?\n/);
  const entries: NdjsonTraceEntry[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      continue;
    }
    if (entries.length >= MAX_NDJSON_LINES) {
      throw new BadNdjsonError(`NDJSON trace exceeds maximum of ${MAX_NDJSON_LINES} events.`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new BadNdjsonError(
        `Invalid JSON on line ${i + 1}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new BadNdjsonError(`Line ${i + 1} must be a JSON object representing a trace event.`);
    }
    if (hasPrototypeKey(parsed)) {
      throw new BadNdjsonError(`Line ${i + 1} contains a prohibited prototype key.`);
    }
    const obj = parsed as Record<string, unknown>;
    const action = typeof obj.action === "string" ? obj.action : undefined;
    const rawVars =
      typeof obj.vars === "object" && obj.vars !== null && !Array.isArray(obj.vars)
        ? (obj.vars as Record<string, unknown>)
        : Object.fromEntries(Object.entries(obj).filter(([k]) => k !== "action"));
    entries.push({ action, vars: rawVars });
  }

  if (entries.length === 0) {
    throw new BadNdjsonError("NDJSON trace is empty.");
  }
  return entries;
}

function toTlaLiteral(value: unknown): string {
  if (value === null || value === undefined) {
    return '"none"';
  }
  if (typeof value === "boolean") {
    return value ? "TRUE" : "FALSE";
  }
  if (typeof value === "number") {
    if (!Number.isInteger(value) || !Number.isSafeInteger(value)) {
      throw new BadNdjsonError(`Unsupported non-integer number literal in NDJSON trace: ${value}`);
    }
    return String(value);
  }
  if (typeof value === "string") {
    return escapeTlaString(value);
  }
  if (Array.isArray(value)) {
    return `<<${value.map(toTlaLiteral).join(", ")}>>`;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) {
    throw new BadNdjsonError("Empty record object is not supported in TLA+ trace literals.");
  }
  const fields = entries
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${assertTlaIdentifier(k, "record key")} |-> ${toTlaLiteral(v)}`);
  return `[${fields.join(", ")}]`;
}

export function buildTraceValidationSpec(opts: {
  moduleName: string;
  configSource: string;
  entries: NdjsonTraceEntry[];
}): { wrapperName: string; wrapperTla: string; wrapperCfg: string } {
  const safeModuleName = assertTlaIdentifier(opts.moduleName, "module name");
  const wrapperName = `${safeModuleName}TraceCheck`;
  const varNames = Array.from(
    new Set(opts.entries.flatMap((entry) => Object.keys(entry.vars))),
  ).sort();
  if (varNames.length === 0) {
    throw new BadNdjsonError("NDJSON trace events must include at least one state variable.");
  }
  for (const name of varNames) {
    assertTlaIdentifier(name, "variable name");
  }

  const traceSeq = opts.entries
    .map((entry) => {
      const fields = varNames.map((name) => `${name} |-> ${toTlaLiteral(entry.vars[name])}`);
      return `[${fields.join(", ")}]`;
    })
    .join(",\n  ");

  const matchConjuncts = varNames
    .map((name) => `${name} = traceLog[traceIdx].${name}`)
    .join(" /\\ ");
  const constantsBlock = extractCfgConstantsBlock(opts.configSource);

  const wrapperTla = [
    `---- MODULE ${wrapperName} ----`,
    `EXTENDS ${safeModuleName}, Naturals, Sequences`,
    "VARIABLE traceIdx",
    `traceLog == <<\n  ${traceSeq}\n>>`,
    `TraceInit == Init /\\ traceIdx = 1 /\\ ${matchConjuncts}`,
    "TraceNext ==",
    "  /\\ traceIdx < Len(traceLog)",
    "  /\\ Next",
    "  /\\ traceIdx' = traceIdx + 1",
    `  /\\ ${varNames.map((name) => `${name}' = traceLog[traceIdx + 1].${name}`).join(" /\\ ")}`,
    "====",
  ].join("\n");

  const wrapperCfg = [
    "INIT TraceInit",
    "NEXT TraceNext",
    ...(constantsBlock ? [constantsBlock.trim()] : []),
    "CHECK_DEADLOCK FALSE",
  ].join("\n\n");

  return { wrapperName, wrapperTla, wrapperCfg };
}

async function resolveJavaAndJar(env: NodeJS.ProcessEnv): Promise<
  | {
      javaBin: string;
      tlcJar: string;
    }
  | { diagnostic: string }
> {
  const tryExec = async (cmd: string, args: string[]): Promise<string | null> => {
    try {
      const { stdout } = await execFileAsync(cmd, args, { timeout: 5_000, env });
      return stdout.trim();
    } catch {
      return null;
    }
  };

  let javaBin = env.JAVA?.trim() || "";
  if (!javaBin) {
    const miseJava = await tryExec("mise", ["which", "java", "--tool", JAVA_TOOL]);
    javaBin = miseJava || "java";
  }
  // Verify Java actually runs (macOS /usr/bin/java stub exits non-zero when no JDK is installed)
  const javaOk = (await tryExec(javaBin, ["-version"])) !== null;
  if (!javaOk) {
    return {
      diagnostic:
        "Java runtime not available. Install temurin-25 via `mise install java@temurin-25` or set `JAVA` and `TLA2TOOLS`.",
    };
  }

  let tlcJar = env.TLA2TOOLS?.trim() || "";
  if (!tlcJar) {
    const miseDir = await tryExec("mise", ["where", TLC_TOOL]);
    if (miseDir) {
      tlcJar = path.join(miseDir, "tla2tools.jar");
    }
  }
  if (!tlcJar) {
    return {
      diagnostic:
        "Pinned tla2tools.jar (v1.7.4) not found. Install via `mise` or set `TLA2TOOLS=/path/to/tla2tools.jar`.",
    };
  }
  try {
    await fs.access(tlcJar);
  } catch {
    return {
      diagnostic: `Configured tla2tools.jar not accessible at "${tlcJar}". Set \`TLA2TOOLS\` to a valid jar path.`,
    };
  }

  return { javaBin, tlcJar };
}

async function runTlcProcess(opts: {
  javaBin: string;
  tlcJar: string;
  workDir: string;
  cfgFile: string;
  specFile: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
}): Promise<{ stdout: string; stderr: string }> {
  try {
    const res = await execFileAsync(
      opts.javaBin,
      [
        "-XX:+UseParallelGC",
        "-cp",
        opts.tlcJar,
        "tlc2.TLC",
        "-workers",
        "1",
        "-fp",
        "0",
        "-metadir",
        path.join(opts.workDir, "states"),
        "-config",
        opts.cfgFile,
        opts.specFile,
      ],
      { cwd: opts.workDir, env: opts.env, timeout: opts.timeoutMs, maxBuffer: 8 * 1024 * 1024 },
    );
    return { stdout: res.stdout, stderr: res.stderr };
  } catch (err) {
    const execErr = err as { stdout?: string; stderr?: string; message?: string };
    return { stdout: execErr.stdout ?? "", stderr: execErr.stderr ?? execErr.message ?? "" };
  }
}

async function writeExtraTlaFiles(
  workDir: string,
  extraFiles: Record<string, string>,
): Promise<void> {
  for (const [relPath, content] of Object.entries(extraFiles)) {
    if (relPath.endsWith(".tla")) {
      await fs.writeFile(path.join(workDir, path.posix.basename(relPath)), content, "utf8");
    }
  }
}

export class JavaTlcRunner implements TlcRunner {
  private readonly env: NodeJS.ProcessEnv;
  private readonly timeoutMs: number;

  constructor(options: { env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}) {
    this.env = options.env ?? process.env;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TLC_TIMEOUT_MS;
  }

  async runCrossCheck(input: TlcCrossCheckInput): Promise<TlcCrossCheckResponse> {
    const startedAt = performance.now();
    const resolved = await resolveJavaAndJar(this.env);
    if ("diagnostic" in resolved) {
      return {
        modelId: input.modelId,
        status: "unavailable",
        comparison: "unavailable",
        tlaTsDistinctStates: input.tlaTsDistinctStates,
        tlaTsBrokenInvariants: [...input.tlaTsBrokenInvariants].sort(),
        tlcBrokenInvariants: [],
        mismatchReasons: [],
        diagnostic: resolved.diagnostic,
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      };
    }

    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-tlc-"));
    try {
      const moduleName = path.posix.basename(input.jobContext.entryPath).replace(/\.tla$/, "");
      const specFile = path.join(workDir, `${moduleName}.tla`);
      const cfgFile = path.join(workDir, `${moduleName}.cfg`);
      await fs.writeFile(specFile, input.jobContext.entrySource, "utf8");
      await fs.writeFile(cfgFile, input.jobContext.configSource ?? "", "utf8");
      await writeExtraTlaFiles(workDir, input.jobContext.extraFiles);

      const { stdout, stderr } = await runTlcProcess({
        javaBin: resolved.javaBin,
        tlcJar: resolved.tlcJar,
        workDir,
        cfgFile,
        specFile,
        env: this.env,
        timeoutMs: this.timeoutMs,
      });

      const parsed = parseTlcOutput(stdout, stderr, moduleName);
      return compareCrossCheck(
        input,
        parsed,
        Math.max(1, Math.round(performance.now() - startedAt)),
      );
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async runTraceValidation(input: TlcTraceValidationInput): Promise<TraceValidationResponse> {
    const startedAt = performance.now();
    const entries = parseNdjsonTrace(input.ndjson);
    const resolved = await resolveJavaAndJar(this.env);
    if ("diagnostic" in resolved) {
      return {
        modelId: input.modelId,
        status: "unavailable",
        totalSteps: entries.length,
        matchedSteps: 0,
        diagnostic: resolved.diagnostic,
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      };
    }

    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-trace-"));
    try {
      const moduleName = path.posix.basename(input.jobContext.entryPath).replace(/\.tla$/, "");
      const { wrapperName, wrapperTla, wrapperCfg } = buildTraceValidationSpec({
        moduleName,
        configSource: input.jobContext.configSource ?? "",
        entries,
      });
      await fs.writeFile(
        path.join(workDir, `${moduleName}.tla`),
        input.jobContext.entrySource,
        "utf8",
      );
      await writeExtraTlaFiles(workDir, input.jobContext.extraFiles);
      const specFile = path.join(workDir, `${wrapperName}.tla`);
      const cfgFile = path.join(workDir, `${wrapperName}.cfg`);
      await fs.writeFile(specFile, wrapperTla, "utf8");
      await fs.writeFile(cfgFile, wrapperCfg, "utf8");

      const { stdout, stderr } = await runTlcProcess({
        javaBin: resolved.javaBin,
        tlcJar: resolved.tlcJar,
        workDir,
        cfgFile,
        specFile,
        env: this.env,
        timeoutMs: this.timeoutMs,
      });

      const parsed = parseTlcOutput(stdout, stderr, wrapperName);
      const reachedDepth = parsed.depth ?? 0;
      const isError = parsed.status === "error";
      const valid = parsed.status === "holds" && reachedDepth >= entries.length;
      const divergingStepIndex =
        valid || isError ? undefined : Math.min(entries.length - 1, Math.max(0, reachedDepth));
      const trace = buildTraceFromSteps(
        `trace-val:${input.modelId}`,
        valid
          ? "Validated runtime trace"
          : isError
            ? "Trace validation error"
            : `Trace diverged at step ${divergingStepIndex}`,
        valid ? "witness" : "counterexample",
        entries.map((entry, idx) => ({
          stepIndex: idx,
          action: entry.action ?? (idx === 0 ? "Init" : `Step${idx}`),
          vars: entry.vars,
        })),
        input.jobContext.viewSource,
        valid ? undefined : "TraceConformance",
      );

      return {
        modelId: input.modelId,
        status: valid ? "valid" : isError ? "error" : "diverged",
        totalSteps: entries.length,
        matchedSteps: valid ? entries.length : isError ? 0 : (divergingStepIndex ?? 0),
        ...(divergingStepIndex !== undefined ? { divergingStepIndex } : {}),
        ...(valid
          ? {}
          : {
              reason:
                parsed.errorMessage ??
                (isError
                  ? `Java TLC encountered an error while validating the trace against ${moduleName}.`
                  : `Runtime trace diverged from ${moduleName} at step ${divergingStepIndex}.`),
            }),
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        trace,
      };
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
