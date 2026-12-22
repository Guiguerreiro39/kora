import vm from "node:vm";
import type {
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
const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VALID_TONES = new Set<PhaseTone>(["neutral", "accent", "alarm", "muted"]);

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

function transformViewSource(viewSource: string): {
  transformed: string;
  exportLines: string[];
} {
  if (
    /\bimport\s*(?:[\s{*'"(]|\bfrom\b)/.test(viewSource) ||
    /\bexport\s+[\s\S]*?\bfrom\s*["']/.test(viewSource) ||
    /\brequire\s*\(/.test(viewSource)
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

export function loadViewModule(viewSource: string): LoadedViewModule {
  const { transformed, exportLines } = transformViewSource(viewSource);
  const wrapped = `"use strict";\n(() => {\n${transformed}\nconst __exports = Object.create(null);\n${exportLines.join("\n")}\nreturn __exports;\n})()`;
  const sandbox = Object.create(null) as Record<string, unknown>;
  const script = new vm.Script(wrapped, { filename: "flow-studio-view.mjs" });
  return script.runInNewContext(sandbox, { timeout: VIEW_EVAL_TIMEOUT_MS }) as LoadedViewModule;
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

  const wrapped = [
    '"use strict";',
    "(() => {",
    transformed,
    "const __exports = Object.create(null);",
    ...exportLines,
    'if (typeof __exports.preview !== "function") {',
    "  return { __hasPreview: false };",
    "}",
    "const __vars = JSON.parse(__varsJson);",
    "const __value = __exports.preview(__vars);",
    "return { __hasPreview: true, __value };",
    "})()",
  ].join("\n");

  const sandbox = Object.create(null) as Record<string, unknown>;
  Object.defineProperty(sandbox, "__varsJson", {
    value: varsJson,
    writable: false,
    enumerable: false,
    configurable: false,
  });

  try {
    const script = new vm.Script(wrapped, { filename: "flow-studio-preview.mjs" });
    const result = script.runInNewContext(sandbox, { timeout: VIEW_EVAL_TIMEOUT_MS }) as {
      __hasPreview?: boolean;
      __value?: unknown;
    };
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

function safeLoadView(viewSource?: string | null): LoadedViewModule | null {
  if (typeof viewSource !== "string" || viewSource.trim().length === 0) {
    return null;
  }
  try {
    return loadViewModule(viewSource);
  } catch {
    return null;
  }
}

function safeString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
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

export function extractViewActors(viewSource?: string | null): ViewActorDefinition[] {
  const viewMod = safeLoadView(viewSource);
  if (!viewMod) {
    return [];
  }
  return normalizeActors(viewMod.actors);
}

export function enrichTraceWithView(
  trace: PlayableTrace,
  viewSource?: string | null,
): { trace: PlayableTrace; actors: ViewActorDefinition[] } {
  const viewMod = safeLoadView(viewSource);
  const declaredActors = viewMod ? normalizeActors(viewMod.actors) : [];

  const enrichedSteps: PlayableTraceStep[] = trace.steps.map((step, index) => {
    const prevStep = index > 0 ? trace.steps[index - 1] : undefined;
    const isInitial = index === 0;
    const fromVars = prevStep?.vars ?? step.vars;
    const toVars = step.vars;
    const signature = step.signature ?? step.action;

    let msgResult: NormalizedMessage = {};
    if (viewMod && typeof viewMod.message === "function") {
      try {
        msgResult = normalizeMessageResult(
          viewMod.message(step.action, fromVars, toVars, signature),
        );
      } catch {
        msgResult = {};
      }
    }

    let stepLabelFromView: string | undefined;
    if (viewMod && typeof viewMod.step === "function" && !isInitial) {
      try {
        stepLabelFromView = safeString(viewMod.step(step.action, fromVars, toVars));
      } catch {
        stepLabelFromView = undefined;
      }
    }

    let viewNarration: string | undefined;
    if (viewMod && typeof viewMod.narrate === "function") {
      try {
        viewNarration = safeString(viewMod.narrate(step.action, fromVars, toVars, signature));
      } catch {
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
