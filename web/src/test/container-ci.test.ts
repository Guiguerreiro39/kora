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
      expect(content).toContain("image: kora-web:local");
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
    const configPath = resolve(rootDir, "../release-please-config.json");
    const pkgJsonPath = resolve(rootDir, "package.json");
    const e2ePkgJsonPath = resolve(rootDir, "../e2e/package.json");

    it(".release-please-manifest.json and package manifests use Kora names and matching versions", () => {
      expect(existsSync(manifestPath)).toBe(true);
      expect(existsSync(configPath)).toBe(true);

      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      const config = JSON.parse(readFileSync(configPath, "utf8"));
      const pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
      const e2ePkgJson = JSON.parse(readFileSync(e2ePkgJsonPath, "utf8"));

      expect(pkgJson.name).toBe("kora-web");
      expect(e2ePkgJson.name).toBe("kora-e2e");
      expect(config.packages.api["package-name"]).toBe("kora-api");
      expect(config.packages.web["package-name"]).toBe("kora-web");
      expect(manifest.web).toBeDefined();
      expect(manifest.web).toBe(pkgJson.version);
    });
  });

  describe("GitHub Actions workflows", () => {
    it("use kora-api and kora-web image names with zero legacy security-path references", () => {
      const ciYaml = readFileSync(resolve(rootDir, "../.github/workflows/ci.yml"), "utf8");
      const releaseYaml = readFileSync(
        resolve(rootDir, "../.github/workflows/release.yml"),
        "utf8",
      );
      const deployYaml = readFileSync(resolve(rootDir, "../.github/workflows/deploy.yml"), "utf8");

      expect(ciYaml).toContain("kora-api:ci");
      expect(ciYaml).toContain("kora-web:ci");
      expect(releaseYaml).toContain("ghcr.io/guiguerreiro39/kora-api");
      expect(releaseYaml).toContain("ghcr.io/guiguerreiro39/kora-web");
      expect(releaseYaml).toContain("scope=kora-api");
      expect(releaseYaml).toContain("scope=kora-web");
      expect(deployYaml).toContain("kora-api");
      expect(deployYaml).toContain("kora-web");

      for (const workflow of [ciYaml, releaseYaml, deployYaml]) {
        expect(workflow).not.toMatch(/security-path/i);
      }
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
