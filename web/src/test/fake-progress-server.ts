import { HttpResponse, http } from "msw";
import type { CompletionResult } from "@/shared/api/generated/models/completionResult";
import type { PathListView } from "@/shared/api/generated/models/pathListView";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { StreakView } from "@/shared/api/generated/models/streakView";
import {
  badgesForChapters,
  progressFixture,
  zeroStreakFixture,
} from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server } from "@/test/msw-server";

const BASES = [
  "http://localhost:9999",
  "http://localhost:3000",
  "http://localhost:3001",
  "",
] as const;

export interface FakeCall {
  method: "PUT" | "DELETE";
  stepId: string;
  body: { completedAt?: string } | null;
}

/** Stateful in-memory MSW stand-in for Kora's multi-Path and completions API. */
export function installFakeProgressServer(
  initial: PathProgressView | readonly PathProgressView[] = [progressFixture],
) {
  const initialPaths: PathProgressView[] = Array.isArray(initial)
    ? [...initial]
    : [initial as PathProgressView];
  const completed = new Map<string, string>();
  const stepToPathId = new Map<string, string>();

  for (const pathView of initialPaths) {
    for (const chapter of pathView.chapters) {
      for (const step of chapter.steps) {
        stepToPathId.set(step.id, pathView.path.id);
        if (step.completedAt) {
          completed.set(step.id, step.completedAt);
        }
      }
    }
  }

  const calls: FakeCall[] = [];
  const failures: Array<{ method: FakeCall["method"]; stepId?: string }> = [];
  const gates: Array<{ method: FakeCall["method"]; wait: Promise<void>; afterApply: boolean }> = [];

  function baseStreak(): StreakView {
    return initialPaths[0]?.streak ?? zeroStreakFixture;
  }

  function deriveGlobalStreak(): StreakView {
    const base = baseStreak();
    const thisWeek = base.weeks[base.weeks.length - 1];
    if (!thisWeek) return base;
    const thisWeekStart = `${thisWeek.weekStart}T00:00:00.000Z`;
    const countedThisWeek = [...completed.values()].some(
      (at) => at >= thisWeekStart && at < base.weekClosesAt,
    );
    if (countedThisWeek === base.thisWeekCounted) {
      return {
        ...base,
        weeks: base.weeks.map((week, index) =>
          index === base.weeks.length - 1 ? { ...week, counted: countedThisWeek } : week,
        ),
      };
    }
    const current = countedThisWeek ? base.current + 1 : Math.max(0, base.current - 1);
    return {
      ...base,
      current,
      longest: Math.max(base.longest, current),
      thisWeekCounted: countedThisWeek,
      weeks: base.weeks.map((week, index) =>
        index === base.weeks.length - 1 ? { ...week, counted: countedThisWeek } : week,
      ),
    };
  }

  function computeLearnerTotals() {
    let xp = 0;
    let activePathCount = 0;
    let archivedPathCount = 0;
    for (const pathView of initialPaths) {
      if (pathView.path.status === "active") {
        activePathCount += 1;
      } else {
        archivedPathCount += 1;
      }
      for (const chapter of pathView.chapters) {
        for (const step of chapter.steps) {
          if (completed.has(step.id)) {
            xp += step.xp;
          }
        }
      }
    }
    return { xp, activePathCount, archivedPathCount };
  }

  function viewFor(pathId: string): PathProgressView | null {
    const template = initialPaths.find((p) => p.path.id === pathId);
    if (!template) return null;

    let current: PathProgressView["current"] = null;
    const chapters = template.chapters.map((chapter) => {
      const steps = chapter.steps.map((step) => {
        const at = completed.get(step.id) ?? null;
        return {
          ...step,
          completedAt: at,
          completionMethod: at ? (step.completionMethod ?? "manual") : null,
        };
      });
      if (current === null) {
        const next = steps.find((step) => step.completedAt === null);
        if (next) {
          current = { chapterId: chapter.id, stepId: next.id };
        }
      }
      return { ...chapter, steps, done: steps.filter((step) => step.completedAt !== null).length };
    });

    const allSteps = chapters.flatMap((chapter) => chapter.steps);
    const hydratedChapters = chapters.map((chapter) => ({
      ...chapter,
      isCurrent: chapter.id === current?.chapterId,
    }));

    return {
      ...template,
      chapters: hydratedChapters,
      totals: {
        xp: allSteps.reduce((sum, step) => sum + (step.completedAt ? step.xp : 0), 0),
        xpTotal: allSteps.reduce((sum, step) => sum + step.xp, 0),
        done: allSteps.filter((step) => step.completedAt !== null).length,
        total: allSteps.length,
      },
      learnerTotals: computeLearnerTotals(),
      current,
      streak: deriveGlobalStreak(),
      badges: badgesForChapters(hydratedChapters),
    };
  }

  function listView(statusFilter: string | null = "active"): PathListView {
    const effective = statusFilter ?? "active";
    const views = initialPaths
      .map((p) => viewFor(p.path.id))
      .filter((v): v is PathProgressView => v !== null);
    const filtered = effective === "all" ? views : views.filter((v) => v.path.status === effective);

    return {
      paths: filtered.map((v) => {
        const currentStep = v.current
          ? (v.chapters.flatMap((c) => c.steps).find((s) => s.id === v.current?.stepId)?.title ??
            null)
          : null;
        return {
          ...v.path,
          done: v.totals.done,
          total: v.totals.total,
          xp: v.totals.xp,
          xpTotal: v.totals.xpTotal,
          chapterCount: v.chapters.length,
          currentStepTitle: currentStep,
        };
      }),
      totals: computeLearnerTotals(),
      streak: deriveGlobalStreak(),
    };
  }

  function newlyEarned(before: PathProgressView, after: PathProgressView): string[] {
    const had = new Set(before.badges.filter((badge) => badge.earnedAt).map((badge) => badge.id));
    return after.badges
      .filter((badge) => badge.earnedAt && !had.has(badge.id))
      .map((badge) => badge.id);
  }

  async function handle(method: FakeCall["method"], request: Request, stepId: string) {
    const text = await request.text();
    calls.push({ method, stepId, body: text ? JSON.parse(text) : null });
    const gateIndex = gates.findIndex((entry) => entry.method === method);
    const gate = gateIndex >= 0 ? gates.splice(gateIndex, 1)[0] : undefined;
    if (gate && !gate.afterApply) await gate.wait;
    const failure = failures.findIndex(
      (entry) => entry.method === method && (entry.stepId === undefined || entry.stepId === stepId),
    );
    if (failure >= 0) {
      failures.splice(failure, 1);
      return honoErrorResponse(500, "INTERNAL", "boom");
    }
    const pathId = stepToPathId.get(stepId);
    if (!pathId) return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
    const before = viewFor(pathId);
    if (!before) return honoErrorResponse(404, "NOT_FOUND", "Unknown path");

    if (method === "PUT") {
      const requested = (text ? JSON.parse(text) : {}).completedAt as string | undefined;
      if (requested || !completed.has(stepId)) {
        completed.set(stepId, requested ?? new Date().toISOString());
      }
    } else {
      completed.delete(stepId);
    }

    const after = viewFor(pathId);
    if (!after) return honoErrorResponse(404, "NOT_FOUND", "Unknown path");

    const result: CompletionResult = {
      view: after,
      xpDelta: after.totals.xp - before.totals.xp,
      newlyEarnedBadgeIds: newlyEarned(before, after),
      streakChanged:
        after.streak.current !== before.streak.current ||
        after.streak.thisWeekCounted !== before.streak.thisWeekCounted,
    };
    if (gate?.afterApply) await gate.wait;
    return HttpResponse.json(result);
  }

  server.use(
    ...BASES.flatMap((base) => [
      http.get(`${base}/api/v1/paths`, ({ request }) => {
        const url = new URL(request.url, "http://localhost:9999");
        return HttpResponse.json(listView(url.searchParams.get("status")));
      }),
      http.get(`${base}/api/v1/paths/:pathId`, ({ params }) => {
        const found = viewFor(String(params.pathId));
        if (!found) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown path");
        }
        return HttpResponse.json(found);
      }),
      http.put(`${base}/api/v1/completions/:stepId`, ({ request, params }) =>
        handle("PUT", request, String(params.stepId)),
      ),
      http.delete(`${base}/api/v1/completions/:stepId`, ({ request, params }) =>
        handle("DELETE", request, String(params.stepId)),
      ),
    ]),
  );

  return {
    calls,
    view(pathId: string = initialPaths[0]?.path.id ?? "path-appsec") {
      const found = viewFor(pathId);
      if (!found) {
        throw new Error(`Unknown pathId ${pathId}`);
      }
      return found;
    },
    listView,
    failNext(method: FakeCall["method"], stepId?: string) {
      failures.push({ method, stepId });
    },
    holdNext(method: FakeCall["method"], options: { afterApply?: boolean } = {}) {
      let release!: () => void;
      const wait = new Promise<void>((resolve) => {
        release = resolve;
      });
      gates.push({ method, wait, afterApply: options.afterApply ?? false });
      return release;
    },
  };
}
