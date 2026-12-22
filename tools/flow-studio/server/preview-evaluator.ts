import { buildFallbackPreview } from "../shared/preview-fallback.ts";
import type {
  DomainPreviewDescriptor,
  PhaseTone,
  PreviewAction,
  PreviewBadge,
  PreviewCard,
  PreviewField,
} from "../shared/snapshot.ts";
import { evaluateViewPreviewRaw } from "./view-sandbox.ts";

export { buildFallbackPreview };

export const MAX_PREVIEW_BYTES = 32_768;
const MAX_BADGES = 12;
const MAX_CARDS = 12;
const MAX_FIELDS_PER_CARD = 24;
const MAX_ACTIONS_PER_CARD = 12;
const MAX_STRING_LENGTH = 512;
const MAX_JSON_DEPTH = 10;

const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VALID_TONES = new Set<PhaseTone>(["neutral", "accent", "alarm", "muted"]);

const DANGEROUS_HTML_RE =
  /<script|<iframe|<img|<svg|<video|<audio|<object|<embed|<style|<link|<meta|<\/|(?:javascript|vbscript)\s*:|data\s*:\s*text\/html|\bon[a-z]+\s*=|<[a-z!/]/i;

function stripControlChars(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) {
      out += value[i];
    }
  }
  return out;
}

const BADGE_KEYS = new Set(["label", "tone"]);
const FIELD_KEYS = new Set(["label", "value", "tone"]);
const ACTION_KEYS = new Set(["label", "action", "signature", "tone"]);
const CARD_KEYS = new Set(["title", "subtitle", "tone", "fields", "actions"]);
const DESCRIPTOR_KEYS = new Set(["summary", "badges", "cards"]);

export interface StatePreviewEvaluation {
  source: "view" | "fallback";
  descriptor: DomainPreviewDescriptor;
  warning?: string;
}

class PreviewValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PreviewValidationError";
  }
}

function isPlainObjectCrossRealm(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const tag = Object.prototype.toString.call(value);
  if (tag !== "[object Object]") {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

function assertSafePlainJson(
  value: unknown,
  pathLabel: string,
  depth: number,
  seen: WeakSet<object>,
): void {
  if (depth > MAX_JSON_DEPTH) {
    throw new PreviewValidationError(`${pathLabel} exceeds maximum nesting depth.`);
  }
  if (value === null) {
    return;
  }
  const type = typeof value;
  if (type === "string" || type === "boolean") {
    return;
  }
  if (type === "number") {
    if (!Number.isFinite(value)) {
      throw new PreviewValidationError(`${pathLabel} must not contain NaN or Infinity.`);
    }
    return;
  }
  if (type === "undefined" || type === "function" || type === "symbol" || type === "bigint") {
    throw new PreviewValidationError(`${pathLabel} contains non-JSON value (${type}).`);
  }
  if (type !== "object") {
    throw new PreviewValidationError(`${pathLabel} contains unsupported value type.`);
  }

  const obj = value as object;
  if (seen.has(obj)) {
    throw new PreviewValidationError(`${pathLabel} contains a circular reference.`);
  }
  seen.add(obj);

  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        if (!Object.hasOwn(value, i)) {
          throw new PreviewValidationError(`${pathLabel}[${i}] must not be a sparse array hole.`);
        }
        assertSafePlainJson(value[i], `${pathLabel}[${i}]`, depth + 1, seen);
      }
      return;
    }

    if (!isPlainObjectCrossRealm(value)) {
      throw new PreviewValidationError(`${pathLabel} must be a plain JSON object.`);
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new PreviewValidationError(`${pathLabel} must not contain symbol keys.`);
    }
    const keys = Object.getOwnPropertyNames(value);
    for (const key of keys) {
      if (PROHIBITED_KEYS.has(key)) {
        throw new PreviewValidationError(`${pathLabel} contains prohibited key "${key}".`);
      }
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (desc && (desc.get !== undefined || desc.set !== undefined)) {
        throw new PreviewValidationError(`${pathLabel}.${key} must not be an accessor property.`);
      }
      assertSafePlainJson(value[key], `${pathLabel}.${key}`, depth + 1, seen);
    }
  } finally {
    seen.delete(obj);
  }
}

export function validatePlainJsonObject(raw: unknown, label: string): Record<string, unknown> {
  if (!isPlainObjectCrossRealm(raw)) {
    throw new Error(`${label} must be a plain JSON object.`);
  }
  assertSafePlainJson(raw, label, 0, new WeakSet());
  const copy: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(raw)) {
    copy[key] = raw[key];
  }
  return copy;
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  allowed: Set<string>,
  pathLabel: string,
): void {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (PROHIBITED_KEYS.has(key)) {
      throw new PreviewValidationError(`${pathLabel} contains prohibited key "${key}".`);
    }
    if (!allowed.has(key)) {
      throw new PreviewValidationError(`${pathLabel} contains unexpected key "${key}".`);
    }
  }
}

function validateSafeString(
  raw: unknown,
  pathLabel: string,
  options: { allowEmpty?: boolean } = {},
): string {
  if (typeof raw !== "string") {
    throw new PreviewValidationError(`${pathLabel} must be a string.`);
  }
  if (raw.length > MAX_STRING_LENGTH) {
    throw new PreviewValidationError(
      `${pathLabel} exceeds maximum length (${MAX_STRING_LENGTH} characters).`,
    );
  }
  if (!options.allowEmpty && raw.trim().length === 0) {
    throw new PreviewValidationError(`${pathLabel} must be a non-empty string.`);
  }
  if (DANGEROUS_HTML_RE.test(stripControlChars(raw))) {
    throw new PreviewValidationError(`${pathLabel} contains disallowed HTML or script content.`);
  }
  return raw;
}

function validateTone(raw: unknown, pathLabel: string): PhaseTone {
  if (typeof raw !== "string" || !VALID_TONES.has(raw as PhaseTone)) {
    throw new PreviewValidationError(`${pathLabel} must be one of: neutral, accent, alarm, muted.`);
  }
  return raw as PhaseTone;
}

function validateBadge(raw: unknown, pathLabel: string): PreviewBadge {
  if (!isPlainObjectCrossRealm(raw)) {
    throw new PreviewValidationError(`${pathLabel} must be a plain object.`);
  }
  assertAllowedKeys(raw, BADGE_KEYS, pathLabel);
  return {
    label: validateSafeString(raw.label, `${pathLabel}.label`),
    tone: validateTone(raw.tone, `${pathLabel}.tone`),
  };
}

function validateField(raw: unknown, pathLabel: string): PreviewField {
  if (!isPlainObjectCrossRealm(raw)) {
    throw new PreviewValidationError(`${pathLabel} must be a plain object.`);
  }
  assertAllowedKeys(raw, FIELD_KEYS, pathLabel);
  const field: PreviewField = {
    label: validateSafeString(raw.label, `${pathLabel}.label`),
    value: validateSafeString(raw.value, `${pathLabel}.value`, { allowEmpty: true }),
  };
  if (raw.tone !== undefined) {
    field.tone = validateTone(raw.tone, `${pathLabel}.tone`);
  }
  return field;
}

function validateAction(raw: unknown, pathLabel: string): PreviewAction {
  if (!isPlainObjectCrossRealm(raw)) {
    throw new PreviewValidationError(`${pathLabel} must be a plain object.`);
  }
  assertAllowedKeys(raw, ACTION_KEYS, pathLabel);
  const action: PreviewAction = {
    label: validateSafeString(raw.label, `${pathLabel}.label`),
    action: validateSafeString(raw.action, `${pathLabel}.action`),
  };
  if (raw.signature !== undefined) {
    action.signature = validateSafeString(raw.signature, `${pathLabel}.signature`);
  }
  if (raw.tone !== undefined) {
    action.tone = validateTone(raw.tone, `${pathLabel}.tone`);
  }
  return action;
}

function validateCard(raw: unknown, pathLabel: string): PreviewCard {
  if (!isPlainObjectCrossRealm(raw)) {
    throw new PreviewValidationError(`${pathLabel} must be a plain object.`);
  }
  assertAllowedKeys(raw, CARD_KEYS, pathLabel);

  if (!Array.isArray(raw.fields)) {
    throw new PreviewValidationError(`${pathLabel}.fields must be an array.`);
  }
  if (raw.fields.length > MAX_FIELDS_PER_CARD) {
    throw new PreviewValidationError(
      `${pathLabel}.fields exceeds maximum count (${MAX_FIELDS_PER_CARD}).`,
    );
  }

  const card: PreviewCard = {
    title: validateSafeString(raw.title, `${pathLabel}.title`),
    fields: raw.fields.map((field, idx) => validateField(field, `${pathLabel}.fields[${idx}]`)),
  };
  if (raw.subtitle !== undefined) {
    card.subtitle = validateSafeString(raw.subtitle, `${pathLabel}.subtitle`);
  }
  if (raw.tone !== undefined) {
    card.tone = validateTone(raw.tone, `${pathLabel}.tone`);
  }
  if (raw.actions !== undefined) {
    if (!Array.isArray(raw.actions)) {
      throw new PreviewValidationError(`${pathLabel}.actions must be an array.`);
    }
    if (raw.actions.length > MAX_ACTIONS_PER_CARD) {
      throw new PreviewValidationError(
        `${pathLabel}.actions exceeds maximum count (${MAX_ACTIONS_PER_CARD}).`,
      );
    }
    card.actions = raw.actions.map((action, idx) =>
      validateAction(action, `${pathLabel}.actions[${idx}]`),
    );
  }
  return card;
}

export function validatePreviewDescriptor(raw: unknown): DomainPreviewDescriptor {
  assertSafePlainJson(raw, "preview", 0, new WeakSet());

  if (!isPlainObjectCrossRealm(raw)) {
    throw new PreviewValidationError("preview(vars) must return a plain JSON object.");
  }
  assertAllowedKeys(raw, DESCRIPTOR_KEYS, "preview");

  const serializedBytes = Buffer.byteLength(JSON.stringify(raw), "utf8");
  if (serializedBytes > MAX_PREVIEW_BYTES) {
    throw new PreviewValidationError(
      `preview(vars) payload exceeds ${MAX_PREVIEW_BYTES} bytes (${serializedBytes} bytes).`,
    );
  }

  const summary = validateSafeString(raw.summary, "preview.summary");

  let badges: PreviewBadge[] | undefined;
  if (raw.badges !== undefined) {
    if (!Array.isArray(raw.badges)) {
      throw new PreviewValidationError("preview.badges must be an array.");
    }
    if (raw.badges.length > MAX_BADGES) {
      throw new PreviewValidationError(`preview.badges exceeds maximum count (${MAX_BADGES}).`);
    }
    badges = raw.badges.map((badge, idx) => validateBadge(badge, `preview.badges[${idx}]`));
  }

  if (!Array.isArray(raw.cards)) {
    throw new PreviewValidationError("preview.cards must be an array.");
  }
  if (raw.cards.length > MAX_CARDS) {
    throw new PreviewValidationError(`preview.cards exceeds maximum count (${MAX_CARDS}).`);
  }
  const cards = raw.cards.map((card, idx) => validateCard(card, `preview.cards[${idx}]`));

  return {
    summary,
    ...(badges !== undefined ? { badges } : {}),
    cards,
  };
}

export function evaluateStatePreview(
  vars: Record<string, unknown>,
  viewSource?: string | null,
): StatePreviewEvaluation {
  const evalResult = evaluateViewPreviewRaw(vars, viewSource);
  if (!evalResult.hasPreview) {
    return {
      source: "fallback",
      descriptor: buildFallbackPreview(vars),
    };
  }
  if (evalResult.error) {
    return {
      source: "fallback",
      descriptor: buildFallbackPreview(vars),
      warning: evalResult.error,
    };
  }
  try {
    const descriptor = validatePreviewDescriptor(evalResult.value);
    return {
      source: "view",
      descriptor,
    };
  } catch (err) {
    return {
      source: "fallback",
      descriptor: buildFallbackPreview(vars),
      warning: err instanceof Error ? err.message : String(err),
    };
  }
}
