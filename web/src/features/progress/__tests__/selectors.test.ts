import { describe, expect, it } from "vitest";
import {
  isEmptyHome,
  isRoadmapComplete,
  selectCurrentPhase,
  selectCurrentStep,
  selectFirstStep,
  selectPhaseLede,
  selectRemainingInPhaseLabel,
  selectThenSteps,
} from "@/features/progress/model/selectors";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { progressFixture } from "@/test/fixtures/progress.fixture";

function withCurrent(stepId: string, extras: Partial<ProgressView> = {}): ProgressView {
  const phase = progressFixture.phases.find((p) => p.steps.some((s) => s.id === stepId));
  if (!phase) throw new Error(`unknown step ${stepId}`);
  return {
    ...progressFixture,
    current: { phaseId: phase.id, stepId },
    ...extras,
  };
}

function clearCompletions(progress: ProgressView): ProgressView {
  return {
    ...progress,
    totals: { xp: 0, done: 0, total: progress.totals.total },
    current: {
      phaseId: progress.phases[0].id,
      stepId: progress.phases[0].steps[0].id,
    },
    phases: progress.phases.map((phase, index) => ({
      ...phase,
      done: 0,
      isCurrent: index === 0,
      steps: phase.steps.map((step) => ({ ...step, completedAt: null })),
    })),
  };
}

const OUT_OF_ORDER_DONE_IDS = [
  "apprentice-sql-injection",
  "apprentice-authentication",
  "apprentice-path-traversal",
  "apprentice-os-command-injection",
  "apprentice-business-logic",
  "apprentice-information-disclosure",
  "apprentice-access-control",
  "apprentice-file-upload",
  "apprentice-xxe",
  "apprentice-xss",
] as const;

/** Steps 1–8, 10 and 11 are ticked; current is still Step 9 (first unticked). */
function withOutOfOrderTicks(): ProgressView {
  const doneIds = new Set<string>(OUT_OF_ORDER_DONE_IDS);
  return {
    ...progressFixture,
    totals: {
      ...progressFixture.totals,
      done: doneIds.size,
      xp: doneIds.size * 50,
    },
    current: { phaseId: "p1-learn-the-attacks", stepId: "apprentice-ssrf" },
    phases: progressFixture.phases.map((phase) =>
      phase.id !== "p1-learn-the-attacks"
        ? phase
        : {
            ...phase,
            done: doneIds.size,
            isCurrent: true,
            steps: phase.steps.map((step) => ({
              ...step,
              completedAt: doneIds.has(step.id) ? "2026-11-19T12:00:00.000Z" : null,
            })),
          },
    ),
  };
}

describe("progress home selectors", () => {
  it("detects the empty Home (no Completions)", () => {
    expect(isEmptyHome(progressFixture)).toBe(false);
    expect(isEmptyHome(clearCompletions(progressFixture))).toBe(true);
  });

  it("detects a complete Roadmap when current is null", () => {
    expect(isRoadmapComplete(progressFixture)).toBe(false);
    expect(isRoadmapComplete({ ...progressFixture, current: null })).toBe(true);
  });

  it("selects the current Phase and Step from the mockup fixture", () => {
    const phase = selectCurrentPhase(progressFixture);
    const step = selectCurrentStep(progressFixture);
    expect(phase?.id).toBe("p1-learn-the-attacks");
    expect(phase?.title).toBe("Learn the attacks");
    expect(phase?.number).toBe(1);
    expect(phase?.done).toBe(8);
    expect(phase?.total).toBe(28);
    expect(step?.id).toBe("apprentice-ssrf");
    expect(step?.title).toBe("Apprentice labs: SSRF");
    expect(step?.number).toBe(9);
    expect(step?.xp).toBe(50);
  });

  it("builds the Phase lede as 'Phase 1 of 4, months 0 to 3'", () => {
    expect(selectPhaseLede(progressFixture)).toBe("Phase 1 of 4, months 0 to 3");
  });

  it("returns the next 3 Steps after the current Step", () => {
    const then = selectThenSteps(progressFixture);
    expect(then.map((s: StepView) => s.id)).toEqual([
      "apprentice-xxe",
      "apprentice-xss",
      "apprentice-csrf",
    ]);
    expect(then.map((s) => s.number)).toEqual([10, 11, 12]);
  });

  it("labels remaining work after the current Step as '19 left in phase 1'", () => {
    expect(selectRemainingInPhaseLabel(progressFixture)).toBe("19 left in phase 1");
  });

  it("selects Step 1 for the empty Home", () => {
    const first = selectFirstStep(progressFixture);
    expect(first?.id).toBe("apprentice-sql-injection");
    expect(first?.title).toBe("Apprentice labs: SQL injection");
    expect(first?.xp).toBe(50);
    expect(first?.resources[0]?.title).toBe("SQL injection");
  });

  it("returns an empty Then list and no remaining label when the Roadmap is complete", () => {
    const complete: ProgressView = { ...progressFixture, current: null };
    expect(selectThenSteps(complete)).toEqual([]);
    expect(selectRemainingInPhaseLabel(complete)).toBeNull();
    expect(selectCurrentPhase(complete)).toBeNull();
    expect(selectCurrentStep(complete)).toBeNull();
    expect(selectPhaseLede(complete)).toBeNull();
  });

  it("takes Then Steps from the next Phase when fewer than 3 remain in the current Phase", () => {
    const lastInPhase1 = progressFixture.phases[0].steps.at(-1);
    if (!lastInPhase1) throw new Error("missing last step");
    const view = withCurrent(lastInPhase1.id);
    const then = selectThenSteps(view);
    expect(then).toHaveLength(3);
    expect(then[0]?.id).toBe(progressFixture.phases[1].steps[0].id);
  });

  it("skips ticked Steps in Then and labels leftovers as phase.total - phase.done - 1", () => {
    const view = withOutOfOrderTicks();
    // 28 - 10 - 1 = 17 (steps 1–8, 10 and 11 done; current is 9)
    expect(view.phases[0]?.done).toBe(10);
    expect(selectThenSteps(view).map((s) => s.id)).toEqual([
      "apprentice-csrf",
      "apprentice-clickjacking",
      "apprentice-cors",
    ]);
    expect(selectThenSteps(view).every((s) => s.completedAt === null)).toBe(true);
    expect(selectRemainingInPhaseLabel(view)).toBe("17 left in phase 1");
  });

  it("labels the last unticked Step in a Phase as 'last step in phase N'", () => {
    const phase = progressFixture.phases[0];
    const current = phase.steps[0];
    const view: ProgressView = {
      ...progressFixture,
      current: { phaseId: phase.id, stepId: current.id },
      phases: progressFixture.phases.map((item) =>
        item.id !== phase.id
          ? item
          : {
              ...item,
              done: item.total - 1,
              steps: item.steps.map((step) => ({
                ...step,
                completedAt: step.id === current.id ? null : "2026-11-19T12:00:00.000Z",
              })),
            },
      ),
    };
    expect(selectRemainingInPhaseLabel(view)).toBe("last step in phase 1");
  });
});
