import type { Roadmap } from "./domain/roadmap";
import type { ProgressView } from "./domain/types";
import type { CompletionRepository } from "./progress.repository";
import { deriveProgress } from "./domain/derive";

export interface ProgressServiceDeps {
  roadmap: Roadmap;
  completions: CompletionRepository;
}

export interface ProgressService {
  get: (now: Date) => Promise<ProgressView>;
}

export function createProgressService(deps: ProgressServiceDeps): ProgressService {
  return {
    async get(now) {
      const completions = await deps.completions.list();
      return deriveProgress(deps.roadmap, completions, now);
    },
  };
}
