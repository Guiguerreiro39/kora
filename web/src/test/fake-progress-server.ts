import { HttpResponse, http } from "msw";
import type { CompletionResult } from "@/shared/api/generated/models/completionResult";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import { badgesFor, progressFixture } from "@/test/fixtures/progress.fixture";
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

/** A tiny in-memory stand-in for the progress and completions API. */
export function installFakeProgressServer(initial: ProgressView = progressFixture) {
  const completed = new Map<string, string>();
  for (const phase of initial.phases) {
    for (const step of phase.steps) {
      if (step.completedAt) completed.set(step.id, step.completedAt);
    }
  }
  const knownIds = new Set(initial.phases.flatMap((phase) => phase.steps.map((step) => step.id)));
  const calls: FakeCall[] = [];
  const failures: Array<{ method: FakeCall["method"]; stepId?: string }> = [];
  const gates: Array<{ method: FakeCall["method"]; wait: Promise<void>; afterApply: boolean }> = [];

  function streakOf(allSteps: ProgressView["phases"][number]["steps"]) {
    const base = initial.streak;
    const thisWeek = base.weeks[base.weeks.length - 1];
    if (!thisWeek) return base;
    const thisWeekStart = `${thisWeek.weekStart}T00:00:00.000Z`;
    const countedThisWeek = allSteps.some((step) => {
      const at = step.completedAt;
      return at !== null && at >= thisWeekStart && at < base.weekClosesAt;
    });
    if (countedThisWeek === base.thisWeekCounted) {
      return {
        ...base,
        weeks: base.weeks.map((week, index) =>
          index === base.weeks.length - 1 ? { ...week, counted: countedThisWeek } : week,
        ),
      };
    }
    const current = countedThisWeek ? base.current + 1 : base.current;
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

  function view(): ProgressView {
    let current: ProgressView["current"] = null;
    const phases = initial.phases.map((phase) => {
      const steps = phase.steps.map((step) => ({
        ...step,
        completedAt: completed.get(step.id) ?? null,
      }));
      if (current === null) {
        const next = steps.find((step) => step.completedAt === null);
        if (next) current = { phaseId: phase.id, stepId: next.id };
      }
      return { ...phase, steps, done: steps.filter((step) => step.completedAt).length };
    });
    const allSteps = phases.flatMap((phase) => phase.steps);
    return {
      ...initial,
      phases: phases.map((phase) => ({ ...phase, isCurrent: phase.id === current?.phaseId })),
      totals: {
        ...initial.totals,
        done: allSteps.filter((step) => step.completedAt).length,
        xp: allSteps.reduce((sum, step) => sum + (step.completedAt ? step.xp : 0), 0),
      },
      current,
      streak: streakOf(allSteps),
      badges: badgesFor(phases, initial.badges),
    };
  }

  function newlyEarned(before: ProgressView, after: ProgressView): string[] {
    const had = new Set(before.badges.filter((badge) => badge.earnedAt).map((badge) => badge.id));
    return after.badges.filter((badge) => badge.earnedAt && !had.has(badge.id)).map((b) => b.id);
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
    if (!knownIds.has(stepId)) return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
    const before = view();
    if (method === "PUT") {
      const requested = (text ? JSON.parse(text) : {}).completedAt as string | undefined;
      if (requested || !completed.has(stepId)) {
        completed.set(stepId, requested ?? new Date().toISOString());
      }
    } else {
      completed.delete(stepId);
    }
    const after = view();
    const result: CompletionResult = {
      view: after,
      xpDelta: after.totals.xp - before.totals.xp,
      newlyEarnedBadgeIds: newlyEarned(before, after),
      streakChanged: false,
    };
    if (gate?.afterApply) await gate.wait;
    return HttpResponse.json(result);
  }

  server.use(
    ...BASES.flatMap((base) => [
      http.get(`${base}/api/v1/progress`, () => HttpResponse.json(view())),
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
    view,
    failNext(method: FakeCall["method"], stepId?: string) {
      failures.push({ method, stepId });
    },
    /** Hold the next request before the server applies it, or (afterApply) hold only its response. */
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
