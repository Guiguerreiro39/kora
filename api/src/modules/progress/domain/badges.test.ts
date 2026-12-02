import type { StepId } from "@/modules/progress/domain/roadmap";
import type { Completion } from "@/modules/progress/domain/types";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { deriveBadges } from "@/modules/progress/domain/badges";
import { parseRoadmap } from "@/modules/progress/domain/roadmap";

const roadmapPath = path.join(import.meta.dirname, "../../../../roadmap.json");
const roadmap = parseRoadmap(JSON.parse(readFileSync(roadmapPath, "utf8")));

const phase1StepIds = roadmap.phases[0].steps.map(step => step.id);
const phase2StepIds = roadmap.phases[1].steps.map(step => step.id);

function completed(entries: Array<[StepId | string, string]>): ReadonlyMap<StepId, Completion> {
  return new Map(
    entries.map(([stepId, at]) => [stepId as StepId, { stepId: stepId as StepId, completedAt: new Date(at) }]),
  );
}

function phase1Completions(count: number, at = "2026-11-10T10:00:00.000Z") {
  return phase1StepIds.slice(0, count).map(stepId => [stepId, at] as [StepId, string]);
}

function badge(id: string, entries: Array<[StepId | string, string]>) {
  const found = deriveBadges(roadmap, completed(entries)).find(b => b.id === id);
  if (!found) {
    throw new Error(`no badge ${id}`);
  }
  return found;
}

describe("deriveBadges", () => {
  it("with no completions every badge is locked, with Phase progress 0/n and null for the rest", () => {
    const badges = deriveBadges(roadmap, completed([]));

    expect(badges.map(b => b.id)).toEqual(roadmap.badges.map(b => b.id));
    expect(badges.every(b => b.earnedAt === null)).toBe(true);
    expect(badges.map(b => b.progress)).toEqual([
      null,
      { done: 0, total: 28 },
      { done: 0, total: 9 },
      null,
      null,
      null,
      { done: 0, total: 8 },
      { done: 0, total: 3 },
    ]);
  });

  it("carries the ruleLabel strings from the badges mockup", () => {
    const labels = deriveBadges(roadmap, completed([])).map(b => b.ruleLabel);

    expect(labels).toEqual([
      "Unlocks when you complete your first Step.",
      "Unlocks when you complete all 28 Steps in phase 1.",
      "Unlocks when you complete all 9 Steps in phase 2.",
      "Unlocks when you complete “Pass the BSCP exam”, phase 2.",
      "Unlocks when you complete “Submit your first bug bounty report”, phase 2.",
      "Unlocks when you complete “Publish write-up #1”, phase 2.",
      "Unlocks when you complete all 8 Steps in phase 3.",
      "Unlocks when you complete all 3 Steps in phase 4.",
    ]);
  });

  it("earns First Step at the earliest completedAt once there is any completion", () => {
    const first = badge("first-step", [
      [phase1StepIds[3], "2026-11-12T10:00:00.000Z"],
      [phase1StepIds[0], "2026-11-02T09:00:00.000Z"],
      [phase1StepIds[1], "2026-11-05T09:00:00.000Z"],
    ]);

    expect(first.earnedAt).toBe("2026-11-02T09:00:00.000Z");
    expect(first.progress).toBeNull();
  });

  it("ignores completions whose Step is no longer in the Roadmap", () => {
    expect(badge("first-step", [["gone-from-roadmap", "2026-11-02T09:00:00.000Z"]]).earnedAt).toBeNull();
  });

  it("shows 8/28 on a locked Phase Badge with 8 Steps done", () => {
    const view = badge("learned-the-attacks", phase1Completions(8));

    expect(view.earnedAt).toBeNull();
    expect(view.progress).toEqual({ done: 8, total: 28 });
  });

  it("earns a Phase Badge at the latest completedAt in the Phase with full progress", () => {
    const entries = phase1Completions(28);
    entries[5] = [phase1StepIds[5], "2026-11-20T08:00:00.000Z"];

    const view = badge("learned-the-attacks", entries);

    expect(view.earnedAt).toBe("2026-11-20T08:00:00.000Z");
    expect(view.progress).toEqual({ done: 28, total: 28 });
  });

  it("locks the Phase Badge again at 27/28 when a Step is unticked", () => {
    const view = badge("learned-the-attacks", phase1Completions(27));

    expect(view.earnedAt).toBeNull();
    expect(view.progress).toEqual({ done: 27, total: 28 });
  });

  it("moves earnedAt to the new date when the last Step is re-ticked", () => {
    const entries = phase1Completions(27);
    entries.push([phase1StepIds[27], "2026-12-01T12:00:00.000Z"]);

    expect(badge("learned-the-attacks", entries).earnedAt).toBe("2026-12-01T12:00:00.000Z");
  });

  it.each([
    ["bscp-passed", "pass-bscp-exam"],
    ["first-report", "submit-first-bug-bounty-report"],
    ["first-write-up", "publish-write-up-1"],
  ])("earns %s at the completedAt of %s with null progress", (badgeId, stepId) => {
    const view = badge(badgeId, [[stepId, "2026-11-25T18:30:00.000Z"]]);

    expect(view.earnedAt).toBe("2026-11-25T18:30:00.000Z");
    expect(view.progress).toBeNull();
  });

  it("keeps a milestone Badge locked until its own Step is done", () => {
    expect(badge("bscp-passed", phase2StepIds.filter(id => id !== "pass-bscp-exam").map(id => [id, "2026-11-25T18:30:00.000Z"])).earnedAt).toBeNull();
  });
});
