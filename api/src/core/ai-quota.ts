import type { AiQuotaRepository } from "@/core/ports/ai-quota.port";
import type { AiOperation } from "@/core/ports/ai.port";
import type { Env } from "@/env";
import { RateLimitError } from "@/core/errors";
import { AI_OPERATIONS } from "@/core/ports/ai.port";

export interface AiQuotaLimits {
  windowMinutes: number;
  limits: Record<AiOperation, number>;
}

export interface AiOperationQuotaStatus {
  operation: AiOperation;
  label: string;
  used: number;
  limit: number;
  remaining: number;
  resetAt: string | null;
}

export interface AiQuotaOverview {
  windowMinutes: number;
  quotas: AiOperationQuotaStatus[];
}

export interface AiQuotaReservation {
  eventId: string;
}

const OPERATION_LABELS: Record<AiOperation, string> = {
  intake_chat: "Intake chat turns",
  draft_path: "Draft Path generations",
  quiz_generate: "Quiz generations",
  chapter_summary: "Chapter Summaries",
  study_guide: "Study Guides",
  step_tutor: "Tutor messages",
};

export function getQuotaConfigFromEnv(
  env: Pick<
    Env,
    | "AI_QUOTA_WINDOW_MINUTES"
    | "AI_QUOTA_INTAKE_CHAT_LIMIT"
    | "AI_QUOTA_DRAFT_PATH_LIMIT"
    | "AI_QUOTA_QUIZ_GENERATE_LIMIT"
    | "AI_QUOTA_CHAPTER_SUMMARY_LIMIT"
    | "AI_QUOTA_STUDY_GUIDE_LIMIT"
    | "AI_QUOTA_STEP_TUTOR_LIMIT"
  >,
): AiQuotaLimits {
  return {
    windowMinutes: env.AI_QUOTA_WINDOW_MINUTES,
    limits: {
      intake_chat: env.AI_QUOTA_INTAKE_CHAT_LIMIT,
      draft_path: env.AI_QUOTA_DRAFT_PATH_LIMIT,
      quiz_generate: env.AI_QUOTA_QUIZ_GENERATE_LIMIT,
      chapter_summary: env.AI_QUOTA_CHAPTER_SUMMARY_LIMIT,
      study_guide: env.AI_QUOTA_STUDY_GUIDE_LIMIT,
      step_tutor: env.AI_QUOTA_STEP_TUTOR_LIMIT,
    },
  };
}

export function createAiQuotaService(
  repo: AiQuotaRepository,
  config: AiQuotaLimits,
  clock: () => Date = () => new Date(),
) {
  const windowMs = config.windowMinutes * 60_000;

  function buildQuotaExceededError(
    operation: AiOperation,
    count: number,
    limit: number,
    oldestEventAt: Date | null,
    now: Date,
  ): RateLimitError {
    const resetAt = new Date((oldestEventAt ?? now).getTime() + windowMs);
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));
    const label = OPERATION_LABELS[operation];
    return new RateLimitError(
      `AI quota reached for ${label} (${count}/${limit} in the last ${config.windowMinutes} minutes). Try again after ${resetAt.toISOString()}.`,
      {
        code: "AI_QUOTA_EXCEEDED",
        details: {
          operation,
          label,
          used: count,
          limit,
          remaining: 0,
          windowMinutes: config.windowMinutes,
          resetAt: resetAt.toISOString(),
          retryAfterSeconds,
        },
      },
    );
  }

  return {
    async assertWithinQuota(learnerId: string, operation: AiOperation): Promise<void> {
      const now = clock();
      const since = new Date(now.getTime() - windowMs);
      const limit = config.limits[operation];
      const { count, oldestEventAt } = await repo.countEventsSince(learnerId, operation, since);

      if (count >= limit) {
        throw buildQuotaExceededError(operation, count, limit, oldestEventAt, now);
      }
    },

    async recordUsage(learnerId: string, operation: AiOperation): Promise<void> {
      await repo.recordEvent(learnerId, operation, clock());
    },

    async reserveSlot(learnerId: string, operation: AiOperation): Promise<AiQuotaReservation> {
      const now = clock();
      const since = new Date(now.getTime() - windowMs);
      const limit = config.limits[operation];
      const eventId = await repo.tryReserveEvent({
        learnerId,
        operation,
        since,
        limit,
        createdAt: now,
      });

      if (!eventId) {
        const { count, oldestEventAt } = await repo.countEventsSince(learnerId, operation, since);
        throw buildQuotaExceededError(operation, Math.max(count, limit), limit, oldestEventAt, now);
      }

      return { eventId };
    },

    async releaseSlot(eventId: string): Promise<void> {
      await repo.deleteEvent(eventId);
    },

    async checkAndConsume(learnerId: string, operation: AiOperation): Promise<void> {
      await this.reserveSlot(learnerId, operation);
    },

    async getOverview(learnerId: string): Promise<AiQuotaOverview> {
      const now = clock();
      const since = new Date(now.getTime() - windowMs);
      const events = await repo.listEventsSince(learnerId, since);

      const byOp = new Map<AiOperation, { count: number; oldest: Date | null }>();
      for (const op of AI_OPERATIONS) {
        byOp.set(op, { count: 0, oldest: null });
      }

      for (const event of events) {
        const entry = byOp.get(event.operation);
        if (!entry) {
          continue;
        }
        entry.count += 1;
        if (!entry.oldest || event.createdAt.getTime() < entry.oldest.getTime()) {
          entry.oldest = event.createdAt;
        }
      }

      const quotas: AiOperationQuotaStatus[] = AI_OPERATIONS.map((operation) => {
        const limit = config.limits[operation];
        const entry = byOp.get(operation) ?? { count: 0, oldest: null };
        const remaining = Math.max(0, limit - entry.count);
        const resetAt = entry.oldest
          ? new Date(entry.oldest.getTime() + windowMs).toISOString()
          : null;

        return {
          operation,
          label: OPERATION_LABELS[operation],
          used: entry.count,
          limit,
          remaining,
          resetAt,
        };
      });

      return {
        windowMinutes: config.windowMinutes,
        quotas,
      };
    },
  };
}

export type AiQuotaService = ReturnType<typeof createAiQuotaService>;
