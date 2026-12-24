import type { Edge, Node } from "@xyflow/react";
import ELK, { type ElkExtendedEdge, type ElkNode, type ElkPoint } from "elkjs/lib/elk-api.js";
import ElkWorker from "elkjs/lib/elk-worker.min.js?worker";
import type {
  FlowModelSnapshot,
  PhaseTone,
  QuotientEdge,
  QuotientNode,
  SnapshotGroup,
  TraceTone,
} from "../../shared/snapshot.ts";

export type TraceHighlightState = "active" | "path" | "dimmed";

export interface QuotientNodeData extends Record<string, unknown> {
  node: QuotientNode;
  traceHighlight?: TraceHighlightState;
  traceTone?: TraceTone;
  traceStepIndex?: number;
}

export interface PhaseGroupNodeData extends Record<string, unknown> {
  group: SnapshotGroup;
  nodeCount: number;
  tone: PhaseTone;
}

export interface OrthogonalEdgeData extends Record<string, unknown> {
  edge: QuotientEdge;
  points: ElkPoint[];
  labelPosition?: ElkPoint;
  parallelIndex: number;
  parallelTotal: number;
  traceHighlight?: TraceHighlightState;
  traceTone?: TraceTone;
  onSelectEdge?: (edge: QuotientEdge) => void;
}

export interface LayoutResult {
  nodes: Node[];
  edges: Edge[];
}

export type GraphLayoutFn = (snapshot: FlowModelSnapshot) => Promise<LayoutResult>;

const NODE_WIDTH = 248;
const BASE_NODE_HEIGHT = 96;
const DESCRIPTION_MARGIN_TOP = 4;
const DESCRIPTION_LINE_HEIGHT = 16;
const SELF_LOOP_ROW_HEIGHT = 36;
const GROUP_PADDING_TOP = 44;
const GROUP_PADDING_SIDE = 24;
const GROUP_PADDING_BOTTOM = 24;

let sharedElkInstance: InstanceType<typeof ELK> | null = null;

function getElkInstance(): InstanceType<typeof ELK> {
  if (!sharedElkInstance) {
    sharedElkInstance = new ELK({
      workerFactory: () => new ElkWorker(),
    });
  }
  return sharedElkInstance;
}

export function estimateNodeHeight(node: QuotientNode): number {
  const hasSelfLoops = node.selfLoopActions.length > 0;
  const labelLines = Math.max(1, Math.ceil(node.label.length / 27));
  const trimmedDesc = node.description?.trim() ?? "";
  const descriptionLines =
    trimmedDesc.length > 0 ? Math.min(2, Math.max(1, Math.ceil(trimmedDesc.length / 26))) : 0;
  const descriptionHeight =
    descriptionLines > 0 ? DESCRIPTION_MARGIN_TOP + descriptionLines * DESCRIPTION_LINE_HEIGHT : 0;
  return (
    BASE_NODE_HEIGHT +
    (labelLines - 1) * 20 +
    descriptionHeight +
    (hasSelfLoops ? SELF_LOOP_ROW_HEIGHT : 0)
  );
}

function estimateEdgeLabelWidth(label: string): number {
  return Math.min(260, Math.max(68, label.length * 7 + 24));
}

function computePointsMidpoint(points: ElkPoint[]): ElkPoint | undefined {
  if (points.length === 0) {
    return undefined;
  }
  if (points.length === 1) {
    return points[0];
  }

  let totalLength = 0;
  const segments: Array<{ from: ElkPoint; to: ElkPoint; len: number }> = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i];
    const to = points[i + 1];
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    segments.push({ from, to, len });
    totalLength += len;
  }

  if (totalLength === 0) {
    return points[0];
  }

  const target = totalLength / 2;
  let traversed = 0;
  for (const seg of segments) {
    if (traversed + seg.len >= target && seg.len > 0) {
      const ratio = (target - traversed) / seg.len;
      return {
        x: seg.from.x + (seg.to.x - seg.from.x) * ratio,
        y: seg.from.y + (seg.to.y - seg.from.y) * ratio,
      };
    }
    traversed += seg.len;
  }

  return points[Math.floor(points.length / 2)];
}

export async function layoutSnapshotGraph(snapshot: FlowModelSnapshot): Promise<LayoutResult> {
  if (snapshot.quotientNodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const elk = getElkInstance();
  const groupIdPrefix = "group::";
  const nodeById = new Map(snapshot.quotientNodes.map((n) => [n.id, n]));
  const groupById = new Map(snapshot.groups.map((g) => [g.id, g]));

  const childrenByGroup = new Map<string, QuotientNode[]>();
  const ungroupedNodes: QuotientNode[] = [];

  for (const qNode of snapshot.quotientNodes) {
    if (qNode.groupId && groupById.has(qNode.groupId)) {
      const list = childrenByGroup.get(qNode.groupId);
      if (list) {
        list.push(qNode);
      } else {
        childrenByGroup.set(qNode.groupId, [qNode]);
      }
    } else {
      ungroupedNodes.push(qNode);
    }
  }

  const rootChildren: ElkNode[] = [];

  for (const group of snapshot.groups) {
    const members = childrenByGroup.get(group.id) ?? [];
    if (members.length === 0) {
      continue;
    }
    rootChildren.push({
      id: `${groupIdPrefix}${group.id}`,
      layoutOptions: {
        "elk.padding": `[top=${GROUP_PADDING_TOP},left=${GROUP_PADDING_SIDE},bottom=${GROUP_PADDING_BOTTOM},right=${GROUP_PADDING_SIDE}]`,
        "elk.spacing.nodeNode": "36",
        "elk.layered.spacing.nodeNodeBetweenLayers": "64",
      },
      children: members.map((qNode) => ({
        id: qNode.id,
        width: NODE_WIDTH,
        height: estimateNodeHeight(qNode),
      })),
    });
  }

  for (const qNode of ungroupedNodes) {
    rootChildren.push({
      id: qNode.id,
      width: NODE_WIDTH,
      height: estimateNodeHeight(qNode),
    });
  }

  // Group parallel edges between the same unordered/directed pair so labels stay readable
  const pairTotals = new Map<string, number>();
  const pairSeen = new Map<string, number>();
  for (const edge of snapshot.quotientEdges) {
    const pairKey = `${edge.source}-->${edge.target}`;
    pairTotals.set(pairKey, (pairTotals.get(pairKey) ?? 0) + 1);
  }

  const elkEdges: ElkExtendedEdge[] = snapshot.quotientEdges.map((edge) => ({
    id: edge.id,
    sources: [edge.source],
    targets: [edge.target],
    labels: [
      {
        text: edge.label,
        width: estimateEdgeLabelWidth(edge.label),
        height: 22,
      },
    ],
  }));

  const elkGraph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.spacing.nodeNode": "44",
      "elk.spacing.edgeNode": "32",
      "elk.spacing.edgeEdge": "22",
      "elk.layered.spacing.nodeNodeBetweenLayers": "92",
      "elk.layered.spacing.edgeNodeBetweenLayers": "36",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "24",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    },
    children: rootChildren,
    edges: elkEdges,
  };

  const laidOut = await elk.layout(elkGraph);

  const flowNodes: Node[] = [];
  const groupPositions = new Map<string, ElkPoint>();

  for (const child of laidOut.children ?? []) {
    if (child.id.startsWith(groupIdPrefix)) {
      const rawGroupId = child.id.slice(groupIdPrefix.length);
      const group = groupById.get(rawGroupId);
      if (!group) {
        continue;
      }
      const gx = child.x ?? 0;
      const gy = child.y ?? 0;
      groupPositions.set(child.id, { x: gx, y: gy });

      const groupData: PhaseGroupNodeData = {
        group,
        nodeCount: child.children?.length ?? 0,
        tone: group.tone,
      };

      const groupWidth = child.width ?? 320;
      const groupHeight = child.height ?? 180;
      flowNodes.push({
        id: child.id,
        type: "phaseGroup",
        position: { x: gx, y: gy },
        width: groupWidth,
        height: groupHeight,
        initialWidth: groupWidth,
        initialHeight: groupHeight,
        measured: { width: groupWidth, height: groupHeight },
        style: {
          width: groupWidth,
          height: groupHeight,
        },
        zIndex: 0,
        selectable: false,
        draggable: false,
        data: groupData,
      });

      for (const grandChild of child.children ?? []) {
        const qNode = nodeById.get(grandChild.id);
        if (!qNode) {
          continue;
        }
        const nodeWidth = grandChild.width ?? NODE_WIDTH;
        const nodeHeight = grandChild.height ?? estimateNodeHeight(qNode);
        const nodeData: QuotientNodeData = { node: qNode };
        flowNodes.push({
          id: qNode.id,
          type: "quotientStage",
          parentId: child.id,
          extent: "parent",
          position: { x: grandChild.x ?? 0, y: grandChild.y ?? 0 },
          width: nodeWidth,
          height: nodeHeight,
          initialWidth: nodeWidth,
          initialHeight: nodeHeight,
          measured: { width: nodeWidth, height: nodeHeight },
          style: {
            width: nodeWidth,
            height: nodeHeight,
          },
          zIndex: 10,
          data: nodeData,
        });
      }
    } else {
      const qNode = nodeById.get(child.id);
      if (!qNode) {
        continue;
      }
      const nodeWidth = child.width ?? NODE_WIDTH;
      const nodeHeight = child.height ?? estimateNodeHeight(qNode);
      const nodeData: QuotientNodeData = { node: qNode };
      flowNodes.push({
        id: qNode.id,
        type: "quotientStage",
        position: { x: child.x ?? 0, y: child.y ?? 0 },
        width: nodeWidth,
        height: nodeHeight,
        initialWidth: nodeWidth,
        initialHeight: nodeHeight,
        measured: { width: nodeWidth, height: nodeHeight },
        style: {
          width: nodeWidth,
          height: nodeHeight,
        },
        zIndex: 10,
        data: nodeData,
      });
    }
  }

  // Collect all laid-out ELK edges (both on root and inside compound containers)
  const laidOutEdgeById = new Map<string, { edge: ElkExtendedEdge; offset: ElkPoint }>();

  const registerEdges = (edges: ElkExtendedEdge[] | undefined, containerOffset: ElkPoint) => {
    for (const edge of edges ?? []) {
      const explicitContainerOffset =
        edge.container && groupPositions.has(edge.container)
          ? (groupPositions.get(edge.container) ?? containerOffset)
          : containerOffset;
      laidOutEdgeById.set(edge.id, { edge, offset: explicitContainerOffset });
    }
  };

  registerEdges(laidOut.edges, { x: 0, y: 0 });
  for (const child of laidOut.children ?? []) {
    if (child.edges && child.edges.length > 0) {
      registerEdges(child.edges, { x: child.x ?? 0, y: child.y ?? 0 });
    }
  }

  const flowEdges: Edge[] = snapshot.quotientEdges.map((qEdge) => {
    const pairKey = `${qEdge.source}-->${qEdge.target}`;
    const parallelIndex = pairSeen.get(pairKey) ?? 0;
    pairSeen.set(pairKey, parallelIndex + 1);
    const parallelTotal = pairTotals.get(pairKey) ?? 1;

    const entry = laidOutEdgeById.get(qEdge.id);
    const points: ElkPoint[] = [];
    let labelPosition: ElkPoint | undefined;

    if (entry) {
      const { edge: elkEdge, offset } = entry;
      const section = elkEdge.sections?.[0];
      if (section) {
        points.push({
          x: section.startPoint.x + offset.x,
          y: section.startPoint.y + offset.y,
        });
        for (const bend of section.bendPoints ?? []) {
          points.push({ x: bend.x + offset.x, y: bend.y + offset.y });
        }
        points.push({
          x: section.endPoint.x + offset.x,
          y: section.endPoint.y + offset.y,
        });
      }

      const firstLabel = elkEdge.labels?.[0];
      if (firstLabel && typeof firstLabel.x === "number" && typeof firstLabel.y === "number") {
        labelPosition = {
          x: firstLabel.x + offset.x + (firstLabel.width ?? 0) / 2,
          y: firstLabel.y + offset.y + (firstLabel.height ?? 0) / 2,
        };
      } else {
        labelPosition = computePointsMidpoint(points);
      }
    }

    const edgeData: OrthogonalEdgeData = {
      edge: qEdge,
      points,
      labelPosition,
      parallelIndex,
      parallelTotal,
    };

    return {
      id: qEdge.id,
      source: qEdge.source,
      target: qEdge.target,
      type: "orthogonalEdge",
      data: edgeData,
    };
  });

  return { nodes: flowNodes, edges: flowEdges };
}
