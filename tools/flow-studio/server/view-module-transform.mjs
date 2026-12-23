export const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function stripJsStringsAndComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
}

export function transformViewSource(viewSource) {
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
