import { describe, expect, it } from "vitest";
import { applyTick, applyUntick } from "@/features/progress/model/optimistic";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import {
  completeProgressFixture,
  progressFixture,
  withSequentialLockState,
} from "@/test/fixtures/progress.fixture";

const AT = "2026-12-02T09:00:00.000Z";

function stepOf(view: PathProgressView, stepId: string) {
  const step = view.chapters
    .flatMap((chapter) => chapter.steps)
    .find((entry) => entry.id === stepId);
  if (!step) throw new Error(`missing ${stepId}`);
  return step;
}

describe("applyTick", () => {
  it("overrides unlocked quiz Step SSRF, unlocks XXE, and updates Path XP, Learner XP, and Streak", () => {
    const next = applyTick(progressFixture, "apprentice-ssrf", AT, "UTC", true);

    expect(stepOf(next, "apprentice-ssrf").completedAt).toBe(AT);
    expect(stepOf(next, "apprentice-ssrf").completionMethod).toBe("override");
    expect(stepOf(next, "apprentice-xxe").lockState).toBe("unlocked");
    expect(stepOf(next, "run-owasp-juice-shop").lockState).toBe("locked");
    expect(next.chapters[0].done).toBe(3);
    expect(next.totals).toEqual({ ...progressFixture.totals, done: 3, xp: 150 });
    expect(next.learnerTotals.xp).toBe(150);
    expect(next.current).toEqual({ chapterId: "ch-learn-attacks", stepId: "apprentice-xxe" });
    expect(next.chapters[0].isCurrent).toBe(true);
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
    applyTick(progressFixture, "apprentice-ssrf", AT, "UTC", true);
    expect(progressFixture).toEqual(snapshot);
  });

  it("keeps the stored date and totals when the Step is already done", () => {
    const next = applyTick(progressFixture, "apprentice-sql-injection", AT, "UTC", true);
    expect(next).toEqual(progressFixture);
  });

  it("refuses to tick a locked Step or a quiz Step without override", () => {
    expect(applyTick(progressFixture, "run-owasp-juice-shop", AT, "UTC", false)).toEqual(
      progressFixture,
    );
    expect(applyTick(progressFixture, "apprentice-ssrf", AT, "UTC", false)).toEqual(
      progressFixture,
    );
  });

  it("moves current into Chapter 2 and unlocks its first Step when the last Step of Chapter 1 is ticked", () => {
    const ch1 = progressFixture.chapters[0];
    const nearlyDone: PathProgressView = {
      ...progressFixture,
      chapters: withSequentialLockState(
        progressFixture.chapters.map((chapter) =>
          chapter.id !== ch1.id
            ? chapter
            : {
                ...chapter,
                done: chapter.steps.length - 1,
                steps: chapter.steps.map((step, index) => ({
                  ...step,
                  completedAt: index < chapter.steps.length - 1 ? "2026-11-19T12:00:00.000Z" : null,
                  completionMethod:
                    index < chapter.steps.length - 1 ? (step.completionMethod ?? "override") : null,
                })),
              },
        ),
      ),
    };
    const lastId = ch1.steps[ch1.steps.length - 1].id;

    const next = applyTick(nearlyDone, lastId, AT);

    expect(next.current).toEqual({
      chapterId: progressFixture.chapters[1].id,
      stepId: progressFixture.chapters[1].steps[0].id,
    });
    expect(stepOf(next, progressFixture.chapters[1].steps[0].id).lockState).toBe("unlocked");
    expect(next.chapters.map((chapter) => chapter.isCurrent)).toEqual([false, true]);
  });

  it("clears current when the final unticked Step is ticked", () => {
    const lastChapter =
      completeProgressFixture.chapters[completeProgressFixture.chapters.length - 1];
    const lastStep = lastChapter.steps[lastChapter.steps.length - 1];
    const almost = applyUntick(completeProgressFixture, lastStep.id);

    const next = applyTick(almost, lastStep.id, AT);

    expect(next.current).toBeNull();
    expect(next.chapters.every((chapter) => !chapter.isCurrent)).toBe(true);
    expect(next.totals.done).toBe(completeProgressFixture.totals.done);
  });

  it("returns the view unchanged for an unknown Step", () => {
    expect(applyTick(progressFixture, "nope", AT)).toEqual(progressFixture);
  });
});

describe("applyUntick", () => {
  it("restores the prior state after an override tick", () => {
    const ticked = applyTick(progressFixture, "apprentice-ssrf", AT, "UTC", true);
    expect(applyUntick(ticked, "apprentice-ssrf")).toEqual(progressFixture);
  });

  it("unticks an earlier overridden Step without cascade-deleting later Completions", () => {
    const withSsrfDone = applyTick(progressFixture, "apprentice-ssrf", AT, "UTC", true);
    const next = applyUntick(withSsrfDone, "apprentice-authentication");

    expect(stepOf(next, "apprentice-authentication").completedAt).toBeNull();
    expect(stepOf(next, "apprentice-authentication").lockState).toBe("unlocked");
    // Later completed Step stays completed and unlocked!
    expect(stepOf(next, "apprentice-ssrf").completedAt).toBe(AT);
    expect(stepOf(next, "apprentice-ssrf").lockState).toBe("unlocked");
    // Future uncompleted Step re-locks until the gap is filled
    expect(stepOf(next, "apprentice-xxe").lockState).toBe("locked");
    expect(next.current).toEqual({
      chapterId: "ch-learn-attacks",
      stepId: "apprentice-authentication",
    });
  });

  it("refuses to untick a sticky quiz Completion", () => {
    expect(applyUntick(progressFixture, "apprentice-sql-injection")).toEqual(progressFixture);
  });

  it("returns the view unchanged when the Step is not done", () => {
    expect(applyUntick(progressFixture, "apprentice-ssrf")).toEqual(progressFixture);
  });

  it("makes the Chapter of a re-opened Step current again after a complete Path", () => {
    const lastChapter =
      completeProgressFixture.chapters[completeProgressFixture.chapters.length - 1];
    const lastStep = lastChapter.steps[lastChapter.steps.length - 1];

    const next = applyUntick(completeProgressFixture, lastStep.id);

    expect(next.current).toEqual({ chapterId: lastChapter.id, stepId: lastStep.id });
    expect(next.chapters.map((chapter) => chapter.isCurrent)).toEqual([false, true]);
    expect(next.totals.done).toBe(completeProgressFixture.totals.done - 1);
  });

  it("does not mutate its input", () => {
    const snapshot = structuredClone(completeProgressFixture);
    applyUntick(completeProgressFixture, "apprentice-authentication");
    expect(completeProgressFixture).toEqual(snapshot);
  });
});

describe("applyTick & applyUntick streak", () => {
  it("leaves the Streak alone when this week already counts", () => {
    const already = applyTick(progressFixture, "apprentice-ssrf", AT, "UTC", true);
    const again = applyTick(already, "apprentice-xxe", AT, "UTC", true);
    expect(again.streak).toEqual(already.streak);
  });

  it("keeps this week counted when another Completion remains in the week", () => {
    const first = applyTick(progressFixture, "apprentice-ssrf", AT, "UTC", true);
    const second = applyTick(first, "apprentice-xxe", AT, "UTC", true);
    const next = applyUntick(second, "apprentice-ssrf");
    expect(next.streak).toEqual(second.streak);
    expect(next.streak.thisWeekCounted).toBe(true);
  });
});

describe("branching DAG optimistic derivation", () => {
  it("tracks activeFrontiers across parallel Branches, preserves momentum order, and unlocks convergence only via strict AND", async () => {
    const { branchingProgressFixture } = await import("@/test/fixtures/progress.fixture");

    // Initially: Frontend XSS (done=1, in-chapter momentum) ranks ahead of Backend SQLi (done=0)
    expect(branchingProgressFixture.activeFrontiers).toEqual([
      { chapterId: "ch-xss-defense", stepId: "step-csp-policy" },
      { chapterId: "ch-sqli-defense", stepId: "step-sqli-params" },
    ]);

    // Tick Backend SQLi step 1 MORE recently -> Backend SQLi takes top momentum spot (current)!
    const backendMoreRecent = applyTick(
      branchingProgressFixture,
      "step-sqli-params",
      "2026-12-03T10:00:00.000Z",
      "UTC",
      true,
    );
    expect(backendMoreRecent.activeFrontiers).toEqual([
      { chapterId: "ch-sqli-defense", stepId: "step-authz-checks" },
      { chapterId: "ch-xss-defense", stepId: "step-csp-policy" },
    ]);
    expect(backendMoreRecent.current).toEqual({
      chapterId: "ch-sqli-defense",
      stepId: "step-authz-checks",
    });

    // Complete ONLY Backend SQLi -> Capstone stays locked until Frontend XSS also finishes
    const afterBackendDone = applyTick(
      backendMoreRecent,
      "step-authz-checks",
      "2026-12-03T11:00:00.000Z",
    );
    const capstoneAfterOneBranch = afterBackendDone.chapters.find(
      (c) => c.id === "ch-security-capstone",
    );
    expect(capstoneAfterOneBranch?.lockState).toBe("locked");
    expect(stepOf(afterBackendDone, "step-capstone-audit").lockState).toBe("locked");

    // Complete Frontend XSS -> Capstone strictly unlocks AND becomes current!
    const afterBothDone = applyTick(
      afterBackendDone,
      "step-csp-policy",
      "2026-12-03T12:00:00.000Z",
    );
    const capstoneUnlocked = afterBothDone.chapters.find((c) => c.id === "ch-security-capstone");
    expect(capstoneUnlocked?.lockState).toBe("unlocked");
    expect(stepOf(afterBothDone, "step-capstone-audit").lockState).toBe("unlocked");
    expect(afterBothDone.current).toEqual({
      chapterId: "ch-security-capstone",
      stepId: "step-capstone-audit",
    });
  });

  it("preserves downstream Completions inside re-locked Branches when an upstream prerequisite Step is unticked", async () => {
    const { branchingProgressFixture } = await import("@/test/fixtures/progress.fixture");

    // ch-xss-defense has step-xss-encoding completed (override) and step-csp-policy unlocked.
    // Untick manual step-cookie-flags in root ch-http-basics:
    const afterUpstreamUntick = applyUntick(branchingProgressFixture, "step-cookie-flags");

    const xssChapter = afterUpstreamUntick.chapters.find((c) => c.id === "ch-xss-defense");
    const sqliChapter = afterUpstreamUntick.chapters.find((c) => c.id === "ch-sqli-defense");
    expect(xssChapter?.lockState).toBe("locked");
    expect(sqliChapter?.lockState).toBe("locked");

    // Downstream completed Step stays completed and unlocked; incomplete Steps re-lock
    expect(stepOf(afterUpstreamUntick, "step-xss-encoding").completedAt).not.toBeNull();
    expect(stepOf(afterUpstreamUntick, "step-xss-encoding").lockState).toBe("unlocked");
    expect(stepOf(afterUpstreamUntick, "step-csp-policy").lockState).toBe("locked");
    expect(stepOf(afterUpstreamUntick, "step-sqli-params").lockState).toBe("locked");
    expect(afterUpstreamUntick.activeFrontiers).toEqual([
      { chapterId: "ch-http-basics", stepId: "step-cookie-flags" },
    ]);
  });
});
