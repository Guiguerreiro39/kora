/* eslint-disable no-template-curly-in-string */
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

function assertUniqueBuildImages(composeYaml: string): void {
  const lines = composeYaml.split(/\r?\n/);
  let inServices = false;
  let currentService: string | null = null;
  let currentBlock: string[] = [];
  const serviceBlocks: Array<{ name: string; block: string }> = [];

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
      if (currentService) {
        serviceBlocks.push({ name: currentService, block: currentBlock.join("\n") });
      }
      currentService = serviceHeader[1];
      currentBlock = [line];
      continue;
    }
    if (currentService) {
      currentBlock.push(line);
    }
  }
  if (currentService) {
    serviceBlocks.push({ name: currentService, block: currentBlock.join("\n") });
  }

  const seenBuildImages = new Map<string, string>();
  for (const { name, block } of serviceBlocks) {
    if (!/^ {4}build:/m.test(block)) {
      continue;
    }
    const imageMatch = block.match(/^ {4}image:\s*(\S+)/m);
    if (!imageMatch) {
      continue;
    }
    const image = imageMatch[1];
    const prior = seenBuildImages.get(image);
    expect(prior, `Duplicate build image "${image}" shared by "${prior}" and "${name}"`).toBeUndefined();
    seenBuildImages.set(image, name);
  }
}

describe("compose infra scaffold", () => {
  it("defines postgres 17, migrate, and api in api/docker-compose.yml with pg_data and optional seeding", () => {
    const composeYaml = readFileSync(path.join(REPO_ROOT, "docker-compose.yml"), "utf8");

    expect(composeYaml).toContain("NODE_ENV: production");
    expect(composeYaml).toContain("DATABASE_URL: ${DATABASE_URL:-postgresql://kora:kora@postgres:5432/kora}");
    expect(composeYaml).not.toContain("db_data");
    expect(composeYaml).not.toContain("/data/app.db");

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

    const postgresBlock = extractServiceBlock(composeYaml, "postgres");
    expect(postgresBlock).toContain("image: postgres:17-alpine");
    expect(postgresBlock).toContain("POSTGRES_USER: ${POSTGRES_USER:-kora}");
    expect(postgresBlock).toContain("POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-kora}");
    expect(postgresBlock).toContain("POSTGRES_DB: ${POSTGRES_DB:-kora}");
    expect(postgresBlock).toContain("${POSTGRES_PORT:-5432}:5432");
    expect(postgresBlock).toContain("pg_data:/var/lib/postgresql/data");
    expect(postgresBlock).toContain("pg_isready");

    const migrateBlock = extractServiceBlock(composeYaml, "migrate");
    expect(migrateBlock).toContain("image: kora-api-migrate:local");
    expect(migrateBlock).toContain("node dist/src/infra/db/migrate.js && node dist/src/infra/db/seed.js --if-configured");
    expect(migrateBlock).toContain("LEARNER_EMAIL");
    expect(migrateBlock).toContain("LEARNER_PASSWORD");
    expect(migrateBlock).toMatch(/restart:\s+"?no"?/);
    expect(migrateBlock).toContain("postgres:");
    expect(migrateBlock).toContain("service_healthy");
    expect(migrateBlock).not.toContain("/data");

    const apiBlock = extractServiceBlock(composeYaml, "api");
    expect(apiBlock).toContain("image: kora-api:local");
    expect(apiBlock).not.toContain("LEARNER_PASSWORD");
    expect(apiBlock).toContain("9999:9999");
    expect(apiBlock).not.toContain("/data");
    expect(apiBlock).toContain("stop_grace_period: 15s");
    expect(apiBlock).toContain("http://127.0.0.1:9999/health");
    expect(apiBlock).toContain("postgres:");
    expect(apiBlock).toContain("service_healthy");
    expect(apiBlock).toContain("migrate:");
    expect(apiBlock).toContain("service_completed_successfully");

    expect(composeYaml).toMatch(/^ {2}pg_data:$/m);
    assertUniqueBuildImages(composeYaml);
  });

  it("configures docker-compose.e2e.yml with Postgres 17 and deterministic fake-AI mode outside production", () => {
    const composeYaml = readFileSync(path.join(REPO_ROOT, "../docker-compose.e2e.yml"), "utf8");
    const sharedEnvBlock = composeYaml.split(/^services:$/m)[0] ?? "";

    expect(sharedEnvBlock).toContain("name: kora-e2e");
    expect(sharedEnvBlock).toContain("NODE_ENV: test");
    expect(sharedEnvBlock).toContain("AI_MODE: fake");
    expect(sharedEnvBlock).toContain("DATABASE_URL: postgresql://kora:kora@postgres:5432/kora_e2e");
    expect(sharedEnvBlock).not.toContain("NODE_ENV: production");
    expect(sharedEnvBlock).not.toContain("LEARNER_PASSWORD");
    expect(composeYaml).not.toContain("e2e_data");
    expect(composeYaml).not.toContain("/data/e2e.db");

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

    const postgresBlock = extractServiceBlock(composeYaml, "postgres");
    expect(postgresBlock).toContain("image: postgres:17-alpine");
    expect(postgresBlock).toContain("POSTGRES_USER: kora");
    expect(postgresBlock).toContain("POSTGRES_PASSWORD: kora");
    expect(postgresBlock).toContain("POSTGRES_DB: kora_e2e");
    expect(postgresBlock).not.toContain("ports:");
    expect(postgresBlock).toContain("e2e_pg_data:/var/lib/postgresql/data");
    expect(postgresBlock).toContain("pg_isready");

    const migrateBlock = extractServiceBlock(composeYaml, "migrate");
    expect(migrateBlock).toContain("image: kora-api-migrate:e2e");
    expect(migrateBlock).toContain("node dist/src/infra/db/migrate.js && node dist/src/infra/db/seed.js\"");
    expect(migrateBlock).not.toContain("--if-configured");
    expect(migrateBlock).toContain("E2E_LEARNER_EMAIL");
    expect(migrateBlock).toContain("E2E_LEARNER_PASSWORD");
    expect(migrateBlock).toContain("postgres:");
    expect(migrateBlock).toContain("service_healthy");
    expect(migrateBlock).not.toContain("/data");

    const apiBlock = extractServiceBlock(composeYaml, "api");
    expect(apiBlock).toContain("image: kora-api:e2e");
    expect(apiBlock).not.toContain("LEARNER_PASSWORD");
    expect(apiBlock).not.toContain("/data");
    expect(apiBlock).toContain("http://127.0.0.1:9999/health");
    expect(apiBlock).toContain("postgres:");
    expect(apiBlock).toContain("service_healthy");
    expect(apiBlock).toContain("service_completed_successfully");

    const webBlock = extractServiceBlock(composeYaml, "web");
    expect(webBlock).toContain("image: kora-web:e2e");
    expect(webBlock).toContain("API_INTERNAL_URL: http://api:9999");
    expect(webBlock).toContain("http://127.0.0.1:3000/health");
    expect(webBlock).toContain("service_healthy");

    expect(composeYaml).toMatch(/^ {2}e2e_pg_data:$/m);
    assertUniqueBuildImages(composeYaml);
  });

  it("configures docker-compose.coolify.yml for Coolify production deployment", () => {
    const composeYaml = readFileSync(path.join(REPO_ROOT, "../docker-compose.coolify.yml"), "utf8");
    const sharedEnvBlock = composeYaml.split(/^services:$/m)[0] ?? "";

    expect(sharedEnvBlock).toContain("NODE_ENV: production");
    expect(sharedEnvBlock).toContain("APP_NAME: ${APP_NAME:-Kora}");
    expect(sharedEnvBlock).toContain("PORT: \"9999\"");
    expect(sharedEnvBlock).toContain("LOG_LEVEL: ${LOG_LEVEL:-info}");
    expect(sharedEnvBlock).toContain("DATABASE_URL: ${DATABASE_URL:?DATABASE_URL is required}");
    expect(sharedEnvBlock).toContain("BETTER_AUTH_SECRET: ${BETTER_AUTH_SECRET:?BETTER_AUTH_SECRET is required}");
    expect(sharedEnvBlock).toContain("BETTER_AUTH_URL: ${BETTER_AUTH_URL:?BETTER_AUTH_URL is required}");
    expect(sharedEnvBlock).toContain("CORS_ORIGINS: ${CORS_ORIGINS:?CORS_ORIGINS is required}");
    expect(sharedEnvBlock).toContain("TRUST_PROXY: ${TRUST_PROXY:-true}");
    expect(sharedEnvBlock).toContain("RATE_LIMIT_ENABLED: ${RATE_LIMIT_ENABLED:-true}");
    expect(sharedEnvBlock).toContain("INVITE_CODE: ${INVITE_CODE:-}");
    expect(sharedEnvBlock).toContain("AI_PROVIDER: ${AI_PROVIDER:-google}");
    expect(sharedEnvBlock).toContain("AI_MODEL_FAST: ${AI_MODEL_FAST:-gemini-3.5-flash-lite}");
    expect(sharedEnvBlock).toContain("AI_MODEL_STRONG: ${AI_MODEL_STRONG:-gemini-4-hydrogen}");
    expect(sharedEnvBlock).not.toContain("AI_MODEL:");
    expect(sharedEnvBlock).toContain("AI_MODE: live");
    expect(sharedEnvBlock).toContain("GOOGLE_GENERATIVE_AI_API_KEY: ${GOOGLE_GENERATIVE_AI_API_KEY:-}");
    expect(sharedEnvBlock).not.toContain("LEARNER_PASSWORD");

    const parsedProdEnv = parseEnv({
      NODE_ENV: "production",
      APP_NAME: "Kora",
      PORT: "9999",
      LOG_LEVEL: "info",
      DATABASE_URL: "postgresql://u:p@pg:5432/kora",
      BETTER_AUTH_SECRET: "01234567890123456789012345678901",
      BETTER_AUTH_URL: "https://kora.example.com",
      CORS_ORIGINS: "https://kora.example.com",
      TRUST_PROXY: "true",
      RATE_LIMIT_ENABLED: "true",
      AI_PROVIDER: "google",
      AI_MODEL_FAST: "gemini-3.5-flash-lite",
      AI_MODEL_STRONG: "gemini-4-hydrogen",
      AI_MODE: "live",
    });
    expect(parsedProdEnv.TRUST_PROXY).toBe(true);
    expect(parsedProdEnv.AI_MODE).toBe("live");
    expect(parsedProdEnv.AI_MODEL_FAST).toBe("gemini-3.5-flash-lite");
    expect(parsedProdEnv.AI_MODEL_STRONG).toBe("gemini-4-hydrogen");

    const migrateBlock = extractServiceBlock(composeYaml, "migrate");
    expect(migrateBlock).toContain("image: ghcr.io/guiguerreiro39/kora-api:${API_IMAGE_TAG:-latest}");
    expect(migrateBlock).toContain("pull_policy: always");
    expect(migrateBlock).toContain("node dist/src/infra/db/migrate.js && node dist/src/infra/db/seed.js --if-configured");
    expect(migrateBlock).toMatch(/restart:\s+"?no"?/);
    expect(migrateBlock).toContain("exclude_from_hc: true");
    expect(migrateBlock).toContain("LEARNER_EMAIL: ${LEARNER_EMAIL:-}");
    expect(migrateBlock).toContain("SEED_LEARNER_EMAIL: ${SEED_LEARNER_EMAIL:-}");
    expect(migrateBlock).toContain("LEARNER_PASSWORD: ${LEARNER_PASSWORD:-}");

    const apiBlock = extractServiceBlock(composeYaml, "api");
    expect(apiBlock).toContain("image: ghcr.io/guiguerreiro39/kora-api:${API_IMAGE_TAG:-latest}");
    expect(apiBlock).toContain("pull_policy: always");
    expect(apiBlock).toContain("restart: unless-stopped");
    expect(apiBlock).toContain("<<: *api-env");
    expect(apiBlock).not.toContain("LEARNER_PASSWORD");
    expect(apiBlock).not.toContain("ports:");
    expect(apiBlock).not.toContain("expose:");
    expect(apiBlock).toContain("migrate:");
    expect(apiBlock).toContain("service_completed_successfully");
    expect(apiBlock).toContain("stop_grace_period: 15s");
    expect(apiBlock).toContain("http://127.0.0.1:9999/health");

    const webBlock = extractServiceBlock(composeYaml, "web");
    expect(webBlock).toContain("image: ghcr.io/guiguerreiro39/kora-web:${WEB_IMAGE_TAG:-latest}");
    expect(webBlock).toContain("pull_policy: always");
    expect(webBlock).toContain("restart: unless-stopped");
    expect(webBlock).toContain("expose:");
    expect(webBlock).toContain("\"3000\"");
    expect(webBlock).not.toContain("ports:");
    expect(webBlock).toContain("NODE_ENV: production");
    expect(webBlock).toContain("PORT: \"3000\"");
    expect(webBlock).toContain("HOST: \"0.0.0.0\"");
    expect(webBlock).toContain("API_INTERNAL_URL: http://api:9999");
    expect(webBlock).toContain("api:");
    expect(webBlock).toContain("service_healthy");
    expect(webBlock).toContain("stop_grace_period: 15s");
    expect(webBlock).toContain("http://127.0.0.1:3000/health");
  });
});
