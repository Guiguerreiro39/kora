import { parseEnv } from "@/shared/config/env";
import { consoleObservabilityAdapter } from "./console-adapter";
import { noopObservabilityAdapter } from "./noop-adapter";
import type { ObservabilityService } from "./port";
import { createSpyObservability } from "./spy-adapter";

export * from "./composite-adapter";
export * from "./console-adapter";
export * from "./noop-adapter";
export * from "./port";
export * from "./spy-adapter";

export interface ObservabilityEnv {
  MODE?: string;
  DEV?: boolean;
  VITE_APP_VERSION?: string;
  VITE_API_URL?: string;
}

export function createObservabilityService(rawEnv?: ObservabilityEnv): ObservabilityService {
  const parsed = parseEnv();
  const env: ObservabilityEnv = {
    ...parsed.client,
    MODE: parsed.server?.NODE_ENV,
    ...rawEnv,
  };

  const mode =
    env.MODE ??
    (typeof import.meta !== "undefined" && import.meta.env ? import.meta.env.MODE : undefined);
  const isDev = mode === "development" || Boolean(env.DEV);

  if (mode === "test") {
    return createSpyObservability();
  }

  return isDev ? consoleObservabilityAdapter : noopObservabilityAdapter;
}

let activeObservabilityService: ObservabilityService | undefined;

export function getObservabilityService(): ObservabilityService {
  if (!activeObservabilityService) {
    activeObservabilityService = createObservabilityService();
  }
  return activeObservabilityService;
}

export function setObservabilityService(service: ObservabilityService | undefined): void {
  activeObservabilityService = service;
}
