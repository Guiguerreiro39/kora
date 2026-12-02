import type { StepId } from "@/modules/progress/domain/roadmap";
import type { Completion } from "@/modules/progress/domain/types";
import { readFileSync } from "node:fs";

import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { deriveProgress } from "@/modules/progress/domain/derive";
import { parseRoadmap } from "@/modules/progress/domain/roadmap";
import { addWeeks } from "@/modules/progress/domain/week";

const fixturePath = path.join(import.meta.dirname, "__fixtures__", "valid-roadmap.json");
const roadmap = parseRoadmap(JSON.parse(readFileSync(fixturePath, "utf8")));

const realRoadmapPath = path.join(import.meta.dirname, "../../../../roadmap.json");
const realRoadmap = parseRoadmap(JSON.parse(readFileSync(realRoadmapPath, "utf8")));

const now = new Date("2026-12-01T12:00:00.000Z");
const completedAt = new Date("2026-01-15T10:00:00.000Z");
const completedAtIso = "2026-01-15T10:00:00.000Z";

function complete(stepIds: StepId[], unknownIds: string[] = []): Completion[] {
  return [
    ...stepIds.map(stepId => ({ stepId, completedAt })),
    ...unknownIds.map(stepId => ({ stepId: stepId as StepId, completedAt })),
  ];
}

describe("deriveProgress", () => {
  it("with no completions, totals are 0, current is Phase 1 Step 1, and every Phase is 0/n", () => {
    const view = deriveProgress(roadmap, [], now);

    expect(view).toEqual({
      phases: [
        {
          id: "p1-alpha",
          number: 1,
          title: "Phase 1: Alpha",
          months: "Months 0-3",
          xpTotal: 250,
          done: 0,
          total: 2,
          isCurrent: true,
          steps: [
            {
              id: "alpha-one",
              number: 1,
              title: "Alpha step one",
              xp: 100,
              resources: [
                {
                  title: "OWASP Cheat Sheet Series",
                  url: "https://cheatsheetseries.owasp.org/",
                  domain: "cheatsheetseries.owasp.org",
                },
              ],
              completedAt: null,
            },
            {
              id: "alpha-two",
              number: 2,
              title: "Alpha step two",
              xp: 150,
              resources: [],
              completedAt: null,
            },
          ],
        },
        {
          id: "p2-beta",
          number: 2,
          title: "Phase 2: Beta",
          months: "Months 4-6",
          xpTotal: 200,
          done: 0,
          total: 1,
          isCurrent: false,
          steps: [
            {
              id: "beta-one",
              number: 1,
              title: "Beta step one",
              xp: 200,
              resources: [
                {
                  title: "PortSwigger Web Security Academy",
                  url: "https://portswigger.net/web-security",
                  domain: "portswigger.net",
                },
              ],
              completedAt: null,
            },
          ],
        },
      ],
      totals: { xp: 0, done: 0, total: 3 },
      current: { phaseId: "p1-alpha", stepId: "alpha-one" },
      streak: {
        current: 0,
        longest: 0,
        thisWeekCounted: false,
        weekClosesAt: "2026-12-07T00:00:00.000Z",
        weeks: Array.from({ length: 12 }, (_, i) => ({ weekStart: addWeeks("2026-09-14", i), counted: false })),
      },
      badges: [
        {
          id: "first-step",
          name: "First Step",
          description: "Complete your first step.",
          glyph: "flag",
          rule: { kind: "firstCompletion" },
          ruleLabel: "Unlocks when you complete your first Step.",
          earnedAt: null,
          progress: null,
        },
        {
          id: "phase-alpha",
          name: "Phase Alpha",
          description: "Complete every step in Phase Alpha.",
          glyph: "numeral",
          rule: { kind: "phaseComplete", phaseId: "p1-alpha" },
          ruleLabel: "Unlocks when you complete all 2 Steps in phase 1.",
          earnedAt: null,
          progress: { done: 0, total: 2 },
        },
      ],
    });
  });

  it.each([
    {
      label: "the first Phase 1 Step done uses the file XP, advances current, and updates Phase progress",
      stepIds: [roadmap.phases[0].steps[0].id],
      unknownIds: [] as string[],
      expected: {
        totals: { xp: 100, done: 1, total: 3 },
        current: { phaseId: "p1-alpha", stepId: "alpha-two" },
        phase0: { done: 1, total: 2, isCurrent: true, completedAt: [completedAtIso, null] },
        phase1: { done: 0, total: 1, isCurrent: false },
        badgeEarnedAt: null,
        badgeProgress: { done: 1, total: 2 },
      },
    },
    {
      label: "an unknown stepId is ignored without throwing",
      stepIds: [roadmap.phases[0].steps[0].id],
      unknownIds: ["not-in-the-roadmap"],
      expected: {
        totals: { xp: 100, done: 1, total: 3 },
        current: { phaseId: "p1-alpha", stepId: "alpha-two" },
        phase0: { done: 1, total: 2, isCurrent: true, completedAt: [completedAtIso, null] },
        phase1: { done: 0, total: 1, isCurrent: false },
        badgeEarnedAt: null,
        badgeProgress: { done: 1, total: 2 },
      },
    },
    {
      label: "an out-of-order Completion leaves current on the first unticked Step and marks the later Step done",
      stepIds: [roadmap.phases[0].steps[1].id],
      unknownIds: [] as string[],
      expected: {
        totals: { xp: 150, done: 1, total: 3 },
        current: { phaseId: "p1-alpha", stepId: "alpha-one" },
        phase0: { done: 1, total: 2, isCurrent: true, completedAt: [null, completedAtIso] },
        phase1: { done: 0, total: 1, isCurrent: false },
        badgeEarnedAt: null,
        badgeProgress: { done: 1, total: 2 },
      },
    },
    {
      label: "all of Phase 1 done moves current to Phase 2 Step 1 and clears Phase 1 isCurrent",
      stepIds: [roadmap.phases[0].steps[0].id, roadmap.phases[0].steps[1].id],
      unknownIds: [] as string[],
      expected: {
        totals: { xp: 250, done: 2, total: 3 },
        current: { phaseId: "p2-beta", stepId: "beta-one" },
        phase0: { done: 2, total: 2, isCurrent: false, completedAt: [completedAtIso, completedAtIso] },
        phase1: { done: 0, total: 1, isCurrent: true },
        badgeEarnedAt: completedAtIso,
        badgeProgress: { done: 2, total: 2 },
      },
    },
    {
      label: "every Step done yields current null and 0 remaining",
      stepIds: [
        roadmap.phases[0].steps[0].id,
        roadmap.phases[0].steps[1].id,
        roadmap.phases[1].steps[0].id,
      ],
      unknownIds: [] as string[],
      expected: {
        totals: { xp: 450, done: 3, total: 3 },
        current: null,
        phase0: { done: 2, total: 2, isCurrent: false, completedAt: [completedAtIso, completedAtIso] },
        phase1: { done: 1, total: 1, isCurrent: false },
        badgeEarnedAt: completedAtIso,
        badgeProgress: { done: 2, total: 2 },
      },
    },
  ])("$label", ({ stepIds, unknownIds, expected }) => {
    const view = deriveProgress(roadmap, complete(stepIds, unknownIds), now);

    expect(view.totals).toEqual(expected.totals);
    expect(view.current).toEqual(expected.current);
    expect(view.phases[0].done).toBe(expected.phase0.done);
    expect(view.phases[0].total).toBe(expected.phase0.total);
    expect(view.phases[0].isCurrent).toBe(expected.phase0.isCurrent);
    expect(view.phases[0].steps.map(step => step.completedAt)).toEqual(expected.phase0.completedAt);
    expect(view.phases[1].done).toBe(expected.phase1.done);
    expect(view.phases[1].total).toBe(expected.phase1.total);
    expect(view.phases[1].isCurrent).toBe(expected.phase1.isCurrent);
    expect(view.streak).toMatchObject({ current: 0, longest: 1, thisWeekCounted: false });
    expect(view.badges[0].earnedAt).toBe(completedAtIso);
    expect(view.badges[1]).toMatchObject({
      earnedAt: expected.badgeEarnedAt,
      progress: expected.badgeProgress,
    });
  });

  it("derives the streak from Completion dates, one week per Completion date, and ignores unknown Step ids", () => {
    const [first, second] = roadmap.phases[0].steps;
    const view = deriveProgress(
      roadmap,
      [
        { stepId: first.id, completedAt: new Date("2026-11-25T10:00:00.000Z") },
        { stepId: second.id, completedAt: new Date("2026-12-01T10:00:00.000Z") },
        { stepId: "gone-from-roadmap" as StepId, completedAt: new Date("2026-11-18T10:00:00.000Z") },
      ],
      now,
    );

    expect(view.streak).toMatchObject({ current: 2, longest: 2, thisWeekCounted: true });
    expect(view.streak.weeks.filter(week => week.counted).map(week => week.weekStart)).toEqual([
      "2026-11-23",
      "2026-11-30",
    ]);
  });

  it("is pure: same inputs give a deep-equal output and nothing reads Date.now()", () => {
    const completions = complete([roadmap.phases[0].steps[1].id]);
    const roadmapSnapshot = structuredClone(roadmap);
    const completionsSnapshot = structuredClone(completions);

    const nowSpy = vi.spyOn(Date, "now");
    const first = deriveProgress(roadmap, completions, now);
    const second = deriveProgress(roadmap, completions, now);
    expect(nowSpy).not.toHaveBeenCalled();
    nowSpy.mockRestore();

    expect(first).toEqual(second);
    expect(roadmap).toEqual(roadmapSnapshot);
    expect(completions).toEqual(completionsSnapshot);
  });
});

describe("deriveProgress on the real roadmap.json", () => {
  const p1 = realRoadmap.phases[0];

  it("matches the acceptance cases for empty, P1 S1-8, out-of-order S12, all of P1, and all 48", () => {
    const empty = deriveProgress(realRoadmap, [], now);
    expect(empty.totals).toEqual({ xp: 0, done: 0, total: 48 });
    expect(empty.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: "apprentice-sql-injection",
    });
    expect(empty.phases.map(phase => ({
      id: phase.id,
      done: phase.done,
      total: phase.total,
      isCurrent: phase.isCurrent,
    }))).toEqual([
      { id: "p1-learn-the-attacks", done: 0, total: 28, isCurrent: true },
      { id: "p2-prove-it", done: 0, total: 9, isCurrent: false },
      { id: "p3-get-the-title", done: 0, total: 8, isCurrent: false },
      { id: "p4-if-still-blocked", done: 0, total: 3, isCurrent: false },
    ]);
    expect(empty.streak).toMatchObject({ current: 0, longest: 0, thisWeekCounted: false });
    expect(empty.badges.map(badge => [badge.id, badge.ruleLabel, badge.earnedAt, badge.progress])).toEqual([
      ["first-step", "Unlocks when you complete your first Step.", null, null],
      ["learned-the-attacks", "Unlocks when you complete all 28 Steps in phase 1.", null, { done: 0, total: 28 }],
      ["proved-it", "Unlocks when you complete all 9 Steps in phase 2.", null, { done: 0, total: 9 }],
      ["bscp-passed", "Unlocks when you complete “Pass the BSCP exam”, phase 2.", null, null],
      ["first-report", "Unlocks when you complete “Submit your first bug bounty report”, phase 2.", null, null],
      ["first-write-up", "Unlocks when you complete “Publish write-up #1”, phase 2.", null, null],
      ["got-the-title", "Unlocks when you complete all 8 Steps in phase 3.", null, { done: 0, total: 8 }],
      ["kept-going", "Unlocks when you complete all 3 Steps in phase 4.", null, { done: 0, total: 3 }],
    ]);

    const firstEight = p1.steps.slice(0, 8).map(step => step.id);
    const eight = deriveProgress(realRoadmap, complete(firstEight), now);
    expect(eight.totals).toEqual({ xp: 400, done: 8, total: 48 });
    expect(eight.phases[0].done).toBe(8);
    expect(eight.phases[0].total).toBe(28);
    expect(eight.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: "apprentice-ssrf",
    });

    const withUnknownAndS12 = deriveProgress(
      realRoadmap,
      complete([...firstEight, p1.steps[11].id], ["not-in-the-roadmap"]),
      now,
    );
    expect(withUnknownAndS12.totals).toEqual({ xp: 450, done: 9, total: 48 });
    expect(withUnknownAndS12.current).toEqual({
      phaseId: "p1-learn-the-attacks",
      stepId: "apprentice-ssrf",
    });
    expect(withUnknownAndS12.phases[0].steps[8].id).toBe("apprentice-ssrf");
    expect(withUnknownAndS12.phases[0].steps[8].completedAt).toBeNull();
    expect(withUnknownAndS12.phases[0].steps[11].id).toBe("apprentice-csrf");
    expect(withUnknownAndS12.phases[0].steps[11].completedAt).toBe(completedAtIso);

    const allP1 = deriveProgress(realRoadmap, complete(p1.steps.map(step => step.id)), now);
    expect(allP1.totals).toEqual({ xp: 1400, done: 28, total: 48 });
    expect(allP1.phases[0].isCurrent).toBe(false);
    expect(allP1.current).toEqual({
      phaseId: "p2-prove-it",
      stepId: "finish-practitioner-labs",
    });
    expect(allP1.phases[1].isCurrent).toBe(true);

    const allIds = realRoadmap.phases.flatMap(phase => phase.steps.map(step => step.id));
    const allDone = deriveProgress(realRoadmap, complete(allIds), now);
    expect(allDone.totals).toEqual({ xp: 3250, done: 48, total: 48 });
    expect(allDone.current).toBeNull();
    expect(allDone.phases.every(phase => phase.isCurrent === false)).toBe(true);
    expect(allDone.phases.every(phase => phase.done === phase.total)).toBe(true);
  });
});

describe("deriveProgress across Roadmap edits", () => {
  const alphaOne = roadmap.phases[0].steps[0];
  const alphaTwo = roadmap.phases[0].steps[1];
  const lastWeekIso = "2026-11-25T10:00:00.000Z";
  const thisWeekIso = "2026-12-01T10:00:00.000Z";

  function editRoadmap(mutate: (draft: typeof roadmap) => void, base = roadmap) {
    const draft = structuredClone(base);
    mutate(draft);
    return parseRoadmap(draft);
  }

  function countedWeeks(view: ReturnType<typeof deriveProgress>) {
    return view.streak.weeks.filter(week => week.counted).map(week => week.weekStart);
  }

  it("rewording Step and Resource titles keeps totals, dates, current, streak, and Badges unchanged", () => {
    const completions: Completion[] = [
      { stepId: alphaOne.id, completedAt: new Date(lastWeekIso) },
    ];
    const edited = editRoadmap((draft) => {
      draft.phases[0].steps[0].title = "Alpha step one (revised)";
      draft.phases[0].steps[0].resources[0].title = "OWASP Cheat Sheets";
      draft.phases[0].steps[1].title = "Alpha step two (revised)";
    });

    const before = deriveProgress(roadmap, completions, now);
    const after = deriveProgress(edited, completions, now);

    expect(before.totals).toEqual({ xp: 100, done: 1, total: 3 });
    expect(before.current).toEqual({ phaseId: "p1-alpha", stepId: "alpha-two" });
    expect(before.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, null]);
    expect(before.streak).toMatchObject({ current: 1, longest: 1, thisWeekCounted: false });
    expect(before.badges[0]).toMatchObject({ id: "first-step", earnedAt: lastWeekIso, progress: null });
    expect(before.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: null, progress: { done: 1, total: 2 } });

    expect(after.phases[0].steps[0].title).toBe("Alpha step one (revised)");
    expect(after.phases[0].steps[0].resources[0].title).toBe("OWASP Cheat Sheets");
    expect(after.phases[0].steps[1].title).toBe("Alpha step two (revised)");
    expect(after.totals).toEqual(before.totals);
    expect(after.current).toEqual(before.current);
    expect(after.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, null]);
    expect(after.phases[1].steps.map(step => step.completedAt)).toEqual([null]);
    expect(after.streak).toEqual(before.streak);
    expect(after.badges).toEqual(before.badges);
  });

  it("reordering Phases moves current to the first unticked Step while keeping totals, dates, streak, and Badges", () => {
    const completions: Completion[] = [
      { stepId: alphaOne.id, completedAt: new Date(lastWeekIso) },
    ];
    const edited = editRoadmap((draft) => {
      draft.phases.reverse();
    });

    const before = deriveProgress(roadmap, completions, now);
    const after = deriveProgress(edited, completions, now);

    expect(before.totals).toEqual({ xp: 100, done: 1, total: 3 });
    expect(before.current).toEqual({ phaseId: "p1-alpha", stepId: "alpha-two" });
    expect(before.phases[0].isCurrent).toBe(true);
    expect(before.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, null]);
    expect(before.streak).toMatchObject({ current: 1, longest: 1, thisWeekCounted: false });
    expect(before.badges[0]).toMatchObject({ id: "first-step", earnedAt: lastWeekIso, progress: null });
    expect(before.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: null, progress: { done: 1, total: 2 } });

    expect(after.totals).toEqual({ xp: 100, done: 1, total: 3 });
    expect(after.current).toEqual({ phaseId: "p2-beta", stepId: "beta-one" });
    expect(after.phases[0]).toMatchObject({ id: "p2-beta", number: 1, done: 0, total: 1, isCurrent: true });
    expect(after.phases[0].steps.map(step => step.completedAt)).toEqual([null]);
    expect(after.phases[1]).toMatchObject({ id: "p1-alpha", number: 2, done: 1, total: 2, isCurrent: false });
    expect(after.phases[1].steps.map(step => step.completedAt)).toEqual([lastWeekIso, null]);
    expect(after.streak).toEqual(before.streak);
    expect(after.badges[0]).toMatchObject({ id: "first-step", earnedAt: lastWeekIso, progress: null });
    expect(after.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: null, progress: { done: 1, total: 2 } });
  });

  it("removing a completed Step drops its XP and streak date while keeping remaining progress and Badges consistent", () => {
    const completions: Completion[] = [
      { stepId: alphaOne.id, completedAt: new Date(lastWeekIso) },
      { stepId: alphaTwo.id, completedAt: new Date(thisWeekIso) },
    ];
    const edited = editRoadmap((draft) => {
      draft.phases[0].steps = draft.phases[0].steps.filter(step => step.id !== alphaOne.id);
    });

    const before = deriveProgress(roadmap, completions, now);
    const after = deriveProgress(edited, completions, now);

    expect(before.totals).toEqual({ xp: 250, done: 2, total: 3 });
    expect(before.current).toEqual({ phaseId: "p2-beta", stepId: "beta-one" });
    expect(before.phases[0]).toMatchObject({ id: "p1-alpha", xpTotal: 250, done: 2, total: 2, isCurrent: false });
    expect(before.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, thisWeekIso]);
    expect(before.streak).toMatchObject({ current: 2, longest: 2, thisWeekCounted: true });
    expect(countedWeeks(before)).toEqual(["2026-11-23", "2026-11-30"]);
    expect(before.badges[0]).toMatchObject({ id: "first-step", earnedAt: lastWeekIso, progress: null });
    expect(before.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: thisWeekIso, progress: { done: 2, total: 2 } });

    expect(after.totals).toEqual({ xp: 150, done: 1, total: 2 });
    expect(after.current).toEqual({ phaseId: "p2-beta", stepId: "beta-one" });
    expect(after.phases[0]).toMatchObject({ id: "p1-alpha", xpTotal: 150, done: 1, total: 1, isCurrent: false });
    expect(after.phases[0].steps.map(step => ({ id: step.id, xp: step.xp, completedAt: step.completedAt }))).toEqual([
      { id: "alpha-two", xp: 150, completedAt: thisWeekIso },
    ]);
    expect(after.streak).toMatchObject({ current: 1, longest: 1, thisWeekCounted: true });
    expect(countedWeeks(after)).toEqual(["2026-11-30"]);
    expect(after.badges[0]).toMatchObject({ id: "first-step", earnedAt: thisWeekIso, progress: null });
    expect(after.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: thisWeekIso, progress: { done: 1, total: 1 } });
  });

  it("changing a completed Step's XP updates totals and Phase xpTotal without changing dates, current, streak, or Badges", () => {
    const completions: Completion[] = [
      { stepId: alphaOne.id, completedAt: new Date(lastWeekIso) },
    ];
    const edited = editRoadmap((draft) => {
      draft.phases[0].steps[0].xp = 200;
    });

    const before = deriveProgress(roadmap, completions, now);
    const after = deriveProgress(edited, completions, now);

    expect(before.totals).toEqual({ xp: 100, done: 1, total: 3 });
    expect(before.phases[0].xpTotal).toBe(250);
    expect(before.current).toEqual({ phaseId: "p1-alpha", stepId: "alpha-two" });
    expect(before.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, null]);
    expect(before.streak).toMatchObject({ current: 1, longest: 1, thisWeekCounted: false });
    expect(before.badges[0]).toMatchObject({ id: "first-step", earnedAt: lastWeekIso, progress: null });
    expect(before.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: null, progress: { done: 1, total: 2 } });

    expect(after.totals).toEqual({ xp: 200, done: 1, total: 3 });
    expect(after.phases[0].xpTotal).toBe(350);
    expect(after.phases[0].steps[0].xp).toBe(200);
    expect(after.current).toEqual(before.current);
    expect(after.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, null]);
    expect(after.streak).toEqual(before.streak);
    expect(after.badges).toEqual(before.badges);
  });

  it("adding a Step to a completed Phase locks that Phase Badge again and moves current back to it", () => {
    const completions: Completion[] = [
      { stepId: alphaOne.id, completedAt: new Date(lastWeekIso) },
      { stepId: alphaTwo.id, completedAt: new Date(thisWeekIso) },
    ];
    const edited = editRoadmap((draft) => {
      draft.phases[0].steps.push({
        id: "alpha-three" as StepId,
        title: "Alpha step three",
        xp: 75,
        resources: [],
      });
    });

    const before = deriveProgress(roadmap, completions, now);
    const after = deriveProgress(edited, completions, now);

    expect(before.totals).toEqual({ xp: 250, done: 2, total: 3 });
    expect(before.current).toEqual({ phaseId: "p2-beta", stepId: "beta-one" });
    expect(before.phases[0]).toMatchObject({ id: "p1-alpha", done: 2, total: 2, isCurrent: false });
    expect(before.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, thisWeekIso]);
    expect(before.streak).toMatchObject({ current: 2, longest: 2, thisWeekCounted: true });
    expect(before.badges[0]).toMatchObject({ id: "first-step", earnedAt: lastWeekIso, progress: null });
    expect(before.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: thisWeekIso, progress: { done: 2, total: 2 } });

    expect(after.totals).toEqual({ xp: 250, done: 2, total: 4 });
    expect(after.current).toEqual({ phaseId: "p1-alpha", stepId: "alpha-three" });
    expect(after.phases[0]).toMatchObject({ id: "p1-alpha", xpTotal: 325, done: 2, total: 3, isCurrent: true });
    expect(after.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, thisWeekIso, null]);
    expect(after.phases[1].isCurrent).toBe(false);
    expect(after.streak).toEqual(before.streak);
    expect(after.badges[0]).toMatchObject({ id: "first-step", earnedAt: lastWeekIso, progress: null });
    expect(after.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: null, progress: { done: 2, total: 3 } });
  });

  it("re-adding a previously removed Step restores its XP, Completion date, streak week, and Badge progress", () => {
    const completions: Completion[] = [
      { stepId: alphaOne.id, completedAt: new Date(lastWeekIso) },
      { stepId: alphaTwo.id, completedAt: new Date(thisWeekIso) },
    ];
    const withoutAlphaOne = editRoadmap((draft) => {
      draft.phases[0].steps = draft.phases[0].steps.filter(step => step.id !== alphaOne.id);
    });
    const restored = editRoadmap((draft) => {
      draft.phases[0].steps.unshift(structuredClone(alphaOne));
    }, withoutAlphaOne);

    const before = deriveProgress(withoutAlphaOne, completions, now);
    const after = deriveProgress(restored, completions, now);

    expect(before.totals).toEqual({ xp: 150, done: 1, total: 2 });
    expect(before.current).toEqual({ phaseId: "p2-beta", stepId: "beta-one" });
    expect(before.phases[0].steps.map(step => step.completedAt)).toEqual([thisWeekIso]);
    expect(before.streak).toMatchObject({ current: 1, longest: 1, thisWeekCounted: true });
    expect(countedWeeks(before)).toEqual(["2026-11-30"]);
    expect(before.badges[0]).toMatchObject({ id: "first-step", earnedAt: thisWeekIso, progress: null });
    expect(before.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: thisWeekIso, progress: { done: 1, total: 1 } });

    expect(after.totals).toEqual({ xp: 250, done: 2, total: 3 });
    expect(after.current).toEqual({ phaseId: "p2-beta", stepId: "beta-one" });
    expect(after.phases[0]).toMatchObject({ id: "p1-alpha", xpTotal: 250, done: 2, total: 2, isCurrent: false });
    expect(after.phases[0].steps.map(step => step.completedAt)).toEqual([lastWeekIso, thisWeekIso]);
    expect(after.streak).toMatchObject({ current: 2, longest: 2, thisWeekCounted: true });
    expect(countedWeeks(after)).toEqual(["2026-11-23", "2026-11-30"]);
    expect(after.badges[0]).toMatchObject({ id: "first-step", earnedAt: lastWeekIso, progress: null });
    expect(after.badges[1]).toMatchObject({ id: "phase-alpha", earnedAt: thisWeekIso, progress: { done: 2, total: 2 } });
  });
});
