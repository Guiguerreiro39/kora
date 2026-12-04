import type { AiOperation } from "@/core/ports/ai.port";

export interface AiUsageEventRecord {
  operation: AiOperation;
  createdAt: Date;
}

export interface AiUsageWindowCount {
  count: number;
  oldestEventAt: Date | null;
}

export interface ReserveAiUsageEventInput {
  learnerId: string;
  operation: AiOperation;
  since: Date;
  limit: number;
  createdAt?: Date;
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
  tryReserveEvent: (input: ReserveAiUsageEventInput) => Promise<string | null>;
  deleteEvent: (eventId: string) => Promise<void>;
  listEventsSince: (
    learnerId: string,
    since: Date,
  ) => Promise<AiUsageEventRecord[]>;
}
