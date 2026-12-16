import { describe, expect, it } from "vitest";
import {
  computeBranchStructureSummary,
  computeDependencyLineage,
  computeSugiyamaLayout,
  getTierHeadingLabel,
  groupChaptersByTier,
  hasBranchingTopology,
  SKILL_TREE_LAYER_GAP,
  SKILL_TREE_NODE_HEIGHT,
  SKILL_TREE_NODE_WIDTH,
  SKILL_TREE_PADDING,
  SKILL_TREE_SIBLING_GAP,
} from "@/shared/lib/skill-tree-layout";

describe("skill-tree-layout", () => {
  const diamondNodes = [
    { id: "root", orderIndex: 0, prerequisiteIds: [] },
    { id: "branch-a", orderIndex: 1, prerequisiteIds: ["root"] },
    { id: "branch-b", orderIndex: 2, prerequisiteIds: ["root"] },
    { id: "capstone", orderIndex: 3, prerequisiteIds: ["branch-a", "branch-b"] },
  ] as const;

  it("computes deterministic synchronous top-down Sugiyama coordinates and routed edges", () => {
    const first = computeSugiyamaLayout({ nodes: diamondNodes });
    const second = computeSugiyamaLayout({ nodes: diamondNodes });
    expect(first).toEqual(second);

    expect(first.layers).toEqual([
      { depth: 0, nodeIds: ["root"] },
      { depth: 1, nodeIds: ["branch-a", "branch-b"] },
      { depth: 2, nodeIds: ["capstone"] },
    ]);

    expect(first.nodes.root).toMatchObject({
      depth: 0,
      width: SKILL_TREE_NODE_WIDTH,
      height: SKILL_TREE_NODE_HEIGHT,
      y: SKILL_TREE_PADDING,
    });
    const rootNode = first.nodes.root;
    const branchANode = first.nodes["branch-a"];
    const branchBNode = first.nodes["branch-b"];
    const capstoneNode = first.nodes.capstone;
    if (!rootNode || !branchANode || !branchBNode || !capstoneNode) {
      throw new Error("Expected layout nodes for diamond DAG");
    }

    expect(branchANode.x).toBeLessThan(branchBNode.x);
    expect(branchBNode.x - branchANode.x).toBe(SKILL_TREE_NODE_WIDTH + SKILL_TREE_SIBLING_GAP);
    expect(rootNode.x).toBe(capstoneNode.x);
    expect(capstoneNode.y).toBe(
      SKILL_TREE_PADDING + 2 * (SKILL_TREE_NODE_HEIGHT + SKILL_TREE_LAYER_GAP),
    );
    expect(first.edges.map((e) => e.id)).toEqual([
      "root->branch-a",
      "root->branch-b",
      "branch-a->capstone",
      "branch-b->capstone",
    ]);
    expect(first.edges[0]?.path).toMatch(/^M .+ C .+/);
  });

  it("minimizes edge crossings via barycenter sweeps for crossed wide DAGs", () => {
    const crossed = [
      { id: "r0", orderIndex: 0, prerequisiteIds: [] },
      { id: "r1", orderIndex: 1, prerequisiteIds: [] },
      // Listed in reverse orderIndex relative to roots, should reorder beneath r1 & r0
      { id: "c0", orderIndex: 2, prerequisiteIds: ["r1"] },
      { id: "c1", orderIndex: 3, prerequisiteIds: ["r0"] },
    ];
    const layout = computeSugiyamaLayout({ nodes: crossed });
    const c0Node = layout.nodes.c0;
    const c1Node = layout.nodes.c1;
    if (!c0Node || !c1Node) {
      throw new Error("Expected crossed layout nodes");
    }
    expect(c1Node.x).toBeLessThan(c0Node.x);
  });

  it("computes full upstream and downstream lineage sets without self-inclusion", () => {
    const deepDag = [
      ...diamondNodes,
      { id: "post-capstone", orderIndex: 4, prerequisiteIds: ["capstone"] },
    ];
    const lineage = computeDependencyLineage(deepDag, "branch-a");
    expect(Array.from(lineage.directPrereqIds)).toEqual(["root"]);
    expect(Array.from(lineage.ancestorIds)).toEqual(["root"]);
    expect(Array.from(lineage.directUnlockIds)).toEqual(["capstone"]);
    expect(new Set(lineage.descendantIds)).toEqual(new Set(["capstone", "post-capstone"]));

    const capstoneLineage = computeDependencyLineage(deepDag, "capstone");
    expect(new Set(capstoneLineage.directPrereqIds)).toEqual(new Set(["branch-a", "branch-b"]));
    expect(new Set(capstoneLineage.ancestorIds)).toEqual(new Set(["branch-a", "branch-b", "root"]));
  });

  it("groups Chapters by longest-path topological tier for mobile branch lists", () => {
    const draftLike = [
      { key: "root-a", prerequisiteKeys: [] },
      { key: "root-b", prerequisiteKeys: [] },
      { key: "deep-merge", prerequisiteKeys: ["root-a", "root-b"] },
    ];
    const tiers = groupChaptersByTier(draftLike);
    expect(
      tiers.map((t) => ({ depth: t.depth, label: t.label, isParallel: t.isParallel })),
    ).toEqual([
      { depth: 0, label: "Parallel Entry Tracks", isParallel: true },
      { depth: 1, label: "Capstone", isParallel: false },
    ]);
    expect(getTierHeadingLabel(1, 2, 4, true)).toBe("Convergence & Specialization");
    expect(getTierHeadingLabel(1, 2, 4, false)).toBe("Parallel Branches");
    expect(getTierHeadingLabel(0, 1, 3, false)).toBe("Foundation");
  });

  it("distinguishes linear chains vs multi-root/fork/merge branching topologies and summarizes structure", () => {
    const linear = [
      { id: "c1", orderIndex: 0, prerequisiteIds: [] },
      { id: "c2", orderIndex: 1, prerequisiteIds: ["c1"] },
      { id: "c3", orderIndex: 2, prerequisiteIds: ["c2"] },
    ];
    expect(hasBranchingTopology(linear)).toBe(false);
    expect(computeBranchStructureSummary(linear)).toMatchObject({
      hasBranches: false,
      rootCount: 1,
      maxParallelWidth: 1,
      summaryLine: "Linear sequence · 1 Chapter unlocked at a time",
    });

    expect(hasBranchingTopology(diamondNodes)).toBe(true);
    expect(computeBranchStructureSummary(diamondNodes)).toEqual({
      rootCount: 1,
      maxParallelWidth: 2,
      forkCount: 1,
      mergeCount: 1,
      hasBranches: true,
      summaryLine: "Starts with 1 root Chapter · Up to 2 parallel Branches",
    });

    const multiRoot = [
      { key: "frontend", prerequisiteKeys: [] },
      { key: "backend", prerequisiteKeys: [] },
    ];
    expect(hasBranchingTopology(multiRoot)).toBe(true);
    expect(computeBranchStructureSummary(multiRoot)).toMatchObject({
      rootCount: 2,
      maxParallelWidth: 2,
      hasBranches: true,
      summaryLine: "Starts with 2 root Chapters · Up to 2 parallel Branches",
    });
  });
});
