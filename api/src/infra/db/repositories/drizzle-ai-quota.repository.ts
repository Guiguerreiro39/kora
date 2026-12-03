import type { AiQuotaRepository, AiUsageEventRecord, AiUsageWindowCount } from "@/core/ports/ai-quota.port";
import type { AiOperation } from "@/core/ports/ai.port";
import type { AppDatabase } from "@/infra/db/client";
import { and, asc, eq, gte } from "drizzle-orm";

import { aiUsageEvent as aiUsageEventTable } from "@/infra/db/schema";

export function createDrizzleAiQuotaRepository(db: AppDatabase): AiQuotaRepository {
  return {
    async countEventsSince(
      learnerId: string,
      operation: AiOperation,
      since: Date,
    ): Promise<AiUsageWindowCount> {
      const rows = await db
        .select({
          createdAt: aiUsageEventTable.createdAt,
        })
        .from(aiUsageEventTable)
        .where(and(
          eq(aiUsageEventTable.learnerId, learnerId),
          eq(aiUsageEventTable.operation, operation),
          gte(aiUsageEventTable.createdAt, since),
        ))
        .orderBy(asc(aiUsageEventTable.createdAt));

      return {
        count: rows.length,
        oldestEventAt: rows[0]?.createdAt ?? null,
      };
    },

    async recordEvent(
      learnerId: string,
      operation: AiOperation,
      createdAt: Date = new Date(),
    ): Promise<void> {
      await db.insert(aiUsageEventTable).values({
        learnerId,
        operation,
        createdAt,
      });
    },

    async listEventsSince(learnerId: string, since: Date): Promise<AiUsageEventRecord[]> {
      const rows = await db
        .select({
          operation: aiUsageEventTable.operation,
          createdAt: aiUsageEventTable.createdAt,
        })
        .from(aiUsageEventTable)
        .where(and(
          eq(aiUsageEventTable.learnerId, learnerId),
          gte(aiUsageEventTable.createdAt, since),
        ))
        .orderBy(asc(aiUsageEventTable.createdAt));

      return rows;
    },
  };
}
