import type { StepId } from "./domain/roadmap";
import type { Completion } from "./domain/types";

export interface CompletionRepository {
  list: () => Promise<Completion[]>;
  upsert: (stepId: StepId, completedAt: Date) => Promise<void>;
  remove: (stepId: StepId) => Promise<void>;
}
