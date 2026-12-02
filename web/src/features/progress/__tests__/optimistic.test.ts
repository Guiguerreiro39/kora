import { describe, expect, it } from "vitest";
import { applyTick, applyUntick } from "@/features/progress/model/optimistic";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import { completeProgressFixture, progressFixture } from "@/test/fixtures/progress.fixture";

const AT = "2026-12-02T09:00:00.000Z";

function stepOf(view: ProgressView, stepId: string) {
  const step = view.phases.flatMap((phase) => phase.steps).find((entry) => entry.id === stepId);
  if (!step) throw new Error(`missing ${stepId}`);
  return step;
}

function allDone(view: ProgressView): ProgressView {
  const done = view.phases.map((phase) => ({
    ...phase,
    isCurrent: false,
    done: phase.steps.length,
    steps: phase.steps.map((step) => ({ ...step, completedAt: "2026-11-19T12:00:00.000Z" })),
  }));
  const steps = done.flatMap((phase) => phase.steps);
  return {
    ...view,
    phases: done,
    current: null,
    totals: { ...view.totals, done: steps.length, xp: steps.reduce((sum, s) => sum + s.xp, 0) },
  };
}

describe("applyTick", () => {
  it("ticks Step 9 on the mockup state and moves current to Step 10", () => {
    const next = applyTick(progressFixture, "apprentice-ssrf", AT);

    expect(stepOf(next, "apprentice-ssrf").completedAt).toBe(AT);
    expect(next.phases[0].done).toBe(9);
    expect(next.totals).toEqual({ ...progressFixture.totals, done: 9, xp: 450 });
    expect(next.current).toEqual({ phaseId: "p1-learn-the-attacks", stepId: "apprentice-xxe" });
    expect(next.phases[0].isCurrent).toBe(true);
    expect(next.streak).toEqual({
      ...progressFixture.streak,
      current: 5,
      longest: 5,
      thisWeekCounted: true,
      weeks: progressFixture.streak.weeks.map((week, index) =>
        index === progressFixture.streak.weeks.length - 1 ? { ...week, counted: true } : week,
      ),
    });
  });

  it("does not mutate its input", () => {
    const snapshot = structuredClone(progressFixture);
    applyTick(progressFixture, "apprentice-ssrf", AT);
    expect(progressFixture).toEqual(snapshot);
  });

  it("keeps the stored date and the totals when the Step is already done", () => {
    const next = applyTick(progressFixture, "apprentice-sql-injection", AT);
    expect(next).toEqual(progressFixture);
  });

  it("ticks out of order without moving current", () => {
    const next = applyTick(progressFixture, "apprentice-csrf", AT);

    expect(stepOf(next, "apprentice-csrf").completedAt).toBe(AT);
    expect(next.totals).toEqual({ ...progressFixture.totals, done: 9, xp: 450 });
    expect(next.phases[0].done).toBe(9);
    expect(next.current).toEqual({ phaseId: "p1-learn-the-attacks", stepId: "apprentice-ssrf" });
  });

  it("moves current into the next Phase when the last Step of a Phase is ticked", () => {
    const phase1 = progressFixture.phases[0];
    const nearlyDone: ProgressView = {
      ...progressFixture,
      phases: progressFixture.phases.map((phase) =>
        phase.id !== phase1.id
          ? phase
          : {
              ...phase,
              done: phase.steps.length - 1,
              steps: phase.steps.map((step, index) => ({
                ...step,
                completedAt: index < phase.steps.length - 1 ? "2026-11-19T12:00:00.000Z" : null,
              })),
            },
      ),
    };
    const lastId = phase1.steps[phase1.steps.length - 1].id;

    const next = applyTick(nearlyDone, lastId, AT);

    expect(next.current?.phaseId).toBe(progressFixture.phases[1].id);
    expect(next.current?.stepId).toBe(progressFixture.phases[1].steps[0].id);
    expect(next.phases.map((phase) => phase.isCurrent)).toEqual([false, true, false, false]);
  });

  it("clears current when the last unticked Step is ticked", () => {
    const base = allDone(progressFixture);
    const lastPhase = base.phases[base.phases.length - 1];
    const lastStep = lastPhase.steps[lastPhase.steps.length - 1];
    const almost = applyUntick(base, lastStep.id);

    const next = applyTick(almost, lastStep.id, AT);

    expect(next.current).toBeNull();
    expect(next.phases.every((phase) => !phase.isCurrent)).toBe(true);
    expect(next.totals.done).toBe(base.totals.done);
  });

  it("returns the view unchanged for an unknown Step", () => {
    expect(applyTick(progressFixture, "nope", AT)).toEqual(progressFixture);
  });
});

describe("applyUntick", () => {
  it("restores the mockup state after a tick", () => {
    const ticked = applyTick(progressFixture, "apprentice-ssrf", AT);
    expect(applyUntick(ticked, "apprentice-ssrf")).toEqual(progressFixture);
  });

  it("unticks an earlier Step out of order and moves current back to it", () => {
    const next = applyUntick(progressFixture, "apprentice-path-traversal");

    expect(stepOf(next, "apprentice-path-traversal").completedAt).toBeNull();
    expect(next.phases[0].done).toBe(7);
    expect(next.totals).toEqual({ ...progressFixture.totals, done: 7, xp: 350 });
    expect(next.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: "apprentice-path-traversal",
    });
  });

  it("returns the view unchanged when the Step is not done", () => {
    expect(applyUntick(progressFixture, "apprentice-ssrf")).toEqual(progressFixture);
  });

  it("makes the Phase of a re-opened Step current again after a complete Roadmap", () => {
    const base = allDone(progressFixture);
    const lastPhase = base.phases[base.phases.length - 1];
    const lastStep = lastPhase.steps[lastPhase.steps.length - 1];

    const next = applyUntick(base, lastStep.id);

    expect(next.current).toEqual({ phaseId: lastPhase.id, stepId: lastStep.id });
    expect(next.phases.map((phase) => phase.isCurrent)).toEqual([false, false, false, true]);
    expect(next.totals.done).toBe(base.totals.done - 1);
  });

  it("does not mutate its input", () => {
    const snapshot = structuredClone(completeProgressFixture);
    applyUntick(completeProgressFixture, "apprentice-sql-injection");
    expect(completeProgressFixture).toEqual(snapshot);
  });
});

describe("applyTick streak", () => {
  it("leaves the Streak alone when this week already counts", () => {
    const already = applyTick(progressFixture, "apprentice-ssrf", AT);
    const again = applyTick(already, "apprentice-xxe", AT);
    expect(again.streak).toEqual(already.streak);
  });

  it("starts a Streak at 1 when no recent week counted", () => {
    const broken = {
      ...progressFixture,
      streak: {
        ...progressFixture.streak,
        current: 0,
        thisWeekCounted: false,
        weeks: progressFixture.streak.weeks.map((week, index) => ({
          ...week,
          counted: index === 4,
        })),
      },
    };
    const next = applyTick(broken, "apprentice-ssrf", AT);
    expect(next.streak.current).toBe(1);
    expect(next.streak.thisWeekCounted).toBe(true);
    expect(next.streak.longest).toBe(4);
  });
});

describe("applyUntick streak", () => {
  it("restores the Streak when the last Completion of this week is removed", () => {
    const ticked = applyTick(progressFixture, "apprentice-ssrf", AT);
    expect(applyUntick(ticked, "apprentice-ssrf").streak).toEqual(progressFixture.streak);
  });

  it("keeps this week counted when another Completion remains in the week", () => {
    const first = applyTick(progressFixture, "apprentice-ssrf", AT);
    const second = applyTick(first, "apprentice-xxe", AT);
    const next = applyUntick(second, "apprentice-ssrf");
    expect(next.streak).toEqual(second.streak);
    expect(next.streak.thisWeekCounted).toBe(true);
  });
});
