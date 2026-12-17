import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const HEX_UTILITY_REGEX =
  /\b(?:bg|text|border|ring|outline|fill|stroke|from|via|to)-\[#[0-9a-fA-F]{3,8}\]/g;
const BANNED_SHADOW_REGEX = /\bshadow-(?:sm|md|lg|xl|2xl|tactile|inner)\b/g;
const ROUNDED_XL_REGEX = /\brounded-xl\b/g;
const TRANSITION_ALL_REGEX = /\btransition-all\b/g;
const CLASS_STRING_REGEX = /className\s*=\s*["'`]([^"'`]+)["'`]/g;
const UNPREFIXED_SKIP_LINK_STYLE_REGEX = /(?:^|\s)(?:fixed|absolute|p[xy]?-\S+)(?=\s|$)/;

function srgbToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function contrastRatio(hexA: string, hexB: string): number {
  const lum = ([r, g, b]: [number, number, number]) =>
    0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  const l1 = lum(hexToRgb(hexA));
  const l2 = lum(hexToRgb(hexB));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractHexToken(block: string, tokenName: string): string {
  const match = block.match(new RegExp(`${tokenName}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match?.[1]) {
    throw new Error(`Missing hex token ${tokenName}`);
  }
  return match[1];
}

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

describe("Theme Hygiene & Single-Source Tokens", () => {
  const themeCssPath = join(process.cwd(), "src/styles/theme.css");

  it("exists at src/styles/theme.css", () => {
    expect(existsSync(themeCssPath)).toBe(true);
  });

  it("pins Tailwind CSS scanning to src/ so SSR and client Docker builds emit matching CSS hashes", () => {
    const indexCss = readFileSync(join(process.cwd(), "src/styles/index.css"), "utf8");
    expect(indexCss).toContain('source("../")');
  });

  it("consolidates DESIGN.md at repo root and removes stale web/DESIGN.md", () => {
    const staleWebDesignPath = join(process.cwd(), "DESIGN.md");
    const canonicalRootDesignPath = join(process.cwd(), "..", "DESIGN.md");
    expect(existsSync(staleWebDesignPath)).toBe(false);
    expect(existsSync(canonicalRootDesignPath)).toBe(true);

    const rootDesign = readFileSync(canonicalRootDesignPath, "utf8");
    expect(rootDesign).toContain("**Landing**");
    expect(rootDesign).toContain("Path");
    expect(rootDesign).toContain("Chapter");
    expect(rootDesign).not.toContain("--burp");
    expect(rootDesign).not.toContain("bg-burp");

    const webAgents = readFileSync(join(process.cwd(), "AGENTS.md"), "utf8");
    expect(webAgents).toContain("../DESIGN.md");
    expect(webAgents).not.toMatch(/(?<!\.)\.\/DESIGN\.md/);
  });

  it("supports explicit light/dark/system theme overrides, touch-action, reduced-motion disclosures, and calm loader animations", () => {
    const content = readFileSync(themeCssPath, "utf8");
    expect(content).toContain('[data-theme="dark"]');
    expect(content).toContain('[data-theme="light"]');
    expect(content).toContain("touch-action: manipulation");
    expect(content).toContain("grid-template-rows");
    expect(content).toContain("prefers-reduced-motion: reduce");
    expect(content).toContain(".kora-spinner");
    expect(content).toContain(".kora-thinking-dot");
    expect(content).toContain(".kora-skeleton-pulse");
    expect(content).toContain(".kora-art-light");
    expect(content).toContain(".kora-art-dark");
    expect(content).toMatch(/\[data-theme="dark"\]\s+\.kora-art-light\s*\{[^}]*display:\s*none/s);
    expect(content).toMatch(/\[data-theme="dark"\]\s+\.kora-art-dark\s*\{[^}]*display:\s*block/s);
    expect(content).toMatch(/\[data-theme="light"\]\s+\.kora-art-dark\s*\{[^}]*display:\s*none/s);
    expect(content).toMatch(
      /:root:not\(\[data-theme="light"\]\)\s+\.kora-art-light\s*\{[^}]*display:\s*none/s,
    );
    expect(content).toMatch(
      /:root:not\(\[data-theme="light"\]\)\s+\.kora-art-dark\s*\{[^}]*display:\s*block/s,
    );

    const reducedMotionBlock = content.slice(content.indexOf("prefers-reduced-motion: reduce"));
    expect(reducedMotionBlock).toContain(".kora-spinner");
    expect(reducedMotionBlock).toContain(".kora-thinking-dot");
    expect(reducedMotionBlock).toContain(".kora-skeleton-pulse");

    // Collapsed disclosure panels must establish a positioning containing block so sr-only
    // descendants stay clipped inside the 0fr track instead of inflating document scrollHeight.
    const disclosureInnerMatch = content.match(/\.disclosure-panel-inner\s*\{([^}]*)\}/);
    expect(disclosureInnerMatch).not.toBeNull();
    expect(disclosureInnerMatch?.[1]).toContain("position: relative");
    expect(disclosureInnerMatch?.[1]).toContain("overflow: hidden");
    expect(content).toContain('.disclosure-panel[data-state="closed"] > .disclosure-panel-inner');
  });

  it("pastes DESIGN.md tokens, maps them in @theme, and self-hosts fonts", () => {
    expect(existsSync(themeCssPath)).toBe(true);
    const content = readFileSync(themeCssPath, "utf8");
    const normalized = content.toLowerCase();

    expect(normalized).toContain("--paper: #ffffff");
    expect(normalized).toContain("--paper-2: #fafafa");
    expect(normalized).toContain("--ink: #171717");
    expect(normalized).toContain("--accent: #c4460f");
    expect(normalized).toContain("--accent-hover: #a83b0b");
    expect(normalized).toContain("--alarm: #b42318");

    expect(content).toMatch(/prefers-color-scheme:\s*dark/);
    expect(normalized).toContain("--paper: #0a0a0a");
    expect(normalized).toContain("--accent: #e8825a");

    expect(content).toContain("@theme inline");
    expect(content).toContain("--color-paper: var(--paper)");
    expect(content).toContain("--color-accent: var(--accent)");
    expect(content).toContain("--color-accent-border: var(--accent-border)");
    expect(normalized).not.toContain("--burp");
    expect(normalized).not.toContain("--color-burp");
    expect(content).toContain("--font-sans: var(--font-ui)");
    expect(content).toContain("--font-mono: var(--font-num)");
    expect(content).toContain("--breakpoint-md: 768px");

    expect(content).toContain('url("/fonts/switzer-400.woff2")');
    expect(content).toContain('url("/fonts/switzer-500.woff2")');
    expect(content).toContain('url("/fonts/switzer-600.woff2")');
    expect(content).toContain('url("/fonts/jetbrains-mono-500.woff2")');
    expect(content.toLowerCase()).not.toMatch(/fontshare|fonts\.googleapis|fonts\.gstatic/);

    expect(content).not.toContain("warm-tactile");
    expect(content).not.toContain("editorial-slate");
    expect(content).not.toContain("neo-brutalist");
    expect(content).not.toContain("--shadow-tactile:");
  });

  it('defines CSS :has() viewport-lock rules for [data-viewport-lock="always"] and wide [data-viewport-lock="wide"] without affecting non-locked routes', () => {
    const content = readFileSync(themeCssPath, "utf8");

    expect(content).toContain('[data-slot="app-shell"]:has([data-viewport-lock="always"])');
    expect(content).toContain('[data-slot="app-shell-main"]');
    expect(content).toContain('[data-slot="app-shell-inner"]');
    expect(content).toContain('[data-slot="path-layout"]:has([data-viewport-lock="always"])');
    expect(content).toContain('[data-slot="path-plan-main"]:has([data-viewport-lock="always"])');

    expect(content).toContain("height: 100dvh");
    expect(content).toContain("max-height: 100dvh");
    expect(content).toContain("calc(var(--tabbar) + env(safe-area-inset-bottom))");

    const wideLockMatch = content.match(/@media\s*\(min-width:\s*1120px\)\s*\{[\s\S]*\}/);
    expect(wideLockMatch).not.toBeNull();
    const wideBlock = wideLockMatch?.[0] ?? "";
    expect(wideBlock).toContain('[data-slot="app-shell"]:has([data-viewport-lock="wide"])');
    expect(wideBlock).toContain('[data-slot="path-layout"]:has([data-viewport-lock="wide"])');
    expect(wideBlock).toContain('[data-slot="path-plan-main"]:has([data-viewport-lock="wide"])');
    expect(wideBlock).toContain("padding-bottom: 0");

    const compactLockMatch = content.match(
      /@media\s*\(max-width:\s*1119px\)\s*\{[\s\S]*?(?=@media\s*\(min-width:\s*1120px\))/,
    );
    expect(compactLockMatch).not.toBeNull();
    const compactBlock = compactLockMatch?.[0] ?? "";
    expect(compactBlock).toContain('[data-slot="app-shell"]:has([data-viewport-lock="compact"])');
    expect(compactBlock).toContain('[data-slot="path-layout"]:has([data-viewport-lock="compact"])');
    expect(compactBlock).toContain("calc(var(--tabbar) + env(safe-area-inset-bottom))");
  });

  it("defines Light- and Dark-calibrated top-anchored app-canvas drafting backdrop classes across explicit and system themes", () => {
    const content = readFileSync(themeCssPath, "utf8");

    expect(content).toContain(".kora-app-canvas-glow");
    expect(content).toContain(".kora-app-canvas-grid");
    expect(content).toMatch(/\.kora-app-canvas-glow\s*\{[^}]*radial-gradient\(/s);
    expect(content).toMatch(/\.kora-app-canvas-grid\s*\{[^}]*background-size:\s*48px 48px/s);
    expect(content).toMatch(/\.kora-app-canvas-grid\s*\{[^}]*mask-image:\s*radial-gradient\(/s);

    // Light (:root and [data-theme="light"]) uses restrained 4% peak accent glow;
    // Dark ([data-theme="dark"] and system :root:not([data-theme="light"])) uses 6% peak accent glow.
    const rootBlock = content.match(/:root\s*\{([^}]*)\}/)?.[1] ?? "";
    const systemDarkBlock =
      content.match(/:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/)?.[1] ?? "";
    const lightBlock = content.match(/\[data-theme="light"\]\s*\{([^}]*)\}/)?.[1] ?? "";
    const darkBlock = content.match(/\[data-theme="dark"\]\s*\{([^}]*)\}/)?.[1] ?? "";

    expect(rootBlock).toContain("--canvas-glow-peak: 4%");
    expect(rootBlock).toContain("--canvas-grid-alpha: 42%");
    expect(lightBlock).toContain("--canvas-glow-peak: 4%");
    expect(lightBlock).toContain("--canvas-grid-alpha: 42%");
    expect(systemDarkBlock).toContain("--canvas-glow-peak: 6%");
    expect(systemDarkBlock).toContain("--canvas-grid-alpha: 56%");
    expect(darkBlock).toContain("--canvas-glow-peak: 6%");
    expect(darkBlock).toContain("--canvas-grid-alpha: 56%");
  });

  it("forbids arbitrary hex utilities, rounded-xl, default shadow-*, transition-all, and unprefixed skip-link layout classes with focus:not-sr-only", () => {
    const srcDir = join(process.cwd(), "src");
    const files = getSourceFiles(srcDir);
    const violations: string[] = [];

    for (const file of files) {
      const text = readFileSync(file, "utf8");
      const hexMatches = text.match(HEX_UTILITY_REGEX);
      if (hexMatches) {
        violations.push(`${file} (hex utility): ${hexMatches.join(", ")}`);
      }
      const shadowMatches = text.match(BANNED_SHADOW_REGEX);
      if (shadowMatches) {
        violations.push(`${file} (shadow utility): ${shadowMatches.join(", ")}`);
      }
      const roundedMatches = text.match(ROUNDED_XL_REGEX);
      if (roundedMatches) {
        violations.push(`${file} (rounded-xl): ${roundedMatches.join(", ")}`);
      }
      const transitionAllMatches = text.match(TRANSITION_ALL_REGEX);
      if (transitionAllMatches) {
        violations.push(`${file} (transition-all): ${transitionAllMatches.join(", ")}`);
      }
      for (const match of text.matchAll(CLASS_STRING_REGEX)) {
        const classList = match[1] ?? "";
        if (
          /\bfocus:not-sr-only\b/.test(classList) &&
          UNPREFIXED_SKIP_LINK_STYLE_REGEX.test(classList)
        ) {
          violations.push(
            `${file} (focus:not-sr-only overrides unprefixed position/padding in Tailwind v4 — prefix with focus:)`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("maintains WCAG AA >= 3:1 non-text border contrast for --accent-border and --rule-strong in Light and Dark themes and avoids sub-3:1 border opacity utilities", () => {
    const themeCss = readFileSync(themeCssPath, "utf8");
    const rootBlock = themeCss.match(/:root\s*\{([^}]*)\}/)?.[1] ?? "";
    const systemDarkBlock =
      themeCss.match(/:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/)?.[1] ?? "";
    const darkBlock = themeCss.match(/\[data-theme="dark"\]\s*\{([^}]*)\}/)?.[1] ?? "";

    const lightPaper = extractHexToken(rootBlock, "--paper");
    const lightPaper2 = extractHexToken(rootBlock, "--paper-2");
    const lightAccentWash = extractHexToken(rootBlock, "--accent-wash");
    const lightAccentBorder = extractHexToken(rootBlock, "--accent-border");
    const lightRuleStrong = extractHexToken(rootBlock, "--rule-strong");

    const darkPaper = extractHexToken(darkBlock, "--paper");
    const darkPaper2 = extractHexToken(darkBlock, "--paper-2");
    const darkAccentWash = extractHexToken(darkBlock, "--accent-wash");
    const darkAccentBorder = extractHexToken(darkBlock, "--accent-border");
    const darkRuleStrong = extractHexToken(darkBlock, "--rule-strong");
    const systemDarkAccentBorder = extractHexToken(systemDarkBlock, "--accent-border");

    expect(systemDarkAccentBorder.toLowerCase()).toBe(darkAccentBorder.toLowerCase());

    expect(contrastRatio(lightAccentBorder, lightPaper)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightAccentBorder, lightPaper2)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightAccentBorder, lightAccentWash)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightRuleStrong, lightPaper)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightRuleStrong, lightPaper2)).toBeGreaterThanOrEqual(3);

    expect(contrastRatio(darkAccentBorder, darkPaper)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(darkAccentBorder, darkPaper2)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(darkAccentBorder, darkAccentWash)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(darkRuleStrong, darkPaper)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(darkRuleStrong, darkPaper2)).toBeGreaterThanOrEqual(3);

    const appShellTsx = readFileSync(join(process.cwd(), "src/shared/ui/app-shell.tsx"), "utf8");
    const draftingFrameTsx = readFileSync(
      join(process.cwd(), "src/shared/ui/drafting-frame.tsx"),
      "utf8",
    );
    const unlockBandTsx = readFileSync(
      join(process.cwd(), "src/features/badges/ui/unlock-band.tsx"),
      "utf8",
    );

    expect(appShellTsx).not.toContain("border-rule-strong/65");
    expect(appShellTsx).not.toContain("border-accent/35");
    expect(draftingFrameTsx).not.toContain("border-accent/35");
    expect(unlockBandTsx).not.toContain("border-accent/35");
  });
});
