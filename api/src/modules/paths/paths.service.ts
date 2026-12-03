import type {
  BadgeView,
  PathListView,
  PathProgressView,
  PathStatus,
  StreakView,
} from "./domain/types";
import type { PathRepository } from "./paths.repository";
import { NotFoundError, ValidationError } from "@/core/errors";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { derivePathList, derivePathProgress } from "./domain/derive";

function hasStreakChanged(before: StreakView, after: StreakView): boolean {
  return after.current !== before.current || after.thisWeekCounted !== before.thisWeekCounted;
}

function findNewlyEarnedBadgeIds(before: readonly BadgeView[], after: readonly BadgeView[]): string[] {
  const earnedBefore = new Set(
    before.filter(badge => badge.earnedAt !== null).map(badge => badge.id),
  );
  return after
    .filter(badge => badge.earnedAt !== null && !earnedBefore.has(badge.id))
    .map(badge => badge.id);
}

export interface PathsServiceDeps {
  pathRepository: PathRepository;
}

export interface CompletionResult {
  view: PathProgressView;
  xpDelta: number;
  newlyEarnedBadgeIds: string[];
  streakChanged: boolean;
}

export interface PathsService {
  listPaths: (
    learnerId: string,
    now: Date,
    timeZone?: string,
    statusFilter?: PathStatus | "all",
  ) => Promise<PathListView>;
  getPath: (
    learnerId: string,
    pathId: string,
    now: Date,
    timeZone?: string,
  ) => Promise<PathProgressView>;
  tickStep: (
    learnerId: string,
    stepId: string,
    now: Date,
    completedAt?: Date,
    timeZone?: string,
  ) => Promise<CompletionResult>;
  untickStep: (
    learnerId: string,
    stepId: string,
    now: Date,
    timeZone?: string,
  ) => Promise<CompletionResult>;
}

export function createPathsService(deps: PathsServiceDeps): PathsService {
  const { pathRepository } = deps;

  return {
    async listPaths(learnerId, now, timeZone = DEFAULT_TIME_ZONE, statusFilter = "active") {
      const [allPaths, allCompletions] = await Promise.all([
        pathRepository.listByLearner(learnerId),
        pathRepository.listCompletionsByLearner(learnerId),
      ]);
      return derivePathList(allPaths, allCompletions, now, timeZone, statusFilter);
    },

    async getPath(learnerId, pathId, now, timeZone = DEFAULT_TIME_ZONE) {
      const [allPaths, allCompletions] = await Promise.all([
        pathRepository.listByLearner(learnerId),
        pathRepository.listCompletionsByLearner(learnerId),
      ]);

      const targetPath = allPaths.find(entry => entry.id === pathId);
      if (!targetPath) {
        throw new NotFoundError(`Unknown path "${pathId}"`);
      }

      return derivePathProgress(targetPath, allPaths, allCompletions, now, timeZone);
    },

    async tickStep(learnerId, stepId, now, completedAt, timeZone = DEFAULT_TIME_ZONE) {
      const ownership = await pathRepository.findStepForLearner(learnerId, stepId);
      if (!ownership) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      if (completedAt !== undefined && completedAt.getTime() > now.getTime()) {
        throw new ValidationError("completedAt cannot be in the future");
      }

      const [allPaths, beforeCompletions] = await Promise.all([
        pathRepository.listByLearner(learnerId),
        pathRepository.listCompletionsByLearner(learnerId),
      ]);

      const targetPath = allPaths.find(entry => entry.id === ownership.pathId);
      if (!targetPath) {
        throw new NotFoundError(`Unknown path "${ownership.pathId}"`);
      }

      const before = derivePathProgress(targetPath, allPaths, beforeCompletions, now, timeZone);

      const exists = beforeCompletions.some(entry => entry.stepId === stepId);
      if (!exists || completedAt !== undefined) {
        await pathRepository.upsertCompletion(learnerId, stepId, completedAt ?? now, "manual");
      }

      const afterCompletions = await pathRepository.listCompletionsByLearner(learnerId);
      const after = derivePathProgress(targetPath, allPaths, afterCompletions, now, timeZone);

      return {
        view: after,
        xpDelta: after.totals.xp - before.totals.xp,
        newlyEarnedBadgeIds: findNewlyEarnedBadgeIds(before.badges, after.badges),
        streakChanged: hasStreakChanged(before.streak, after.streak),
      };
    },

    async untickStep(learnerId, stepId, now, timeZone = DEFAULT_TIME_ZONE) {
      const ownership = await pathRepository.findStepForLearner(learnerId, stepId);
      if (!ownership) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      const [allPaths, beforeCompletions] = await Promise.all([
        pathRepository.listByLearner(learnerId),
        pathRepository.listCompletionsByLearner(learnerId),
      ]);

      const targetPath = allPaths.find(entry => entry.id === ownership.pathId);
      if (!targetPath) {
        throw new NotFoundError(`Unknown path "${ownership.pathId}"`);
      }

      const before = derivePathProgress(targetPath, allPaths, beforeCompletions, now, timeZone);

      await pathRepository.removeCompletion(learnerId, stepId);

      const afterCompletions = await pathRepository.listCompletionsByLearner(learnerId);
      const after = derivePathProgress(targetPath, allPaths, afterCompletions, now, timeZone);

      return {
        view: after,
        xpDelta: after.totals.xp - before.totals.xp,
        newlyEarnedBadgeIds: findNewlyEarnedBadgeIds(before.badges, after.badges),
        streakChanged: hasStreakChanged(before.streak, after.streak),
      };
    },
  };
}
