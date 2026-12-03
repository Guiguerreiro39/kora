import type {
  BadgeView,
  LearnerTotals,
  PathListView,
  PathProgressView,
  PathStatus,
  ResourceView,
  StepDetailView,
  StreakView,
} from "./domain/types";
import type { PathRepository } from "./paths.repository";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { derivePathList, derivePathProgress, deriveStepDetail, extractDomain } from "./domain/derive";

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

export interface DeletePathResult {
  deletedPathId: string;
  totals: LearnerTotals;
  streak: StreakView;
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
  getStep: (
    learnerId: string,
    pathId: string,
    stepId: string,
  ) => Promise<StepDetailView>;
  updatePathStatus: (
    learnerId: string,
    pathId: string,
    status: PathStatus,
    now: Date,
    timeZone?: string,
  ) => Promise<PathProgressView>;
  deletePath: (
    learnerId: string,
    pathId: string,
    now: Date,
    timeZone?: string,
  ) => Promise<DeletePathResult>;
  tickStep: (
    learnerId: string,
    stepId: string,
    now: Date,
    completedAt?: Date,
    timeZone?: string,
    override?: boolean,
  ) => Promise<CompletionResult>;
  untickStep: (
    learnerId: string,
    stepId: string,
    now: Date,
    timeZone?: string,
  ) => Promise<CompletionResult>;
  addStepResource: (
    learnerId: string,
    stepId: string,
    input: { title: string; url: string; kind?: string },
  ) => Promise<ResourceView>;
  deleteStepResource: (
    learnerId: string,
    stepId: string,
    resourceId: string,
  ) => Promise<{ id: string; deleted: true }>;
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

    async getStep(learnerId, pathId, stepId) {
      const [targetPath, allCompletions] = await Promise.all([
        pathRepository.findByIdForLearner(learnerId, pathId),
        pathRepository.listCompletionsByLearner(learnerId),
      ]);

      if (!targetPath) {
        throw new NotFoundError(`Unknown path "${pathId}"`);
      }

      const detail = deriveStepDetail(targetPath, stepId, allCompletions);
      if (!detail) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      return detail;
    },

    async updatePathStatus(learnerId, pathId, status, now, timeZone = DEFAULT_TIME_ZONE) {
      const updated = await pathRepository.updateStatusForLearner(learnerId, pathId, status);
      if (!updated) {
        throw new NotFoundError(`Unknown path "${pathId}"`);
      }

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

    async deletePath(learnerId, pathId, now, timeZone = DEFAULT_TIME_ZONE) {
      const deleted = await pathRepository.deleteForLearner(learnerId, pathId);
      if (!deleted) {
        throw new NotFoundError(`Unknown path "${pathId}"`);
      }

      const [allPaths, allCompletions] = await Promise.all([
        pathRepository.listByLearner(learnerId),
        pathRepository.listCompletionsByLearner(learnerId),
      ]);
      const list = derivePathList(allPaths, allCompletions, now, timeZone, "all");

      return {
        deletedPathId: pathId,
        totals: list.totals,
        streak: list.streak,
      };
    },

    async tickStep(learnerId, stepId, now, completedAt, timeZone = DEFAULT_TIME_ZONE, override = false) {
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
      const stepView = before.chapters
        .flatMap(chapter => chapter.steps)
        .find(step => step.id === stepId);

      if (!stepView) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      if (stepView.lockState === "locked") {
        throw new ConflictError(
          "Step is locked. Complete earlier Steps in order before marking this Step complete.",
          { code: "STEP_LOCKED" },
        );
      }

      if (ownership.completionMode === "quiz" && !override) {
        throw new ValidationError(
          "Quiz Steps require passing the Quiz or explicitly passing override: true",
          { code: "QUIZ_REQUIRED" },
        );
      }

      const existing = beforeCompletions.find(entry => entry.stepId === stepId);
      const method = ownership.completionMode === "quiz" ? "override" : "manual";

      if (existing?.method === "quiz") {
        if (completedAt !== undefined) {
          throw new ConflictError("Quiz Completions are sticky and cannot be modified", {
            code: "STICKY_QUIZ_COMPLETION",
          });
        }
      }
      else if (!existing || completedAt !== undefined) {
        await pathRepository.upsertCompletion(learnerId, stepId, completedAt ?? now, method);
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

      const existing = beforeCompletions.find(entry => entry.stepId === stepId);
      if (existing?.method === "quiz") {
        throw new ConflictError("Quiz Completions are sticky and cannot be unticked", {
          code: "STICKY_QUIZ_COMPLETION",
        });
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

    async addStepResource(learnerId, stepId, input) {
      const created = await pathRepository.addResourceForLearner(learnerId, stepId, {
        title: input.title,
        url: input.url,
        kind: input.kind ?? "article",
      });
      if (!created) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      return {
        ...created,
        domain: extractDomain(created.url),
      };
    },

    async deleteStepResource(learnerId, stepId, resourceId) {
      const removed = await pathRepository.deleteResourceForLearner(learnerId, stepId, resourceId);
      if (!removed) {
        throw new NotFoundError(`Unknown resource "${resourceId}"`);
      }

      return { id: resourceId, deleted: true };
    },
  };
}
