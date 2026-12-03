import { describe, expect, it } from "vitest";
import { applyTick, applyUntick } from "@/features/progress/model/optimistic";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import { completeProgressFixture, progressFixture } from "@/test/fixtures/progress.fixture";

const AT = "2026-12-02T09:00:00.000Z";

function stepOf(view: PathProgressView, stepId: string) {
  const step = view.chapters
    .flatMap((chapter) => chapter.steps)
    .find((entry) => entry.id === stepId);
  if (!step) throw new Error(`missing ${stepId}`);
  return step;
}

describe("applyTick", () => {
  it("ticks SSRF and advances current to XXE while updating Path XP, Learner XP, and Streak", () => {
    const next = applyTick(progressFixture, "apprentice-ssrf", AT);

    expect(stepOf(next, "apprentice-ssrf").completedAt).toBe(AT);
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
    applyTick(progressFixture, "apprentice-ssrf", AT);
    expect(progressFixture).toEqual(snapshot);
  });

  it("keeps the stored date and totals when the Step is already done", () => {
    const next = applyTick(progressFixture, "apprentice-sql-injection", AT);
    expect(next).toEqual(progressFixture);
  });

  it("ticks out of order without moving current", () => {
    const next = applyTick(progressFixture, "run-owasp-juice-shop", AT);

    expect(stepOf(next, "run-owasp-juice-shop").completedAt).toBe(AT);
    expect(next.totals).toEqual({ ...progressFixture.totals, done: 3, xp: 150 });
    expect(next.chapters[0].done).toBe(3);
    expect(next.current).toEqual({ chapterId: "ch-learn-attacks", stepId: "apprentice-ssrf" });
  });

  it("moves current into Chapter 2 when the last Step of Chapter 1 is ticked", () => {
    const ch1 = progressFixture.chapters[0];
    const nearlyDone: PathProgressView = {
      ...progressFixture,
      chapters: progressFixture.chapters.map((chapter) =>
        chapter.id !== ch1.id
          ? chapter
          : {
              ...chapter,
              done: chapter.steps.length - 1,
              steps: chapter.steps.map((step, index) => ({
                ...step,
                completedAt: index < chapter.steps.length - 1 ? "2026-11-19T12:00:00.000Z" : null,
              })),
            },
      ),
    };
    const lastId = ch1.steps[ch1.steps.length - 1].id;

    const next = applyTick(nearlyDone, lastId, AT);

    expect(next.current).toEqual({
      chapterId: progressFixture.chapters[1].id,
      stepId: progressFixture.chapters[1].steps[0].id,
    });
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
  it("restores the prior state after a tick", () => {
    const ticked = applyTick(progressFixture, "apprentice-ssrf", AT);
    expect(applyUntick(ticked, "apprentice-ssrf")).toEqual(progressFixture);
  });

  it("unticks an earlier Step out of order and moves current back to it", () => {
    const next = applyUntick(progressFixture, "apprentice-authentication");

    expect(stepOf(next, "apprentice-authentication").completedAt).toBeNull();
    expect(next.chapters[0].done).toBe(1);
    expect(next.totals).toEqual({ ...progressFixture.totals, done: 1, xp: 50 });
    expect(next.learnerTotals.xp).toBe(50);
    expect(next.current).toEqual({
      chapterId: "ch-learn-attacks",
      stepId: "apprentice-authentication",
    });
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
    applyUntick(completeProgressFixture, "apprentice-sql-injection");
    expect(completeProgressFixture).toEqual(snapshot);
  });
});

describe("applyTick & applyUntick streak", () => {
  it("leaves the Streak alone when this week already counts", () => {
    const already = applyTick(progressFixture, "apprentice-ssrf", AT);
    const again = applyTick(already, "apprentice-xxe", AT);
    expect(again.streak).toEqual(already.streak);
  });

  it("keeps this week counted when another Completion remains in the week", () => {
    const first = applyTick(progressFixture, "apprentice-ssrf", AT);
    const second = applyTick(first, "apprentice-xxe", AT);
    const next = applyUntick(second, "apprentice-ssrf");
    expect(next.streak).toEqual(second.streak);
    expect(next.streak.thisWeekCounted).toBe(true);
  });
});
