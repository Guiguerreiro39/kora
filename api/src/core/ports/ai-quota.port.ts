import type { AiOperation } from "@/core/ports/ai.port";

export interface AiUsageEventRecord {
  operation: AiOperation;
  createdAt: Date;
}

export interface AiUsageWindowCount {
  count: number;
  oldestEventAt: Date | null;
}

export interface AiQuotaRepository {
  countEventsSince: (
    learnerId: string,
    operation: AiOperation,
    since: Date,
  ) => Promise<AiUsageWindowCount>;
  recordEvent: (
    learnerId: string,
    operation: AiOperation,
    createdAt?: Date,
  ) => Promise<void>;
  listEventsSince: (
    learnerId: string,
    since: Date,
  ) => Promise<AiUsageEventRecord[]>;
}
