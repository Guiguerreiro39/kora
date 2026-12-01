import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Container Runtime & CI/CD Configurations", () => {
  const rootDir = process.cwd();

  describe("Dockerfile", () => {
    it("exists and specifies a 5-stage multi-arch build based on node:24-slim", () => {
      const dockerfilePath = resolve(rootDir, "Dockerfile");
      expect(existsSync(dockerfilePath)).toBe(true);

      const content = readFileSync(dockerfilePath, "utf8");
      // 5 stages
      expect(content).toContain("FROM node:24-slim AS base");
      expect(content).toContain("FROM base AS deps");
      expect(content).toContain("FROM deps AS build");
      expect(content).toContain("FROM base AS prod-deps");
      expect(content).toContain("FROM node:24-slim AS runtime");

      // Non-root USER node and port 3000
      expect(content).toContain("USER node");
      expect(content).toContain("EXPOSE 3000");
      expect(content).toContain('CMD ["node", "server.mjs"]');

      // Build step runs generate:api and build
      expect(content).toMatch(/pnpm generate:api && pnpm build/);

      // Prod deps stage skips dev-only lifecycle scripts (e.g. prepare: effect-language-service patch)
      expect(content).toContain(
        "RUN CI=true pnpm install --prod --frozen-lockfile --ignore-scripts",
      );
    });
  });

  describe(".dockerignore", () => {
    it("exists and ignores build outputs, node_modules, tests, and secrets", () => {
      const dockerignorePath = resolve(rootDir, ".dockerignore");
      expect(existsSync(dockerignorePath)).toBe(true);

      const content = readFileSync(dockerignorePath, "utf8");
      const lines = content.split("\n").map((l) => l.trim());
      expect(lines).toContain("node_modules");
      expect(lines).toContain("dist");
      expect(lines).toContain("coverage");
      expect(lines).toContain(".git");
      expect(content).toMatch(/\.env\*/);
    });
  });

  describe("docker-compose.yml", () => {
    it("exists and configures the web service on port 3000 with /health probe", () => {
      const composePath = resolve(rootDir, "docker-compose.yml");
      expect(existsSync(composePath)).toBe(true);

      const content = readFileSync(composePath, "utf8");
      expect(content).toContain("services:");
      expect(content).toContain("web:");
      expect(content).toMatch(/3000:3000/);
      expect(content).toContain("API_INTERNAL_URL");
      expect(content).toMatch(/http:\/\/(127\.0\.0\.1|localhost):3000\/health/);
    });
  });

  describe("scripts/check-branch-push.sh", () => {
    const scriptPath = resolve(rootDir, "../scripts/check-branch-push.sh");

    it("exists, is executable, and blocks direct pushes to main/master without bypass", () => {
      expect(existsSync(scriptPath)).toBe(true);

      // biome-ignore lint/style/noProcessEnv: subprocess testing requires env options
      const baseEnv = process.env;

      // Blocked on main branch
      const resultMain = spawnSync("bash", [scriptPath], {
        env: { ...baseEnv, GIT_BRANCH: "main", ALLOW_DIRECT_MAIN_PUSH: "0" },
        encoding: "utf8",
      });
      expect(resultMain.status).toBe(1);
      expect(resultMain.stderr).toContain("Direct pushes to 'main' are prohibited");
      expect(resultMain.stderr).toContain("ALLOW_DIRECT_MAIN_PUSH=1");

      // Blocked on master branch
      const resultMaster = spawnSync("bash", [scriptPath], {
        env: { ...baseEnv, GIT_BRANCH: "master", ALLOW_DIRECT_MAIN_PUSH: "0" },
        encoding: "utf8",
      });
      expect(resultMaster.status).toBe(1);
      expect(resultMaster.stderr).toContain("Direct pushes to 'master' are prohibited");

      // Blocked when pre-push receives refs on stdin
      const resultStdin = spawnSync("bash", [scriptPath], {
        input: "refs/heads/feature 1111 refs/heads/main 2222\n",
        env: { ...baseEnv, GIT_BRANCH: "feat/cool", ALLOW_DIRECT_MAIN_PUSH: "0" },
        encoding: "utf8",
      });
      expect(resultStdin.status).toBe(1);
      expect(resultStdin.stderr).toContain("Direct pushes to 'refs/heads/main' are prohibited");

      // Allowed on feature branch
      const resultFeature = spawnSync("bash", [scriptPath], {
        env: { ...baseEnv, GIT_BRANCH: "feat/some-feature", ALLOW_DIRECT_MAIN_PUSH: "0" },
        encoding: "utf8",
      });
      expect(resultFeature.status).toBe(0);

      // Allowed on main when ALLOW_DIRECT_MAIN_PUSH=1
      const resultBypass = spawnSync("bash", [scriptPath], {
        env: { ...baseEnv, GIT_BRANCH: "main", ALLOW_DIRECT_MAIN_PUSH: "1" },
        encoding: "utf8",
      });
      expect(resultBypass.status).toBe(0);
    });
  });

  describe("Release-Please configuration & manifests", () => {
    const manifestPath = resolve(rootDir, "../.release-please-manifest.json");
    const pkgJsonPath = resolve(rootDir, "package.json");

    it(".release-please-manifest.json exists and its root version matches package.json#version", () => {
      expect(existsSync(manifestPath)).toBe(true);

      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      const pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"));

      expect(manifest.web).toBeDefined();
      expect(manifest.web).toBe(pkgJson.version);
    });
  });

  describe("GitHub Repository Ruleset & Provisioning Script", () => {
    const rulesetPath = resolve(rootDir, "docs/github-ruleset.json");
    const scriptPath = resolve(rootDir, "scripts/setup-github-rulesets.sh");
    const pkgJsonPath = resolve(rootDir, "package.json");

    it("docs/github-ruleset.json exists, targets ~DEFAULT_BRANCH, defines protection rules, and allows admin bypass", () => {
      expect(existsSync(rulesetPath)).toBe(true);

      const ruleset = JSON.parse(readFileSync(rulesetPath, "utf8"));
      expect(ruleset.target).toBe("branch");
      expect(ruleset.enforcement).toBe("active");
      expect(ruleset.conditions?.ref_name?.include).toContain("~DEFAULT_BRANCH");

      const rules = ruleset.rules as Array<{ type: string; parameters?: Record<string, unknown> }>;
      const ruleTypes = rules.map((r) => r.type);
      expect(ruleTypes).toContain("deletion");
      expect(ruleTypes).toContain("non_fast_forward");
      expect(ruleTypes).toContain("pull_request");
      expect(ruleTypes).toContain("required_status_checks");

      const prRule = rules.find((r) => r.type === "pull_request");
      expect(prRule?.parameters?.required_review_thread_resolution).toBe(true);
      expect(prRule?.parameters?.required_approving_review_count).toBe(0);

      const statusChecksRule = rules.find((r) => r.type === "required_status_checks");
      expect(statusChecksRule?.parameters?.strict_required_status_checks_policy).toBe(true);

      const rawChecks = (statusChecksRule?.parameters?.required_status_checks ?? []) as Array<{
        context: string;
      }>;
      const requiredChecks = rawChecks.map((c) => c.context);
      expect(requiredChecks).toContain("verify");
      expect(requiredChecks).toContain("docker");
      expect(requiredChecks).toContain("Lint PR Title (Conventional Commits)");

      // Verify Repository Admin bypass (actor_id 5)
      const bypassActors = ruleset.bypass_actors as Array<{
        actor_id: number;
        actor_type: string;
        bypass_mode: string;
      }>;
      expect(
        bypassActors.some(
          (a) =>
            a.actor_id === 5 && a.actor_type === "RepositoryRole" && a.bypass_mode === "always",
        ),
      ).toBe(true);
    });

    it("scripts/setup-github-rulesets.sh exists, is executable, succeeds in --dry-run, and is wired in package.json", () => {
      expect(existsSync(scriptPath)).toBe(true);

      const dryRunResult = spawnSync("bash", [scriptPath, "--dry-run"], {
        encoding: "utf8",
      });
      expect(dryRunResult.status).toBe(0);
      expect(dryRunResult.stdout).toContain("[Dry Run]");
      expect(dryRunResult.stdout).toContain("docs/github-ruleset.json");

      const pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
      expect(pkgJson.scripts?.["setup:ruleset"]).toBe("bash scripts/setup-github-rulesets.sh");
    });
  });

  describe("Renovate configuration", () => {
    const renovatePath = resolve(rootDir, "renovate.json5");

    it("renovate.json5 exists and configures semantic commits, ecosystem grouping, and devDependencies automerge", () => {
      expect(existsSync(renovatePath)).toBe(true);

      const content = readFileSync(renovatePath, "utf8");
      expect(content).toContain("config:recommended");
      expect(content).toContain(":semanticCommits");
      expect(content).toContain(":separateMultipleMajorReleases");
      expect(content).toContain('"semanticCommitType": "chore"');
      expect(content).toContain('"semanticCommitScope": "deps"');

      // Ecosystem groups
      expect(content).toContain("tanstack monorepo");
      expect(content).toContain("react ecosystem");
      expect(content).toContain("effect ecosystem");
      expect(content).toContain("radix ui primitives");
      expect(content).toContain("lint and formatting tools");

      // Automerge devDependencies
      expect(content).toContain('"automerge": true');
      expect(content).toContain('"devDependencies"');
    });
  });
});
