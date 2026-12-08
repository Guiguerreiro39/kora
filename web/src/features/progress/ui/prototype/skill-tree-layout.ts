// THROWAWAY PROTOTYPE (#98): Synchronous Sugiyama layered DAG layout & lineage helpers.
// Zero external dependencies; deterministic in SSR and browser renders.

export interface LayoutInputNode {
  id: string;
  orderIndex: number;
  prerequisiteIds: readonly string[];
}

export type LayoutDirection = "TB" | "LR";

export interface SugiyamaLayoutOptions {
  nodes: readonly LayoutInputNode[];
  direction: LayoutDirection;
  nodeWidth: number;
  nodeHeight: number;
  layerGap: number;
  siblingGap: number;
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

export function computeSugiyamaLayout({
  nodes,
  direction,
  nodeWidth,
  nodeHeight,
  layerGap,
  siblingGap,
  padding = 16,
}: SugiyamaLayoutOptions): SugiyamaLayoutResult {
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

  let maxDepth = 0;
  for (const node of nodes) {
    maxDepth = Math.max(maxDepth, getDepth(node.id));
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

  for (let pass = 0; pass < 2; pass++) {
    for (let depth = 1; depth <= maxDepth; depth++) {
      layerBuckets[depth] = sortLayerByNeighbors(layerBuckets[depth] ?? [], depth - 1, true);
    }
    for (let depth = maxDepth - 1; depth >= 0; depth--) {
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

  for (let depth = 0; depth <= maxDepth; depth++) {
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
  chapters: readonly LayoutInputNode[],
  focusId: string | null,
): DependencyLineage {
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

  // BFS upstream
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

  // BFS downstream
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
