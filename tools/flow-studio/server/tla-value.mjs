/**
 * Pure decoder from `tla` runtime Value objects to plain JSON-serializable JS values.
 * Shared by both the ESM check worker (`check-worker.mjs`) and TypeScript server modules.
 */

const MAX_INTERVAL_ELEMENTS = 1024;

function setSafeProp(target, key, value) {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

/**
 * Decode a single `tla` runtime Value into a plain JSON-serializable JS value.
 * Preserves numeric-keyed TLA+ functions (like `runPc[1]`) as plain objects `{ "1": ... }`
 * and TLA+ records as plain objects `{ field: ... }`, while decoding explicit tuples as arrays.
 */
export function decodeTlaValue(val) {
  if (val === null || val === undefined) {
    return val;
  }
  const t = typeof val;
  if (t === "boolean" || t === "number" || t === "string") {
    return val;
  }
  if (t === "bigint") {
    return Number(val);
  }
  if (Array.isArray(val)) {
    return val.map(decodeTlaValue);
  }
  if (t !== "object") {
    return String(val);
  }

  switch (val.kind) {
    case "ModelValue": {
      if (val.name === "Null" || val.name === "TsNull") {
        return null;
      }
      if (val.name === "Undefined" || val.name === "TsUndefined") {
        return undefined;
      }
      return val.name;
    }

    case "Set":
    case "MixedSet": {
      const elements = Array.isArray(val.elements) ? val.elements.map(decodeTlaValue) : [];
      return elements;
    }

    case "Interval": {
      const low = Number(val.low ?? 0);
      const high = Number(val.high ?? -1);
      if (high < low) {
        return [];
      }
      if (high - low > MAX_INTERVAL_ELEMENTS) {
        return `${low}..${high}`;
      }
      const items = [];
      for (let i = low; i <= high; i += 1) {
        items.push(i);
      }
      return items;
    }

    case "Function": {
      if (val.functionClass === "tuple") {
        return Array.isArray(val.range) ? val.range.map(decodeTlaValue) : [];
      }
      const out = {};
      const domain = Array.isArray(val.domain) ? val.domain : [];
      const range = Array.isArray(val.range) ? val.range : [];
      for (let i = 0; i < domain.length; i += 1) {
        const keyVal = decodeTlaValue(domain[i]);
        const key =
          typeof keyVal === "string" || typeof keyVal === "number" || typeof keyVal === "boolean"
            ? String(keyVal)
            : canonicalJson(keyVal);
        setSafeProp(out, key, decodeTlaValue(range[i]));
      }
      return out;
    }

    case "LazyFunction": {
      if (val.enumerated) {
        return decodeTlaValue(val.enumerated);
      }
      return "[LazyFunction]";
    }

    case "Subset":
    case "FunctionSet":
    case "RecordSet":
    case "ProductSet":
    case "SequenceSet":
    case "SetOperation":
    case "FilteredSet":
    case "Union": {
      if (val.enumerated) {
        return decodeTlaValue(val.enumerated);
      }
      return `[${val.kind}]`;
    }

    case "InfiniteSet": {
      return val.name ?? "[InfiniteSet]";
    }

    case "Operator": {
      return `[Operator:${val.name ?? "anonymous"}]`;
    }

    default: {
      // Plain JS record fallback
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        setSafeProp(out, k, decodeTlaValue(v));
      }
      return out;
    }
  }
}

/**
 * Decode a `Record<string, Value>` (from `state.getAlias() ?? state.getRecord()`).
 */
export function decodeTlaRecord(record) {
  const out = {};
  if (!record || typeof record !== "object") {
    return out;
  }
  for (const [key, value] of Object.entries(record)) {
    const decoded = decodeTlaValue(value);
    setSafeProp(out, key, decoded !== undefined ? decoded : null);
  }
  return out;
}

/**
 * Produce a deterministic canonical JSON string with sorted object keys.
 */
export function canonicalJson(value) {
  if (value === null || value === undefined) {
    return "null";
  }
  const t = typeof value;
  if (t === "number" || t === "boolean" || t === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (t === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(String(value));
}
