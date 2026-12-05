import type { ProcessLifecycle, ProcessSignalTarget } from "@/core/lifecycle";
import type { Env } from "@/env";
import type { Container } from "@/infra/container";
import { serve } from "@hono/node-server";

import { createApp } from "@/app";
import {
  createProcessLifecycle,
  isDirectCliInvocation,
  sleep,
} from "@/core/lifecycle";
import { loadEnv } from "@/env";
import { createContainer } from "@/infra/container";

export interface ApiServerLike {
  close: (callback?: (err?: Error) => void) => unknown;
  closeIdleConnections?: () => void;
  closeAllConnections?: () => void;
  on: (event: "error", listener: (err: Error) => void) => unknown;
}

export interface StartApiRuntimeOptions {
  env: Env;
  container?: Container;
  serveFn?: (
    options: { fetch: ReturnType<typeof createApp>["fetch"]; port: number },
    listeningListener?: (info: { port: number }) => void,
  ) => ApiServerLike;
  processTarget?: ProcessSignalTarget;
}

export interface ApiRuntime {
  container: Container;
  app: ReturnType<typeof createApp>;
  server: ApiServerLike;
  lifecycle: ProcessLifecycle;
  close: () => Promise<void>;
}

function isMissingTableError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const obj = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (obj.code === "42P01") {
      return true;
    }
    if (
      typeof obj.message === "string"
      && (obj.message.includes("no such table") || obj.message.includes("does not exist"))
    ) {
      return true;
    }
    current = obj.cause;
  }
  return false;
}

export async function startApiRuntime(options: StartApiRuntimeOptions): Promise<ApiRuntime> {
  const { env } = options;
  let container: Container;
  if (options.container) {
    container = options.container;
  }
  else {
    try {
      container = createContainer(env);
    }
    catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      (options.processTarget ?? process).exit(1);
      throw err;
    }
  }
  const serveFn = options.serveFn ?? ((serveOpts, onListen) => serve(serveOpts, onListen));

  let server: ApiServerLike | undefined;
  let closePromise: Promise<void> | null = null;

  const close = (): Promise<void> => {
    if (closePromise) {
      return closePromise;
    }

    closePromise = (async () => {
      container.markShuttingDown();

      if (env.SHUTDOWN_DRAIN_DELAY_MS > 0) {
        await sleep(env.SHUTDOWN_DRAIN_DELAY_MS);
      }

      if (server) {
        const activeServer = server;
        await new Promise<void>((resolve) => {
          activeServer.close(() => resolve());
          activeServer.closeIdleConnections?.();
        });
      }

      await container.close();
    })();

    return closePromise;
  };

  const lifecycle = createProcessLifecycle({
    name: "api",
    logger: container.logger,
    shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    onShutdown: () => close(),
    onTimeout: () => {
      server?.closeAllConnections?.();
    },
    onFatalCleanup: () => container.close(),
    processTarget: options.processTarget,
  });

  try {
    try {
      const recoveredIds = await container.intakeRepository.recoverStaleGenerations({
        errorMessage: "Draft Path generation was interrupted by a server restart. Please retry.",
      });
      if (recoveredIds.length > 0) {
        container.logger.info({ recovered: recoveredIds.length }, "Recovered orphaned Draft Path generations on startup");
      }
    }
    catch (err) {
      if (!isMissingTableError(err)) {
        throw err;
      }
      container.logger.warn({ err }, "Skipped orphaned Intake generation recovery before database migration");
    }

    const app = createApp(container);

    container.logger.info({ port: env.PORT, env: env.NODE_ENV }, "Server starting");

    server = serveFn({
      fetch: app.fetch,
      port: env.PORT,
    }, (info) => {
      container.logger.info({ port: info.port }, "Server listening");
    });

    server.on("error", (err) => {
      void lifecycle.handleStartupError(err);
    });

    return {
      container,
      app,
      server,
      lifecycle,
      close,
    };
  }
  catch (err) {
    await lifecycle.handleStartupError(err);
    throw err;
  }
}

if (isDirectCliInvocation(import.meta.url)) {
  const env = loadEnv();
  await startApiRuntime({ env }).catch(() => {});
}
