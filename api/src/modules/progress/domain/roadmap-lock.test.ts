/* eslint-disable node/no-process-env */
import type { StepId } from "./roadmap";
import type { Completion } from "./types";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseRoadmap } from "./roadmap";
import {
  assertLockAppendOnly,
  assertRoadmapMatchesLock,
  findOrphanedCompletionStepIds,
  formatOrphanedCompletionsWarning,
  parseRoadmapLock,
  parseRoadmapLockFromBase,
} from "./roadmap-lock";

interface RawRoadmapFixture {
  phases: Array<{
    id: string;
    title: string;
    months: string;
    steps: Array<{
      id: string;
      title: string;
      xp: number;
      resources: Array<{ title: string; url: string }>;
    }>;
  }>;
  badges: Array<{
    id: string;
    name: string;
    description: string;
    glyph: string;
    rule: Record<string, string>;
  }>;
}

const fixturePath = path.join(import.meta.dirname, "__fixtures__", "valid-roadmap.json");
const validFixture: RawRoadmapFixture = JSON.parse(readFileSync(fixturePath, "utf8"));
const validRoadmap = parseRoadmap(structuredClone(validFixture));
const completedAt = new Date("2026-01-15T10:00:00.000Z");

function buildRoadmap(mutate: (draft: RawRoadmapFixture) => void) {
  const draft = structuredClone(validFixture);
  mutate(draft);
  return parseRoadmap(draft);
}

function captureError(fn: () => void): Error {
  try {
    fn();
  }
  catch (error) {
    if (error instanceof Error) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected function to throw");
}

function completionsFor(stepIds: string[]): Completion[] {
  return stepIds.map(stepId => ({ stepId: stepId as StepId, completedAt }));
}

describe("parseRoadmapLock", () => {
  it("accepts a valid lock object and preserves active and retired order", () => {
    const lock = parseRoadmapLock({
      active: ["beta-one", "alpha-one", "alpha-two"],
      retired: ["z-retired", "a-retired"],
    });

    expect(lock).toEqual({
      active: ["beta-one", "alpha-one", "alpha-two"],
      retired: ["z-retired", "a-retired"],
    });
  });

  it("accepts empty active or retired arrays", () => {
    expect(parseRoadmapLock({ active: ["alpha-one"], retired: [] })).toEqual({
      active: ["alpha-one"],
      retired: [],
    });
    expect(parseRoadmapLock({ active: [], retired: [] })).toEqual({
      active: [],
      retired: [],
    });
  });

  it.each([
    { label: "null", input: null },
    { label: "string", input: "alpha-one" },
    { label: "number", input: 42 },
    { label: "boolean", input: true },
    { label: "legacy array", input: ["alpha-one", "alpha-two"] },
    { label: "empty object", input: {} },
    { label: "missing retired", input: { active: ["alpha-one"] } },
    { label: "missing active", input: { retired: [] } },
    { label: "extra key", input: { active: ["alpha-one"], retired: [], extra: [] } },
    { label: "non-array active", input: { active: "alpha-one", retired: [] } },
    { label: "non-array retired", input: { active: [], retired: "old-step" } },
    { label: "non-string entry in active", input: { active: ["alpha-one", 123], retired: [] } },
    { label: "non-string entry in retired", input: { active: [], retired: [null] } },
  ])("rejects invalid lock shape ($label)", ({ input }) => {
    expect(() => parseRoadmapLock(input)).toThrow();
  });

  it("rejects duplicate Step ids within active with an instructive message", () => {
    const error = captureError(() =>
      parseRoadmapLock({
        active: ["alpha-one", "alpha-two", "alpha-one"],
        retired: [],
      }),
    );

    expect(error.message).toContain("alpha-one");
    expect(error.message).toMatch(/active/i);
    expect(error.message).toMatch(/duplicate|remove/i);
  });

  it("rejects duplicate Step ids within retired with an instructive message", () => {
    const error = captureError(() =>
      parseRoadmapLock({
        active: ["alpha-one"],
        retired: ["old-step", "old-step"],
      }),
    );

    expect(error.message).toContain("old-step");
    expect(error.message).toMatch(/retired/i);
    expect(error.message).toMatch(/duplicate|remove/i);
  });

  it("rejects a Step id present in both active and retired with an instructive message", () => {
    const error = captureError(() =>
      parseRoadmapLock({
        active: ["alpha-one", "alpha-two"],
        retired: ["alpha-two"],
      }),
    );

    expect(error.message).toContain("alpha-two");
    expect(error.message).toMatch(/active/i);
    expect(error.message).toMatch(/retired/i);
    expect(error.message).toMatch(/remove/i);
  });
});

describe("parseRoadmapLockFromBase", () => {
  it("accepts a legacy string array as active with empty retired, preserving order", () => {
    const lock = parseRoadmapLockFromBase(["beta-one", "alpha-one", "alpha-two"]);

    expect(lock).toEqual({
      active: ["beta-one", "alpha-one", "alpha-two"],
      retired: [],
    });
  });

  it("accepts a current lock object and preserves order", () => {
    const lock = parseRoadmapLockFromBase({
      active: ["beta-one", "alpha-one"],
      retired: ["old-step"],
    });

    expect(lock).toEqual({
      active: ["beta-one", "alpha-one"],
      retired: ["old-step"],
    });
  });

  it.each([
    { label: "null", input: null },
    { label: "non-string in legacy array", input: ["alpha-one", 123] },
    { label: "extra key on object", input: { active: ["alpha-one"], retired: [], extra: [] } },
    { label: "overlap between active and retired", input: { active: ["alpha-one"], retired: ["alpha-one"] } },
  ])("rejects invalid base lock ($label)", ({ input }) => {
    expect(() => parseRoadmapLockFromBase(input)).toThrow();
  });

  it("rejects duplicate Step ids in a legacy array", () => {
    const error = captureError(() => parseRoadmapLockFromBase(["alpha-one", "alpha-one"]));

    expect(error.message).toContain("alpha-one");
  });
});

describe("assertRoadmapMatchesLock", () => {
  it("passes when every Roadmap Step id is in lock.active and lock.retired is empty", () => {
    expect(() =>
      assertRoadmapMatchesLock(validRoadmap, {
        active: ["alpha-one", "alpha-two", "beta-one"],
        retired: [],
      }),
    ).not.toThrow();
  });

  it("passes when a removed Step id has been moved from active to retired", () => {
    const trimmedRoadmap = buildRoadmap((draft) => {
      draft.phases[0].steps = draft.phases[0].steps.filter(step => step.id !== "alpha-two");
    });

    expect(() =>
      assertRoadmapMatchesLock(trimmedRoadmap, {
        active: ["alpha-one", "beta-one"],
        retired: ["alpha-two"],
      }),
    ).not.toThrow();
  });

  it("fails when a lock.active Step id was removed or renamed from the Roadmap", () => {
    const trimmedRoadmap = buildRoadmap((draft) => {
      draft.phases[0].steps = draft.phases[0].steps.filter(step => step.id !== "alpha-two");
    });

    const error = captureError(() =>
      assertRoadmapMatchesLock(trimmedRoadmap, {
        active: ["alpha-one", "alpha-two", "beta-one"],
        retired: [],
      }),
    );

    expect(error.message).toBe(
      "step id alpha-two was removed or renamed: ids must never change; if you removed the step, move alpha-two from active to retired in api/roadmap.lock.json",
    );
  });

  it("fails when a Roadmap Step id is missing from lock.active", () => {
    const error = captureError(() =>
      assertRoadmapMatchesLock(validRoadmap, {
        active: ["alpha-one", "alpha-two"],
        retired: [],
      }),
    );

    expect(error.message).toBe(
      "step id beta-one is in roadmap.json but not in lock.active: add beta-one to active in api/roadmap.lock.json",
    );
  });

  it("fails with both rules when a Roadmap Step id is still listed in lock.retired", () => {
    const error = captureError(() =>
      assertRoadmapMatchesLock(validRoadmap, {
        active: ["alpha-one", "alpha-two"],
        retired: ["beta-one"],
      }),
    );

    const lines = error.message.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines).toContain(
      "step id beta-one is in roadmap.json but not in lock.active: add beta-one to active in api/roadmap.lock.json",
    );
    expect(lines).toContain(
      "step id beta-one is in roadmap.json and in lock.retired: move beta-one from retired to active in api/roadmap.lock.json",
    );
  });

  it("reports every mismatch on its own line in a single Error", () => {
    const changedRoadmap = buildRoadmap((draft) => {
      draft.phases[0].steps[1].id = "alpha-renamed";
      draft.phases[1].steps.push({
        id: "beta-two",
        title: "Beta step two",
        xp: 50,
        resources: [],
      });
    });

    const error = captureError(() =>
      assertRoadmapMatchesLock(changedRoadmap, {
        active: ["alpha-one", "alpha-two", "beta-one"],
        retired: ["alpha-renamed"],
      }),
    );

    const lines = error.message.split("\n");
    expect(lines).toHaveLength(4);
    expect(lines).toContain(
      "step id alpha-two was removed or renamed: ids must never change; if you removed the step, move alpha-two from active to retired in api/roadmap.lock.json",
    );
    expect(lines).toContain(
      "step id alpha-renamed is in roadmap.json but not in lock.active: add alpha-renamed to active in api/roadmap.lock.json",
    );
    expect(lines).toContain(
      "step id alpha-renamed is in roadmap.json and in lock.retired: move alpha-renamed from retired to active in api/roadmap.lock.json",
    );
    expect(lines).toContain(
      "step id beta-two is in roadmap.json but not in lock.active: add beta-two to active in api/roadmap.lock.json",
    );
  });
});

describe("assertLockAppendOnly", () => {
  it("passes when the Step id sets are equal", () => {
    expect(() =>
      assertLockAppendOnly(
        { active: ["alpha-one", "alpha-two"], retired: ["old-step"] },
        { active: ["alpha-two", "alpha-one"], retired: ["old-step"] },
      ),
    ).not.toThrow();
  });

  it("passes when a Step id moves from active to retired", () => {
    expect(() =>
      assertLockAppendOnly(
        { active: ["alpha-one", "alpha-two"], retired: [] },
        { active: ["alpha-one"], retired: ["alpha-two"] },
      ),
    ).not.toThrow();
  });

  it("passes when a retired Step id moves back to active", () => {
    expect(() =>
      assertLockAppendOnly(
        { active: ["alpha-one"], retired: ["alpha-two"] },
        { active: ["alpha-one", "alpha-two"], retired: [] },
      ),
    ).not.toThrow();
  });

  it("passes when a new Step id is added to active", () => {
    expect(() =>
      assertLockAppendOnly(
        { active: ["alpha-one"], retired: ["old-step"] },
        { active: ["alpha-one", "alpha-two"], retired: ["old-step"] },
      ),
    ).not.toThrow();
  });

  it("fails when a Step id from previous.active is deleted from both lists", () => {
    const error = captureError(() =>
      assertLockAppendOnly(
        { active: ["alpha-one", "alpha-two"], retired: [] },
        { active: ["alpha-one"], retired: [] },
      ),
    );

    expect(error.message).toBe(
      "step id alpha-two was deleted from the lock file: ids are append-only; if you removed the step, move alpha-two to retired instead of deleting it",
    );
  });

  it("fails when a Step id from previous.retired is deleted from both lists", () => {
    const error = captureError(() =>
      assertLockAppendOnly(
        { active: ["alpha-one"], retired: ["old-step"] },
        { active: ["alpha-one"], retired: [] },
      ),
    );

    expect(error.message).toBe(
      "step id old-step was deleted from the lock file: ids are append-only; if you removed the step, move old-step to retired instead of deleting it",
    );
  });

  it("reports every deleted Step id on its own line in a single Error", () => {
    const error = captureError(() =>
      assertLockAppendOnly(
        { active: ["alpha-one", "alpha-two"], retired: ["old-one", "old-two"] },
        { active: ["alpha-one"], retired: ["old-one"] },
      ),
    );

    const lines = error.message.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines).toContain(
      "step id alpha-two was deleted from the lock file: ids are append-only; if you removed the step, move alpha-two to retired instead of deleting it",
    );
    expect(lines).toContain(
      "step id old-two was deleted from the lock file: ids are append-only; if you removed the step, move old-two to retired instead of deleting it",
    );
  });
});

describe("findOrphanedCompletionStepIds", () => {
  it("returns an empty array when there are no orphaned Completions", () => {
    expect(findOrphanedCompletionStepIds(validRoadmap, [])).toEqual([]);
    expect(
      findOrphanedCompletionStepIds(validRoadmap, completionsFor(["alpha-one", "beta-one"])),
    ).toEqual([]);
  });

  it("returns unique orphaned Step ids in first-seen order", () => {
    const completions = completionsFor([
      "retired-step",
      "alpha-one",
      "also-gone",
      "retired-step",
      "beta-one",
      "third-gone",
      "also-gone",
    ]);

    expect(findOrphanedCompletionStepIds(validRoadmap, completions)).toEqual([
      "retired-step",
      "also-gone",
      "third-gone",
    ]);
  });
});

describe("formatOrphanedCompletionsWarning", () => {
  it("formats orphaned Step ids separated by a comma and space", () => {
    expect(formatOrphanedCompletionsWarning(["retired-step", "also-gone"])).toBe(
      "orphaned completions: [retired-step, also-gone]",
    );
    expect(formatOrphanedCompletionsWarning(["retired-step"])).toBe(
      "orphaned completions: [retired-step]",
    );
  });

  it("formats an empty list as empty brackets", () => {
    expect(formatOrphanedCompletionsWarning([])).toBe("orphaned completions: []");
  });
});

describe("committed roadmap.lock.json", () => {
  it("parses as a RoadmapLock and matches committed roadmap.json", () => {
    const roadmapPath = path.join(import.meta.dirname, "../../../../roadmap.json");
    const lockPath = path.join(import.meta.dirname, "../../../../roadmap.lock.json");

    const roadmap = parseRoadmap(JSON.parse(readFileSync(roadmapPath, "utf8")));
    const lock = parseRoadmapLock(JSON.parse(readFileSync(lockPath, "utf8")));

    expect(() => assertRoadmapMatchesLock(roadmap, lock)).not.toThrow();
  });
});

function readBaseLockRaw(repoRoot: string): string | null {
  const basePath = process.env.ROADMAP_LOCK_BASE_PATH;
  if (basePath) {
    try {
      return readFileSync(basePath, "utf8");
    }
    catch {
      return null;
    }
  }

  const ref = process.env.ROADMAP_LOCK_BASE_REF
    || (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "origin/main");

  try {
    return execFileSync("git", ["show", `${ref}:api/roadmap.lock.json`], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  }
  catch {
    return null;
  }
}

describe("committed roadmap.lock.json append-only", () => {
  it("keeps every Step id from the base branch lock", () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../../../..");
    const baseRaw = readBaseLockRaw(repoRoot);

    if (baseRaw === null) {
      if (process.env.GITHUB_ACTIONS) {
        throw new Error("could not read base lock; set ROADMAP_LOCK_BASE_PATH or fetch origin/main");
      }
      console.warn("skipping roadmap lock append-only check: could not read base lock; set ROADMAP_LOCK_BASE_PATH or fetch origin/main");
      return;
    }

    const lockPath = path.join(import.meta.dirname, "../../../../roadmap.lock.json");
    const previous = parseRoadmapLockFromBase(JSON.parse(baseRaw));
    const current = parseRoadmapLock(JSON.parse(readFileSync(lockPath, "utf8")));

    expect(() => assertLockAppendOnly(previous, current)).not.toThrow();
  });
});
