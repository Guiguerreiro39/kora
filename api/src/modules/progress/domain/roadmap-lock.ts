import type { Roadmap } from "./roadmap";
import type { Completion } from "./types";
import { z } from "zod";

const RoadmapLockSchema = z.strictObject({
  active: z.array(z.string()),
  retired: z.array(z.string()),
});

export type RoadmapLock = z.infer<typeof RoadmapLockSchema>;

function formatIssue(issue: z.core.$ZodIssue): string {
  const location = issue.path.length > 0 ? issue.path.map(String).join(".") : "<root>";
  return `${location}: ${issue.message}`;
}

function collectRoadmapStepIds(roadmap: Roadmap): Set<string> {
  const stepIds = new Set<string>();
  for (const phase of roadmap.phases) {
    for (const step of phase.steps) {
      stepIds.add(step.id);
    }
  }
  return stepIds;
}

export function parseRoadmapLock(json: unknown): RoadmapLock {
  const result = RoadmapLockSchema.safeParse(json);
  if (!result.success) {
    throw new Error(`Invalid roadmap lock:\n${result.error.issues.map(formatIssue).join("\n")}`);
  }

  const { active, retired } = result.data;
  const errors: string[] = [];

  const activeSet = new Set<string>();
  const duplicateActive = new Set<string>();
  for (const id of active) {
    if (activeSet.has(id)) {
      if (!duplicateActive.has(id)) {
        duplicateActive.add(id);
        errors.push(`duplicate step id ${id} in active: remove the duplicate entry from api/roadmap.lock.json`);
      }
    }
    else {
      activeSet.add(id);
    }
  }

  const retiredSet = new Set<string>();
  const duplicateRetired = new Set<string>();
  for (const id of retired) {
    if (retiredSet.has(id)) {
      if (!duplicateRetired.has(id)) {
        duplicateRetired.add(id);
        errors.push(`duplicate step id ${id} in retired: remove the duplicate entry from api/roadmap.lock.json`);
      }
    }
    else {
      retiredSet.add(id);
    }
  }

  for (const id of retiredSet) {
    if (activeSet.has(id)) {
      errors.push(
        `step id ${id} is in both active and retired: a re-added step belongs in active only; remove ${id} from retired in api/roadmap.lock.json`,
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }

  return { active, retired };
}

export function parseRoadmapLockFromBase(json: unknown): RoadmapLock {
  if (Array.isArray(json)) {
    return parseRoadmapLock({ active: json, retired: [] });
  }
  return parseRoadmapLock(json);
}

export function assertRoadmapMatchesLock(roadmap: Roadmap, lock: RoadmapLock): void {
  const roadmapStepIds = collectRoadmapStepIds(roadmap);
  const activeSet = new Set<string>(lock.active);
  const retiredSet = new Set<string>(lock.retired);
  const errors: string[] = [];

  for (const id of activeSet) {
    if (!roadmapStepIds.has(id) && !retiredSet.has(id)) {
      errors.push(
        `step id ${id} was removed or renamed: ids must never change; if you removed the step, move ${id} from active to retired in api/roadmap.lock.json`,
      );
    }
  }

  for (const id of roadmapStepIds) {
    if (retiredSet.has(id)) {
      errors.push(
        `step id ${id} is in roadmap.json and in lock.retired: move ${id} from retired to active in api/roadmap.lock.json`,
      );
    }
  }

  for (const id of roadmapStepIds) {
    if (!activeSet.has(id)) {
      errors.push(
        `step id ${id} is in roadmap.json but not in lock.active: add ${id} to active in api/roadmap.lock.json`,
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
}

export function assertLockAppendOnly(previous: RoadmapLock, current: RoadmapLock): void {
  const currentIds = new Set<string>([...current.active, ...current.retired]);
  const reported = new Set<string>();
  const errors: string[] = [];

  for (const id of [...previous.active, ...previous.retired]) {
    if (!currentIds.has(id) && !reported.has(id)) {
      reported.add(id);
      errors.push(
        `step id ${id} was deleted from the lock file: ids are append-only; if you removed the step, move ${id} to retired instead of deleting it`,
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
}

export function findOrphanedCompletionStepIds(
  roadmap: Roadmap,
  completions: readonly Completion[],
): string[] {
  const roadmapStepIds = collectRoadmapStepIds(roadmap);
  const seen = new Set<string>();
  const orphaned: string[] = [];

  for (const completion of completions) {
    if (!roadmapStepIds.has(completion.stepId) && !seen.has(completion.stepId)) {
      seen.add(completion.stepId);
      orphaned.push(completion.stepId);
    }
  }

  return orphaned;
}

export function formatOrphanedCompletionsWarning(ids: readonly string[]): string {
  return `orphaned completions: [${ids.join(", ")}]`;
}
