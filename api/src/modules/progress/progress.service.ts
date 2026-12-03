import type { BadgeId, Roadmap, StepId } from "./domain/roadmap";
import type { BadgeView, ProgressView, StreakView } from "./domain/types";
import type { CompletionRepository } from "./progress.repository";
import { NotFoundError, ValidationError } from "@/core/errors";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { deriveProgress } from "./domain/derive";

function hasStreakChanged(before: StreakView, after: StreakView): boolean {
  return after.current !== before.current || after.thisWeekCounted !== before.thisWeekCounted;
}

function findNewlyEarnedBadgeIds(before: readonly BadgeView[], after: readonly BadgeView[]): BadgeId[] {
  const earnedBefore = new Set(
    before.filter(badge => badge.earnedAt !== null).map(badge => badge.id),
  );
  return after
    .filter(badge => badge.earnedAt !== null && !earnedBefore.has(badge.id))
    .map(badge => badge.id);
}

export interface ProgressServiceDeps {
  roadmap: Roadmap;
  completions: CompletionRepository;
}

export interface CompletionResult {
  view: ProgressView;
  xpDelta: number;
  newlyEarnedBadgeIds: BadgeId[];
  streakChanged: boolean;
}

export interface ProgressService {
  get: (now: Date, timeZone?: string) => Promise<ProgressView>;
  tick: (stepId: string, now: Date, completedAt?: Date, timeZone?: string) => Promise<CompletionResult>;
  untick: (stepId: string, now: Date, timeZone?: string) => Promise<CompletionResult>;
}

export function createProgressService(deps: ProgressServiceDeps): ProgressService {
  const knownStepIds = new Map<string, StepId>(
    deps.roadmap.phases.flatMap(phase => phase.steps.map(step => [step.id, step.id] as const)),
  );

  function resolveStepId(stepId: string): StepId {
    const known = knownStepIds.get(stepId);
    if (known === undefined) {
      throw new NotFoundError(`Unknown step "${stepId}"`);
    }
    return known;
  }

  return {
    async get(now, timeZone = DEFAULT_TIME_ZONE) {
      const completions = await deps.completions.list();
      return deriveProgress(deps.roadmap, completions, now, timeZone);
    },
    async tick(stepId, now, completedAt, timeZone = DEFAULT_TIME_ZONE) {
      const knownStepId = resolveStepId(stepId);
      if (completedAt !== undefined && completedAt.getTime() > now.getTime()) {
        throw new ValidationError("completedAt cannot be in the future");
      }

      const beforeCompletions = await deps.completions.list();
      const before = deriveProgress(deps.roadmap, beforeCompletions, now, timeZone);

      const exists = beforeCompletions.some(entry => entry.stepId === knownStepId);
      if (!exists || completedAt !== undefined) {
        await deps.completions.upsert(knownStepId, completedAt ?? now);
      }

      const afterCompletions = await deps.completions.list();
      const after = deriveProgress(deps.roadmap, afterCompletions, now, timeZone);

      return {
        view: after,
        xpDelta: after.totals.xp - before.totals.xp,
        newlyEarnedBadgeIds: findNewlyEarnedBadgeIds(before.badges, after.badges),
        streakChanged: hasStreakChanged(before.streak, after.streak),
      };
    },
    async untick(stepId, now, timeZone = DEFAULT_TIME_ZONE) {
      const knownStepId = resolveStepId(stepId);

      const beforeCompletions = await deps.completions.list();
      const before = deriveProgress(deps.roadmap, beforeCompletions, now, timeZone);

      await deps.completions.remove(knownStepId);

      const afterCompletions = await deps.completions.list();
      const after = deriveProgress(deps.roadmap, afterCompletions, now, timeZone);

      return {
        view: after,
        xpDelta: after.totals.xp - before.totals.xp,
        newlyEarnedBadgeIds: findNewlyEarnedBadgeIds(before.badges, after.badges),
        streakChanged: hasStreakChanged(before.streak, after.streak),
      };
    },
  };
}
