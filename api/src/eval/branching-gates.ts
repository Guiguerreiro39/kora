import type { DeterministicGate } from "./grader";
import type { DraftChapter, DraftPath, RawDraftChapter, RawDraftPath } from "@/core/ports/ai.port";
import {
  DRAFT_CHAPTER_KEY_REGEX,
  MAX_DRAFT_PARALLEL_WIDTH,
  MAX_DRAFT_ROOT_CHAPTERS,
  summarizeTopologyStructure,
  validateDraftPathTopology,
} from "@/core/path-graph";
import { RawDraftPathSchema } from "@/core/ports/ai.port";

export type DraftScopeTier = "focused" | "milestone" | "comprehensive";

export interface ScopeSizingBounds {
  minChapters: number;
  maxChapters: number;
  minTotalSteps: number;
  maxTotalSteps: number;
}

export const SCOPE_SIZING_BOUNDS: Record<DraftScopeTier, ScopeSizingBounds> = {
  focused: { minChapters: 2, maxChapters: 6, minTotalSteps: 6, maxTotalSteps: 35 },
  milestone: { minChapters: 5, maxChapters: 12, minTotalSteps: 20, maxTotalSteps: 80 },
  comprehensive: { minChapters: 8, maxChapters: 20, minTotalSteps: 40, maxTotalSteps: 200 },
};

export interface BranchingStructureGateOptions {
  expectedStructure: "linear" | "branching";
  scopeTier?: DraftScopeTier;
  minChapters?: number;
  maxChapters?: number;
  minStepsPerChapter?: number;
  maxStepsPerChapter?: number;
  minTotalSteps?: number;
  maxTotalSteps?: number;
  maxRoots?: number;
  maxWidth?: number;
}

export function evaluateBranchingDraftGates(
  rawDraft: RawDraftPath,
  options: BranchingStructureGateOptions,
): DeterministicGate[] {
  const tierBounds = options.scopeTier ? SCOPE_SIZING_BOUNDS[options.scopeTier] : null;
  const minChapters = options.minChapters ?? tierBounds?.minChapters ?? 2;
  const maxChapters = options.maxChapters ?? tierBounds?.maxChapters ?? 20;
  const minStepsPerChapter = options.minStepsPerChapter ?? 1;
  const maxStepsPerChapter = options.maxStepsPerChapter ?? 30;
  const minTotalSteps = options.minTotalSteps ?? tierBounds?.minTotalSteps;
  const maxTotalSteps = options.maxTotalSteps ?? tierBounds?.maxTotalSteps;
  const maxRoots = options.maxRoots ?? MAX_DRAFT_ROOT_CHAPTERS;
  const maxWidth = options.maxWidth ?? MAX_DRAFT_PARALLEL_WIDTH;

  const schemaParsed = RawDraftPathSchema.safeParse(rawDraft);
  const keysValid = rawDraft.chapters.every(ch => DRAFT_CHAPTER_KEY_REGEX.test(ch.key));
  const topology = validateDraftPathTopology(rawDraft.chapters);
  const summary = topology.ok
    ? summarizeTopologyStructure(rawDraft.chapters)
    : null;
  const stepCounts = rawDraft.chapters.map(ch => ch.steps.length);
  const totalSteps = stepCounts.reduce((acc, count) => acc + count, 0);
  const stepsWithinBounds = stepCounts.every(
    count => count >= minStepsPerChapter && count <= maxStepsPerChapter,
  );

  const gates: DeterministicGate[] = [
    {
      name: "raw-draft-schema",
      pass: schemaParsed.success,
      detail: schemaParsed.success ? undefined : schemaParsed.error.issues.map(i => i.message).join("; "),
    },
    {
      name: "valid-dag-topology",
      pass: keysValid && topology.ok,
      detail: !keysValid
        ? "One or more Chapters have non-kebab-case keys"
        : topology.ok
          ? undefined
          : topology.issue.message,
    },
    {
      name: "chapter-count-bounds",
      pass: rawDraft.chapters.length >= minChapters && rawDraft.chapters.length <= maxChapters,
      detail: `Expected ${minChapters}-${maxChapters} Chapters, got ${rawDraft.chapters.length}`,
    },
    {
      name: "steps-per-chapter-bounds",
      pass: stepsWithinBounds,
      detail: `Expected ${minStepsPerChapter}-${maxStepsPerChapter} Steps/Chapter, got ${JSON.stringify(stepCounts)}`,
    },
    {
      name: "root-count-bounds",
      pass: summary !== null && summary.rootCount >= 1 && summary.rootCount <= maxRoots,
      detail: summary ? `rootCount=${summary.rootCount} (expected 1-${maxRoots})` : "Topology invalid",
    },
    {
      name: "max-parallel-width",
      pass: summary !== null && summary.maxWidth <= maxWidth,
      detail: summary ? `maxWidth=${summary.maxWidth} (limit <= ${maxWidth})` : "Topology invalid",
    },
    {
      name: "structure-preference-match",
      pass: summary !== null && (
        options.expectedStructure === "branching"
          ? summary.hasBranches
          : !summary.hasBranches
      ),
      detail: summary
        ? `expected=${options.expectedStructure}, hasBranches=${summary.hasBranches}, forks=${summary.forkCount}, merges=${summary.mergeCount}, roots=${summary.rootCount}`
        : "Topology invalid",
    },
  ];

  if (minTotalSteps !== undefined || maxTotalSteps !== undefined) {
    const low = minTotalSteps ?? 1;
    const high = maxTotalSteps ?? 600;
    gates.push({
      name: "total-step-count-bounds",
      pass: totalSteps >= low && totalSteps <= high,
      detail: `Expected ${low}-${high} total Steps${options.scopeTier ? ` (${options.scopeTier})` : ""}, got ${totalSteps}`,
    });
  }

  return gates;
}

function normalizeChapterContentForComparison(chapter: DraftChapter | RawDraftChapter) {
  return {
    title: chapter.title,
    description: chapter.description,
    steps: chapter.steps.map(step => ({
      title: step.title,
      studyBriefMarkdown: step.studyBriefMarkdown,
      xp: step.xp,
      completionMode: step.completionMode,
      resources: step.resources.map(res => ({
        title: res.title,
        url: res.url,
        kind: res.kind,
      })),
    })),
  };
}

export interface Stage3KeyRetentionGateOptions {
  previousDraft: DraftPath;
  revisedRaw: RawDraftPath;
  untouchedKeys: readonly string[];
  verbatimUntouchedKeys?: readonly string[];
  minRetentionRatio?: number;
  expectNewKeys?: boolean;
  minChapters?: number;
  maxChapters?: number;
  maxRoots?: number;
  maxWidth?: number;
}

export function evaluateStage3KeyRetentionGates(
  options: Stage3KeyRetentionGateOptions,
): DeterministicGate[] {
  const minRetentionRatio = options.minRetentionRatio ?? 0.8;
  const maxWidth = options.maxWidth ?? MAX_DRAFT_PARALLEL_WIDTH;

  const baseGates = evaluateBranchingDraftGates(options.revisedRaw, {
    expectedStructure: "branching",
    minChapters: options.minChapters ?? 2,
    maxChapters: options.maxChapters ?? 20,
    maxRoots: options.maxRoots ?? MAX_DRAFT_ROOT_CHAPTERS,
    maxWidth,
  }).filter(gate => gate.name !== "structure-preference-match");

  const revisedByKey = new Map(options.revisedRaw.chapters.map(c => [c.key, c]));
  const previousByKey = new Map(options.previousDraft.chapters.map(c => [c.key, c]));

  const preservedUntouched = options.untouchedKeys.filter(key => revisedByKey.has(key));
  const retentionRatio = options.untouchedKeys.length > 0
    ? preservedUntouched.length / options.untouchedKeys.length
    : 1;

  const newKeys = options.revisedRaw.chapters
    .map(c => c.key)
    .filter(key => !previousByKey.has(key) && DRAFT_CHAPTER_KEY_REGEX.test(key));

  const gates: DeterministicGate[] = [
    ...baseGates,
    {
      name: "unchanged-chapter-key-retention",
      pass: retentionRatio >= minRetentionRatio,
      detail: `preserved ${preservedUntouched.length}/${options.untouchedKeys.length} untouched keys (${Math.round(retentionRatio * 100)}%, min ${Math.round(minRetentionRatio * 100)}%)`,
    },
  ];

  if (options.verbatimUntouchedKeys && options.verbatimUntouchedKeys.length > 0) {
    const driftedKeys = options.verbatimUntouchedKeys.filter((key) => {
      const prev = previousByKey.get(key);
      const next = revisedByKey.get(key);
      if (!prev || !next) {
        return true;
      }
      return JSON.stringify(normalizeChapterContentForComparison(prev))
        !== JSON.stringify(normalizeChapterContentForComparison(next));
    });
    gates.push({
      name: "untouched-chapters-verbatim",
      pass: driftedKeys.length === 0,
      detail: driftedKeys.length === 0
        ? `all ${options.verbatimUntouchedKeys.length} untouched Chapters preserved verbatim`
        : `driftedKeys=${JSON.stringify(driftedKeys)}`,
    });
  }

  if (options.expectNewKeys) {
    gates.push({
      name: "new-valid-chapter-key-introduced",
      pass: newKeys.length >= 1,
      detail: `newKeys=${newKeys.join(", ") || "none"}`,
    });
  }

  return gates;
}
