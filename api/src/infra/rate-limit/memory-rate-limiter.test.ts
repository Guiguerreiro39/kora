import { vi } from "vitest";

import { MemoryRateLimiterAdapter } from "@/infra/rate-limit/memory-rate-limiter";
import { defineRateLimiterContract } from "../../../tests/contracts/rate-limiter.contract";

defineRateLimiterContract("MemoryRateLimiterAdapter", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  const rateLimiter = new MemoryRateLimiterAdapter();

  return {
    rateLimiter,
    windowMs: 60_000,
    advanceTimeMs: async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
    },
    cleanup: async () => {
      await rateLimiter.close();
      vi.useRealTimers();
    },
  };
});
