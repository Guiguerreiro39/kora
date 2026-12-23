export const DEADLOCK_DESCRIPTION =
  "The flow never gets stuck in an unintended dead end where no valid next step exists.";

const PRESERVED_ACRONYMS = new Set([
  "DB",
  "AI",
  "API",
  "ID",
  "URL",
  "HTTP",
  "JSON",
  "SSE",
  "TLC",
  "ACP",
  "MCP",
  "SQL",
  "UI",
  "TS",
]);

function ensurePeriod(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function capitalizeFirst(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function humanizeIdentifier(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.length === 0) {
    return "state";
  }

  const withSpaces = cleaned
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (withSpaces.length === 0) {
    return cleaned;
  }

  return withSpaces
    .split(" ")
    .map((word) => {
      const upper = word.toUpperCase();
      if (PRESERVED_ACRONYMS.has(upper)) {
        return upper;
      }
      if (/^[A-Z0-9]+$/.test(word) && word.length > 1) {
        return word.toLowerCase();
      }
      return word.toLowerCase();
    })
    .join(" ");
}

function formatReadableValue(value: unknown): string {
  if (value === null) {
    return "empty";
  }
  if (value === undefined) {
    return "unset";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string") {
    return value.length === 0 ? "empty" : value;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? "empty" : `[${value.map(formatReadableValue).join(", ")}]`;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function formatVarList(vars: string[]): string {
  if (vars.length === 0) {
    return "";
  }
  const readable = vars.slice(0, 3).map((v) => humanizeIdentifier(v));
  const extra = vars.length - readable.length;
  if (extra > 0) {
    return `${readable.join(", ")}, and ${extra} more`;
  }
  if (readable.length === 1) {
    return readable[0];
  }
  if (readable.length === 2) {
    return `${readable[0]} and ${readable[1]}`;
  }
  return `${readable[0]}, ${readable[1]}, and ${readable[2]}`;
}

function parseVariableAssignments(label: string): Array<{ key: string; value: string }> | null {
  const parts = label.includes(" · ") ? label.split(" · ") : label.split(",");
  const parsed: Array<{ key: string; value: string }> = [];

  for (const part of parts) {
    const trimmed = part.trim();
    const match = /^([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(.+)$/.exec(trimmed);
    if (!match) {
      return null;
    }
    parsed.push({
      key: match[1],
      value: match[2].trim().replace(/^"(.*)"$/, "$1"),
    });
  }
  return parsed.length > 0 ? parsed : null;
}

export function buildFallbackStateDescription(
  bucketLabel: string,
  vars?: Record<string, unknown>,
): string {
  const trimmed = bucketLabel.trim();
  const assignments = parseVariableAssignments(trimmed);
  if (assignments) {
    const clauses = assignments
      .slice(0, 4)
      .map(({ key, value }) => `${humanizeIdentifier(key)} is ${value}`);
    const extra = assignments.length - clauses.length;
    const summary =
      clauses.length === 1
        ? clauses[0]
        : clauses.length === 2
          ? `${clauses[0]} and ${clauses[1]}`
          : `${clauses.slice(0, -1).join(", ")}, and ${clauses[clauses.length - 1]}`;
    const tail = extra > 0 ? `, plus ${extra} more` : "";
    return ensurePeriod(`State where ${summary}${tail}`);
  }

  if (trimmed === "State" && vars) {
    const entries = Object.entries(vars)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .slice(0, 3);
    if (entries.length > 0) {
      const clauses = entries.map(
        ([key, val]) => `${humanizeIdentifier(key)} is ${formatReadableValue(val)}`,
      );
      return ensurePeriod(`State where ${clauses.join(", ")}`);
    }
  }

  if (trimmed.length === 0) {
    return "Represents a reachable stage of the flow.";
  }

  if (/\s/.test(trimmed)) {
    return ensurePeriod(`The flow is in the "${trimmed}" stage`);
  }

  return ensurePeriod(`The flow is in the ${humanizeIdentifier(trimmed)} state`);
}

function computeChangedVarNames(
  fromVars?: Record<string, unknown>,
  toVars?: Record<string, unknown>,
  explicit?: string[],
): string[] | null {
  if (explicit) {
    return explicit;
  }
  if (!fromVars || !toVars) {
    return null;
  }
  const keys = new Set([...Object.keys(fromVars), ...Object.keys(toVars)]);
  const changed: string[] = [];
  for (const key of [...keys].sort()) {
    try {
      if (JSON.stringify(fromVars[key]) !== JSON.stringify(toVars[key])) {
        changed.push(key);
      }
    } catch {
      if (fromVars[key] !== toVars[key]) {
        changed.push(key);
      }
    }
  }
  return changed;
}

function isStepLabelMoreDescriptive(action: string, stepLabel?: string): stepLabel is string {
  if (typeof stepLabel !== "string") {
    return false;
  }
  const trimmed = stepLabel.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (/\bline\s+\d+,\s*col(?:umn)?\s+\d+\s+to\s+line\s+\d+/i.test(trimmed)) {
    return false;
  }
  const normAction = action.replace(/[\s_-]+/g, "").toLowerCase();
  const normLabel = trimmed.replace(/[\s_-]+/g, "").toLowerCase();
  return normLabel !== normAction;
}

export interface FallbackActionDescriptionOptions {
  stepLabel?: string;
  fromVars?: Record<string, unknown>;
  toVars?: Record<string, unknown>;
  changedVars?: string[];
}

export function buildFallbackActionDescription(
  action: string,
  options: FallbackActionDescriptionOptions = {},
): string {
  const changed = computeChangedVarNames(options.fromVars, options.toVars, options.changedVars);
  const baseText = isStepLabelMoreDescriptive(action, options.stepLabel)
    ? capitalizeFirst(options.stepLabel.trim())
    : capitalizeFirst(humanizeIdentifier(action));

  if (changed !== null) {
    if (changed.length === 0) {
      return ensurePeriod(`${baseText} (no state variables change)`);
    }
    return ensurePeriod(`${baseText} (updates ${formatVarList(changed)})`);
  }

  return ensurePeriod(
    isStepLabelMoreDescriptive(action, options.stepLabel)
      ? baseText
      : `Performs the ${humanizeIdentifier(action)} step`,
  );
}

export function buildFallbackEdgeDescription(
  actions: string[],
  actionDescriptions: Record<string, string>,
): string {
  if (actions.length === 0) {
    return "Transitions the flow to the next stage.";
  }
  if (actions.length === 1) {
    const only = actions[0];
    return actionDescriptions[only] ?? buildFallbackActionDescription(only);
  }

  const uniqueDescriptions: string[] = [];
  const seen = new Set<string>();
  for (const action of actions) {
    const desc = (actionDescriptions[action] ?? buildFallbackActionDescription(action)).trim();
    if (!seen.has(desc)) {
      seen.add(desc);
      uniqueDescriptions.push(desc);
    }
  }

  if (uniqueDescriptions.length === 1) {
    return uniqueDescriptions[0];
  }
  if (uniqueDescriptions.length <= 2) {
    return uniqueDescriptions.join(" ");
  }
  const rest = uniqueDescriptions.length - 2;
  return `${uniqueDescriptions[0]} ${uniqueDescriptions[1]} (${rest} more ${rest === 1 ? "action" : "actions"}).`;
}

export function buildFallbackInvariantDescription(
  invariantName: string,
  kind?: "invariant" | "deadlock" | "temporal",
): string {
  if (kind === "deadlock" || invariantName === "Deadlock") {
    return DEADLOCK_DESCRIPTION;
  }

  const humanized = humanizeIdentifier(invariantName);
  if (/^ensures?\b/i.test(humanized)) {
    return ensurePeriod(capitalizeFirst(humanized));
  }
  return ensurePeriod(`Ensures that ${humanized} holds`);
}
