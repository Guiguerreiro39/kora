export interface ActiveIntakeGeneration {
  intakeId: string;
  startedAt: Date;
  controller: AbortController;
  promise: Promise<void>;
  releaseQuotaOnce: () => Promise<void>;
}

export interface PendingIntakeGenerationStart {
  aborted: boolean;
  release: () => void;
}

export interface AbortIntakeGenerationOptions {
  onlyIfStartedBefore?: Date;
  abortPendingStarts?: boolean;
}

export interface IntakeGenerationRegistry {
  get: (intakeId: string) => ActiveIntakeGeneration | undefined;
  beginStart: (intakeId: string) => PendingIntakeGenerationStart;
  beginDiscard: (intakeId: string) => () => void;
  isDiscarding: (intakeId: string) => boolean;
  register: (entry: ActiveIntakeGeneration) => boolean;
  delete: (intakeId: string, entry: ActiveIntakeGeneration) => void;
  abort: (
    intakeId: string,
    reason?: string,
    options?: AbortIntakeGenerationOptions,
  ) => ActiveIntakeGeneration | undefined;
  shutdown: () => Promise<void>;
  size: () => number;
}

export function createIntakeGenerationRegistry(): IntakeGenerationRegistry {
  const active = new Map<string, ActiveIntakeGeneration>();
  const pendingStarts = new Map<string, Set<PendingIntakeGenerationStart>>();
  const discardingCounts = new Map<string, number>();

  return {
    get(intakeId: string) {
      return active.get(intakeId);
    },

    beginStart(intakeId: string): PendingIntakeGenerationStart {
      let bucket = pendingStarts.get(intakeId);
      if (!bucket) {
        bucket = new Set();
        pendingStarts.set(intakeId, bucket);
      }
      const token: PendingIntakeGenerationStart = {
        aborted: (discardingCounts.get(intakeId) ?? 0) > 0,
        release: () => {
          const current = pendingStarts.get(intakeId);
          if (!current) {
            return;
          }
          current.delete(token);
          if (current.size === 0) {
            pendingStarts.delete(intakeId);
          }
        },
      };
      bucket.add(token);
      return token;
    },

    beginDiscard(intakeId: string): () => void {
      discardingCounts.set(intakeId, (discardingCounts.get(intakeId) ?? 0) + 1);
      let released = false;
      return () => {
        if (released) {
          return;
        }
        released = true;
        const next = (discardingCounts.get(intakeId) ?? 1) - 1;
        if (next <= 0) {
          discardingCounts.delete(intakeId);
        }
        else {
          discardingCounts.set(intakeId, next);
        }
      };
    },

    isDiscarding(intakeId: string): boolean {
      return (discardingCounts.get(intakeId) ?? 0) > 0;
    },

    register(entry: ActiveIntakeGeneration) {
      const existing = active.get(entry.intakeId);
      if (existing) {
        if (existing.startedAt.getTime() > entry.startedAt.getTime()) {
          return false;
        }
        existing.controller.abort("superseded");
      }
      active.set(entry.intakeId, entry);
      return true;
    },

    delete(intakeId: string, entry: ActiveIntakeGeneration) {
      if (active.get(intakeId) === entry) {
        active.delete(intakeId);
      }
    },

    abort(
      intakeId: string,
      reason = "discard",
      options?: AbortIntakeGenerationOptions,
    ) {
      if (options?.abortPendingStarts) {
        const pending = pendingStarts.get(intakeId);
        if (pending) {
          for (const token of pending) {
            token.aborted = true;
          }
        }
      }

      const entry = active.get(intakeId);
      if (!entry) {
        return undefined;
      }
      if (
        options?.onlyIfStartedBefore !== undefined
        && entry.startedAt.getTime() > options.onlyIfStartedBefore.getTime()
      ) {
        return undefined;
      }
      entry.controller.abort(reason);
      return entry;
    },

    async shutdown() {
      for (const bucket of pendingStarts.values()) {
        for (const token of bucket) {
          token.aborted = true;
        }
      }
      const entries = Array.from(active.values());
      if (entries.length === 0) {
        return;
      }
      for (const entry of entries) {
        entry.controller.abort("shutdown");
      }
      await Promise.allSettled(entries.map(entry => entry.promise));
    },

    size() {
      return active.size;
    },
  };
}
