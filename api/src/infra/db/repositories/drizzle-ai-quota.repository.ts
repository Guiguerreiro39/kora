import type {
  AiQuotaRepository,
  AiUsageEventRecord,
  AiUsageWindowCount,
  ReserveAiUsageEventInput,
} from "@/core/ports/ai-quota.port";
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

    async tryReserveEvent(input: ReserveAiUsageEventInput): Promise<string | null> {
      const eventId = crypto.randomUUID();
      const createdAtMs = (input.createdAt ?? new Date()).getTime();
      const sinceMs = input.since.getTime();

      const result = await db.$client.execute({
        sql: `INSERT INTO ai_usage_event (id, learner_id, operation, created_at)
SELECT ?, ?, ?, ?
WHERE (
  SELECT COUNT(*)
  FROM ai_usage_event
  WHERE learner_id = ? AND operation = ? AND created_at >= ?
) < ?
RETURNING id`,
        args: [
          eventId,
          input.learnerId,
          input.operation,
          createdAtMs,
          input.learnerId,
          input.operation,
          sinceMs,
          input.limit,
        ],
      });

      return result.rows.length > 0 ? eventId : null;
    },

    async deleteEvent(eventId: string): Promise<void> {
      await db
        .delete(aiUsageEventTable)
        .where(eq(aiUsageEventTable.id, eventId));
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
