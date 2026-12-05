import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { EnvValidationError, parseEnv } from "@/env";

const REPO_ROOT = path.resolve(__dirname, "../..");

function extractServiceBlock(composeYaml: string, serviceName: string): string {
  const lines = composeYaml.split(/\r?\n/);
  let inServices = false;
  let capturing = false;
  const block: string[] = [];

  for (const line of lines) {
    if (!inServices) {
      if (line === "services:") {
        inServices = true;
      }
      continue;
    }

    if (/^\S/.test(line)) {
      break;
    }

    const serviceHeader = line.match(/^ {2}([\w-]+):$/);
    if (serviceHeader) {
      if (capturing) {
        break;
      }
      if (serviceHeader[1] === serviceName) {
        capturing = true;
        block.push(line);
      }
      continue;
    }

    if (capturing) {
      block.push(line);
    }
  }

  return block.join("\n");
}

describe("compose infra scaffold", () => {
  it("defines migrate and api over shared db_data:/data and valid production env defaults", () => {
    const composeYaml = readFileSync(path.join(REPO_ROOT, "docker-compose.yml"), "utf8");

    expect(composeYaml).toContain("NODE_ENV: production");
    expect(composeYaml).toContain("DATABASE_URL: file:/data/app.db");

    const secretFallbackMatch = composeYaml.match(/BETTER_AUTH_SECRET:\s*\$\{BETTER_AUTH_SECRET:-([^}]+)\}/);
    expect(secretFallbackMatch?.[1]).toBeDefined();
    expect(secretFallbackMatch![1].length).toBeGreaterThanOrEqual(32);

    const parsedProdEnv = parseEnv({
      NODE_ENV: "production",
      PORT: "9999",
      DATABASE_URL: "postgresql://kora:kora@postgres:5432/kora",
      BETTER_AUTH_SECRET: secretFallbackMatch![1],
      BETTER_AUTH_URL: "http://localhost:9999",
    });
    expect(parsedProdEnv.NODE_ENV).toBe("production");

    const sharedEnvBlock = composeYaml.split(/^services:$/m)[0] ?? "";
    expect(sharedEnvBlock).not.toContain("LEARNER_PASSWORD");

    const migrateBlock = extractServiceBlock(composeYaml, "migrate");
    expect(migrateBlock).toContain("dist/src/infra/db/migrate.js");
    expect(migrateBlock).toContain("dist/src/infra/db/seed.js");
    expect(migrateBlock).toContain("LEARNER_EMAIL");
    expect(migrateBlock).toContain("LEARNER_PASSWORD");
    expect(migrateBlock).toMatch(/restart:\s+"?no"?/);
    expect(migrateBlock).toContain("db_data:/data");

    const apiBlock = extractServiceBlock(composeYaml, "api");
    expect(apiBlock).not.toContain("LEARNER_PASSWORD");
    expect(apiBlock).toContain("9999:9999");
    expect(apiBlock).toContain("db_data:/data");
    expect(apiBlock).toContain("stop_grace_period: 15s");
    expect(apiBlock).toContain("http://127.0.0.1:9999/health");
    expect(apiBlock).toContain("migrate:");
    expect(apiBlock).toContain("service_completed_successfully");

    expect(composeYaml).toMatch(/^ {2}db_data:$/m);
  });

  it("configures docker-compose.e2e.yml with deterministic fake-AI mode outside production", () => {
    const composeYaml = readFileSync(path.join(REPO_ROOT, "../docker-compose.e2e.yml"), "utf8");
    const sharedEnvBlock = composeYaml.split(/^services:$/m)[0] ?? "";

    expect(sharedEnvBlock).toContain("NODE_ENV: test");
    expect(sharedEnvBlock).toContain("AI_MODE: fake");
    expect(sharedEnvBlock).toContain("DATABASE_URL: file:/data/e2e.db");
    expect(sharedEnvBlock).not.toContain("NODE_ENV: production");
    expect(sharedEnvBlock).not.toContain("LEARNER_PASSWORD");

    const secretFallbackMatch = sharedEnvBlock.match(/BETTER_AUTH_SECRET:\s*\$\{BETTER_AUTH_SECRET:-([^}]+)\}/);
    expect(secretFallbackMatch?.[1]).toBeDefined();

    const parsedE2eEnv = parseEnv({
      NODE_ENV: "test",
      AI_MODE: "fake",
      LOG_LEVEL: "info",
      PORT: "9999",
      DATABASE_URL: "postgresql://kora:kora@postgres:5432/kora_e2e",
      BETTER_AUTH_SECRET: secretFallbackMatch![1],
      BETTER_AUTH_URL: "http://localhost:3000",
      CORS_ORIGINS: "http://localhost:3000",
    });
    expect(parsedE2eEnv.NODE_ENV).toBe("test");
    expect(parsedE2eEnv.AI_MODE).toBe("fake");
    expect(parsedE2eEnv.GOOGLE_GENERATIVE_AI_API_KEY).toBeUndefined();

    expect(() => parseEnv({
      NODE_ENV: "production",
      AI_MODE: "fake",
      PORT: "9999",
      DATABASE_URL: "postgresql://kora:kora@postgres:5432/kora_e2e",
      BETTER_AUTH_SECRET: secretFallbackMatch![1],
      BETTER_AUTH_URL: "http://localhost:3000",
    })).toThrow(EnvValidationError);

    const migrateBlock = extractServiceBlock(composeYaml, "migrate");
    expect(migrateBlock).toContain("dist/src/infra/db/migrate.js");
    expect(migrateBlock).toContain("dist/src/infra/db/seed.js");
    expect(migrateBlock).toContain("E2E_LEARNER_EMAIL");
    expect(migrateBlock).toContain("E2E_LEARNER_PASSWORD");
    expect(migrateBlock).toContain("e2e_data:/data");

    const apiBlock = extractServiceBlock(composeYaml, "api");
    expect(apiBlock).not.toContain("LEARNER_PASSWORD");
    expect(apiBlock).toContain("e2e_data:/data");
    expect(apiBlock).toContain("http://127.0.0.1:9999/health");
    expect(apiBlock).toContain("service_completed_successfully");

    const webBlock = extractServiceBlock(composeYaml, "web");
    expect(webBlock).toContain("API_INTERNAL_URL: http://api:9999");
    expect(webBlock).toContain("http://127.0.0.1:3000/health");
    expect(webBlock).toContain("service_healthy");
  });
});
