import { describe, expect, it } from "vitest";
import {
  isChapterReached,
  isEmptyHome,
  isPathComplete,
  selectChapterLede,
  selectCurrentChapter,
  selectCurrentStep,
  selectFirstStep,
  selectRemainingChapterXp,
  selectRemainingInChapterLabel,
  selectThenSteps,
} from "@/features/progress/model/selectors";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { emptyProgressFixture, progressFixture } from "@/test/fixtures/progress.fixture";

function withCurrent(stepId: string, extras: Partial<PathProgressView> = {}): PathProgressView {
  const chapter = progressFixture.chapters.find((c) => c.steps.some((s) => s.id === stepId));
  if (!chapter) throw new Error(`unknown step ${stepId}`);
  return {
    ...progressFixture,
    current: { chapterId: chapter.id, stepId },
    ...extras,
  };
}

describe("progress selectors", () => {
  it("detects empty Home (no Completions)", () => {
    expect(isEmptyHome(progressFixture)).toBe(false);
    expect(isEmptyHome(emptyProgressFixture)).toBe(true);
  });

  it("detects a complete Path when current is null", () => {
    expect(isPathComplete(progressFixture)).toBe(false);
    expect(isPathComplete({ ...progressFixture, current: null })).toBe(true);
  });

  it("selects the current Chapter and Step from the Path fixture", () => {
    const chapter = selectCurrentChapter(progressFixture);
    const step = selectCurrentStep(progressFixture);
    expect(chapter?.id).toBe("ch-learn-attacks");
    expect(chapter?.title).toBe("Learn the attacks");
    expect(chapter?.number).toBe(1);
    expect(chapter?.done).toBe(2);
    expect(chapter?.total).toBe(5);
    expect(step?.id).toBe("apprentice-ssrf");
    expect(step?.title).toBe("Apprentice labs: SSRF");
    expect(step?.number).toBe(3);
    expect(step?.xp).toBe(50);
  });

  it("builds the Chapter lede with position and description", () => {
    expect(selectChapterLede(progressFixture)).toBe(
      "Chapter 1 of 2 — Months 0 to 3 — Master core OWASP web vulnerabilities through hands-on labs.",
    );
  });

  it("returns the next 3 Steps after the current Step across Chapter boundaries", () => {
    const then = selectThenSteps(progressFixture);
    expect(then.map((s: StepView) => s.id)).toEqual([
      "apprentice-xxe",
      "run-owasp-juice-shop",
      "pass-bscp-exam",
    ]);
  });

  it("labels remaining work after the current Step as '2 left in Chapter 1'", () => {
    expect(selectRemainingInChapterLabel(progressFixture)).toBe("2 left in Chapter 1");
  });

  it("selects Step 1 for the empty Home", () => {
    const first = selectFirstStep(progressFixture);
    expect(first?.id).toBe("apprentice-sql-injection");
    expect(first?.title).toBe("Apprentice labs: SQL injection");
    expect(first?.xp).toBe(50);
    expect(first?.resources[0]?.title).toBe("SQL injection");
  });

  it("returns empty results when the Path is complete", () => {
    const complete: PathProgressView = { ...progressFixture, current: null };
    expect(selectThenSteps(complete)).toEqual([]);
    expect(selectRemainingInChapterLabel(complete)).toBeNull();
    expect(selectCurrentChapter(complete)).toBeNull();
    expect(selectCurrentStep(complete)).toBeNull();
    expect(selectChapterLede(complete)).toBeNull();
  });

  it("takes Then Steps from the next Chapter when at the end of Chapter 1", () => {
    const lastInCh1 = progressFixture.chapters[0].steps.at(-1);
    if (!lastInCh1) throw new Error("missing last step");
    const view = withCurrent(lastInCh1.id);
    const then = selectThenSteps(view);
    expect(then.map((s) => s.id)).toEqual(["pass-bscp-exam", "write-first-semgrep-rules"]);
  });

  it("labels the last unticked Step in a Chapter as 'last Step in Chapter N'", () => {
    const chapter = progressFixture.chapters[0];
    const current = chapter.steps[0];
    const view: PathProgressView = {
      ...progressFixture,
      current: { chapterId: chapter.id, stepId: current.id },
      chapters: progressFixture.chapters.map((item) =>
        item.id !== chapter.id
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
    expect(selectRemainingInChapterLabel(view)).toBe("last Step in Chapter 1");
  });

  it("reports chapter reachability based on unlocked, completed, or already-summarized steps", () => {
    const ch1 = progressFixture.chapters[0];
    const ch2 = progressFixture.chapters[1];
    expect(isChapterReached(ch1)).toBe(true);
    expect(isChapterReached(ch2)).toBe(false);

    // Chapter 2 becomes reached once its first Step unlocks
    expect(
      isChapterReached({
        ...ch2,
        steps: ch2.steps.map((step, index) =>
          index === 0 ? { ...step, lockState: "unlocked" } : step,
        ),
      }),
    ).toBe(true);

    // A chapter with an existing generated summary remains accessible
    expect(
      isChapterReached({
        ...ch2,
        summaryGeneratedAt: "2026-12-01T00:00:00.000Z",
      }),
    ).toBe(true);

    // Fresh Path: Chapter 1 is reached (Step 1 unlocked), Chapter 2 is unreached
    expect(isChapterReached(emptyProgressFixture.chapters[0])).toBe(true);
    expect(isChapterReached(emptyProgressFixture.chapters[1])).toBe(false);
  });

  it("sums remaining XP for uncompleted Steps in a Chapter", () => {
    expect(selectRemainingChapterXp(progressFixture.chapters[0])).toBe(150);
    expect(selectRemainingChapterXp(progressFixture.chapters[1])).toBe(350);
  });
});
