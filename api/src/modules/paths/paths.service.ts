import type { Logger } from "pino";
import type {
  HomeView,
  LearnerTotals,
  PathListView,
  PathProgressView,
  PathStatus,
  ResourceView,
  StepDetailView,
  StreakView,
} from "./domain/types";
import type { PathRepository } from "./paths.repository";
import type { UrlReachabilityPort } from "@/core/ports/url-reachability.port";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import { isSafeHttpsUrl } from "@/core/ports/url-reachability.port";
import { DEFAULT_TIME_ZONE } from "@/core/timezone";
import { derivePathList, derivePathProgress, deriveProgressDelta, deriveStepDetail, extractDomain } from "./domain/derive";
import { deriveHomeView } from "./domain/home";

const MANUAL_RESOURCE_ENRICHMENT_TIMEOUT_MS = 3000;

function isVideoResourceUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const segments = parsed.pathname.split("/").filter(Boolean);

    if (host === "youtu.be") {
      return segments.length >= 1;
    }
    if (
      host === "youtube.com"
      || host === "m.youtube.com"
      || host === "music.youtube.com"
      || host === "youtube-nocookie.com"
    ) {
      if (parsed.pathname === "/watch" || parsed.pathname === "/watch/") {
        return Boolean(parsed.searchParams.get("v")?.trim());
      }
      return (
        segments.length >= 2
        && (segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live")
      );
    }
    if (host === "vimeo.com") {
      return segments.length >= 1 && /^\d+$/.test(segments[segments.length - 1] ?? "");
    }
    if (host === "player.vimeo.com") {
      return (
        segments.length >= 2
        && segments[0] === "video"
        && /^\d+$/.test(segments[1] ?? "")
      );
    }
    return false;
  }
  catch {
    return false;
  }
}

export interface PathsServiceDeps {
  pathRepository: PathRepository;
  urlReachability?: UrlReachabilityPort;
  logger?: Logger;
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
  getHome: (
    learnerId: string,
    now: Date,
    timeZone?: string,
  ) => Promise<HomeView>;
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
    async getHome(learnerId, now, timeZone = DEFAULT_TIME_ZONE) {
      const [allPaths, allCompletions, activity] = await Promise.all([
        pathRepository.listByLearner(learnerId),
        pathRepository.listCompletionsByLearner(learnerId),
        pathRepository.listLearnerActivityTimestamps(learnerId),
      ]);
      return deriveHomeView(allPaths, allCompletions, activity, now, timeZone);
    },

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
        const applied = await pathRepository.upsertCompletion(learnerId, stepId, completedAt ?? now, method);
        if (!applied && completedAt !== undefined) {
          throw new ConflictError("Quiz Completions are sticky and cannot be modified", {
            code: "STICKY_QUIZ_COMPLETION",
          });
        }
      }

      const afterCompletions = await pathRepository.listCompletionsByLearner(learnerId);
      const after = derivePathProgress(targetPath, allPaths, afterCompletions, now, timeZone);

      return { view: after, ...deriveProgressDelta(before, after) };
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
      if (afterCompletions.some(entry => entry.stepId === stepId && entry.method === "quiz")) {
        throw new ConflictError("Quiz Completions are sticky and cannot be unticked", {
          code: "STICKY_QUIZ_COMPLETION",
        });
      }
      const after = derivePathProgress(targetPath, allPaths, afterCompletions, now, timeZone);

      return { view: after, ...deriveProgressDelta(before, after) };
    },

    async addStepResource(learnerId, stepId, input) {
      const ownership = await pathRepository.findStepForLearner(learnerId, stepId);
      if (!ownership) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      const resolvedKind = input.kind ?? (isVideoResourceUrl(input.url) ? "video" : "article");
      let ogImageUrl: string | null = null;
      if (deps.urlReachability) {
        try {
          const meta = await deps.urlReachability.extractMetadata(input.url, {
            signal: AbortSignal.timeout(MANUAL_RESOURCE_ENRICHMENT_TIMEOUT_MS),
          });
          if (meta.ogImageUrl && isSafeHttpsUrl(meta.ogImageUrl)) {
            ogImageUrl = meta.ogImageUrl;
          }
        }
        catch (err) {
          deps.logger?.debug({ err, url: input.url }, "Best-effort resource metadata extraction failed");
        }
      }

      const created = await pathRepository.addResourceForLearner(learnerId, stepId, {
        title: input.title,
        url: input.url,
        kind: resolvedKind,
        ogImageUrl,
      });
      if (!created) {
        throw new NotFoundError(`Unknown step "${stepId}"`);
      }

      return {
        ...created,
        domain: extractDomain(created.url),
        ogImageUrl: created.ogImageUrl ?? null,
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
