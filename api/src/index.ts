import type { ProcessLifecycle, ProcessSignalTarget } from "@/core/lifecycle";
import type { Env } from "@/env";
import type { Container } from "@/infra/container";
import type { Completion } from "@/modules/progress/domain/types";
import { serve } from "@hono/node-server";

import { createApp } from "@/app";
import {
  createProcessLifecycle,
  isDirectCliInvocation,
  sleep,
} from "@/core/lifecycle";
import { loadEnv } from "@/env";
import { createContainer } from "@/infra/container";
import {
  findOrphanedCompletionStepIds,
  formatOrphanedCompletionsWarning,
} from "@/modules/progress/domain/roadmap-lock";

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

async function warnOrphanedCompletions(container: Container): Promise<void> {
  let completions: Completion[];
  try {
    completions = await container.completionRepository.list();
  }
  catch (err) {
    container.logger.warn({ err }, "could not check for orphaned completions");
    return;
  }

  const orphanedStepIds = findOrphanedCompletionStepIds(container.roadmap, completions);
  if (orphanedStepIds.length > 0) {
    container.logger.warn(formatOrphanedCompletionsWarning(orphanedStepIds));
  }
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
    const app = createApp(container);

    await warnOrphanedCompletions(container);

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
