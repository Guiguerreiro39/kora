export interface ActiveIntakeGeneration {
  intakeId: string;
  controller: AbortController;
  promise: Promise<void>;
  releaseQuotaOnce: () => Promise<void>;
}

export interface IntakeGenerationRegistry {
  get: (intakeId: string) => ActiveIntakeGeneration | undefined;
  register: (entry: ActiveIntakeGeneration) => void;
  delete: (intakeId: string, entry: ActiveIntakeGeneration) => void;
  abort: (intakeId: string, reason?: string) => ActiveIntakeGeneration | undefined;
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
      active.set(entry.intakeId, entry);
    },

    delete(intakeId: string, entry: ActiveIntakeGeneration) {
      if (active.get(intakeId) === entry) {
        active.delete(intakeId);
      }
    },

    abort(intakeId: string, reason = "discard") {
      const entry = active.get(intakeId);
      if (entry) {
        entry.controller.abort(reason);
      }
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
