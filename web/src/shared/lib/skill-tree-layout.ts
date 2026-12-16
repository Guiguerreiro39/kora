export const SKILL_TREE_NODE_WIDTH = 166;
export const SKILL_TREE_NODE_HEIGHT = 98;
export const SKILL_TREE_LAYER_GAP = 54;
export const SKILL_TREE_SIBLING_GAP = 16;
export const SKILL_TREE_PADDING = 12;

export interface LayoutInputNode {
  id: string;
  orderIndex: number;
  prerequisiteIds: readonly string[];
}

export type TopologyNodeLike =
  | LayoutInputNode
  | { id: string; orderIndex: number; prerequisiteChapterIds: readonly string[] }
  | { key: string; prerequisiteKeys?: readonly string[] };

export type LayoutDirection = "TB" | "LR";

export interface SugiyamaLayoutOptions {
  nodes: readonly TopologyNodeLike[];
  direction?: LayoutDirection;
  nodeWidth?: number;
  nodeHeight?: number;
  layerGap?: number;
  siblingGap?: number;
  padding?: number;
}

export interface PositionedNode {
  id: string;
  depth: number;
  indexInLayer: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RoutedEdge {
  id: string;
  fromId: string;
  toId: string;
  path: string;
  fromPoint: { x: number; y: number };
  toPoint: { x: number; y: number };
}

export interface LayoutLayer {
  depth: number;
  nodeIds: string[];
}

export interface SugiyamaLayoutResult {
  layers: LayoutLayer[];
  nodes: Record<string, PositionedNode>;
  edges: RoutedEdge[];
  width: number;
  height: number;
}

export interface DependencyLineage {
  ancestorIds: Set<string>;
  directPrereqIds: Set<string>;
  directUnlockIds: Set<string>;
  descendantIds: Set<string>;
}

export interface BranchStructureSummary {
  rootCount: number;
  maxParallelWidth: number;
  forkCount: number;
  mergeCount: number;
  hasBranches: boolean;
  summaryLine: string;
}

export interface TierGroup<T extends TopologyNodeLike> {
  depth: number;
  chapters: T[];
  isParallel: boolean;
  hasConvergence: boolean;
  label: string;
}

export function getTopologyNodeId(item: TopologyNodeLike): string {
  return "id" in item ? item.id : item.key;
}

export function getTopologyNodePrereqIds(item: TopologyNodeLike): readonly string[] {
  if ("prerequisiteIds" in item) {
    return item.prerequisiteIds;
  }
  if ("prerequisiteChapterIds" in item) {
    return item.prerequisiteChapterIds;
  }
  return item.prerequisiteKeys ?? [];
}

export function toLayoutNodes(items: readonly TopologyNodeLike[]): LayoutInputNode[] {
  const validIds = new Set(items.map((item) => getTopologyNodeId(item)));
  return items.map((item, index) => {
    const id = getTopologyNodeId(item);
    const orderIndex = "orderIndex" in item ? item.orderIndex : index;
    const rawPrereqs = getTopologyNodePrereqIds(item);
    const prerequisiteIds = Array.from(
      new Set(rawPrereqs.filter((prereqId) => prereqId !== id && validIds.has(prereqId))),
    );
    return { id, orderIndex, prerequisiteIds };
  });
}

function buildEdgePath(
  fromPoint: { x: number; y: number },
  toPoint: { x: number; y: number },
  direction: LayoutDirection,
): string {
  if (direction === "TB") {
    if (Math.abs(fromPoint.x - toPoint.x) < 1) {
      return `M ${fromPoint.x} ${fromPoint.y} L ${toPoint.x} ${toPoint.y}`;
    }
    const midY = fromPoint.y + (toPoint.y - fromPoint.y) * 0.5;
    return `M ${fromPoint.x} ${fromPoint.y} C ${fromPoint.x} ${midY}, ${toPoint.x} ${midY}, ${toPoint.x} ${toPoint.y}`;
  }

  if (Math.abs(fromPoint.y - toPoint.y) < 1) {
    return `M ${fromPoint.x} ${fromPoint.y} L ${toPoint.x} ${toPoint.y}`;
  }
  const midX = fromPoint.x + (toPoint.x - fromPoint.x) * 0.5;
  return `M ${fromPoint.x} ${fromPoint.y} C ${midX} ${fromPoint.y}, ${midX} ${toPoint.y}, ${toPoint.x} ${toPoint.y}`;
}

function computeDepthMap(nodes: readonly LayoutInputNode[]): Map<string, number> {
  const nodeMap = new Map<string, LayoutInputNode>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
  }

  const depthMemo = new Map<string, number>();
  const visiting = new Set<string>();

  const getDepth = (id: string): number => {
    const cached = depthMemo.get(id);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(id)) {
      return 0;
    }
    visiting.add(id);
    const node = nodeMap.get(id);
    let maxParentDepth = -1;
    if (node) {
      for (const prereqId of node.prerequisiteIds) {
        if (nodeMap.has(prereqId)) {
          maxParentDepth = Math.max(maxParentDepth, getDepth(prereqId));
        }
      }
    }
    visiting.delete(id);
    const depth = maxParentDepth + 1;
    depthMemo.set(id, depth);
    return depth;
  };

  for (const node of nodes) {
    getDepth(node.id);
  }

  return depthMemo;
}

export function computeSugiyamaLayout({
  nodes: rawNodes,
  direction = "TB",
  nodeWidth = SKILL_TREE_NODE_WIDTH,
  nodeHeight = SKILL_TREE_NODE_HEIGHT,
  layerGap = SKILL_TREE_LAYER_GAP,
  siblingGap = SKILL_TREE_SIBLING_GAP,
  padding = SKILL_TREE_PADDING,
}: SugiyamaLayoutOptions): SugiyamaLayoutResult {
  const nodes = toLayoutNodes(rawNodes);
  if (nodes.length === 0) {
    return { layers: [], nodes: {}, edges: [], width: padding * 2, height: padding * 2 };
  }

  const nodeMap = new Map<string, LayoutInputNode>();
  const childrenMap = new Map<string, string[]>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
    childrenMap.set(node.id, []);
  }
  for (const node of nodes) {
    for (const prereqId of node.prerequisiteIds) {
      childrenMap.get(prereqId)?.push(node.id);
    }
  }

  // 1. Longest-path topological layer assignment
  const depthMemo = computeDepthMap(nodes);
  let maxDepth = 0;
  for (const depth of depthMemo.values()) {
    maxDepth = Math.max(maxDepth, depth);
  }

  const layerBuckets: string[][] = Array.from({ length: maxDepth + 1 }, () => []);
  const sortedByOrder = [...nodes].sort((a, b) => a.orderIndex - b.orderIndex);
  for (const node of sortedByOrder) {
    const depth = depthMemo.get(node.id) ?? 0;
    layerBuckets[depth]?.push(node.id);
  }

  // 2. Barycenter crossing minimization (2 top-down + bottom-up passes)
  const getOrderPosition = (id: string, layerIds: readonly string[]): number => {
    const index = layerIds.indexOf(id);
    return index === -1 ? 0 : index;
  };

  const sortLayerByNeighbors = (
    layerIds: string[],
    neighborLayerIndex: number,
    useParents: boolean,
  ): string[] => {
    const neighborLayer = layerBuckets[neighborLayerIndex];
    if (!neighborLayer || neighborLayer.length === 0) {
      return layerIds;
    }
    const weights = new Map<string, number>();
    for (const id of layerIds) {
      const node = nodeMap.get(id);
      const related = useParents ? (node?.prerequisiteIds ?? []) : (childrenMap.get(id) ?? []);
      const validNeighbors = related.filter((relId) => neighborLayer.includes(relId));
      if (validNeighbors.length === 0) {
        weights.set(id, layerIds.indexOf(id));
      } else {
        const sum = validNeighbors.reduce(
          (acc, relId) => acc + getOrderPosition(relId, neighborLayer),
          0,
        );
        weights.set(id, sum / validNeighbors.length);
      }
    }
    return [...layerIds].sort((a, b) => {
      const diff = (weights.get(a) ?? 0) - (weights.get(b) ?? 0);
      if (Math.abs(diff) > 0.001) {
        return diff;
      }
      return (nodeMap.get(a)?.orderIndex ?? 0) - (nodeMap.get(b)?.orderIndex ?? 0);
    });
  };

  for (let pass = 0; pass < 2; pass += 1) {
    for (let depth = 1; depth <= maxDepth; depth += 1) {
      layerBuckets[depth] = sortLayerByNeighbors(layerBuckets[depth] ?? [], depth - 1, true);
    }
    for (let depth = maxDepth - 1; depth >= 0; depth -= 1) {
      layerBuckets[depth] = sortLayerByNeighbors(layerBuckets[depth] ?? [], depth + 1, false);
    }
  }

  // 3. Coordinate assignment centered symmetrically along the cross-axis
  const maxLayerCount = Math.max(1, ...layerBuckets.map((bucket) => bucket.length));
  const crossUnit = direction === "TB" ? nodeWidth : nodeHeight;
  const mainUnit = direction === "TB" ? nodeHeight : nodeWidth;
  const maxCrossSpan = maxLayerCount * crossUnit + (maxLayerCount - 1) * siblingGap;
  const totalMainSpan = (maxDepth + 1) * mainUnit + maxDepth * layerGap;

  const positionedNodes: Record<string, PositionedNode> = {};
  const layers: LayoutLayer[] = [];

  for (let depth = 0; depth <= maxDepth; depth += 1) {
    const bucket = layerBuckets[depth] ?? [];
    layers.push({ depth, nodeIds: bucket });
    const count = bucket.length;
    const layerCrossSpan = count * crossUnit + Math.max(0, count - 1) * siblingGap;
    const crossStart = padding + (maxCrossSpan - layerCrossSpan) / 2;
    const mainPos = padding + depth * (mainUnit + layerGap);

    bucket.forEach((id, index) => {
      const crossPos = crossStart + index * (crossUnit + siblingGap);
      const x = direction === "TB" ? crossPos : mainPos;
      const y = direction === "TB" ? mainPos : crossPos;
      positionedNodes[id] = {
        id,
        depth,
        indexInLayer: index,
        x,
        y,
        width: nodeWidth,
        height: nodeHeight,
      };
    });
  }

  // 4. Routed edges
  const edges: RoutedEdge[] = [];
  for (const node of sortedByOrder) {
    const toNode = positionedNodes[node.id];
    if (!toNode) {
      continue;
    }
    for (const prereqId of node.prerequisiteIds) {
      const fromNode = positionedNodes[prereqId];
      if (!fromNode) {
        continue;
      }
      const fromPoint =
        direction === "TB"
          ? { x: fromNode.x + fromNode.width / 2, y: fromNode.y + fromNode.height }
          : { x: fromNode.x + fromNode.width, y: fromNode.y + fromNode.height / 2 };
      const toPoint =
        direction === "TB"
          ? { x: toNode.x + toNode.width / 2, y: toNode.y }
          : { x: toNode.x, y: toNode.y + toNode.height / 2 };

      edges.push({
        id: `${prereqId}->${node.id}`,
        fromId: prereqId,
        toId: node.id,
        path: buildEdgePath(fromPoint, toPoint, direction),
        fromPoint,
        toPoint,
      });
    }
  }

  const width = (direction === "TB" ? maxCrossSpan : totalMainSpan) + padding * 2;
  const height = (direction === "TB" ? totalMainSpan : maxCrossSpan) + padding * 2;

  return { layers, nodes: positionedNodes, edges, width, height };
}

export function computeDependencyLineage(
  rawChapters: readonly TopologyNodeLike[],
  focusId: string | null,
): DependencyLineage {
  const chapters = toLayoutNodes(rawChapters);
  const ancestorIds = new Set<string>();
  const directPrereqIds = new Set<string>();
  const directUnlockIds = new Set<string>();
  const descendantIds = new Set<string>();

  if (!focusId) {
    return { ancestorIds, directPrereqIds, directUnlockIds, descendantIds };
  }

  const byId = new Map<string, LayoutInputNode>();
  const childrenMap = new Map<string, string[]>();
  for (const ch of chapters) {
    byId.set(ch.id, ch);
    childrenMap.set(ch.id, []);
  }
  for (const ch of chapters) {
    for (const prereqId of ch.prerequisiteIds) {
      childrenMap.get(prereqId)?.push(ch.id);
    }
  }

  const focusNode = byId.get(focusId);
  if (!focusNode) {
    return { ancestorIds, directPrereqIds, directUnlockIds, descendantIds };
  }

  for (const p of focusNode.prerequisiteIds) {
    directPrereqIds.add(p);
  }
  for (const childId of childrenMap.get(focusId) ?? []) {
    directUnlockIds.add(childId);
  }

  const upQueue = [...focusNode.prerequisiteIds];
  while (upQueue.length > 0) {
    const id = upQueue.shift();
    if (!id || ancestorIds.has(id)) {
      continue;
    }
    ancestorIds.add(id);
    const parent = byId.get(id);
    if (parent) {
      upQueue.push(...parent.prerequisiteIds);
    }
  }

  const downQueue = [...(childrenMap.get(focusId) ?? [])];
  while (downQueue.length > 0) {
    const id = downQueue.shift();
    if (!id || descendantIds.has(id)) {
      continue;
    }
    descendantIds.add(id);
    downQueue.push(...(childrenMap.get(id) ?? []));
  }

  return { ancestorIds, directPrereqIds, directUnlockIds, descendantIds };
}

export function getTierHeadingLabel(
  depth: number,
  count: number,
  totalTiers: number,
  hasConvergence = false,
): string {
  if (totalTiers <= 1) {
    return count > 1 ? "Parallel Entry Tracks" : "Path";
  }
  if (depth === 0) {
    return count > 1 ? "Parallel Entry Tracks" : "Foundation";
  }
  if (depth === totalTiers - 1) {
    return "Capstone";
  }
  if (count > 1) {
    return hasConvergence ? "Convergence & Specialization" : "Parallel Branches";
  }
  return hasConvergence ? "Convergence" : `Tier ${depth + 1}`;
}

export function groupChaptersByTier<T extends TopologyNodeLike>(
  items: readonly T[],
): TierGroup<T>[] {
  if (items.length === 0) {
    return [];
  }
  const nodes = toLayoutNodes(items);
  const depthMemo = computeDepthMap(nodes);

  const indexed = items.flatMap((item, index) => {
    const node = nodes[index];
    if (!node) {
      return [];
    }
    return [
      {
        item,
        node,
        depth: depthMemo.get(node.id) ?? 0,
      },
    ];
  });

  const buckets = new Map<number, typeof indexed>();
  for (const entry of indexed) {
    const list = buckets.get(entry.depth) ?? [];
    list.push(entry);
    buckets.set(entry.depth, list);
  }

  const sortedDepths = Array.from(buckets.keys()).sort((a, b) => a - b);
  const totalTiers = sortedDepths.length;

  return sortedDepths.map((depth) => {
    const entries = [...(buckets.get(depth) ?? [])].sort(
      (a, b) => a.node.orderIndex - b.node.orderIndex,
    );
    const hasConvergence = entries.some((entry) => entry.node.prerequisiteIds.length > 1);
    const chapters = entries.map((entry) => entry.item);
    return {
      depth,
      chapters,
      isParallel: chapters.length > 1,
      hasConvergence,
      label: getTierHeadingLabel(depth, chapters.length, totalTiers, hasConvergence),
    };
  });
}

export function hasBranchingTopology(rawChapters: readonly TopologyNodeLike[]): boolean {
  const nodes = toLayoutNodes(rawChapters);
  if (nodes.length <= 1) {
    return false;
  }

  const outDegrees = new Map<string, number>();
  let rootCount = 0;

  for (const node of nodes) {
    outDegrees.set(node.id, 0);
  }
  for (const node of nodes) {
    if (node.prerequisiteIds.length === 0) {
      rootCount += 1;
    }
    if (node.prerequisiteIds.length > 1) {
      return true;
    }
    for (const prereqId of node.prerequisiteIds) {
      const nextOut = (outDegrees.get(prereqId) ?? 0) + 1;
      if (nextOut > 1) {
        return true;
      }
      outDegrees.set(prereqId, nextOut);
    }
  }

  return rootCount !== 1;
}

export function computeBranchStructureSummary(
  rawChapters: readonly TopologyNodeLike[],
): BranchStructureSummary {
  const nodes = toLayoutNodes(rawChapters);
  if (nodes.length === 0) {
    return {
      rootCount: 0,
      maxParallelWidth: 0,
      forkCount: 0,
      mergeCount: 0,
      hasBranches: false,
      summaryLine: "No Chapters",
    };
  }

  const outDegrees = new Map<string, number>();
  let rootCount = 0;
  let mergeCount = 0;
  for (const node of nodes) {
    outDegrees.set(node.id, 0);
  }
  for (const node of nodes) {
    if (node.prerequisiteIds.length === 0) {
      rootCount += 1;
    }
    if (node.prerequisiteIds.length > 1) {
      mergeCount += 1;
    }
    for (const prereqId of node.prerequisiteIds) {
      outDegrees.set(prereqId, (outDegrees.get(prereqId) ?? 0) + 1);
    }
  }
  let forkCount = 0;
  for (const deg of outDegrees.values()) {
    if (deg > 1) {
      forkCount += 1;
    }
  }

  const depthMemo = computeDepthMap(nodes);
  const layerCounts = new Map<number, number>();
  for (const depth of depthMemo.values()) {
    layerCounts.set(depth, (layerCounts.get(depth) ?? 0) + 1);
  }
  const maxParallelWidth = Math.max(0, ...layerCounts.values());
  const hasBranches = hasBranchingTopology(nodes);

  let summaryLine: string;
  if (!hasBranches) {
    summaryLine =
      nodes.length <= 1 ? "Single-Chapter Path" : "Linear sequence · 1 Chapter unlocked at a time";
  } else {
    const rootPart =
      rootCount === 1 ? "Starts with 1 root Chapter" : `Starts with ${rootCount} root Chapters`;
    const parallelPart =
      maxParallelWidth > 1
        ? `Up to ${maxParallelWidth} parallel Branches`
        : `${forkCount + mergeCount} branch transitions`;
    summaryLine = `${rootPart} · ${parallelPart}`;
  }

  return {
    rootCount,
    maxParallelWidth,
    forkCount,
    mergeCount,
    hasBranches,
    summaryLine,
  };
}
