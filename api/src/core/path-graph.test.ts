import { describe, expect, it } from "vitest";

import {
  allocateUniqueChapterKey,
  computeChapterDepths,
  DRAFT_CHAPTER_KEY_REGEX,
  hasBranchingTopology,
  slugifyChapterKey,
  summarizeTopologyStructure,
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
});
