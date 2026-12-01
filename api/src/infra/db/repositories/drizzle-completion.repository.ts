import type { AppDatabase } from "@/infra/db/client";
import type { StepId } from "@/modules/progress/domain/roadmap";
import type { CompletionRepository } from "@/modules/progress/progress.repository";
import { eq } from "drizzle-orm";

import { completion } from "@/infra/db/schema";

export function createDrizzleCompletionRepository(db: AppDatabase): CompletionRepository {
  return {
    async list() {
      const rows = await db
        .select({
          stepId: completion.stepId,
          completedAt: completion.completedAt,
        })
        .from(completion);

      return rows.map(row => ({
        stepId: row.stepId as StepId,
        completedAt: row.completedAt,
      }));
    },
    async upsert(stepId, completedAt) {
      await db
        .insert(completion)
        .values({ stepId, completedAt })
        .onConflictDoUpdate({
          target: completion.stepId,
          set: { completedAt },
        });
    },
    async remove(stepId) {
      await db.delete(completion).where(eq(completion.stepId, stepId));
    },
  };
}
