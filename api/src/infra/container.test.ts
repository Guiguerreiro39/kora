import { describe, expect, it, vi } from "vitest";

import { parseEnv } from "@/env";
import { createContainer, executeCloseSteps } from "@/infra/container";

describe("createContainer lifecycle and teardown", () => {
  it("supports markShuttingDown without aborting shutdownSignal until abortShutdown or close", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:", LOG_LEVEL: "silent" });
    const container = createContainer(env);

    expect(container.isShuttingDown?.()).toBe(false);
    expect(container.shutdownSignal?.aborted).toBe(false);

    container.markShuttingDown();
    expect(container.isShuttingDown?.()).toBe(true);
    expect(container.shutdownSignal?.aborted).toBe(false);

    container.abortShutdown();
    expect(container.isShuttingDown?.()).toBe(true);
    expect(container.shutdownSignal?.aborted).toBe(true);

    await container.close();
    expect(container.client.closed).toBe(true);
  });

  it("closes adapters in reverse-dependency order and isolates errors so DB still closes", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:", LOG_LEVEL: "silent" });
    const container = createContainer(env);
    const order: string[] = [];

    const origRateLimiterClose = container.rateLimiter.close.bind(container.rateLimiter);

    container.rateLimiter.close = async () => {
      order.push("rateLimiter");
      await origRateLimiterClose();
      throw new Error("rateLimiter close failed");
    };

    await expect(container.close()).resolves.toBeUndefined();

    expect(order).toEqual(["rateLimiter"]);
    expect(container.client.closed).toBe(true);
    expect(container.isShuttingDown?.()).toBe(true);
    expect(container.shutdownSignal?.aborted).toBe(true);
  });

  it("is single-flight when close() is called concurrently", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:", LOG_LEVEL: "silent" });
    const container = createContainer(env);
    let rateLimiterCloseCount = 0;

    const origRateLimiterClose = container.rateLimiter.close.bind(container.rateLimiter);
    container.rateLimiter.close = async () => {
      rateLimiterCloseCount += 1;
      await new Promise(resolve => setTimeout(resolve, 10));
      await origRateLimiterClose();
    };

    await Promise.all([container.close(), container.close(), container.close()]);

    expect(rateLimiterCloseCount).toBe(1);
    expect(container.client.closed).toBe(true);
  });

  it("isolates errors across every teardown step in executeCloseSteps", async () => {
    const order: string[] = [];
    const warnings: Array<{ step: string; err: unknown }> = [];
    const warn = vi.fn((obj: Record<string, unknown>) => {
      warnings.push({ step: String(obj.step), err: obj.err });
    });

    await executeCloseSteps(
      [
        {
          name: "rateLimiter",
          close: async () => {
            order.push("rateLimiter");
            throw new Error("rateLimiter boom");
          },
        },
        {
          name: "redis",
          close: async () => {
            order.push("redis");
            throw new Error("redis boom");
          },
        },
        {
          name: "db",
          close: async () => {
            order.push("db");
            throw new Error("db boom");
          },
        },
      ],
      { warn },
    );

    expect(order).toEqual(["rateLimiter", "redis", "db"]);
    expect(warnings.map(w => w.step)).toEqual([
      "rateLimiter",
      "redis",
      "db",
    ]);
  });
});
