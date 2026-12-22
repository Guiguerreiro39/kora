import type { DomainPreviewDescriptor, PreviewCard, PreviewField } from "./simulation.ts";

function formatPreviewValue(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (value === undefined) {
    return "undefined";
  }
  if (typeof value === "string") {
    return value;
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

export function buildFallbackPreview(vars: Record<string, unknown>): DomainPreviewDescriptor {
  const statusFields: PreviewField[] = [];
  const numberFields: PreviewField[] = [];
  const recordFields: PreviewField[] = [];

  const entries = Object.entries(vars).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  for (const [key, value] of entries) {
    const field: PreviewField = {
      label: key,
      value: formatPreviewValue(value),
    };
    if (typeof value === "number") {
      numberFields.push(field);
    } else if (typeof value === "object" && value !== null) {
      recordFields.push(field);
    } else {
      if (value === true) {
        field.tone = "accent";
      } else if (value === false || value === null || value === undefined) {
        field.tone = "muted";
      }
      statusFields.push(field);
    }
  }

  const cards: PreviewCard[] = [];
  if (statusFields.length > 0) {
    cards.push({ title: "Status & Flags", fields: statusFields });
  }
  if (numberFields.length > 0) {
    cards.push({ title: "Numbers & Counters", fields: numberFields });
  }
  if (recordFields.length > 0) {
    cards.push({ title: "Records & Collections", fields: recordFields });
  }

  const total = entries.length;
  return {
    summary:
      total === 0
        ? "Empty state (no variables)."
        : `Auto-grouped preview of ${total} state ${total === 1 ? "variable" : "variables"}.`,
    badges: [{ label: "Auto-grouped", tone: "muted" }],
    cards,
  };
}
