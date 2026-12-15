export const DRAFT_CHAPTER_KEY_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_DRAFT_ROOT_CHAPTERS = 3;
export const MAX_DRAFT_PARALLEL_WIDTH = 4;

export type TopologyStructurePreference = "linear" | "branching" | null;

export type GraphTopologyIssueCode
  = | "EMPTY_GRAPH"
    | "INVALID_KEY"
    | "DUPLICATE_KEY"
    | "SELF_LOOP"
    | "DANGLING_PREREQUISITE"
    | "CYCLE"
    | "NO_ROOT_CHAPTER";

export interface GraphTopologyIssue {
  code: GraphTopologyIssueCode;
  message: string;
  nodeId?: string;
  prerequisiteId?: string;
}

export type GraphReadabilityIssueCode
  = | "NO_ROOT_CHAPTER"
    | "TOO_MANY_ROOTS"
    | "PARALLEL_WIDTH_EXCEEDED";

export interface GraphReadabilityIssue {
  code: GraphReadabilityIssueCode;
  message: string;
  rootCount?: number;
  maxWidth?: number;
}

export type GraphReadabilityResult
  = | { ok: true }
    | { ok: false; issue: GraphReadabilityIssue };

export interface DraftGraphNodeInput {
  key: string;
  prerequisiteKeys: readonly string[];
}

export interface PathGraphNodeInput {
  id: string;
  orderIndex?: number;
  prerequisiteChapterIds: readonly string[];
}

export interface ComputedGraphLayout {
  roots: string[];
  topologicalOrder: string[];
  depths: Map<string, number>;
  dependentsById: Map<string, string[]>;
  maxWidth: number;
  depthCount: number;
}

export interface TopologySummary {
  chapterCount: number;
  rootCount: number;
  depthCount: number;
  maxWidth: number;
  forkCount: number;
  mergeCount: number;
  hasBranches: boolean;
}

export type GraphValidationResult
  = | ({ ok: true } & ComputedGraphLayout)
    | { ok: false; issue: GraphTopologyIssue };

export function slugifyChapterKey(title: string, fallback = "chapter"): string {
  const normalized = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");

  if (normalized.length > 0 && DRAFT_CHAPTER_KEY_REGEX.test(normalized)) {
    return normalized;
  }

  const safeFallback = fallback
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return safeFallback.length > 0 ? safeFallback : "chapter";
}

export function allocateUniqueChapterKey(
  title: string,
  usedKeys: Set<string>,
  fallbackIndex = 1,
): string {
  const base = slugifyChapterKey(title, `chapter-${fallbackIndex}`);
  if (!usedKeys.has(base)) {
    usedKeys.add(base);
    return base;
  }

  let suffix = 2;
  while (usedKeys.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  const unique = `${base}-${suffix}`;
  usedKeys.add(unique);
  return unique;
}

function analyzeDirectedGraph(
  nodes: readonly { id: string; prerequisiteIds: readonly string[]; validateSlugKey?: boolean }[],
): GraphValidationResult {
  if (nodes.length === 0) {
    return {
      ok: false,
      issue: {
        code: "EMPTY_GRAPH",
        message: "Path must contain at least one Chapter.",
      },
    };
  }

  const seenIds = new Set<string>();
  const idSet = new Set<string>();
  for (const node of nodes) {
    if (node.validateSlugKey && !DRAFT_CHAPTER_KEY_REGEX.test(node.id)) {
      return {
        ok: false,
        issue: {
          code: "INVALID_KEY",
          nodeId: node.id,
          message: `Chapter key "${node.id}" must be non-empty kebab-case.`,
        },
      };
    }
    if (seenIds.has(node.id)) {
      return {
        ok: false,
        issue: {
          code: "DUPLICATE_KEY",
          nodeId: node.id,
          message: `Duplicate Chapter identifier "${node.id}".`,
        },
      };
    }
    seenIds.add(node.id);
    idSet.add(node.id);
  }

  const uniquePrerequisitesById = new Map<string, string[]>();
  const dependentsById = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const node of nodes) {
    dependentsById.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  for (const node of nodes) {
    const dedupedPrereqs: string[] = [];
    const seenPrereqs = new Set<string>();
    for (const prereqId of node.prerequisiteIds) {
      if (prereqId === node.id) {
        return {
          ok: false,
          issue: {
            code: "SELF_LOOP",
            nodeId: node.id,
            prerequisiteId: prereqId,
            message: `Chapter "${node.id}" cannot depend on itself.`,
          },
        };
      }
      if (!idSet.has(prereqId)) {
        return {
          ok: false,
          issue: {
            code: "DANGLING_PREREQUISITE",
            nodeId: node.id,
            prerequisiteId: prereqId,
            message: `Chapter "${node.id}" references unknown prerequisite "${prereqId}".`,
          },
        };
      }
      if (!seenPrereqs.has(prereqId)) {
        seenPrereqs.add(prereqId);
        dedupedPrereqs.push(prereqId);
        dependentsById.get(prereqId)!.push(node.id);
      }
    }
    uniquePrerequisitesById.set(node.id, dedupedPrereqs);
    inDegree.set(node.id, dedupedPrereqs.length);
  }

  const roots = nodes
    .filter(node => (inDegree.get(node.id) ?? 0) === 0)
    .map(node => node.id);

  if (roots.length === 0) {
    return {
      ok: false,
      issue: {
        code: "NO_ROOT_CHAPTER",
        message: "Path must contain at least one root Chapter with no prerequisites.",
      },
    };
  }

  const queue: string[] = [...roots];
  const topologicalOrder: string[] = [];
  const depths = new Map<string, number>();
  for (const rootId of roots) {
    depths.set(rootId, 0);
  }

  let head = 0;
  while (head < queue.length) {
    const currentId = queue[head]!;
    head += 1;
    topologicalOrder.push(currentId);

    const currentDepth = depths.get(currentId) ?? 0;
    for (const dependentId of dependentsById.get(currentId) ?? []) {
      const nextDepth = Math.max(depths.get(dependentId) ?? 0, currentDepth + 1);
      depths.set(dependentId, nextDepth);
      const remaining = (inDegree.get(dependentId) ?? 0) - 1;
      inDegree.set(dependentId, remaining);
      if (remaining === 0) {
        queue.push(dependentId);
      }
    }
  }

  if (topologicalOrder.length !== nodes.length) {
    const stuckNode = nodes.find(node => (inDegree.get(node.id) ?? 0) > 0);
    return {
      ok: false,
      issue: {
        code: "CYCLE",
        nodeId: stuckNode?.id,
        message: stuckNode
          ? `Prerequisite cycle detected involving Chapter "${stuckNode.id}".`
          : "Prerequisite cycle detected in Path graph.",
      },
    };
  }

  const layerCounts = new Map<number, number>();
  let maxWidth = 0;
  let maxDepth = 0;
  for (const node of nodes) {
    const depth = depths.get(node.id) ?? 0;
    const count = (layerCounts.get(depth) ?? 0) + 1;
    layerCounts.set(depth, count);
    if (count > maxWidth) {
      maxWidth = count;
    }
    if (depth > maxDepth) {
      maxDepth = depth;
    }
  }

  return {
    ok: true,
    roots,
    topologicalOrder,
    depths,
    dependentsById,
    maxWidth,
    depthCount: maxDepth + 1,
  };
}

export function validateDraftPathTopology(
  chapters: readonly DraftGraphNodeInput[],
): GraphValidationResult {
  return analyzeDirectedGraph(
    chapters.map(chapter => ({
      id: chapter.key,
      prerequisiteIds: chapter.prerequisiteKeys,
      validateSlugKey: true,
    })),
  );
}

export function validateDraftPathReadability(
  topology: Pick<ComputedGraphLayout, "roots" | "maxWidth">,
): GraphReadabilityResult {
  if (topology.roots.length < 1) {
    return {
      ok: false,
      issue: {
        code: "NO_ROOT_CHAPTER",
        rootCount: 0,
        message: "Path must contain at least one root Chapter with no prerequisites.",
      },
    };
  }
  if (topology.roots.length > MAX_DRAFT_ROOT_CHAPTERS) {
    return {
      ok: false,
      issue: {
        code: "TOO_MANY_ROOTS",
        rootCount: topology.roots.length,
        message: `Path has ${topology.roots.length} root Chapters; keep between 1 and ${MAX_DRAFT_ROOT_CHAPTERS} root Chapters.`,
      },
    };
  }
  if (topology.maxWidth > MAX_DRAFT_PARALLEL_WIDTH) {
    return {
      ok: false,
      issue: {
        code: "PARALLEL_WIDTH_EXCEEDED",
        maxWidth: topology.maxWidth,
        message: `Path has parallel width ${topology.maxWidth}; keep maximum parallel width <= ${MAX_DRAFT_PARALLEL_WIDTH}.`,
      },
    };
  }
  return { ok: true };
}

export function validatePathChapterGraph(
  chapters: readonly PathGraphNodeInput[],
): GraphValidationResult {
  return analyzeDirectedGraph(
    chapters.map(chapter => ({
      id: chapter.id,
      prerequisiteIds: chapter.prerequisiteChapterIds,
      validateSlugKey: false,
    })),
  );
}

export function computeChapterDepths(
  chapters: readonly PathGraphNodeInput[],
): Map<string, number> {
  const result = validatePathChapterGraph(chapters);
  if (!result.ok) {
    throw new Error(result.issue.message);
  }
  return result.depths;
}

export function hasBranchingTopology(
  chapters: readonly {
    id?: string;
    key?: string;
    prerequisiteChapterIds?: readonly string[];
    prerequisiteKeys?: readonly string[];
  }[],
): boolean {
  if (chapters.length === 0) {
    return false;
  }

  let rootCount = 0;
  const dependentCount = new Map<string, number>();

  for (const chapter of chapters) {
    const prereqs = chapter.prerequisiteChapterIds ?? chapter.prerequisiteKeys ?? [];
    const dedupedPrereqs = Array.from(new Set(prereqs));
    if (dedupedPrereqs.length === 0) {
      rootCount += 1;
      if (rootCount > 1) {
        return true;
      }
    }
    if (dedupedPrereqs.length > 1) {
      return true;
    }
    for (const prereqId of dedupedPrereqs) {
      const nextCount = (dependentCount.get(prereqId) ?? 0) + 1;
      if (nextCount > 1) {
        return true;
      }
      dependentCount.set(prereqId, nextCount);
    }
  }

  return false;
}

export function summarizeTopologyStructure(
  chapters: readonly {
    id?: string;
    key?: string;
    prerequisiteChapterIds?: readonly string[];
    prerequisiteKeys?: readonly string[];
  }[],
): TopologySummary {
  if (chapters.length === 0) {
    return {
      chapterCount: 0,
      rootCount: 0,
      depthCount: 0,
      maxWidth: 0,
      forkCount: 0,
      mergeCount: 0,
      hasBranches: false,
    };
  }

  const normalized = chapters.map((chapter, index) => ({
    id: chapter.id ?? chapter.key ?? `chapter-${index + 1}`,
    prerequisiteChapterIds: chapter.prerequisiteChapterIds ?? chapter.prerequisiteKeys ?? [],
  }));

  const graph = validatePathChapterGraph(normalized);
  if (!graph.ok) {
    throw new Error(graph.issue.message);
  }

  let forkCount = 0;
  let mergeCount = 0;
  for (const node of normalized) {
    const dedupedPrereqCount = new Set(node.prerequisiteChapterIds).size;
    if (dedupedPrereqCount > 1) {
      mergeCount += 1;
    }
    if ((graph.dependentsById.get(node.id)?.length ?? 0) > 1) {
      forkCount += 1;
    }
  }

  return {
    chapterCount: normalized.length,
    rootCount: graph.roots.length,
    depthCount: graph.depthCount,
    maxWidth: graph.maxWidth,
    forkCount,
    mergeCount,
    hasBranches: hasBranchingTopology(normalized),
  };
}
