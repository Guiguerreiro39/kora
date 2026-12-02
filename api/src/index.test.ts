import type { StepId } from "@/modules/progress/domain/roadmap";
import { EventEmitter } from "node:events";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseEnv } from "@/env";
import { startApiRuntime } from "@/index";
import { createContainer } from "@/infra/container";
import { migrateDatabase } from "@/infra/db/migrate";

function createTestProcessTarget() {
  const emitter = new EventEmitter();
  const exit = vi.fn();
  return {
    emitter,
    exit,
    target: {
      on: (event: string, listener: (...args: any[]) => void) => emitter.on(event, listener),
      off: (event: string, listener: (...args: any[]) => void) => emitter.off(event, listener),
      exit,
    },
  };
}

function createFakeServer() {
  const emitter = new EventEmitter();
  const calls: string[] = [];
  let closeCallback: ((err?: Error) => void) | undefined;

  const server = {
    close: vi.fn((cb?: (err?: Error) => void) => {
      calls.push("server.close");
      closeCallback = cb;
      cb?.();
    }),
    closeIdleConnections: vi.fn(() => {
      calls.push("server.closeIdleConnections");
    }),
    closeAllConnections: vi.fn(() => {
      calls.push("server.closeAllConnections");
    }),
    on: (event: "error", listener: (err: Error) => void) => {
      emitter.on(event, listener);
      return server;
    },
    emitError: (err: Error) => emitter.emit("error", err),
    triggerPendingClose: () => closeCallback?.(),
    calls,
  };

  return server;
}

describe("api process lifecycle and drain order (src/index.ts)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
  });

  it("drains sequentially: isShuttingDown -> SHUTDOWN_DRAIN_DELAY_MS -> server.close -> container.close", async () => {
    vi.useFakeTimers();
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
      SHUTDOWN_DRAIN_DELAY_MS: 50,
      SHUTDOWN_TIMEOUT_MS: 5000,
    });
    const container = createContainer(env);
    const proc = createTestProcessTarget();
    const server = createFakeServer();
    const events: string[] = [];

    const origMarkShuttingDown = container.markShuttingDown;
    container.markShuttingDown = () => {
      events.push("markShuttingDown");
      origMarkShuttingDown();
    };

    server.close = vi.fn((cb?: (err?: Error) => void) => {
      events.push("server.close");
      cb?.();
    });
    server.closeIdleConnections = vi.fn(() => {
      events.push("server.closeIdleConnections");
    });

    const origContainerClose = container.close.bind(container);
    container.close = async () => {
      events.push("container.close");
      await origContainerClose();
    };

    const runtime = await startApiRuntime({
      env,
      container,
      processTarget: proc.target,
      serveFn: (_opts, onListen) => {
        onListen?.({ port: 9999 });
        return server;
      },
    });
    cleanups.push(async () => {
      runtime.lifecycle.dispose();
      await origContainerClose();
    });

    // Signal shutdown
    proc.emitter.emit("SIGTERM", "SIGTERM");

    // Immediately: /ready returns 503 because isShuttingDown() is true during SHUTDOWN_DRAIN_DELAY_MS.
    expect(container.isShuttingDown?.()).toBe(true);
    const readyDuringDelay = await runtime.app.request("/ready");
    expect(readyDuringDelay.status).toBe(503);
    expect(await readyDuringDelay.json()).toMatchObject({
      status: "unhealthy",
      checks: {
        db: { status: "skipped" },
      },
    });
    expect(server.close).not.toHaveBeenCalled();

    // Advance past SHUTDOWN_DRAIN_DELAY_MS
    await vi.advanceTimersByTimeAsync(50);

    await vi.waitFor(() => {
      expect(proc.exit).toHaveBeenCalledWith(0);
    });

    expect(events).toEqual([
      "markShuttingDown",
      "server.close",
      "server.closeIdleConnections",
      "container.close",
    ]);
  });

  it("escalates on SHUTDOWN_TIMEOUT_MS to server.closeAllConnections and exit 1", async () => {
    vi.useFakeTimers();
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
      SHUTDOWN_TIMEOUT_MS: 100,
    });
    const container = createContainer(env);
    const proc = createTestProcessTarget();
    const server = createFakeServer();
    server.close = vi.fn(() => {
      // Simulate hung HTTP connection keeping server.close pending
    });

    const runtime = await startApiRuntime({
      env,
      container,
      processTarget: proc.target,
      serveFn: () => server,
    });
    cleanups.push(async () => {
      runtime.lifecycle.dispose();
      await container.close();
    });

    proc.emitter.emit("SIGTERM", "SIGTERM");
    await vi.advanceTimersByTimeAsync(100);

    expect(server.closeAllConnections).toHaveBeenCalledTimes(1);
    expect(proc.exit).toHaveBeenCalledWith(1);
  });

  it("logs fatal, closes container, and exits 1 on server error events", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
    });

    const serverContainer = createContainer(env);
    const serverProc = createTestProcessTarget();
    const serverFatal = vi.spyOn(serverContainer.logger, "fatal");
    const serverClose = vi.spyOn(serverContainer, "close");
    const server = createFakeServer();

    const runtime = await startApiRuntime({
      env,
      container: serverContainer,
      processTarget: serverProc.target,
      serveFn: () => server,
    });
    cleanups.push(async () => {
      runtime.lifecycle.dispose();
      await serverContainer.close();
    });

    server.emitError(Object.assign(new Error("listen EADDRINUSE"), { code: "EADDRINUSE" }));

    await vi.waitFor(() => {
      expect(serverProc.exit).toHaveBeenCalledWith(1);
    });
    expect(serverFatal).toHaveBeenCalledTimes(1);
    expect(serverClose).toHaveBeenCalledTimes(1);
    expect(serverContainer.client.closed).toBe(true);
  });

  it("refuses to boot with exit 1 and a readable error when the Roadmap file is invalid", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
      ROADMAP_PATH: path.join(
        process.cwd(),
        "src/modules/progress/domain/__fixtures__/invalid-roadmap.json",
      ),
    });
    const proc = createTestProcessTarget();
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    try {
      await expect(
        startApiRuntime({
          env,
          processTarget: proc.target,
          serveFn: () => createFakeServer(),
        }),
      ).rejects.toThrow();

      expect(proc.exit).toHaveBeenCalledWith(1);
      const output = stderrSpy.mock.calls.map(([chunk]) => String(chunk)).join("");
      expect(output).toContain("phases.0.steps.0.xp");
    }
    finally {
      stderrSpy.mockRestore();
    }
  });

  it("warns once at boot with orphaned Completion Step ids not in the Roadmap", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
    });
    const container = createContainer(env);
    await migrateDatabase(container.db);
    const completedAt = new Date("2026-01-15T10:00:00.000Z");
    await container.completionRepository.upsert("apprentice-sql-injection" as StepId, completedAt);
    await container.completionRepository.upsert("gone-from-roadmap" as StepId, completedAt);

    const warnSpy = vi.spyOn(container.logger, "warn");
    const proc = createTestProcessTarget();
    const server = createFakeServer();

    const runtime = await startApiRuntime({
      env,
      container,
      processTarget: proc.target,
      serveFn: (_opts, onListen) => {
        onListen?.({ port: 9999 });
        return server;
      },
    });
    cleanups.push(async () => {
      runtime.lifecycle.dispose();
      await container.close();
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith("orphaned completions: [gone-from-roadmap]");
  });

  it("logs multiple orphaned Completion Step ids in first-seen repository order", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
    });
    const container = createContainer(env);
    await migrateDatabase(container.db);
    const completedAt = new Date("2026-01-15T10:00:00.000Z");
    await container.completionRepository.upsert("gone-b" as StepId, completedAt);
    await container.completionRepository.upsert("gone-a" as StepId, completedAt);

    const warnSpy = vi.spyOn(container.logger, "warn");
    const proc = createTestProcessTarget();
    const server = createFakeServer();

    const runtime = await startApiRuntime({
      env,
      container,
      processTarget: proc.target,
      serveFn: (_opts, onListen) => {
        onListen?.({ port: 9999 });
        return server;
      },
    });
    cleanups.push(async () => {
      runtime.lifecycle.dispose();
      await container.close();
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith("orphaned completions: [gone-b, gone-a]");
  });

  it("does not log an orphaned-completions warning when there are no Completions", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
    });
    const container = createContainer(env);
    await migrateDatabase(container.db);

    const warnSpy = vi.spyOn(container.logger, "warn");
    const proc = createTestProcessTarget();
    const server = createFakeServer();

    const runtime = await startApiRuntime({
      env,
      container,
      processTarget: proc.target,
      serveFn: (_opts, onListen) => {
        onListen?.({ port: 9999 });
        return server;
      },
    });
    cleanups.push(async () => {
      runtime.lifecycle.dispose();
      await container.close();
    });

    const orphanWarnings = warnSpy.mock.calls.filter(args =>
      args.some(arg => typeof arg === "string" && arg.startsWith("orphaned completions:")),
    );
    expect(orphanWarnings).toEqual([]);
  });

  it("does not log an orphaned-completions warning when all Completions belong to the Roadmap", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
    });
    const container = createContainer(env);
    await migrateDatabase(container.db);
    const completedAt = new Date("2026-01-15T10:00:00.000Z");
    await container.completionRepository.upsert("apprentice-sql-injection" as StepId, completedAt);
    await container.completionRepository.upsert("apprentice-authentication" as StepId, completedAt);

    const warnSpy = vi.spyOn(container.logger, "warn");
    const proc = createTestProcessTarget();
    const server = createFakeServer();

    const runtime = await startApiRuntime({
      env,
      container,
      processTarget: proc.target,
      serveFn: (_opts, onListen) => {
        onListen?.({ port: 9999 });
        return server;
      },
    });
    cleanups.push(async () => {
      runtime.lifecycle.dispose();
      await container.close();
    });

    const orphanWarnings = warnSpy.mock.calls.filter(args =>
      args.some(arg => typeof arg === "string" && arg.startsWith("orphaned completions:")),
    );
    expect(orphanWarnings).toEqual([]);
  });

  it("warns with the error and keeps booting when the Completions cannot be listed", async () => {
    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: ":memory:",
      LOG_LEVEL: "silent",
      PORT: 0,
    });
    const container = createContainer(env);

    const warnSpy = vi.spyOn(container.logger, "warn");
    const proc = createTestProcessTarget();
    const server = createFakeServer();

    const runtime = await startApiRuntime({
      env,
      container,
      processTarget: proc.target,
      serveFn: (_opts, onListen) => {
        onListen?.({ port: 9999 });
        return server;
      },
    });
    cleanups.push(async () => {
      runtime.lifecycle.dispose();
      await container.close();
    });

    expect(runtime.server).toBe(server);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      "could not check for orphaned completions",
    );
  });
});
