import { describe, expect, it, vi } from "vitest";

import { parseEnv } from "@/env";
import { createContainer, executeCloseSteps } from "@/infra/container";

describe("createContainer lifecycle and teardown", () => {
  it("supports markShuttingDown and closes client on close", async () => {
    const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: ":memory:", LOG_LEVEL: "silent" });
    const container = createContainer(env);

    expect(container.isShuttingDown?.()).toBe(false);

    container.markShuttingDown();
    expect(container.isShuttingDown?.()).toBe(true);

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
          name: "db",
          close: async () => {
            order.push("db");
            throw new Error("db boom");
          },
        },
      ],
      { warn },
    );

    expect(order).toEqual(["rateLimiter", "db"]);
    expect(warnings.map(w => w.step)).toEqual([
      "rateLimiter",
      "db",
    ]);
  });

  it("wires deterministic offline fake AI and URL reachability adapters when AI_MODE=fake", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      AI_MODE: "fake",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      GOOGLE_GENERATIVE_AI_API_KEY: undefined,
    });
    const container = createContainer(env);

    try {
      const draft = await container.ai.generateDraftPath({
        topic: "Distributed Consensus",
        messages: [{ role: "user", content: "Teach me Raft" }],
      });
      expect(draft.title).toBe("Distributed Consensus");
      expect(draft.chapters.length).toBeGreaterThanOrEqual(2);

      const firstUrl = draft.chapters[0].steps[0].resources[0].url;
      const checked = await container.urlReachability.checkUrls([firstUrl, "http://insecure.example.com"]);
      expect(checked.get(firstUrl)?.reachable).toBe(true);
      expect(checked.get("http://insecure.example.com")?.reachable).toBe(false);

      const quiz = await container.ai.generateQuiz({
        pathTitle: draft.title,
        chapterTitle: draft.chapters[0].title,
        stepTitle: draft.chapters[0].steps[0].title,
        studyBriefMarkdown: draft.chapters[0].steps[0].studyBriefMarkdown,
        version: 1,
      });
      expect(quiz.length).toBe(5);
    }
    finally {
      await container.close();
    }
  });
});
