import type { DeterministicGate } from "./grader";
import type { DraftPath, RawDraftPath } from "@/core/ports/ai.port";
import {
  DRAFT_CHAPTER_KEY_REGEX,
  summarizeTopologyStructure,
  validateDraftPathTopology,
} from "@/core/path-graph";
import { RawDraftPathSchema } from "@/core/ports/ai.port";

export interface BranchingStructureGateOptions {
  expectedStructure: "linear" | "branching";
  minChapters?: number;
  maxChapters?: number;
  maxRoots?: number;
  maxWidth?: number;
}

export function evaluateBranchingDraftGates(
  rawDraft: RawDraftPath,
  options: BranchingStructureGateOptions,
): DeterministicGate[] {
  const minChapters = options.minChapters ?? 2;
  const maxChapters = options.maxChapters ?? 8;
  const maxRoots = options.maxRoots ?? 2;
  const maxWidth = options.maxWidth ?? 3;

  const schemaParsed = RawDraftPathSchema.safeParse(rawDraft);
  const keysValid = rawDraft.chapters.every(ch => DRAFT_CHAPTER_KEY_REGEX.test(ch.key));
  const topology = validateDraftPathTopology(rawDraft.chapters);
  const summary = topology.ok
    ? summarizeTopologyStructure(rawDraft.chapters)
    : null;

  return [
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
}

export interface Stage3KeyRetentionGateOptions {
  previousDraft: DraftPath;
  revisedRaw: RawDraftPath;
  untouchedKeys: readonly string[];
  minRetentionRatio?: number;
  expectNewKeys?: boolean;
  maxWidth?: number;
}

export function evaluateStage3KeyRetentionGates(
  options: Stage3KeyRetentionGateOptions,
): DeterministicGate[] {
  const minRetentionRatio = options.minRetentionRatio ?? 0.8;
  const maxWidth = options.maxWidth ?? 3;

  const baseGates = evaluateBranchingDraftGates(options.revisedRaw, {
    expectedStructure: "branching",
    minChapters: 2,
    maxChapters: 8,
    maxRoots: 2,
    maxWidth,
  }).filter(gate => gate.name !== "structure-preference-match");

  const revisedKeys = new Set(options.revisedRaw.chapters.map(c => c.key));
  const previousKeys = new Set(options.previousDraft.chapters.map(c => c.key));

  const preservedUntouched = options.untouchedKeys.filter(key => revisedKeys.has(key));
  const retentionRatio = options.untouchedKeys.length > 0
    ? preservedUntouched.length / options.untouchedKeys.length
    : 1;

  const newKeys = options.revisedRaw.chapters
    .map(c => c.key)
    .filter(key => !previousKeys.has(key) && DRAFT_CHAPTER_KEY_REGEX.test(key));

  const gates: DeterministicGate[] = [
    ...baseGates,
    {
      name: "unchanged-chapter-key-retention",
      pass: retentionRatio >= minRetentionRatio,
      detail: `preserved ${preservedUntouched.length}/${options.untouchedKeys.length} untouched keys (${Math.round(retentionRatio * 100)}%, min ${Math.round(minRetentionRatio * 100)}%)`,
    },
  ];

  if (options.expectNewKeys) {
    gates.push({
      name: "new-valid-chapter-key-introduced",
      pass: newKeys.length >= 1,
      detail: `newKeys=${newKeys.join(", ") || "none"}`,
    });
  }

  return gates;
}
