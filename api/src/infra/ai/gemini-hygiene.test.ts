import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const AI_SDK_IMPORT_REGEX = /from\s+["'](?:@ai-sdk\/google|ai)["']/;
const EXPLICIT_TEMPERATURE_REGEX = /\btemperature\s*:/;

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

describe("gemini thinking model hygiene", () => {
  it("forbids explicit temperature options in AI SDK callers (including eval graders)", () => {
    const srcDir = path.resolve(import.meta.dirname, "../..");
    const files = collectSourceFiles(srcDir);
    const violations: string[] = [];

    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (AI_SDK_IMPORT_REGEX.test(text) && EXPLICIT_TEMPERATURE_REGEX.test(text)) {
        violations.push(path.relative(srcDir, file));
      }
    }

    expect(violations).toEqual([]);
  });
});
