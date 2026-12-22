import type { PlayableTrace, PlayableTraceStep, ViewActorDefinition } from "./simulation.ts";

function formatProseValue(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (value === undefined) {
    return "undefined";
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function defaultActorForSignature(_action: string, signature?: string): string {
  if (typeof signature === "string") {
    const paramMatch = /\(([^)]+)\)\s*$/.exec(signature);
    if (paramMatch?.[1]) {
      return `Actor ${paramMatch[1].trim()}`;
    }
  }
  return "System";
}

export function formatDiffNarration(
  action: string,
  fromVars: Record<string, unknown> | undefined,
  toVars: Record<string, unknown>,
  changedVars: string[],
  isInitial: boolean,
): string {
  if (isInitial) {
    return "Started at initial state.";
  }

  const keys =
    changedVars.length > 0
      ? changedVars
      : fromVars
        ? Array.from(new Set([...Object.keys(fromVars), ...Object.keys(toVars)]))
            .sort()
            .filter((key) => {
              try {
                return JSON.stringify(fromVars[key]) !== JSON.stringify(toVars[key]);
              } catch {
                return fromVars[key] !== toVars[key];
              }
            })
        : [];

  if (keys.length === 0) {
    return `Executed ${action} with no variable changes.`;
  }

  const visibleKeys = keys.slice(0, 3);
  const parts = visibleKeys.map((key) => {
    const after = formatProseValue(toVars[key]);
    if (!fromVars || !Object.hasOwn(fromVars, key)) {
      return `Set ${key} to ${after}`;
    }
    const before = formatProseValue(fromVars[key]);
    return `Changed ${key} from ${before} to ${after}`;
  });

  const remaining = keys.length - visibleKeys.length;
  if (remaining > 0) {
    return `${parts.join("; ")}, and ${remaining} more ${remaining === 1 ? "change" : "changes"}.`;
  }
  return `${parts.join("; ")}.`;
}

export function deriveFallbackActors(
  steps: PlayableTraceStep[],
  declaredActors?: ViewActorDefinition[],
): ViewActorDefinition[] {
  const byId = new Map<string, ViewActorDefinition>();

  if (Array.isArray(declaredActors)) {
    for (const actor of declaredActors) {
      if (actor.id && !byId.has(actor.id)) {
        byId.set(actor.id, actor);
      }
    }
  }

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const fallback = defaultActorForSignature(step.action, step.signature);
    const candidates =
      step.fromActor || step.toActor || step.actor
        ? [step.fromActor, step.toActor, step.actor]
        : i === 0
          ? []
          : [fallback];

    for (const id of candidates) {
      if (typeof id === "string" && id.trim().length > 0 && !byId.has(id)) {
        byId.set(id, { id, label: id });
      }
    }
  }

  if (byId.size === 0) {
    return [{ id: "System", label: "System" }];
  }
  return [...byId.values()];
}

export function resolveStepActors(
  step: PlayableTraceStep,
  fallbackActorId: string,
): { fromActor: string; toActor: string; actor: string } {
  const actor = step.actor ?? step.fromActor ?? step.toActor ?? fallbackActorId;
  const fromActor = step.fromActor ?? actor;
  const toActor = step.toActor ?? fromActor;
  return { fromActor, toActor, actor };
}

export function ensureTraceActorLanes(trace: PlayableTrace): ViewActorDefinition[] {
  return deriveFallbackActors(trace.steps, trace.actors);
}
