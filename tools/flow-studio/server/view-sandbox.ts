import vm from "node:vm";
import {
  buildFallbackActionDescription,
  buildFallbackInvariantDescription,
  buildFallbackStateDescription,
} from "../shared/descriptions.ts";
import type {
  DescriptionSource,
  PhaseTone,
  PlayableTrace,
  PlayableTraceStep,
  ViewActorDefinition,
} from "../shared/snapshot.ts";
import {
  defaultActorForSignature,
  deriveFallbackActors,
  formatDiffNarration,
} from "../shared/trace-narration.ts";

const VIEW_EVAL_TIMEOUT_MS = 500;
const MAX_VIEW_STRING_LENGTH = 512;
const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VALID_TONES = new Set<PhaseTone>(["neutral", "accent", "alarm", "muted"]);
const DANGEROUS_VIEW_HTML_RE =
  /<script|<iframe|<img|<svg|<video|<audio|<object|<embed|<style|<link|<meta|<\/|(?:javascript|vbscript)\s*:|data\s*:\s*text\/html|\bon[a-z]+\s*=|<[a-z!/]/i;
function stripViewControlChars(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) {
      out += value[i];
    }
  }
  return out;
}
const VM_CONTEXT_OPTIONS = {
  codeGeneration: { strings: false, wasm: false },
} as const;

export interface LoadedViewModule {
  title?: string;
  colors?: Record<string, string>;
  state?: (vars: Record<string, unknown>) => unknown;
  group?: (vars: Record<string, unknown>) => unknown;
  step?: (action: string, from: Record<string, unknown>, to: Record<string, unknown>) => unknown;
  actors?: unknown;
  message?: (
    action: string,
    from: Record<string, unknown>,
    to: Record<string, unknown>,
    signature?: string,
  ) => unknown;
  narrate?: (
    action: string,
    from: Record<string, unknown>,
    to: Record<string, unknown>,
    signature?: string,
  ) => unknown;
  preview?: (vars: Record<string, unknown>) => unknown;
}

export interface ViewPreviewEvalResult {
  hasPreview: boolean;
  value?: unknown;
  error?: string;
}

function stripJsStringsAndComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
}

function transformViewSource(viewSource: string): {
  transformed: string;
  exportLines: string[];
} {
  const scrubbed = stripJsStringsAndComments(viewSource);
  if (
    /\bimport\s*(?:[\s{*'"(]|\bfrom\b)/.test(scrubbed) ||
    /\bexport\s+(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\})\s*from\s*["']/.test(scrubbed) ||
    /\brequire\s*\(/.test(scrubbed)
  ) {
    throw new Error("View modules must be pure JavaScript without import/require statements.");
  }

  const exportNames: string[] = [];
  let transformed = viewSource.replace(
    /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b/gm,
    (_match, name: string) => {
      exportNames.push(name);
      return `const ${name}`;
    },
  );
  transformed = transformed.replace(
    /^\s*export\s+function\s+([A-Za-z_$][\w$]*)\b/gm,
    (_match, name: string) => {
      exportNames.push(name);
      return `function ${name}`;
    },
  );
  let hasDefaultExport = false;
  transformed = transformed.replace(/^\s*export\s+default\s+/gm, () => {
    hasDefaultExport = true;
    return "const __defaultExport = ";
  });

  const exportLines = exportNames
    .filter((name) => !PROHIBITED_KEYS.has(name))
    .map(
      (name) =>
        `Object.defineProperty(__exports, ${JSON.stringify(name)}, { value: ${name}, enumerable: true });`,
    );
  if (hasDefaultExport) {
    exportLines.push(
      `if (__defaultExport && typeof __defaultExport === "object") { for (const [k, v] of Object.entries(__defaultExport)) { if (k !== "__proto__" && k !== "constructor" && k !== "prototype") Object.defineProperty(__exports, k, { value: v, enumerable: true }); } }`,
    );
  }

  return { transformed, exportLines };
}

function createIsolatedViewContext(
  viewSource: string,
): { context: vm.Context; hasExports: true } | null {
  const { transformed, exportLines } = transformViewSource(viewSource);
  const context = vm.createContext(Object.create(null), VM_CONTEXT_OPTIONS);
  const wrapped = `"use strict";\n(() => {\n${transformed}\nconst __exports = Object.create(null);\n${exportLines.join("\n")}\nreturn __exports;\n})()`;
  const script = new vm.Script(wrapped, { filename: "flow-studio-view.mjs" });
  const exportsObj = script.runInContext(context, { timeout: VIEW_EVAL_TIMEOUT_MS }) as Record<
    string,
    unknown
  >;
  Object.defineProperty(context, "__flowStudioExports", {
    value: exportsObj,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return { context, hasExports: true };
}

export function loadViewModule(viewSource: string): LoadedViewModule {
  const { transformed, exportLines } = transformViewSource(viewSource);
  const wrapped = `"use strict";\n(() => {\n${transformed}\nconst __exports = Object.create(null);\n${exportLines.join("\n")}\nreturn __exports;\n})()`;
  const context = vm.createContext(Object.create(null), VM_CONTEXT_OPTIONS);
  const script = new vm.Script(wrapped, { filename: "flow-studio-view.mjs" });
  return script.runInContext(context, { timeout: VIEW_EVAL_TIMEOUT_MS }) as LoadedViewModule;
}

export function evaluateViewPreviewRaw(
  vars: Record<string, unknown>,
  viewSource?: string | null,
): ViewPreviewEvalResult {
  if (typeof viewSource !== "string" || viewSource.trim().length === 0) {
    return { hasPreview: false };
  }

  let transformed: string;
  let exportLines: string[];
  try {
    const res = transformViewSource(viewSource);
    transformed = res.transformed;
    exportLines = res.exportLines;
  } catch (err) {
    return {
      hasPreview: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  let varsJson: string;
  try {
    varsJson = JSON.stringify(vars);
  } catch {
    return {
      hasPreview: true,
      error: "State variables could not be serialized as JSON for preview evaluation.",
    };
  }

  const varsLit = JSON.stringify(varsJson);
  const wrapped = [
    '"use strict";',
    "(() => {",
    "try {",
    transformed,
    "const __exports = Object.create(null);",
    ...exportLines,
    'if (typeof __exports.preview !== "function") {',
    "  return JSON.stringify({ __hasPreview: false });",
    "}",
    `const __vars = JSON.parse(${varsLit});`,
    "const __value = __exports.preview(__vars);",
    "const __replacer = (_k, __v) => {",
    '  if (typeof __v === "number" && !Number.isFinite(__v)) throw new TypeError("Preview contains non-finite number (NaN or Infinity).");',
    '  if (typeof __v === "function" || typeof __v === "bigint" || typeof __v === "symbol") throw new TypeError("Preview must be plain JSON data.");',
    "  return __v;",
    "};",
    "return JSON.stringify({ __hasPreview: true, __value }, __replacer);",
    "} catch (__err) {",
    '  let __msg = "Unknown view error";',
    '  try { __msg = typeof __err === "object" && __err !== null && typeof __err.message === "string" ? __err.message : String(__err); } catch {}',
    "  return JSON.stringify({ __hasPreview: true, __error: __msg });",
    "}",
    "})()",
  ].join("\n");

  const context = vm.createContext(Object.create(null), VM_CONTEXT_OPTIONS);

  try {
    const script = new vm.Script(wrapped, { filename: "flow-studio-preview.mjs" });
    const rawJson = script.runInContext(context, { timeout: VIEW_EVAL_TIMEOUT_MS });
    if (typeof rawJson !== "string") {
      return { hasPreview: true, error: "View preview did not return serializable JSON." };
    }
    const result = JSON.parse(rawJson) as {
      __hasPreview?: boolean;
      __value?: unknown;
      __error?: string;
    };
    if (typeof result.__error === "string") {
      return {
        hasPreview: true,
        error: `View preview evaluation failed: ${result.__error}`,
      };
    }
    if (result?.__hasPreview !== true) {
      return { hasPreview: false };
    }
    return { hasPreview: true, value: result.__value };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      hasPreview: true,
      error: `View preview evaluation failed: ${message}`,
    };
  }
}

function safeCreateViewContext(viewSource?: string | null): vm.Context | null {
  if (typeof viewSource !== "string" || viewSource.trim().length === 0) {
    return null;
  }
  try {
    return createIsolatedViewContext(viewSource)?.context ?? null;
  } catch {
    return null;
  }
}

function safeString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_VIEW_STRING_LENGTH) {
    return undefined;
  }
  if (DANGEROUS_VIEW_HTML_RE.test(stripViewControlChars(trimmed))) {
    return undefined;
  }
  return trimmed;
}

function sanitizeActorId(value: unknown): string | undefined {
  const str = safeString(value);
  if (!str || PROHIBITED_KEYS.has(str)) {
    return undefined;
  }
  return str;
}

function normalizeActors(rawActors: unknown): ViewActorDefinition[] {
  if (!Array.isArray(rawActors)) {
    return [];
  }
  const seen = new Set<string>();
  const actors: ViewActorDefinition[] = [];

  for (const item of rawActors) {
    if (typeof item === "string") {
      const id = sanitizeActorId(item);
      if (id && !seen.has(id)) {
        seen.add(id);
        actors.push({ id, label: id });
      }
      continue;
    }
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const id = sanitizeActorId(rec.id);
      if (!id || seen.has(id)) {
        continue;
      }
      const label = safeString(rec.label) ?? id;
      const tone =
        typeof rec.tone === "string" && VALID_TONES.has(rec.tone as PhaseTone)
          ? (rec.tone as PhaseTone)
          : undefined;
      seen.add(id);
      actors.push(tone ? { id, label, tone } : { id, label });
    }
  }
  return actors;
}

interface NormalizedMessage {
  actor?: string;
  fromActor?: string;
  toActor?: string;
  message?: string;
}

function normalizeMessageResult(raw: unknown): NormalizedMessage {
  if (typeof raw === "string") {
    return { message: safeString(raw) };
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const actor = sanitizeActorId(rec.actor);
    const fromActor = sanitizeActorId(rec.from ?? rec.fromActor);
    const toActor = sanitizeActorId(rec.to ?? rec.toActor);
    const message = safeString(rec.label ?? rec.message ?? rec.text);
    return {
      ...(actor ? { actor } : {}),
      ...(fromActor ? { fromActor } : {}),
      ...(toActor ? { toActor } : {}),
      ...(message ? { message } : {}),
    };
  }
  return {};
}

export interface ResolvedDescription {
  description: string;
  source: DescriptionSource;
}

export interface ViewDescriptionActionContext {
  stepLabel?: string;
  fromVars?: Record<string, unknown>;
  toVars?: Record<string, unknown>;
  changedVars?: string[];
}

export interface ViewDescriptionEvaluator {
  hasView: boolean;
  describeState: (bucketLabel: string, vars?: Record<string, unknown>) => ResolvedDescription;
  describeAction: (action: string, context?: ViewDescriptionActionContext) => ResolvedDescription;
  describeInvariant: (
    invariantName: string,
    kind?: "invariant" | "deadlock" | "temporal",
  ) => ResolvedDescription;
}

function serializeForVm(value: unknown): string {
  try {
    return JSON.stringify(JSON.stringify(value ?? null));
  } catch {
    return JSON.stringify("null");
  }
}

function evalDescriptionExport(
  context: vm.Context,
  exportName: "stateDescriptions" | "actionDescriptions" | "invariantDescriptions",
  key: string,
  args: unknown[],
): string | undefined {
  if (PROHIBITED_KEYS.has(key)) {
    return undefined;
  }
  const keyLit = JSON.stringify(key);
  const argsLit = serializeForVm(args);
  const code = [
    '"use strict";',
    "(() => {",
    `const __entry = __flowStudioExports[${JSON.stringify(exportName)}];`,
    "if (__entry === undefined || __entry === null) return null;",
    `const __key = ${keyLit};`,
    `if (typeof __entry === "function") {`,
    `  try { const __args = JSON.parse(${argsLit}); return JSON.stringify({ ok: true, value: __entry(...__args) }); } catch { return null; }`,
    "}",
    `if (typeof __entry === "object" && !Array.isArray(__entry)) {`,
    `  if (Object.prototype.hasOwnProperty.call(__entry, __key)) {`,
    `    return JSON.stringify({ ok: true, value: __entry[__key] });`,
    "  }",
    "}",
    "return null;",
    "})()",
  ].join("\n");

  try {
    const raw = vm.runInContext(code, context, { timeout: VIEW_EVAL_TIMEOUT_MS });
    if (typeof raw !== "string") {
      return undefined;
    }
    const parsed = JSON.parse(raw) as { ok?: boolean; value?: unknown };
    if (parsed?.ok !== true) {
      return undefined;
    }
    return safeString(parsed.value);
  } catch {
    return undefined;
  }
}

export function createViewDescriptionEvaluator(
  viewSource?: string | null,
): ViewDescriptionEvaluator {
  const context = safeCreateViewContext(viewSource);
  const hasView = context !== null;

  return {
    hasView,
    describeState(bucketLabel: string, vars?: Record<string, unknown>): ResolvedDescription {
      if (context) {
        const authored = evalDescriptionExport(context, "stateDescriptions", bucketLabel, [
          bucketLabel,
          vars ?? {},
        ]);
        if (authored !== undefined) {
          return { description: authored, source: "view" };
        }
      }
      return {
        description: buildFallbackStateDescription(bucketLabel, vars),
        source: "fallback",
      };
    },
    describeAction(
      action: string,
      actionContext: ViewDescriptionActionContext = {},
    ): ResolvedDescription {
      if (context) {
        const authored = evalDescriptionExport(context, "actionDescriptions", action, [
          action,
          actionContext.fromVars ?? {},
          actionContext.toVars ?? {},
        ]);
        if (authored !== undefined) {
          return { description: authored, source: "view" };
        }
      }
      return {
        description: buildFallbackActionDescription(action, actionContext),
        source: "fallback",
      };
    },
    describeInvariant(
      invariantName: string,
      kind?: "invariant" | "deadlock" | "temporal",
    ): ResolvedDescription {
      if (context) {
        const authored = evalDescriptionExport(context, "invariantDescriptions", invariantName, [
          invariantName,
        ]);
        if (authored !== undefined) {
          return { description: authored, source: "view" };
        }
      }
      return {
        description: buildFallbackInvariantDescription(invariantName, kind),
        source: "fallback",
      };
    },
  };
}

export function extractViewActors(viewSource?: string | null): ViewActorDefinition[] {
  const context = safeCreateViewContext(viewSource);
  if (!context) {
    return [];
  }
  try {
    const rawJson = vm.runInContext(
      '"use strict"; JSON.stringify(__flowStudioExports.actors ?? null)',
      context,
      { timeout: VIEW_EVAL_TIMEOUT_MS },
    );
    if (typeof rawJson !== "string") {
      return [];
    }
    return normalizeActors(JSON.parse(rawJson));
  } catch {
    return [];
  }
}

export function enrichTraceWithView(
  trace: PlayableTrace,
  viewSource?: string | null,
): { trace: PlayableTrace; actors: ViewActorDefinition[] } {
  const context = safeCreateViewContext(viewSource);
  let declaredActors: ViewActorDefinition[] = [];
  if (context) {
    try {
      const actorsJson = vm.runInContext(
        '"use strict"; JSON.stringify(__flowStudioExports.actors ?? null)',
        context,
        { timeout: VIEW_EVAL_TIMEOUT_MS },
      );
      if (typeof actorsJson === "string") {
        declaredActors = normalizeActors(JSON.parse(actorsJson));
      }
    } catch {
      declaredActors = [];
    }
  }

  const enrichedSteps: PlayableTraceStep[] = trace.steps.map((step, index) => {
    const prevStep = index > 0 ? trace.steps[index - 1] : undefined;
    const isInitial = index === 0;
    const fromVars = prevStep?.vars ?? step.vars;
    const toVars = step.vars;
    const signature = step.signature ?? step.action;

    let msgResult: NormalizedMessage = {};
    let stepLabelFromView: string | undefined;
    let viewNarration: string | undefined;

    if (context) {
      try {
        const payloadLit = JSON.stringify(
          JSON.stringify({
            action: step.action,
            fromVars,
            toVars,
            signature,
            isInitial,
          }),
        );
        const callSource = [
          '"use strict";',
          "(() => {",
          `const __p = JSON.parse(${payloadLit});`,
          "const __out = { msg: undefined, stepLabel: undefined, narration: undefined };",
          'if (typeof __flowStudioExports.message === "function") {',
          "  try { __out.msg = __flowStudioExports.message(__p.action, __p.fromVars, __p.toVars, __p.signature); } catch {}",
          "}",
          'if (!__p.isInitial && typeof __flowStudioExports.step === "function") {',
          "  try { __out.stepLabel = __flowStudioExports.step(__p.action, __p.fromVars, __p.toVars); } catch {}",
          "}",
          'if (typeof __flowStudioExports.narrate === "function") {',
          "  try { __out.narration = __flowStudioExports.narrate(__p.action, __p.fromVars, __p.toVars, __p.signature); } catch {}",
          "}",
          "return JSON.stringify(__out);",
          "})()",
        ].join("\n");
        const rawJson = vm.runInContext(callSource, context, { timeout: VIEW_EVAL_TIMEOUT_MS });
        if (typeof rawJson === "string") {
          const parsed = JSON.parse(rawJson) as {
            msg?: unknown;
            stepLabel?: unknown;
            narration?: unknown;
          };
          msgResult = normalizeMessageResult(parsed.msg);
          if (!isInitial) {
            stepLabelFromView = safeString(parsed.stepLabel);
          }
          viewNarration = safeString(parsed.narration);
        }
      } catch {
        msgResult = {};
        stepLabelFromView = undefined;
        viewNarration = undefined;
      }
    }

    const fallbackActor = isInitial
      ? (declaredActors[0]?.id ?? "System")
      : defaultActorForSignature(step.action, signature);

    const resolvedActor =
      msgResult.actor ?? msgResult.fromActor ?? step.actor ?? step.fromActor ?? fallbackActor;
    const fromActor = msgResult.fromActor ?? step.fromActor ?? resolvedActor;
    const toActor = msgResult.toActor ?? step.toActor ?? fromActor;

    const fallbackMessage = isInitial
      ? "Initial state"
      : (stepLabelFromView ?? (step.label && step.label !== step.action ? step.label : signature));
    const message = msgResult.message ?? safeString(step.message) ?? fallbackMessage;

    const narration =
      viewNarration ??
      safeString(step.narration) ??
      formatDiffNarration(step.action, prevStep?.vars, toVars, step.changedVars, isInitial);

    return {
      ...step,
      signature,
      actor: resolvedActor,
      fromActor,
      toActor,
      message,
      narration,
    };
  });

  const actors = deriveFallbackActors(
    enrichedSteps,
    declaredActors.length > 0 ? declaredActors : trace.actors,
  );

  return {
    trace: {
      ...trace,
      actors,
      steps: enrichedSteps,
    },
    actors,
  };
}
