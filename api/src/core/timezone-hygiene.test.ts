import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DATE_TIME_FORMAT_WITH_TZ_REGEX = /new\s+Intl\.DateTimeFormat\s*\([\s\S]*?\btimeZone\b/;
const NORMALIZE_TZ_IMPORT_REGEX = /import\s*\{[^}]*\bnormalizeTimeZone\b[^}]*\}\s*from\s*["']@\/core\/timezone["']/;

function collectSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "migrations") {
        return [];
      }
      return collectSourceFiles(fullPath);
    }
    if (entry.isFile() && fullPath.endsWith(".ts") && !fullPath.endsWith(".test.ts")) {
      return [fullPath];
    }
    return [];
  });
}

describe("timezone normalization hygiene", () => {
  it("requires normalizeTimeZone whenever api/src instantiates Intl.DateTimeFormat with timeZone", () => {
    const srcDir = path.resolve(import.meta.dirname, "..");
    const canonicalFile = path.resolve(import.meta.dirname, "timezone.ts");
    const files = collectSourceFiles(srcDir);
    const violations: string[] = [];

    for (const file of files) {
      if (file === canonicalFile) {
        continue;
      }
      const text = readFileSync(file, "utf8");
      if (DATE_TIME_FORMAT_WITH_TZ_REGEX.test(text) && !NORMALIZE_TZ_IMPORT_REGEX.test(text)) {
        violations.push(path.relative(srcDir, file));
      }
    }

    expect(violations).toEqual([]);
  });
});
