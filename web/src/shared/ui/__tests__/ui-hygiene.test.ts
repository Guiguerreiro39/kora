import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIRECT_MOTION_IMPORT_REGEX =
  /import\s*\{[^}]*\bmotion\b[^}]*\}\s*from\s*["']motion\/react["']/;
const ACTIVE_OPTIONS_REGEX = /activeOptions=\{\{([^}]*)\}\}/g;
const REGISTRATION_MARK_PATH_REGEX = /M5\.5 0\.5v10M0\.5 5\.5h10/;
const NAV_KEY_HANDLER_REGEX =
  /(?:(?:event|e)\.key\s*===\s*["'](?:ArrowLeft|ArrowRight|Home|End)["']|case\s*["'](?:ArrowLeft|ArrowRight|Home|End)["']\s*:)/;
const MODIFIER_GUARD_REGEX =
  /\bhasNavigationModifier\s*\(|\b(?:event|e)\.metaKey\b[\s\S]*?\b(?:event|e)\.ctrlKey\b[\s\S]*?\b(?:event|e)\.altKey\b/;
const REFETCH_ON_MOUNT_FALSE_REGEX = /\brefetchOnMount\s*:\s*false\b/;

function getSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".git") {
        return [];
      }
      return getSourceFiles(fullPath);
    }
    if (entry.isFile() && (fullPath.endsWith(".tsx") || fullPath.endsWith(".ts"))) {
      if (fullPath.endsWith(".test.ts") || fullPath.endsWith(".test.tsx")) {
        return [];
      }
      return [fullPath];
    }
    return [];
  });
}

describe("UI Hygiene & Router / Motion Guardrails", () => {
  it("forbids direct `motion` imports from `motion/react` (requires `m` under LazyMotion)", () => {
    const srcDir = join(process.cwd(), "src");
    const files = getSourceFiles(srcDir);
    const violations: string[] = [];

    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (DIRECT_MOTION_IMPORT_REGEX.test(text)) {
        violations.push(file);
      }
    }

    expect(violations).toEqual([]);
  });

  it("requires explicit `includeSearch` whenever `activeOptions` sets `exact: true`", () => {
    const srcDir = join(process.cwd(), "src");
    const files = getSourceFiles(srcDir);
    const violations: string[] = [];

    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(ACTIVE_OPTIONS_REGEX)) {
        const inner = match[1] ?? "";
        if (/\bexact\s*:\s*true\b/.test(inner) && !/\bincludeSearch\s*:/.test(inner)) {
          violations.push(`${file}: ${match[0]}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("centralizes corner registration-mark SVG geometry in src/shared/ui/drafting-frame.tsx", () => {
    const srcDir = join(process.cwd(), "src");
    const canonicalFile = join(srcDir, "shared/ui/drafting-frame.tsx");
    const files = getSourceFiles(srcDir);
    const duplicates: string[] = [];

    for (const file of files) {
      if (file === canonicalFile) {
        continue;
      }
      const text = readFileSync(file, "utf8");
      if (REGISTRATION_MARK_PATH_REGEX.test(text)) {
        duplicates.push(file);
      }
    }

    expect(duplicates).toEqual([]);
    expect(REGISTRATION_MARK_PATH_REGEX.test(readFileSync(canonicalFile, "utf8"))).toBe(true);
  });

  it("guards ArrowLeft/ArrowRight/Home/End key handlers against browser modifier shortcuts", () => {
    const srcDir = join(process.cwd(), "src");
    const files = getSourceFiles(srcDir);
    const violations: string[] = [];

    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (NAV_KEY_HANDLER_REGEX.test(text) && !MODIFIER_GUARD_REGEX.test(text)) {
        violations.push(file);
      }
    }

    expect(violations).toEqual([]);
  });

  it("forbids refetchOnMount: false on live queries and removes the unused refetchOnMount option from useActiveIntakes", () => {
    const srcDir = join(process.cwd(), "src");
    const files = getSourceFiles(srcDir);
    const violations: string[] = [];

    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (REFETCH_ON_MOUNT_FALSE_REGEX.test(text)) {
        violations.push(file);
      }
    }

    expect(violations).toEqual([]);
    const intakesApi = readFileSync(join(srcDir, "features/intakes/api/intakes.ts"), "utf8");
    expect(intakesApi).not.toContain("refetchOnMount");
  });
});
