import type { AiQuotaRepository } from "@/core/ports/ai-quota.port";
import type { IntakeRepository } from "@/modules/intakes/intakes.repository";
import type { NoteRepository } from "@/modules/notes/notes.repository";
import type { PathRepository } from "@/modules/paths/paths.repository";
import type { QuizRepository } from "@/modules/quizzes/quizzes.repository";
import type { StepLearningRepository } from "@/modules/step-learning/step-learning.repository";
import type { ChapterSummaryRepository } from "@/modules/summaries/summaries.repository";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import { createRoute, z } from "@hono/zod-openapi";
import { hc } from "hono/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "@/app";
import { createLogger } from "@/core/logger";
import { AUTH_SECURITY } from "@/core/openapi";
import { parseEnv } from "@/env";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
import { createFakeUrlReachabilityAdapter } from "@/infra/ai/fake-url-reachability.adapter";
import { MemoryRateLimiterAdapter } from "@/infra/rate-limit/memory-rate-limiter";
import { createTestApp } from "../tests/helpers/test-app";

const stubPathRepository: PathRepository = {
  listByLearner: async () => [],
  findByIdForLearner: async () => null,
  findStepForLearner: async () => null,
  create: async () => {
    throw new Error("Not implemented");
  },
  updateStatusForLearner: async () => false,
  deleteForLearner: async () => false,
  listCompletionsByLearner: async () => [],
  upsertCompletion: async () => true,
  removeCompletion: async () => {},
  addResourceForLearner: async () => null,
  deleteResourceForLearner: async () => false,
  listLearnerActivityTimestamps: async () => ({
    noteUpdatedAtByStepId: new Map(),
    quizAttemptCreatedAtByStepId: new Map(),
    latestQuizAttemptByStepId: new Map(),
    tutorMessageCreatedAtByStepId: new Map(),
    failedQuizAttempts: [],
  }),
};

const stubQuizRepository: QuizRepository = {
  findLatestQuizForStep: async () => null,
  findQuizByIdForLearner: async () => null,
  createQuiz: async () => {
    throw new Error("Not implemented");
  },
  findLatestAttemptForQuiz: async () => null,
  countAttemptsForStep: async () => 0,
  getQuizStatusSummaryForStep: async () => ({
    attemptCount: 0,
    passed: false,
    bestScorePercent: null,
  }),
  recordAttemptAndOptionalCompletion: async () => {
    throw new Error("Not implemented");
  },
};

const stubStepLearningRepository: StepLearningRepository = {
  saveStudyGuideForLearner: async () => null,
  listTutorMessages: async () => [],
  appendTutorMessages: async () => [],
  deleteTutorMessages: async () => 0,
};

const stubNoteRepository: NoteRepository = {
  findStepNoteForLearner: async () => ({ exists: false }),
  upsertStepNoteForLearner: async () => ({ exists: false }),
  deleteStepNoteForLearner: async () => ({ exists: false }),
  findPathNotesForLearner: async () => null,
};

const stubChapterSummaryRepository: ChapterSummaryRepository = {
  findSummaryForLearner: async () => null,
  findChapterSourceForLearner: async () => null,
  saveSummaryForLearner: async () => null,
};

const stubIntakeRepository: IntakeRepository = {
  create: async () => {
    throw new Error("Not implemented");
  },
  findByIdForLearner: async () => null,
  listByLearner: async () => [],
  updateTopic: async () => {},
  updateBrief: async () => null,
  patchBrief: async () => null,
  appendMessage: async () => {
    throw new Error("Not implemented");
  },
  appendMessages: async () => [],
  appendOpenerMessageIfEmpty: async () => null,
  saveDraftPath: async () => null,
  startGeneration: async () => null,
  updateGenerationAttempt: async () => {},
  updateGenerationProgress: async () => {},
  isGenerationRunActive: async () => false,
  completeGeneration: async () => null,
  failGeneration: async () => null,
  countActiveGenerations: async () => 0,
  recoverStaleGenerations: async () => [],
  discard: async () => null,
  startPathTransaction: async () => {
    throw new Error("Not implemented");
  },
};

const stubAiQuotaRepository: AiQuotaRepository = {
  countEventsSince: async () => ({ count: 0, oldestEventAt: null }),
  recordEvent: async () => {},
  tryReserveEvent: async () => "stub-event-id",
  deleteEvent: async () => {},
  listEventsSince: async () => [],
};

function collectTsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath));
    }
    else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("createApp global middleware stack", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("propagates valid X-Request-Id, replaces invalid ones, and enforces secureHeaders + CORS", async () => {
    const ctx = await createTestApp({
      CORS_ORIGINS: "http://localhost:3000,https://allowed.example.com",
    });
    cleanups.push(ctx.cleanup);

    const validRes = await ctx.app.request("/health", {
      headers: {
        "X-Request-Id": "valid-req_123",
        "Origin": "https://allowed.example.com",
      },
    });
    expect(validRes.status).toBe(200);
    expect(validRes.headers.get("X-Request-Id")).toBe("valid-req_123");
    expect(validRes.headers.get("Access-Control-Allow-Origin")).toBe("https://allowed.example.com");
    expect(validRes.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(validRes.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const invalidIdRes = await ctx.app.request("/missing-route", {
      headers: {
        "X-Request-Id": "bad id with spaces!",
        "Origin": "https://evil.example.com",
      },
    });
    expect(invalidIdRes.status).toBe(404);
    const generatedId = invalidIdRes.headers.get("X-Request-Id");
    expect(generatedId).toBeTruthy();
    expect(generatedId).not.toBe("bad id with spaces!");
    expect(invalidIdRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(await invalidIdRes.json()).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Not found",
        requestId: generatedId,
      },
    });
  });

  it("rejects request bodies larger than 1 MB with 413 canonical error envelope", async () => {
    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const oversizedBody = "x".repeat(1024 * 1024 + 1);
    const res = await ctx.app.request("/not-found-post", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        "X-Request-Id": "req-too-large",
      },
      body: oversizedBody,
    });

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds 1 MB limit",
        requestId: "req-too-large",
      },
    });
  });

  it("times out slow requests at 30s with 408 canonical error envelope", async () => {
    vi.useFakeTimers();

    const env = parseEnv({ NODE_ENV: "test", READINESS_TIMEOUT_MS: 60_000 });
    const app = createApp({
      env,
      logger: createLogger(env),
      auth: {
        getSession: async () => null,
        updateProfile: async () => {
          throw new Error("Not implemented");
        },
        handler: async () => new Response("Not implemented", { status: 501 }),
      },
      rateLimiter: new MemoryRateLimiterAdapter(),
      pathRepository: stubPathRepository,
      noteRepository: stubNoteRepository,
      chapterSummaryRepository: stubChapterSummaryRepository,
      intakeRepository: stubIntakeRepository,
      quizRepository: stubQuizRepository,
      stepLearningRepository: stubStepLearningRepository,
      aiQuotaRepository: stubAiQuotaRepository,
      ai: createFakeAiAdapter(),
      urlReachability: createFakeUrlReachabilityAdapter(),
      checkDb: () => new Promise(() => {}),
      isShuttingDown: () => false,
    });

    const responsePromise = app.request("/ready", {
      headers: { "X-Request-Id": "req-timeout" },
    });

    await vi.advanceTimersByTimeAsync(30_000);
    const res = await responsePromise;

    expect(res.status).toBe(408);
    expect(await res.json()).toEqual({
      error: {
        code: "REQUEST_TIMEOUT",
        message: "Request timeout",
        requestId: "req-timeout",
      },
    });
  });

  it("applies the 120s extended AI timeout to Step Quiz generation instead of the 30s default timeout", async () => {
    vi.useFakeTimers();

    const env = parseEnv({ NODE_ENV: "test" });
    const app = createApp({
      env,
      logger: createLogger(env),
      auth: {
        getSession: async () => new Promise(() => {}),
        updateProfile: async () => {
          throw new Error("Not implemented");
        },
        handler: async () => new Response("Not implemented", { status: 501 }),
      },
      rateLimiter: new MemoryRateLimiterAdapter(),
      pathRepository: stubPathRepository,
      noteRepository: stubNoteRepository,
      chapterSummaryRepository: stubChapterSummaryRepository,
      intakeRepository: stubIntakeRepository,
      quizRepository: stubQuizRepository,
      stepLearningRepository: stubStepLearningRepository,
      aiQuotaRepository: stubAiQuotaRepository,
      ai: createFakeAiAdapter(),
      urlReachability: createFakeUrlReachabilityAdapter(),
      checkDb: async () => {},
      isShuttingDown: () => false,
    });

    let settled = false;
    const quizPromise = Promise.resolve(
      app.request("/api/v1/paths/path-1/steps/step-1/quiz", {
        method: "POST",
        headers: { "X-Request-Id": "req-quiz-timeout" },
      }),
    ).then((response) => {
      settled = true;
      return response;
    });

    await vi.advanceTimersByTimeAsync(35_000);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(85_000);
    const res = await quizPromise;

    expect(res.status).toBe(408);
    expect(await res.json()).toEqual({
      error: {
        code: "REQUEST_TIMEOUT",
        message: "AI generation timeout",
        requestId: "req-quiz-timeout",
      },
    });
  });

  it("preserves AppType inference for hc<AppType> and exports typed AUTH_SECURITY", async () => {
    expect(AUTH_SECURITY).toEqual([
      { cookieAuth: [] },
    ]);

    const protectedRoute = createRoute({
      method: "get",
      path: "/protected",
      security: AUTH_SECURITY,
      responses: {
        200: {
          description: "OK",
          content: { "application/json": { schema: z.object({ ok: z.boolean() }) } },
        },
      },
    });
    expect(protectedRoute.security).toEqual(AUTH_SECURITY);

    const ctx = await createTestApp();
    cleanups.push(ctx.cleanup);

    const client = hc<typeof ctx.app>("http://localhost", {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => ctx.app.request(input, init),
    });

    const res = await client.health.$get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
  });

  it("correlates requestId and traceparent into HTTP logs in createApp", async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString("utf8"));
        callback();
      },
    });
    const env = parseEnv({ NODE_ENV: "test", LOG_LEVEL: "info" });
    const logger = createLogger(env, sink);

    const app = createApp({
      env,
      logger,
      auth: {
        getSession: async () => null,
        updateProfile: async () => {
          throw new Error("Not implemented");
        },
        handler: async () => new Response("event: ping\ndata: {}\n\n", {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      },
      rateLimiter: new MemoryRateLimiterAdapter(),
      pathRepository: stubPathRepository,
      noteRepository: stubNoteRepository,
      chapterSummaryRepository: stubChapterSummaryRepository,
      intakeRepository: stubIntakeRepository,
      quizRepository: stubQuizRepository,
      stepLearningRepository: stubStepLearningRepository,
      aiQuotaRepository: stubAiQuotaRepository,
      ai: createFakeAiAdapter(),
      urlReachability: createFakeUrlReachabilityAdapter(),
      checkDb: async () => {},
      isShuttingDown: () => false,
    });

    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const rootRes = await app.request("/", {
      headers: {
        "X-Request-Id": "req-app-trace",
        "traceparent": `00-${traceId}-00f067aa0ba902b7-01`,
      },
    });

    expect(rootRes.status).toBe(200);
    expect(rootRes.headers.get("X-Request-Id")).toBe("req-app-trace");
    expect(rootRes.headers.get("traceparent")).toBeNull();

    const sseRes = await app.request("/api/auth/stream-stub", {
      headers: {
        traceparent: "bad-header",
      },
    });
    expect(sseRes.status).toBe(200);
    await sseRes.text();

    const entries = lines
      .join("")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map(line => JSON.parse(line) as Record<string, unknown>);

    expect(entries).toHaveLength(2);
    expect(entries[0].reqId).toBe("req-app-trace");
    expect(entries[0].trace_id).toBe(traceId);
    expect(entries[0].span_id).toMatch(/^[0-9a-f]{16}$/);

    expect(entries[1].trace_id).toMatch(/^[0-9a-f]{32}$/);
    expect(entries[1].span_id).toMatch(/^[0-9a-f]{16}$/);
  });

  it("keeps src/core and src/modules free of hono-rate-limiter imports", () => {
    const rootDir = process.cwd();
    const checkedFiles = [
      ...collectTsFiles(path.join(rootDir, "src/core")),
      ...collectTsFiles(path.join(rootDir, "src/modules")),
    ];

    expect(checkedFiles.length).toBeGreaterThan(0);
    for (const filePath of checkedFiles) {
      const source = readFileSync(filePath, "utf8");
      expect(source).not.toMatch(/\bfrom\s+["']hono-rate-limiter/);
      expect(source).not.toMatch(/\bimport\s*\(\s*["']hono-rate-limiter/);
    }
  });

  it("enforces tiered rate limits, TRUST_PROXY IP resolution, user keying, and exemptions when RATE_LIMIT_ENABLED=true", async () => {
    const ctx = await createTestApp({
      RATE_LIMIT_ENABLED: true,
      TRUST_PROXY: false,
    });
    cleanups.push(ctx.cleanup);

    // Auth mutations (10 req/min): even with spoofed X-Forwarded-For when TRUST_PROXY=false, same bucket is exhausted
    for (let i = 0; i < 10; i++) {
      const res = await ctx.app.request("/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `203.0.113.${i + 1}`,
        },
        body: JSON.stringify({ email: "nobody@example.com", password: "WrongPassword123!" }),
      });
      expect(res.status).toBe(401);
      expect(res.headers.get("RateLimit-Policy")).toBe("10;w=60");
      expect(res.headers.get("RateLimit")).toContain(`remaining=${9 - i}`);
    }

    const blockedSignIn = await ctx.app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.200",
        "X-Request-Id": "req-auth-rl",
      },
      body: JSON.stringify({ email: "nobody@example.com", password: "WrongPassword123!" }),
    });
    expect(blockedSignIn.status).toBe(429);
    expect(Number(blockedSignIn.headers.get("Retry-After"))).toBeGreaterThanOrEqual(0);
    expect(await blockedSignIn.json()).toEqual({
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests",
        requestId: "req-auth-rl",
      },
    });

    // Exempt routes never throttle or emit RateLimit headers
    const exemptPaths = [
      "/health",
      "/ready",
      "/doc",
      "/reference",
      "/api/auth/open-api/generate-schema",
    ];
    for (const exemptPath of exemptPaths) {
      for (let i = 0; i < 12; i++) {
        const res = await ctx.app.request(exemptPath);
        expect(res.status).toBe(200);
        expect(res.headers.get("RateLimit")).toBeNull();
      }
    }

    // Non-mutation /api/auth/* routes use 100 req/min general tier (not exhausted by auth_mutation)
    const sessionRes = await ctx.app.request("/api/auth/get-session");
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.headers.get("RateLimit-Policy")).toBe("100;w=60");
    expect(sessionRes.headers.get("RateLimit")).toContain("remaining=99");

    // Authenticated /api/v1/* routes key by user:${user.id} so distinct users from the same IP do not share quotas
    const userA = await ctx.seedUser({ email: "rla@example.com" });
    const userB = await ctx.seedUser({ email: "rlb@example.com" });

    for (let i = 0; i < 100; i++) {
      const res = await ctx.client.api.v1.me.$get(undefined, { headers: userA.cookieHeaders });
      expect(res.status).toBe(200);
      expect(res.headers.get("RateLimit-Policy")).toBe("100;w=60");
    }

    const userABlocked = await ctx.client.api.v1.me.$get(undefined, {
      headers: { ...userA.cookieHeaders, "X-Request-Id": "req-user-a-429" },
    });
    expect(userABlocked.status).toBe(429);

    const userBAllowed = await ctx.client.api.v1.me.$get(undefined, { headers: userB.cookieHeaders });
    expect(userBAllowed.status).toBe(200);
    expect(userBAllowed.headers.get("RateLimit")).toContain("remaining=99");

    // TRUST_PROXY=true respects X-Forwarded-For and X-Real-IP for unauthenticated auth mutations
    const proxiedCtx = await createTestApp({
      RATE_LIMIT_ENABLED: true,
      TRUST_PROXY: true,
    });
    cleanups.push(proxiedCtx.cleanup);

    for (let i = 0; i < 10; i++) {
      const res = await proxiedCtx.app.request("/api/auth/request-password-reset", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.10, 10.0.0.1",
        },
        body: JSON.stringify({ email: "a@example.com" }),
      });
      expect(res.status).not.toBe(429);
    }

    const proxiedBlocked = await proxiedCtx.app.request("/api/auth/request-password-reset", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "198.51.100.10",
      },
      body: JSON.stringify({ email: "a@example.com" }),
    });
    expect(proxiedBlocked.status).toBe(429);

    const differentClientIp = await proxiedCtx.app.request("/api/auth/request-password-reset", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.20",
      },
      body: JSON.stringify({ email: "a@example.com" }),
    });
    expect(differentClientIp.status).not.toBe(429);
  });
});
