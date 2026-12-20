export interface ActiveIntakeGeneration {
  intakeId: string;
  startedAt: Date;
  controller: AbortController;
  promise: Promise<void>;
  releaseQuotaOnce: () => Promise<void>;
}

export interface AbortIntakeGenerationOptions {
  startedAtAtOrBefore?: Date;
}

export interface IntakeGenerationRegistry {
  get: (intakeId: string) => ActiveIntakeGeneration | undefined;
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

  return {
    get(intakeId: string) {
      return active.get(intakeId);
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

    abort(intakeId: string, reason = "discard", options?: AbortIntakeGenerationOptions) {
      const entry = active.get(intakeId);
      if (!entry) {
        return undefined;
      }
      if (
        options?.startedAtAtOrBefore !== undefined
        && entry.startedAt.getTime() > options.startedAtAtOrBefore.getTime()
      ) {
        return undefined;
      }
      entry.controller.abort(reason);
      return entry;
    },

    async shutdown() {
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
