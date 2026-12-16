import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Documentation Suite & Kora Hygiene", () => {
  const rootDir = process.cwd();
  const repoRoot = resolve(rootDir, "..");

  describe("Web README.md", () => {
    const readmePath = resolve(rootDir, "README.md");

    it("exists and has fewer than 120 lines", () => {
      expect(existsSync(readmePath)).toBe(true);
      const content = readFileSync(readmePath, "utf8");
      const lines = content.split("\n");
      expect(lines.length).toBeLessThan(120);
    });

    it("describes Kora Web paired with the Kora API without starter-template boilerplate", () => {
      const content = readFileSync(readmePath, "utf8");
      expect(content).toContain("Kora");
      expect(content).toContain("TanStack Start");
      expect(content).toContain("React 19");
      expect(content).toContain("Effect");
      expect(content).toContain("OpenAPI");
      expect(content).not.toMatch(/hono-open-api|tanstack-open-api|security-path|Security Path/i);
    });

    it("contains tech stack highlights", () => {
      const content = readFileSync(readmePath, "utf8");
      expect(content).toMatch(/TanStack (Start|Router|Query|Form)/);
      expect(content).toContain("Better Auth");
      expect(content).toContain("Tailwind");
      expect(content).toContain("Biome");
      expect(content).toContain("MSW");
    });

    it("contains quickstart commands", () => {
      const content = readFileSync(readmePath, "utf8");
      expect(content).toContain("pnpm install");
      expect(content).toContain("pnpm dev");
      expect(content).toContain("3001");
      expect(content).toContain("pnpm test");
      expect(content).toContain("pnpm build");
    });

    it("contains project scripts table with all primary scripts", () => {
      const content = readFileSync(readmePath, "utf8");
      const requiredScripts = [
        "dev",
        "build",
        "start",
        "serve",
        "typecheck",
        "lint",
        "lint:fix",
        "test",
        "test:watch",
        "test:coverage",
        "generate:api",
        "sync:api",
      ];
      for (const script of requiredScripts) {
        expect(content).toContain(`\`${script}\``);
      }
    });

    it("contains Kora route and feature slice architecture map", () => {
      const content = readFileSync(readmePath, "utf8");
      expect(content).toContain("_app");
      expect(content).toContain("login");
      expect(content).toContain("signup");
      expect(content).toContain("paths");
      expect(content).toContain("new");
      expect(content).toContain("settings");
    });
  });

  describe("docs/architecture.md", () => {
    const archPath = resolve(rootDir, "docs/architecture.md");

    it("exists, uses Kora branding, and references all ADRs (ADR-0001 through ADR-0010)", () => {
      expect(existsSync(archPath)).toBe(true);
      const content = readFileSync(archPath, "utf8");
      expect(content).toContain("Kora Web");
      expect(content).not.toMatch(/hono-open-api|tanstack-open-api|TanStack OpenAPI Starter/i);
      for (let i = 1; i <= 10; i++) {
        const adrNum = String(i).padStart(4, "0");
        expect(content).toContain(`ADR-${adrNum}`);
      }
    });

    it("documents runtime composition and per-request isolation", () => {
      const content = readFileSync(archPath, "utf8");
      expect(content).toContain("getRouter");
      expect(content).toContain("createAppRuntime");
      expect(content).toMatch(/RouterAppContext|Composition Root/i);
    });

    it("documents FSD layer hierarchy and unidirectional DAG", () => {
      const content = readFileSync(archPath, "utf8");
      expect(content).toContain("app");
      expect(content).toContain("routes");
      expect(content).toContain("features");
      expect(content).toContain("shared");
    });

    it("documents Orval dual-target generation and Effect contracts", () => {
      const content = readFileSync(archPath, "utf8");
      expect(content).toContain("defineContract");
      expect(content).toContain("@orval/effect");
      expect(content).toContain("Data.TaggedError");
    });

    it("documents Better Auth isomorphic SSR header forwarding and route guards", () => {
      const content = readFileSync(archPath, "utf8");
      expect(content).toContain("authSessionQueryOptions");
      expect(content).toContain("_app.tsx");
      expect(content).toMatch(/cookie|authorization/i);
    });

    it("documents ObservabilityPort and trace correlation headers", () => {
      const content = readFileSync(archPath, "utf8");
      expect(content).toContain("ObservabilityPort");
      expect(content).toContain("traceparent");
      expect(content).toContain("X-Request-Id");
    });

    it("documents Kora single-source design tokens and hairline ledger elevation", () => {
      const content = readFileSync(archPath, "utf8");
      expect(content).toContain("DESIGN.md");
      expect(content).toContain("src/styles/theme.css");
      expect(content).toContain("shadow-hud");
      expect(content).not.toContain("shadow-tactile");
      expect(content).not.toContain("interactive-tactile");
    });
  });

  describe("docs/development.md", () => {
    const devPath = resolve(rootDir, "docs/development.md");

    it("exists, uses Kora branding, and describes the 3 local development modes", () => {
      expect(existsSync(devPath)).toBe(true);
      const content = readFileSync(devPath, "utf8");
      expect(content).toContain("Kora Web");
      expect(content).not.toMatch(
        /hono-open-api|tanstack-open-api|TanStack OpenAPI Starter|TanStack Starter/i,
      );
      expect(content).toMatch(/mock mode/i);
      expect(content).toContain("9999");
      expect(content).toContain("3001");
      expect(content).toMatch(/docker compose|container/i);
    });

    it("contains Kora maintenance playbooks and theme hygiene enforcement", () => {
      const content = readFileSync(devPath, "utf8");
      expect(content).toMatch(/Theme|Appearance/i);
      expect(content).toMatch(/Contract Sync|OpenAPI Contract Sync/i);
      expect(content).toMatch(/Slice Pruning|Pruning/i);
      expect(content).toContain("theme-hygiene.test.ts");
      expect(content).not.toContain("--shadow-tactile");
    });

    it("contains the 7-step checklist for scaffolding a new feature slice", () => {
      const content = readFileSync(devPath, "utf8");
      expect(content).toMatch(/scaffold(ing)?/i);
      expect(content).toContain("Step 1");
      expect(content).toContain("Step 7");
    });

    it("contains testing guide covering boundaries and test harness", () => {
      const content = readFileSync(devPath, "utf8");
      expect(content).toContain("Vitest");
      expect(content).toContain("MSW");
    });

    it("contains environment variables reference table", () => {
      const content = readFileSync(devPath, "utf8");
      expect(content).toContain("ClientEnvSchema");
      expect(content).toContain("ServerEnvSchema");
      expect(content).toContain("VITE_API_URL");
      expect(content).toContain("API_INTERNAL_URL");
    });
  });

  describe("Repo-wide Kora docs, deploy runbook, and v1 archival", () => {
    it("removes legacy security-path and starter-template branding from live docs and glossaries", () => {
      const liveDocs = [
        "README.md",
        "AGENTS.md",
        "docs/agents/issue-tracker.md",
        "docs/agents/domain.md",
        "api/GLOSSARY.md",
        "api/docs/architecture.md",
        "api/docs/development.md",
        "web/GLOSSARY.md",
      ];

      for (const relPath of liveDocs) {
        const fullPath = resolve(repoRoot, relPath);
        expect(existsSync(fullPath), `missing live doc: ${relPath}`).toBe(true);
        const content = readFileSync(fullPath, "utf8");
        expect(content, `legacy branding in ${relPath}`).not.toMatch(
          /security-path|Security Path|hono-open-api|tanstack-open-api|Hono OpenAPI Starter|TanStack OpenAPI Starter/i,
        );
      }
    });

    it("describes Kora's multi-user AI Path platform in the root README", () => {
      const rootReadme = readFileSync(resolve(repoRoot, "README.md"), "utf8");
      for (const term of [
        "Kora",
        "Path",
        "Intake",
        "Draft Path",
        "Study Guide",
        "Tutor",
        "Quiz",
        "Chapter Summary",
        "Streak",
        "XP",
        "Badge",
      ]) {
        expect(rootReadme).toContain(term);
      }
      expect(rootReadme).not.toContain("roadmap-editing.md");
    });

    it("updates docs/deploy.md with Guiguerreiro39/kora and One-Time Coolify & GHCR Cutover steps", () => {
      const deployDoc = readFileSync(resolve(repoRoot, "docs/deploy.md"), "utf8");
      const [beforeCutover] = deployDoc.split("## One-Time Coolify & GHCR Cutover");
      expect(beforeCutover).not.toMatch(/security-path/i);
      expect(deployDoc).toContain("Guiguerreiro39/kora");
      expect(deployDoc).toContain("ghcr.io/guiguerreiro39/kora-api");
      expect(deployDoc).toContain("ghcr.io/guiguerreiro39/kora-web");
      expect(deployDoc).toContain("One-Time Coolify & GHCR Cutover");
      expect(deployDoc).toContain("git remote set-url");
    });

    it("deletes docs/roadmap-editing.md and archives superseded v1 snapshots under docs/archive/", () => {
      expect(existsSync(resolve(repoRoot, "docs/roadmap-editing.md"))).toBe(false);
      expect(existsSync(resolve(repoRoot, "docs/prd.md"))).toBe(false);
      expect(existsSync(resolve(repoRoot, "docs/architecture.md"))).toBe(false);
      expect(existsSync(resolve(repoRoot, "design"))).toBe(false);

      const archiveReadme = resolve(repoRoot, "docs/archive/README.md");
      const archivedPrd = resolve(repoRoot, "docs/archive/v1-prd.md");
      const archivedArch = resolve(repoRoot, "docs/archive/v1-architecture.md");
      const archivedDesign = resolve(repoRoot, "docs/archive/v1-design");

      expect(existsSync(archiveReadme)).toBe(true);
      expect(existsSync(archivedPrd)).toBe(true);
      expect(existsSync(archivedArch)).toBe(true);
      expect(existsSync(archivedDesign)).toBe(true);

      expect(readFileSync(archivedPrd, "utf8")).toContain("Superseded v1 Snapshot");
      expect(readFileSync(archivedArch, "utf8")).toContain("Superseded v1 Snapshot");
    });

    it("renames the runtime verification skill to verify-kora with landing-page and updated session-redirect flows", () => {
      expect(existsSync(resolve(repoRoot, ".agents/skills/verify-security-path"))).toBe(false);

      const skillFiles = [
        ".agents/skills/verify-kora/SKILL.md",
        ".agents/skills/verify-kora/features/README.md",
        ".agents/skills/verify-kora/features/landing-page.md",
        ".agents/skills/verify-kora/features/login-page.md",
        ".agents/skills/verify-kora/features/session-redirect.md",
        ".agents/skills/verify-kora/scripts/verify.sh",
      ];

      for (const relPath of skillFiles) {
        const fullPath = resolve(repoRoot, relPath);
        expect(existsSync(fullPath), `missing skill file: ${relPath}`).toBe(true);
        const content = readFileSync(fullPath, "utf8");
        expect(content, `legacy reference in ${relPath}`).not.toMatch(
          /verify-security-path|security-path|\bsecpath\b/i,
        );
      }

      const skillMd = readFileSync(
        resolve(repoRoot, ".agents/skills/verify-kora/SKILL.md"),
        "utf8",
      );
      expect(skillMd).toContain("name: verify-kora");
      expect(skillMd).toContain("verify-kora/state");
      expect(skillMd).toContain("verify-kora/evidence");
      expect(skillMd).toContain("drive landing-page");
      expect(skillMd).toContain("drive session-redirect");

      const verifySh = readFileSync(
        resolve(repoRoot, ".agents/skills/verify-kora/scripts/verify.sh"),
        "utf8",
      );
      expect(verifySh).toContain("verify-kora/state");
      expect(verifySh).toContain("verify-kora/evidence");
      expect(verifySh).toContain("drive_landing_page");
      expect(verifySh).toContain("drive_session_redirect");
    });

    it("ensures backticked src/routes/ paths in live web docs exist on disk", () => {
      const docsToCheck = ["README.md", "docs/architecture.md", "docs/development.md"];
      const routePathRegex = /`(src\/routes\/[a-zA-Z0-9_./$-]+\.tsx?)`/g;
      const missing: string[] = [];

      for (const relDoc of docsToCheck) {
        const content = readFileSync(resolve(rootDir, relDoc), "utf8");
        for (const match of content.matchAll(routePathRegex)) {
          const refPath = match[1];
          if (refPath && !existsSync(resolve(rootDir, refPath))) {
            missing.push(`${relDoc}: ${refPath}`);
          }
        }
      }

      expect(missing).toEqual([]);
    });
  });
});
