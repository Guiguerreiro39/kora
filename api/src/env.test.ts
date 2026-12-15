/* eslint-disable node/no-process-env */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseDotenv } from "dotenv";
import { describe, expect, it } from "vitest";

import { createApp } from "@/app";
import { EnvSchema, EnvValidationError, loadEnv, parseEnv } from "@/env";
import { createContainer } from "@/infra/container";
import { migrateDatabase } from "@/infra/db/migrate";

describe("parseEnv", () => {
  it("applies safe test defaults without mutating process.env", () => {
    const beforeSnapshot = { ...process.env };

    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: undefined,
      LOG_LEVEL: undefined,
      APP_NAME: undefined,
      CORS_ORIGINS: undefined,
    });

    expect(env.NODE_ENV).toBe("test");
    expect(env.APP_NAME).toBe("Kora");
    expect(env.DATABASE_URL).toBe(":memory:");
    expect(env.LOG_LEVEL).toBe("silent");
    expect(env.PORT).toBe(9999);
    expect(env.CORS_ORIGINS).toEqual(["http://localhost:3000"]);
    expect(env.READINESS_TIMEOUT_MS).toBe(2000);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.RATE_LIMIT_ENABLED).toBe(false);
    expect(env.BETTER_AUTH_SECRET).toBe("secret");
    expect(env.BETTER_AUTH_URL).toBe("http://localhost:9999");
    expect(process.env).toEqual(beforeSnapshot);

    const defaultEnv = parseEnv();
    expect(defaultEnv.NODE_ENV).toBe("test");
    expect(defaultEnv.DATABASE_URL).toBe(":memory:");
    expect(defaultEnv.LOG_LEVEL).toBe("silent");
    expect(process.env).toEqual(beforeSnapshot);
  });

  it("parses and normalizes CORS_ORIGINS and rejects invalid origins", () => {
    const env = parseEnv({
      NODE_ENV: "development",
      CORS_ORIGINS: " http://localhost:3000/ , https://app.example.com:8443/path ",
    });

    expect(env.CORS_ORIGINS).toEqual([
      "http://localhost:3000",
      "https://app.example.com:8443",
    ]);
    expect(env.LOG_LEVEL).toBe("debug");
    expect(env.DATABASE_URL).toBe("postgresql://kora:kora@localhost:5432/kora");

    expect(() => parseEnv({
      NODE_ENV: "test",
      CORS_ORIGINS: "not-a-valid-origin",
    })).toThrow(EnvValidationError);
  });

  it("requires DATABASE_URL in production and accepts only :memory:, postgres://, and postgresql:// URLs", () => {
    const validProdAuth = {
      BETTER_AUTH_SECRET: "a-very-long-and-secure-production-secret-32chars",
      BETTER_AUTH_URL: "https://api.example.com",
    };

    expect(() => parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: undefined,
      ...validProdAuth,
    })).toThrow(EnvValidationError);

    for (const invalidUrl of [
      "file:/data/app.db",
      "libsql://my-db.turso.io",
      "http://sqld:8080",
      "https://my-db.turso.io",
      "postgres://",
      "postgresql:///kora",
    ]) {
      expect(() => parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: invalidUrl,
        ...validProdAuth,
      }), `should reject ${invalidUrl}`).toThrow(EnvValidationError);
    }

    const pgShort = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://user:pass@db.example.com:5432/kora",
      ...validProdAuth,
    });
    expect(pgShort.LOG_LEVEL).toBe("info");
    expect(pgShort.CORS_ORIGINS).toEqual([]);
    expect(pgShort.DATABASE_URL).toBe("postgres://user:pass@db.example.com:5432/kora");
    expect("DATABASE_AUTH_TOKEN" in pgShort).toBe(false);

    const pgFull = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://kora:kora@postgres:5432/kora",
      ...validProdAuth,
    });
    expect(pgFull.DATABASE_URL).toBe("postgresql://kora:kora@postgres:5432/kora");

    const memoryProd = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: ":memory:",
      ...validProdAuth,
    });
    expect(memoryProd.DATABASE_URL).toBe(":memory:");
  });

  it("rejects weak BETTER_AUTH_SECRET and missing or invalid BETTER_AUTH_URL in production", () => {
    const baseProd = {
      NODE_ENV: "production" as const,
      DATABASE_URL: "postgresql://kora:kora@postgres:5432/kora",
      BETTER_AUTH_SECRET: "a-very-long-and-secure-production-secret-32chars",
      BETTER_AUTH_URL: "https://api.example.com",
    };

    expect(() => parseEnv({
      ...baseProd,
      BETTER_AUTH_SECRET: undefined,
    })).toThrow(EnvValidationError);

    expect(() => parseEnv({
      ...baseProd,
      BETTER_AUTH_SECRET: "secret",
    })).toThrow(EnvValidationError);

    expect(() => parseEnv({
      ...baseProd,
      BETTER_AUTH_SECRET: "short-secret-under-32-chars",
    })).toThrow(EnvValidationError);

    expect(() => parseEnv({
      ...baseProd,
      BETTER_AUTH_URL: undefined,
    })).toThrow(EnvValidationError);

    expect(() => parseEnv({
      ...baseProd,
      BETTER_AUTH_URL: "ftp://api.example.com",
    })).toThrow(EnvValidationError);

    const parsed = parseEnv(baseProd);
    expect(parsed.BETTER_AUTH_SECRET).toBe(baseProd.BETTER_AUTH_SECRET);
    expect(parsed.BETTER_AUTH_URL).toBe(baseProd.BETTER_AUTH_URL);
  });

  it("writes invalid startup errors to stderr and exits cleanly", () => {
    const stderrChunks: string[] = [];
    let exitCode: number | undefined;

    expect(() => loadEnv({
      overrides: {
        NODE_ENV: "production",
        DATABASE_URL: "libsql://my-db.turso.io",
      },
      writeStderr: chunk => stderrChunks.push(chunk),
      exit: (code) => {
        exitCode = code;
        throw new Error(`EXIT_${code}`);
      },
    })).toThrow("EXIT_1");

    expect(exitCode).toBe(1);
    expect(stderrChunks.join("")).toContain("DATABASE_URL");
  });

  it("validates TRUST_PROXY and RATE_LIMIT_ENABLED", () => {
    const prodBase = {
      NODE_ENV: "production" as const,
      DATABASE_URL: "postgresql://kora:kora@postgres:5432/kora",
      BETTER_AUTH_SECRET: "a-very-long-and-secure-production-secret-32chars",
      BETTER_AUTH_URL: "https://api.example.com",
    };

    const prodDefaults = parseEnv(prodBase);
    expect(prodDefaults.RATE_LIMIT_ENABLED).toBe(true);
    expect(prodDefaults.TRUST_PROXY).toBe(false);

    const prodConfigured = parseEnv({
      ...prodBase,
      TRUST_PROXY: "true",
      RATE_LIMIT_ENABLED: "false",
    });
    expect(prodConfigured.TRUST_PROXY).toBe(true);
    expect(prodConfigured.RATE_LIMIT_ENABLED).toBe(false);

    const devDefaults = parseEnv({ NODE_ENV: "development" });
    expect(devDefaults.RATE_LIMIT_ENABLED).toBe(true);

    expect(parseEnv({ NODE_ENV: "test", RATE_LIMIT_ENABLED: "true", TRUST_PROXY: "1" })).toMatchObject({
      RATE_LIMIT_ENABLED: true,
      TRUST_PROXY: true,
    });
    expect(parseEnv({ NODE_ENV: "test", RATE_LIMIT_ENABLED: "" }).RATE_LIMIT_ENABLED).toBe(false);
    expect(() => parseEnv({ NODE_ENV: "test", TRUST_PROXY: "yes" })).toThrow(EnvValidationError);
    expect(() => parseEnv({ NODE_ENV: "test", RATE_LIMIT_ENABLED: "maybe" })).toThrow(EnvValidationError);
  });

  it("parses SHUTDOWN_TIMEOUT_MS and SHUTDOWN_DRAIN_DELAY_MS with validation", () => {
    const defaults = parseEnv({ NODE_ENV: "test" });
    expect(defaults.SHUTDOWN_TIMEOUT_MS).toBe(10_000);
    expect(defaults.SHUTDOWN_DRAIN_DELAY_MS).toBe(0);

    const configured = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://kora:kora@postgres:5432/kora",
      BETTER_AUTH_SECRET: "a-very-strong-secret-with-more-than-32-chars",
      BETTER_AUTH_URL: "https://api.example.com",
      SHUTDOWN_TIMEOUT_MS: "15000",
      SHUTDOWN_DRAIN_DELAY_MS: "2500",
    });
    expect(configured.SHUTDOWN_TIMEOUT_MS).toBe(15_000);
    expect(configured.SHUTDOWN_DRAIN_DELAY_MS).toBe(2500);

    expect(parseEnv({ NODE_ENV: "test", SHUTDOWN_TIMEOUT_MS: "" }).SHUTDOWN_TIMEOUT_MS).toBe(10_000);
    expect(parseEnv({ NODE_ENV: "test", SHUTDOWN_DRAIN_DELAY_MS: "" }).SHUTDOWN_DRAIN_DELAY_MS).toBe(0);
    expect(parseEnv({ NODE_ENV: "test", SHUTDOWN_DRAIN_DELAY_MS: "0" }).SHUTDOWN_DRAIN_DELAY_MS).toBe(0);

    expect(() => parseEnv({ NODE_ENV: "test", SHUTDOWN_TIMEOUT_MS: "0" })).toThrow(EnvValidationError);
    expect(() => parseEnv({ NODE_ENV: "test", SHUTDOWN_TIMEOUT_MS: "-1" })).toThrow(EnvValidationError);
    expect(() => parseEnv({ NODE_ENV: "test", SHUTDOWN_TIMEOUT_MS: "abc" })).toThrow(EnvValidationError);
    expect(() => parseEnv({ NODE_ENV: "test", SHUTDOWN_DRAIN_DELAY_MS: "-1" })).toThrow(EnvValidationError);
    expect(() => parseEnv({ NODE_ENV: "test", SHUTDOWN_DRAIN_DELAY_MS: "1.5" })).toThrow(EnvValidationError);
    expect(() => parseEnv({ NODE_ENV: "test", SHUTDOWN_DRAIN_DELAY_MS: "abc" })).toThrow(EnvValidationError);
  });

  it("validates optional SEED_LEARNER_EMAIL alongside LEARNER_EMAIL and LEARNER_PASSWORD keys", () => {
    const omitted = parseEnv({
      NODE_ENV: "test",
      LEARNER_EMAIL: undefined,
      SEED_LEARNER_EMAIL: undefined,
      LEARNER_PASSWORD: undefined,
    });
    expect(omitted.LEARNER_EMAIL).toBeUndefined();
    expect(omitted.SEED_LEARNER_EMAIL).toBeUndefined();
    expect(omitted.LEARNER_PASSWORD).toBeUndefined();

    const configured = parseEnv({
      NODE_ENV: "test",
      LEARNER_EMAIL: "  learner@example.com  ",
      SEED_LEARNER_EMAIL: "  founder@example.com  ",
      LEARNER_PASSWORD: " twelve-char ",
    });
    expect(configured.LEARNER_EMAIL).toBe("learner@example.com");
    expect(configured.SEED_LEARNER_EMAIL).toBe("founder@example.com");
    expect(configured.LEARNER_PASSWORD).toBe(" twelve-char ");

    expect(() => parseEnv({
      NODE_ENV: "test",
      LEARNER_EMAIL: "learner@example.com",
      LEARNER_PASSWORD: "12345678901",
    })).toThrow(EnvValidationError);

    expect(() => parseEnv({
      NODE_ENV: "test",
      LEARNER_EMAIL: "not-an-email",
      LEARNER_PASSWORD: "valid-password-12",
    })).toThrow(EnvValidationError);

    expect(() => parseEnv({
      NODE_ENV: "test",
      SEED_LEARNER_EMAIL: "not-an-email",
    })).toThrow(EnvValidationError);
  });

  it("validates optional INVITE_CODE key", () => {
    expect(parseEnv({ NODE_ENV: "test", INVITE_CODE: undefined }).INVITE_CODE).toBeUndefined();
    expect(parseEnv({ NODE_ENV: "test", INVITE_CODE: "" }).INVITE_CODE).toBeUndefined();
    expect(parseEnv({ NODE_ENV: "test", INVITE_CODE: "   " }).INVITE_CODE).toBeUndefined();
    expect(parseEnv({ NODE_ENV: "test", INVITE_CODE: "  early-kora-2026  " }).INVITE_CODE).toBe("early-kora-2026");
  });

  it("parses AI provider, model tiers, mode, reachability, and quota defaults and blocks AI_MODE=fake in production", () => {
    const testEnv = parseEnv({ NODE_ENV: "test" });
    expect(testEnv.AI_PROVIDER).toBe("google");
    expect("AI_MODEL" in testEnv).toBe(false);
    expect(testEnv.AI_MODEL_FAST).toBe("gemini-3.5-flash-lite");
    expect(testEnv.AI_MODEL_STRONG).toBe("gemini-4-hydrogen");
    expect(testEnv.AI_MODE).toBe("fake");
    expect(testEnv.GOOGLE_GENERATIVE_AI_API_KEY).toBeUndefined();
    expect(testEnv.URL_REACHABILITY_TIMEOUT_MS).toBe(4000);
    expect(testEnv.URL_REACHABILITY_CONCURRENCY).toBe(6);
    expect(testEnv.AI_QUOTA_WINDOW_MINUTES).toBe(1440);
    expect(testEnv.AI_QUOTA_INTAKE_CHAT_LIMIT).toBe(120);
    expect(testEnv.AI_QUOTA_DRAFT_PATH_LIMIT).toBe(10);
    expect(testEnv.AI_QUOTA_QUIZ_GENERATE_LIMIT).toBe(30);
    expect(testEnv.AI_QUOTA_CHAPTER_SUMMARY_LIMIT).toBe(20);
    expect(testEnv.AI_QUOTA_STUDY_GUIDE_LIMIT).toBe(30);
    expect(testEnv.AI_QUOTA_STEP_TUTOR_LIMIT).toBe(100);

    const customQuotas = parseEnv({
      NODE_ENV: "test",
      AI_QUOTA_STUDY_GUIDE_LIMIT: "45",
      AI_QUOTA_STEP_TUTOR_LIMIT: "150",
    });
    expect(customQuotas.AI_QUOTA_STUDY_GUIDE_LIMIT).toBe(45);
    expect(customQuotas.AI_QUOTA_STEP_TUTOR_LIMIT).toBe(150);

    const devEnv = parseEnv({ NODE_ENV: "development" });
    expect(devEnv.AI_MODE).toBe("live");

    const devFake = parseEnv({ NODE_ENV: "development", AI_MODE: "fake" });
    expect(devFake.AI_MODE).toBe("fake");

    expect(() => parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://kora:kora@postgres:5432/kora",
      BETTER_AUTH_SECRET: "a-very-long-and-secure-production-secret-32chars",
      BETTER_AUTH_URL: "https://api.example.com",
      AI_MODE: "fake",
    })).toThrow(EnvValidationError);
  });

  it("parses .env.example cleanly via EnvSchema, covers all Env keys, and boots with zero external services", async () => {
    const repoRoot = path.resolve(__dirname, "..");
    const rawExample = readFileSync(path.join(repoRoot, ".env.example"), "utf8");
    const parsedExample = parseDotenv(rawExample);
    const validated = EnvSchema.parse(parsedExample);

    expect(validated.NODE_ENV).toBe("development");
    expect(validated.APP_NAME).toBe("Kora");
    expect(validated.PORT).toBe(9999);
    expect(validated.LOG_LEVEL).toBe("debug");
    expect(validated.DATABASE_URL).toBe("postgresql://kora:kora@localhost:5432/kora");

    for (const key of Object.keys(validated)) {
      expect(rawExample, `.env.example should document ${key}`).toMatch(new RegExp(`^#?\\s*${key}=`, "m"));
    }

    const bootEnv = EnvSchema.parse({
      ...parsedExample,
      LOG_LEVEL: "silent",
      DATABASE_URL: ":memory:",
    });
    const container = createContainer(bootEnv);

    try {
      await migrateDatabase(container.db);
      const app = createApp(container);

      const healthRes = await app.request("/health");
      expect(healthRes.status).toBe(200);

      const readyRes = await app.request("/ready");
      expect(readyRes.status).toBe(200);
      expect(await readyRes.json()).toMatchObject({
        status: "ok",
        checks: {
          db: { status: "ok" },
        },
      });
    }
    finally {
      await container.close();
    }
  });
});
