import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../..");

describe("package metadata", () => {
  it("pins pnpm@10.19.0 packageManager and node >=24 engine", () => {
    const pkg = JSON.parse(readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")) as {
      name?: string;
      private?: boolean;
      version?: string;
      packageManager?: string;
      engines?: Record<string, string>;
      scripts?: Record<string, string>;
    };

    const manifest = JSON.parse(
      readFileSync(path.join(REPO_ROOT, "../.release-please-manifest.json"), "utf8"),
    ) as { api: string };

    expect(pkg.name).toBe("kora-api");
    expect(pkg.private).toBe(true);
    expect(pkg.version).toBe(manifest.api);
    expect(pkg.packageManager).toBe("pnpm@10.19.0");
    expect(pkg.engines).toEqual({ node: ">=24" });
    expect(pkg.scripts?.prepare).toContain("lefthook install");
  });
});

describe("docker packaging", () => {
  it("excludes non-runtime and sensitive paths in .dockerignore", () => {
    const dockerignore = readFileSync(path.join(REPO_ROOT, ".dockerignore"), "utf8");
    const entries = new Set(
      dockerignore
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line.length > 0 && !line.startsWith("#")),
    );

    for (const required of [
      ".git",
      "node_modules",
      "dist",
      ".env*",
      "*.db",
      "*.db-*",
      "tests",
      "docs",
      "coverage",
    ]) {
      expect(entries.has(required), `missing .dockerignore entry: ${required}`).toBe(true);
    }
  });

  it("builds a multi-stage node:24-slim Dockerfile running as non-root node with exec PID 1 CMD", () => {
    const dockerfile = readFileSync(path.join(REPO_ROOT, "Dockerfile"), "utf8");

    expect(dockerfile).toMatch(/^FROM node:24-slim AS base$/m);
    expect(dockerfile).toContain("corepack enable");
    expect(dockerfile).toContain("pnpm@10.19.0");
    expect(dockerfile).toMatch(/^FROM base AS deps$/m);
    expect(dockerfile).toMatch(/^FROM deps AS build$/m);
    expect(dockerfile).toMatch(/^RUN .*pnpm build$/m);
    expect(dockerfile).toMatch(/^FROM base AS prod-deps$/m);
    expect(dockerfile).toMatch(/^RUN .*pnpm install --prod --frozen-lockfile$/m);
    expect(dockerfile).toMatch(/^FROM node:24-slim AS runtime$/m);
    expect(dockerfile).toMatch(/^ENV NODE_ENV=production$/m);
    expect(dockerfile).not.toContain("/data");
    expect(dockerfile).toContain("node:node");
    expect(dockerfile).toContain("COPY --from=build --chown=node:node /app/dist ./dist");
    expect(dockerfile).toContain("COPY --from=build --chown=node:node /app/src/infra/db/migrations ./src/infra/db/migrations");
    expect(dockerfile).toContain("COPY --from=build --chown=node:node /app/package.json ./package.json");
    expect(dockerfile).toMatch(/^USER node$/m);
    expect(dockerfile).not.toMatch(/^HEALTHCHECK\b/m);
    expect(dockerfile).toMatch(/^CMD \["node", "dist\/src\/index\.js"\]$/m);
  });
});

describe("release pipeline", () => {
  it("has no leftover changeset notes", () => {
    const changesetDir = path.join(REPO_ROOT, ".changeset");
    if (!existsSync(changesetDir)) {
      return;
    }

    const notes = readdirSync(changesetDir).filter(name => name.endsWith(".md"));
    expect(notes).toEqual([]);
  });

  it("blocks direct pushes to main and master unless ALLOW_DIRECT_MAIN_PUSH=1", () => {
    const scriptPath = path.join(REPO_ROOT, "../scripts/check-branch-push.sh");

    const run = (env: Record<string, string>, input?: string) => spawnSync("bash", [scriptPath], {
      // eslint-disable-next-line node/no-process-env -- the push guard test passes a child environment
      env: { ...process.env, ...env },
      encoding: "utf8",
      input,
    });

    const blockedMain = run({ GIT_BRANCH: "main", ALLOW_DIRECT_MAIN_PUSH: "0" });
    expect(blockedMain.status).toBe(1);
    expect(blockedMain.stderr).toContain("Direct pushes to 'main' are prohibited");
    expect(blockedMain.stderr).toContain("ALLOW_DIRECT_MAIN_PUSH=1");

    const blockedMaster = run({ GIT_BRANCH: "master", ALLOW_DIRECT_MAIN_PUSH: "0" });
    expect(blockedMaster.status).toBe(1);
    expect(blockedMaster.stderr).toContain("Direct pushes to 'master' are prohibited");

    const blockedStdin = run(
      { GIT_BRANCH: "feat/cool", ALLOW_DIRECT_MAIN_PUSH: "0" },
      "refs/heads/feature 1111 refs/heads/main 2222\n",
    );
    expect(blockedStdin.status).toBe(1);
    expect(blockedStdin.stderr).toContain("Direct pushes to 'refs/heads/main' are prohibited");

    expect(run({ GIT_BRANCH: "feat/some-feature", ALLOW_DIRECT_MAIN_PUSH: "0" }).status).toBe(0);
    expect(run({ GIT_BRANCH: "main", ALLOW_DIRECT_MAIN_PUSH: "1" }).status).toBe(0);
  });

  it("keeps Renovate on chore(deps) with this repo's groups and devDependency automerge", () => {
    const content = readFileSync(path.join(REPO_ROOT, "renovate.json5"), "utf8");

    expect(content).toContain("config:recommended");
    expect(content).toContain(":semanticCommits");
    expect(content).toContain(":separateMultipleMajorReleases");
    expect(content).toContain("\"semanticCommitType\": \"chore\"");
    expect(content).toContain("\"semanticCommitScope\": \"deps\"");
    expect(content).toContain("hono ecosystem");
    expect(content).toContain("drizzle ecosystem");
    expect(content).toContain("aws sdk");
    expect(content).toContain("lint and commit tools");
    expect(content).toContain("\"automerge\": true");
    expect(content).toContain("\"devDependencies\"");
    expect(content).not.toContain("@tanstack/");
  });
});
