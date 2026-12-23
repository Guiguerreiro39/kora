import vm from "node:vm";
import { parentPort } from "node:worker_threads";
import { check, compile, parseConfig } from "tla";
import { canonicalJson, decodeTlaRecord } from "./tla-value.mjs";

const DEFAULT_MAX_STATES = 10_000;
const MAX_STATES_CEILING = 200_000;
const MAX_TRANSITIONS_CEILING = 250_000;
const VIEW_EVAL_TIMEOUT_MS = 500;

function clampFiniteInt(rawValue, fallback, min, max) {
  if (typeof rawValue !== "number" || !Number.isFinite(rawValue)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.floor(rawValue)));
}

class StateLimitReachedError extends Error {
  constructor(limit) {
    super(`State exploration capped at ${limit} distinct states`);
    this.name = "StateLimitReachedError";
  }
}

function normalizeViewStateLabel(result) {
  if (typeof result === "string") {
    return result;
  }
  if (Array.isArray(result)) {
    return result.map((part) => String(part)).join(" / ");
  }
  if (result && typeof result === "object") {
    return Object.entries(result)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(", ");
  }
  return String(result ?? "State");
}

function stripJsStringsAndComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
}

function loadViewModule(viewSource) {
  const scrubbed = stripJsStringsAndComments(viewSource);
  if (
    /\bimport\s*(?:[\s{*'"(]|\bfrom\b)/.test(scrubbed) ||
    /\bexport\s+(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\})\s*from\s*["']/.test(scrubbed) ||
    /\brequire\s*\(/.test(scrubbed)
  ) {
    throw new Error("View modules must be pure JavaScript without import/require statements.");
  }

  const exportNames = [];
  let transformed = viewSource.replace(
    /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b/gm,
    (_match, name) => {
      exportNames.push(name);
      return `const ${name}`;
    },
  );
  transformed = transformed.replace(
    /^\s*export\s+function\s+([A-Za-z_$][\w$]*)\b/gm,
    (_match, name) => {
      exportNames.push(name);
      return `function ${name}`;
    },
  );
  let hasDefaultExport = false;
  transformed = transformed.replace(/^\s*export\s+default\s+/gm, () => {
    hasDefaultExport = true;
    return "const __defaultExport = ";
  });

  const exportLines = exportNames.map(
    (name) =>
      `Object.defineProperty(__exports, ${JSON.stringify(name)}, { value: ${name}, enumerable: true });`,
  );
  if (hasDefaultExport) {
    exportLines.push(
      `if (__defaultExport && typeof __defaultExport === "object") { for (const [k, v] of Object.entries(__defaultExport)) { if (k !== "__proto__" && k !== "constructor" && k !== "prototype") Object.defineProperty(__exports, k, { value: v, enumerable: true }); } }`,
    );
  }

  const wrapped = `"use strict";\n(() => {\n${transformed}\nconst __exports = Object.create(null);\n${exportLines.join("\n")}\nreturn __exports;\n})()`;
  const context = vm.createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false },
  });
  const script = new vm.Script(wrapped, { filename: "flow-studio-view.mjs" });
  const exportsObj = script.runInContext(context, { timeout: VIEW_EVAL_TIMEOUT_MS });
  Object.defineProperty(context, "__flowStudioExports", {
    value: exportsObj,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return context;
}

function extractCompiledTla(compiled) {
  const sections = [];
  if (compiled.source) {
    sections.push(compiled.source.trim());
  }
  if (typeof compiled.config === "string" && compiled.config.trim().length > 0) {
    sections.push(`\\* --- Generated Config (.cfg) ---\n${compiled.config.trim()}`);
  }
  const programCode =
    compiled.preparedModules?.find((mod) => mod.name === "ProgramCode")?.text ??
    (typeof compiled.loadModule === "function" ? compiled.loadModule("ProgramCode") : undefined);
  if (typeof programCode === "string" && programCode.trim().length > 0) {
    sections.push(programCode.trim());
  }
  return sections.length > 0 ? sections.join("\n\n") : undefined;
}

function createModuleLoader(extraFiles) {
  if (!extraFiles || typeof extraFiles !== "object") {
    return undefined;
  }
  const byModuleName = new Map();
  for (const [filePath, content] of Object.entries(extraFiles)) {
    if (filePath.endsWith(".tla")) {
      const base = filePath
        .split("/")
        .pop()
        ?.replace(/\.tla$/, "");
      if (base) {
        byModuleName.set(base, content);
      }
    }
  }
  if (byModuleName.size === 0) {
    return undefined;
  }
  return (name) => byModuleName.get(name);
}

function normalizeViolationKind(status) {
  if (status === "deadlock") {
    return "deadlock";
  }
  if (status === "liveness-violation" || status === "property-violation") {
    return "temporal";
  }
  return "invariant";
}

function buildViolationRecord(status, violation) {
  const kind = normalizeViolationKind(status);
  const name =
    kind === "deadlock" ? "Deadlock" : violation.name || violation.properties?.[0] || "Invariant";
  const trace = (violation.trace ?? []).map((step, index) => {
    const vars = decodeTlaRecord(step.state);
    const action = step.action ?? (index === 0 ? "Init" : "Step");
    return {
      action,
      label: step.action ?? step.label ?? action,
      vars,
      varsKey: canonicalJson(vars),
    };
  });
  const last = trace[trace.length - 1];
  return {
    name,
    kind,
    violatingVarsKey: last ? last.varsKey : "",
    trace,
    ...(violation.loopStart !== undefined ? { loopStartIndex: violation.loopStart } : {}),
  };
}

function parseLocationFromText(text) {
  if (typeof text !== "string") {
    return {};
  }
  // Format 1: TypeScript / tla-ts compiler ("path/to/file.tla.ts:12:5 Expression expected.")
  const tsMatch = /^([^\s:][^:\n]*):(\d+):(\d+)\s+([\s\S]+)$/.exec(text.trim());
  if (tsMatch) {
    return {
      file: tsMatch[1],
      line: Number(tsMatch[2]),
      column: Number(tsMatch[3]),
      cleanedMessage: tsMatch[4].trim(),
    };
  }
  // Format 2: TLA+ SANY ("... at line 4, column 6" or "line 4, col 6")
  const sanyMatch = /line\s+(\d+),\s*col(?:umn)?\s+(\d+)/i.exec(text);
  if (sanyMatch) {
    return {
      line: Number(sanyMatch[1]),
      column: Number(sanyMatch[2]),
    };
  }
  return {};
}

function extractErrorDiagnostics(err, entryPath) {
  const diagnostics = [];
  const message = err instanceof Error ? err.message : String(err);

  if (err && typeof err === "object" && err.sany && Array.isArray(err.sany.errors)) {
    for (const sanyErr of err.sany.errors) {
      const locText = typeof sanyErr.location === "string" ? sanyErr.location : "";
      const parsed = parseLocationFromText(`${locText} ${sanyErr.message ?? ""}`);
      diagnostics.push({
        severity: "error",
        message: `${locText ? `${locText}: ` : ""}${sanyErr.message}`,
        file: entryPath,
        ...(parsed.line !== undefined ? { line: parsed.line } : {}),
        ...(parsed.column !== undefined ? { column: parsed.column } : {}),
      });
    }
  }

  if (diagnostics.length === 0) {
    const failure = err && typeof err === "object" ? err.failure : undefined;
    const parsed = parseLocationFromText(message);
    const line = failure && typeof failure.line === "number" ? failure.line : parsed.line;
    const column = failure && typeof failure.column === "number" ? failure.column : parsed.column;
    diagnostics.push({
      severity: "error",
      message: parsed.cleanedMessage ?? message,
      file: parsed.file ?? entryPath,
      ...(line !== undefined ? { line } : {}),
      ...(column !== undefined ? { column } : {}),
    });
  }

  return diagnostics;
}

async function runCheckJob(_requestId, payload) {
  const startedAt = performance.now();
  const maxStates = clampFiniteInt(
    payload.limits?.maxStates,
    DEFAULT_MAX_STATES,
    1,
    MAX_STATES_CEILING,
  );
  const diagnostics = [];

  let checkSource;
  let checkConfig;
  let loadModule;
  let preparedModules;
  let compiledTla;

  if (payload.sourceKind === "tla-ts") {
    const filesMap = new Map();
    if (payload.extraFiles && typeof payload.extraFiles === "object") {
      for (const [relPath, content] of Object.entries(payload.extraFiles)) {
        filesMap.set(relPath, content);
      }
    }
    const compiled = await compile({
      source: payload.entrySource,
      fileName: payload.entryPath,
      files: filesMap,
    });
    checkSource = compiled.source;
    checkConfig = compiled.config;
    loadModule = compiled.loadModule;
    preparedModules = compiled.preparedModules;
    compiledTla = extractCompiledTla(compiled);
  } else {
    checkSource = payload.entrySource;
    checkConfig = payload.configSource ?? "";
    loadModule = createModuleLoader(payload.extraFiles);
  }

  let declaredInvariants = [];
  let declaredProperties = [];
  let checkDeadlock = true;
  if (typeof checkConfig === "string" && checkConfig.trim().length > 0) {
    try {
      const parsedCfg = parseConfig(checkConfig);
      declaredInvariants = [...(parsedCfg.invariants ?? [])];
      declaredProperties = [...(parsedCfg.properties ?? [])];
      checkDeadlock = parsedCfg.checkDeadlock ?? true;
    } catch {
      // Let tla.check surface config parse errors cleanly
    }
  }

  const statesById = new Map();
  const transitions = [];
  const violations = [];
  let initialStatesCount = 0;
  let maxDepth = 0;
  let truncated = false;
  let capReason;

  const ensureState = (graphState, isInitial) => {
    const id = String(graphState.fingerprint);
    let existing = statesById.get(id);
    if (!existing) {
      if (statesById.size >= maxStates) {
        truncated = true;
        capReason = "state_limit";
        throw new StateLimitReachedError(maxStates);
      }
      const rawRecord = graphState.getAlias() ?? graphState.getRecord();
      const vars = decodeTlaRecord(rawRecord);
      const level = typeof graphState.level === "number" ? graphState.level : 0;
      if (level > maxDepth) {
        maxDepth = level;
      }
      existing = {
        id,
        vars,
        varsKey: canonicalJson(vars),
        isInitial: Boolean(isInitial),
        level,
      };
      statesById.set(id, existing);
      if (isInitial) {
        initialStatesCount += 1;
      }
    } else if (isInitial && !existing.isInitial) {
      existing.isInitial = true;
      initialStatesCount += 1;
    }
    return existing;
  };

  let checkResult;
  try {
    checkResult = await check({
      source: checkSource,
      config: checkConfig,
      loadModule,
      preparedModules,
      coverage: 1,
      isContinued: true,
      isFingerprintDistanceSkipped: true,
      stateGraph: {
        addInitialState(st) {
          ensureState(st, true);
        },
        addStep(from, to, action) {
          const fromState = ensureState(from, false);
          const toState = ensureState(to, false);
          if (transitions.length >= MAX_TRANSITIONS_CEILING) {
            truncated = true;
            capReason = "state_limit";
            throw new StateLimitReachedError(maxStates);
          }
          const actionName = action?.name ?? "Step";
          transitions.push({
            from: fromState.id,
            to: toState.id,
            action: actionName,
            signature: action?.signature ?? actionName,
            actionLabel: action?.label ?? actionName,
          });
        },
      },
      onProgress(progress) {
        if (progress.kind === "violation" && progress.violation) {
          violations.push(buildViolationRecord(progress.status, progress.violation));
        } else if (progress.kind === "warning") {
          diagnostics.push({
            severity: "warning",
            message: progress.text,
            file: payload.entryPath,
          });
        } else if (progress.kind === "failure" && progress.failure) {
          diagnostics.push({
            severity: "error",
            message: progress.failure.message,
            file: payload.entryPath,
          });
        }
      },
    });
  } catch (err) {
    if (!(err instanceof StateLimitReachedError)) {
      throw err;
    }
    diagnostics.push({
      severity: "warning",
      message: `Exploration stopped at ${maxStates.toLocaleString()} distinct states (cap reached).`,
      file: payload.entryPath,
    });
  }

  if (checkResult) {
    if (checkResult.violation) {
      const rec = buildViolationRecord(checkResult.status, checkResult.violation);
      const dup = violations.some(
        (v) => v.name === rec.name && v.violatingVarsKey === rec.violatingVarsKey,
      );
      if (!dup) {
        violations.push(rec);
      }
    }
    if (checkResult.additionalViolation) {
      const rec = buildViolationRecord("liveness-violation", checkResult.additionalViolation);
      violations.push(rec);
    }
    if (checkResult.failure) {
      diagnostics.push({
        severity: "error",
        message: checkResult.failure.message,
        file: payload.entryPath,
      });
    }
    if (typeof checkResult.depth === "number" && checkResult.depth > maxDepth) {
      maxDepth = checkResult.depth;
    }
  }

  const states = [...statesById.values()];
  const viewMeta = { hasView: false };

  if (typeof payload.viewSource === "string" && payload.viewSource.trim().length > 0) {
    try {
      const viewContext = loadViewModule(payload.viewSource);
      viewMeta.hasView = true;
      const metaRaw = vm.runInContext(
        '"use strict"; JSON.stringify({ title: typeof __flowStudioExports.title === "string" ? __flowStudioExports.title : undefined, colors: (__flowStudioExports.colors && typeof __flowStudioExports.colors === "object") ? __flowStudioExports.colors : undefined, hasState: typeof __flowStudioExports.state === "function", hasGroup: typeof __flowStudioExports.group === "function", hasStep: typeof __flowStudioExports.step === "function" })',
        viewContext,
        { timeout: VIEW_EVAL_TIMEOUT_MS },
      );
      const parsedMeta = JSON.parse(String(metaRaw));
      if (typeof parsedMeta.title === "string") {
        viewMeta.title = parsedMeta.title;
      }
      if (parsedMeta.colors && typeof parsedMeta.colors === "object") {
        viewMeta.colors = { ...parsedMeta.colors };
      }

      if (parsedMeta.hasState) {
        const statesPayloadLit = JSON.stringify(JSON.stringify(states.map((state) => state.vars)));
        const stateLabelsRaw = vm.runInContext(
          `"use strict"; (() => { const __list = JSON.parse(${statesPayloadLit}); return JSON.stringify(__list.map((v) => ({ bucket: __flowStudioExports.state(v), group: ${parsedMeta.hasGroup ? "__flowStudioExports.group(v)" : "undefined"} }))); })()`,
          viewContext,
          { timeout: VIEW_EVAL_TIMEOUT_MS },
        );
        const projected = JSON.parse(String(stateLabelsRaw));
        for (let i = 0; i < states.length; i += 1) {
          const item = projected[i];
          states[i].viewBucket = normalizeViewStateLabel(item?.bucket);
          if (item?.group !== undefined && item?.group !== null && String(item.group).length > 0) {
            states[i].viewGroup = String(item.group);
          }
        }
      }

      if (parsedMeta.hasStep) {
        const trInput = [];
        const trIndices = [];
        for (let i = 0; i < transitions.length; i += 1) {
          const tr = transitions[i];
          const fromState = statesById.get(tr.from);
          const toState = statesById.get(tr.to);
          if (fromState && toState) {
            trIndices.push(i);
            trInput.push({ action: tr.action, from: fromState.vars, to: toState.vars });
          }
        }
        const trPayloadLit = JSON.stringify(JSON.stringify(trInput));
        const trLabelsRaw = vm.runInContext(
          `"use strict"; (() => { const __list = JSON.parse(${trPayloadLit}); return JSON.stringify(__list.map((t) => { const lbl = __flowStudioExports.step(t.action, t.from, t.to); return lbl !== undefined && lbl !== null ? String(lbl) : t.action; })); })()`,
          viewContext,
          { timeout: VIEW_EVAL_TIMEOUT_MS },
        );
        const labels = JSON.parse(String(trLabelsRaw));
        for (let j = 0; j < trIndices.length; j += 1) {
          transitions[trIndices[j]].viewLabel = String(labels[j]);
        }
      }
    } catch (viewErr) {
      viewMeta.hasView = false;
      diagnostics.push({
        severity: "error",
        message: `View projection error: ${viewErr instanceof Error ? viewErr.message : String(viewErr)}`,
        file: payload.viewPath ?? payload.entryPath,
      });
    }
  }

  const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
  const coverageRelations = Array.isArray(checkResult?.coverage?.relations)
    ? checkResult.coverage.relations.map((rel) => {
        const label = typeof rel.label === "string" ? rel.label : String(rel.kind ?? "unknown");
        const nameMatch = /^([A-Za-z_$][\w$]*)\b/.exec(label);
        return {
          kind: typeof rel.kind === "string" ? rel.kind : "next",
          name: nameMatch?.[1] ?? label,
          label,
          distinct: typeof rel.distinct === "number" ? rel.distinct : 0,
          generated: typeof rel.generated === "number" ? rel.generated : 0,
        };
      })
    : undefined;

  return {
    raw: {
      modelId: payload.modelId,
      title: payload.title,
      sourceKind: payload.sourceKind,
      distinctStates: truncated ? states.length : (checkResult?.distinctStates ?? states.length),
      totalTransitions: transitions.length,
      initialStates: checkResult?.initialStates?.distinct ?? initialStatesCount,
      maxDepth,
      durationMs,
      truncated,
      ...(capReason ? { capReason } : {}),
      declaredInvariants,
      declaredProperties,
      checkDeadlock,
      states,
      transitions,
      violations,
      viewMeta,
      ...(coverageRelations ? { coverage: { relations: coverageRelations } } : {}),
      ...(compiledTla !== undefined ? { compiledTla } : {}),
    },
    diagnostics,
  };
}

if (parentPort) {
  parentPort.on("message", async (message) => {
    const { id, payload } = message;
    try {
      const output = await runCheckJob(id, payload);
      parentPort.postMessage({ id, ok: true, output });
    } catch (err) {
      parentPort.postMessage({
        id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        diagnostics: extractErrorDiagnostics(err, payload?.entryPath),
      });
    }
  });
}
