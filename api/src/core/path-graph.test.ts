import { describe, expect, it } from "vitest";

import {
  allocateUniqueChapterKey,
  computeChapterDepths,
  DRAFT_CHAPTER_KEY_REGEX,
  hasBranchingTopology,
  MAX_DRAFT_PARALLEL_WIDTH,
  MAX_DRAFT_ROOT_CHAPTERS,
  slugifyChapterKey,
  summarizeTopologyStructure,
  validateDraftPathReadability,
  validateDraftPathTopology,
  validatePathChapterGraph,
} from "./path-graph";

describe("path-graph", () => {
  it("slugifies Chapter titles to kebab-case and allocates unique suffixes", () => {
    expect(slugifyChapterKey("HTTP Foundations & TLS 1.3!")).toBe("http-foundations-tls-1-3");
    expect(slugifyChapterKey("Café — OWASP Top 10")).toBe("cafe-owasp-top-10");
    expect(slugifyChapterKey("!!!", "root-track")).toBe("root-track");

    expect(DRAFT_CHAPTER_KEY_REGEX.test("http-foundations-tls-1-3")).toBe(true);
    expect(DRAFT_CHAPTER_KEY_REGEX.test("Upper_Case")).toBe(false);
    expect(DRAFT_CHAPTER_KEY_REGEX.test("-leading")).toBe(false);

    const used = new Set<string>();
    expect(allocateUniqueChapterKey("Foundations", used)).toBe("foundations");
    expect(allocateUniqueChapterKey("Foundations", used)).toBe("foundations-2");
    expect(allocateUniqueChapterKey("Foundations", used)).toBe("foundations-3");
  });

  it("validates a linear chain and computes topological depths", () => {
    const draft = [
      { key: "ch-1", prerequisiteKeys: [] },
      { key: "ch-2", prerequisiteKeys: ["ch-1"] },
      { key: "ch-3", prerequisiteKeys: ["ch-2"] },
    ];

    const result = validateDraftPathTopology(draft);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("Expected valid linear topology");
    }

    expect(result.roots).toEqual(["ch-1"]);
    expect(result.topologicalOrder).toEqual(["ch-1", "ch-2", "ch-3"]);
    expect(result.maxWidth).toBe(1);
    expect(result.depthCount).toBe(3);
    expect(hasBranchingTopology(draft)).toBe(false);
    expect(summarizeTopologyStructure(draft)).toEqual({
      chapterCount: 3,
      rootCount: 1,
      depthCount: 3,
      maxWidth: 1,
      forkCount: 0,
      mergeCount: 0,
      hasBranches: false,
    });
  });

  it("validates diamond and multi-root DAGs using longest-path depths", () => {
    const diamond = [
      { id: "root", prerequisiteChapterIds: [] },
      { id: "left", prerequisiteChapterIds: ["root"] },
      { id: "right", prerequisiteChapterIds: ["root"] },
      { id: "deep-right", prerequisiteChapterIds: ["right"] },
      { id: "merge", prerequisiteChapterIds: ["left", "deep-right"] },
    ];

    const validation = validatePathChapterGraph(diamond);
    expect(validation.ok).toBe(true);
    if (!validation.ok) {
      throw new Error("Expected valid diamond topology");
    }

    expect(validation.roots).toEqual(["root"]);
    expect(validation.maxWidth).toBe(2);
    expect(validation.depthCount).toBe(4);
    expect(computeChapterDepths(diamond)).toEqual(
      new Map([
        ["root", 0],
        ["left", 1],
        ["right", 1],
        ["deep-right", 2],
        ["merge", 3],
      ]),
    );
    expect(summarizeTopologyStructure(diamond)).toEqual({
      chapterCount: 5,
      rootCount: 1,
      depthCount: 4,
      maxWidth: 2,
      forkCount: 1,
      mergeCount: 1,
      hasBranches: true,
    });

    const multiRoot = [
      { key: "api-track", prerequisiteKeys: [] },
      { key: "browser-track", prerequisiteKeys: [] },
      { key: "capstone", prerequisiteKeys: ["api-track", "browser-track"] },
    ];
    const multiValidation = validateDraftPathTopology(multiRoot);
    expect(multiValidation.ok).toBe(true);
    expect(hasBranchingTopology(multiRoot)).toBe(true);
    expect(summarizeTopologyStructure(multiRoot)).toEqual({
      chapterCount: 3,
      rootCount: 2,
      depthCount: 2,
      maxWidth: 2,
      forkCount: 0,
      mergeCount: 1,
      hasBranches: true,
    });
  });

  it("rejects invalid keys, duplicate keys, self-loops, dangling refs, cycles, and zero roots", () => {
    expect(
      validateDraftPathTopology([{ key: "Not_Kebab", prerequisiteKeys: [] }]),
    ).toMatchObject({ ok: false, issue: { code: "INVALID_KEY" } });

    expect(
      validateDraftPathTopology([
        { key: "same", prerequisiteKeys: [] },
        { key: "same", prerequisiteKeys: [] },
      ]),
    ).toMatchObject({ ok: false, issue: { code: "DUPLICATE_KEY", nodeId: "same" } });

    expect(
      validateDraftPathTopology([{ key: "root", prerequisiteKeys: ["root"] }]),
    ).toMatchObject({ ok: false, issue: { code: "SELF_LOOP", nodeId: "root" } });

    expect(
      validateDraftPathTopology([{ key: "root", prerequisiteKeys: ["missing"] }]),
    ).toMatchObject({
      ok: false,
      issue: { code: "DANGLING_PREREQUISITE", nodeId: "root", prerequisiteId: "missing" },
    });

    expect(
      validateDraftPathTopology([
        { key: "a", prerequisiteKeys: ["b"] },
        { key: "b", prerequisiteKeys: ["a"] },
      ]),
    ).toMatchObject({ ok: false, issue: { code: "NO_ROOT_CHAPTER" } });

    expect(
      validateDraftPathTopology([
        { key: "root", prerequisiteKeys: [] },
        { key: "a", prerequisiteKeys: ["root", "b"] },
        { key: "b", prerequisiteKeys: ["a"] },
      ]),
    ).toMatchObject({ ok: false, issue: { code: "CYCLE" } });

    expect(() =>
      computeChapterDepths([
        { id: "root", prerequisiteChapterIds: [] },
        { id: "a", prerequisiteChapterIds: ["root", "b"] },
        { id: "b", prerequisiteChapterIds: ["a"] },
      ]),
    ).toThrow(/cycle/i);
  });

  it("validates Draft Path readability bounds (1-3 roots and max parallel width <= 4)", () => {
    expect(MAX_DRAFT_ROOT_CHAPTERS).toBe(3);
    expect(MAX_DRAFT_PARALLEL_WIDTH).toBe(4);

    // 3 roots and parallel width 4 should pass
    const validWide = validateDraftPathTopology([
      { key: "root-1", prerequisiteKeys: [] },
      { key: "root-2", prerequisiteKeys: [] },
      { key: "root-3", prerequisiteKeys: [] },
      { key: "branch-1", prerequisiteKeys: ["root-1"] },
      { key: "branch-2", prerequisiteKeys: ["root-1"] },
      { key: "branch-3", prerequisiteKeys: ["root-2"] },
      { key: "branch-4", prerequisiteKeys: ["root-3"] },
      { key: "capstone", prerequisiteKeys: ["branch-1", "branch-2", "branch-3", "branch-4"] },
    ]);
    expect(validWide.ok).toBe(true);
    if (!validWide.ok) {
      throw new Error("Expected valid wide DAG");
    }
    expect(validateDraftPathReadability(validWide)).toEqual({ ok: true });

    // 4 roots should fail readability
    const fourRoots = validateDraftPathTopology([
      { key: "r1", prerequisiteKeys: [] },
      { key: "r2", prerequisiteKeys: [] },
      { key: "r3", prerequisiteKeys: [] },
      { key: "r4", prerequisiteKeys: [] },
    ]);
    expect(fourRoots.ok).toBe(true);
    if (!fourRoots.ok) {
      throw new Error("Expected four roots topology to be acyclic");
    }
    expect(validateDraftPathReadability(fourRoots)).toMatchObject({
      ok: false,
      issue: { code: "TOO_MANY_ROOTS", rootCount: 4 },
    });

    // 1 root forking into 5 parallel branches (maxWidth 5) should fail readability
    const widthFive = validateDraftPathTopology([
      { key: "root", prerequisiteKeys: [] },
      { key: "b1", prerequisiteKeys: ["root"] },
      { key: "b2", prerequisiteKeys: ["root"] },
      { key: "b3", prerequisiteKeys: ["root"] },
      { key: "b4", prerequisiteKeys: ["root"] },
      { key: "b5", prerequisiteKeys: ["root"] },
    ]);
    expect(widthFive.ok).toBe(true);
    if (!widthFive.ok) {
      throw new Error("Expected width-5 topology to be acyclic");
    }
    expect(validateDraftPathReadability(widthFive)).toMatchObject({
      ok: false,
      issue: { code: "PARALLEL_WIDTH_EXCEEDED", maxWidth: 5 },
    });
  });
});
