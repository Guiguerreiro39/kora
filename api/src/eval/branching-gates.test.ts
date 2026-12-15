import type { DraftPath, RawDraftPath } from "@/core/ports/ai.port";
import { describe, expect, it } from "vitest";
import {
  evaluateBranchingDraftGates,
  evaluateStage3KeyRetentionGates,
} from "./branching-gates";

function makeStep(title: string) {
  return {
    title,
    studyBriefMarkdown: "Read docs carefully and verify key invariants.",
    xp: 50,
    completionMode: "quiz" as const,
    resources: [
      {
        title: "Reference Docs",
        url: "https://developer.mozilla.org/en-US/docs/Web/HTTP",
        kind: "docs",
      },
    ],
  };
}

describe("branching-gates deterministic eval helpers", () => {
  it("passes valid branching DAG within bounds and flags width/cycle/structure violations", () => {
    const validBranching: RawDraftPath = {
      title: "AppSec Foundations",
      description: "Diamond DAG",
      chapters: [
        { key: "http-basics", title: "HTTP Basics", description: "", prerequisiteKeys: [], steps: [makeStep("HTTP")] },
        { key: "xss-defense", title: "XSS Defense", description: "", prerequisiteKeys: ["http-basics"], steps: [makeStep("XSS")] },
        { key: "sqli-defense", title: "SQLi Defense", description: "", prerequisiteKeys: ["http-basics"], steps: [makeStep("SQLi")] },
        { key: "capstone", title: "Capstone", description: "", prerequisiteKeys: ["xss-defense", "sqli-defense"], steps: [makeStep("Audit")] },
      ],
    };

    const passGates = evaluateBranchingDraftGates(validBranching, { expectedStructure: "branching" });
    expect(passGates.every(g => g.pass)).toBe(true);

    // Violates linear expectation when structurePreference="linear"
    const mismatchGates = evaluateBranchingDraftGates(validBranching, { expectedStructure: "linear" });
    expect(mismatchGates.find(g => g.name === "structure-preference-match")?.pass).toBe(false);

    // Violates width <= 4 when 5 branches unlock simultaneously (width 4 is now allowed)
    const width4: RawDraftPath = {
      title: "Width 4",
      description: "Width 4",
      chapters: [
        { key: "r", title: "Root", description: "", prerequisiteKeys: [], steps: [makeStep("R")] },
        { key: "b1", title: "B1", description: "", prerequisiteKeys: ["r"], steps: [makeStep("1")] },
        { key: "b2", title: "B2", description: "", prerequisiteKeys: ["r"], steps: [makeStep("2")] },
        { key: "b3", title: "B3", description: "", prerequisiteKeys: ["r"], steps: [makeStep("3")] },
        { key: "b4", title: "B4", description: "", prerequisiteKeys: ["r"], steps: [makeStep("4")] },
      ],
    };
    const width4Gates = evaluateBranchingDraftGates(width4, { expectedStructure: "branching" });
    expect(width4Gates.every(g => g.pass)).toBe(true);

    const tooWide: RawDraftPath = {
      title: "Wide",
      description: "Width 5",
      chapters: [
        ...width4.chapters,
        { key: "b5", title: "B5", description: "", prerequisiteKeys: ["r"], steps: [makeStep("5")] },
      ],
    };
    const wideGates = evaluateBranchingDraftGates(tooWide, { expectedStructure: "branching" });
    expect(wideGates.find(g => g.name === "max-parallel-width")?.pass).toBe(false);
  });

  it("supports expanded Spec #139 bounds (up to 20 Chapters, 30 Steps/Chapter, 3 roots) and scope-calibrated sizing tiers", () => {
    const comprehensiveDraft: RawDraftPath = {
      title: "Comprehensive AppSec",
      description: "12 Chapters with 5 Steps each (60 Steps total) and 3 roots",
      chapters: Array.from({ length: 12 }, (_, idx) => ({
        key: `chapter-${idx + 1}`,
        title: `Chapter ${idx + 1}`,
        description: `Domain ${idx + 1}`,
        prerequisiteKeys: idx < 3 ? [] : [`chapter-${idx - 2}`],
        steps: Array.from({ length: 5 }, (__, sIdx) => makeStep(`Step ${idx + 1}.${sIdx + 1}`)),
      })),
    };

    const compGates = evaluateBranchingDraftGates(comprehensiveDraft, {
      expectedStructure: "branching",
      scopeTier: "comprehensive",
    });
    expect(compGates.every(g => g.pass)).toBe(true);

    // Fails comprehensive gate if compressed to 4 chapters / 8 steps
    const compressedDraft: RawDraftPath = {
      title: "Compressed AppSec",
      description: "Too small for comprehensive",
      chapters: Array.from({ length: 4 }, (_, idx) => ({
        key: `ch-${idx + 1}`,
        title: `Chapter ${idx + 1}`,
        description: "",
        prerequisiteKeys: idx === 0 ? [] : [`ch-${idx}`],
        steps: [makeStep("S1"), makeStep("S2")],
      })),
    };
    const failedCompGates = evaluateBranchingDraftGates(compressedDraft, {
      expectedStructure: "linear",
      scopeTier: "comprehensive",
    });
    expect(failedCompGates.find(g => g.name === "chapter-count-bounds")?.pass).toBe(false);
    expect(failedCompGates.find(g => g.name === "total-step-count-bounds")?.pass).toBe(false);

    // Passes focused tier with 4 chapters * 2 steps = 8 total steps
    const focusedGates = evaluateBranchingDraftGates(compressedDraft, {
      expectedStructure: "linear",
      scopeTier: "focused",
    });
    expect(focusedGates.every(g => g.pass)).toBe(true);

    // Milestone tier expects 5-12 chapters and 20-80 total steps
    const milestoneDraft: RawDraftPath = {
      title: "Milestone Japanese",
      description: "6 Chapters * 4 Steps = 24 Steps",
      chapters: Array.from({ length: 6 }, (_, idx) => ({
        key: `jp-${idx + 1}`,
        title: `JP ${idx + 1}`,
        description: "",
        prerequisiteKeys: idx === 0 ? [] : idx === 1 || idx === 2 ? ["jp-1"] : [`jp-${idx}`],
        steps: Array.from({ length: 4 }, (__, sIdx) => makeStep(`JP Step ${sIdx + 1}`)),
      })),
    };
    expect(
      evaluateBranchingDraftGates(milestoneDraft, { expectedStructure: "branching", scopeTier: "milestone" })
        .every(g => g.pass),
    ).toBe(true);
  });

  it("enforces Stage 3 unchanged Chapter key retention >= 80% and valid new keys", () => {
    const previousDraft: DraftPath = {
      title: "AppSec Foundations",
      description: "Diamond DAG",
      chapters: [
        { key: "http-basics", title: "HTTP Basics", description: "", prerequisiteKeys: [], steps: [{ ...makeStep("HTTP"), resources: [{ title: "Ref", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP", kind: "docs", ogImageUrl: null }] }] },
        { key: "xss-defense", title: "XSS Defense", description: "", prerequisiteKeys: ["http-basics"], steps: [{ ...makeStep("XSS"), resources: [] }] },
        { key: "sqli-defense", title: "SQLi Defense", description: "", prerequisiteKeys: ["http-basics"], steps: [{ ...makeStep("SQLi"), resources: [] }] },
        { key: "capstone", title: "Capstone", description: "", prerequisiteKeys: ["xss-defense", "sqli-defense"], steps: [{ ...makeStep("Audit"), resources: [] }] },
      ],
    };

    const goodRevision: RawDraftPath = {
      ...previousDraft,
      chapters: [
        ...previousDraft.chapters,
        {
          key: "csrf-defense",
          title: "CSRF Defense",
          description: "Protect state-changing requests",
          prerequisiteKeys: ["http-basics"],
          steps: [makeStep("SameSite & tokens")],
        },
      ],
    };
    const goodGates = evaluateStage3KeyRetentionGates({
      previousDraft,
      revisedRaw: goodRevision,
      untouchedKeys: ["http-basics", "xss-defense", "sqli-defense", "capstone"],
      verbatimUntouchedKeys: ["http-basics", "xss-defense", "sqli-defense", "capstone"],
      expectNewKeys: true,
    });
    expect(goodGates.every(g => g.pass)).toBe(true);

    // Mutating an untouched Chapter's Step title violates verbatim retention even if the key is preserved
    const mutatedUntouchedRevision: RawDraftPath = {
      ...goodRevision,
      chapters: goodRevision.chapters.map(ch => ch.key === "xss-defense"
        ? { ...ch, steps: [makeStep("Mutated XSS Step")] }
        : ch),
    };
    const verbatimFailGates = evaluateStage3KeyRetentionGates({
      previousDraft,
      revisedRaw: mutatedUntouchedRevision,
      untouchedKeys: ["http-basics", "xss-defense", "sqli-defense", "capstone"],
      verbatimUntouchedKeys: ["http-basics", "xss-defense", "sqli-defense", "capstone"],
      expectNewKeys: true,
    });
    expect(verbatimFailGates.find(g => g.name === "untouched-chapters-verbatim")?.pass).toBe(false);

    const renamedRevision: RawDraftPath = {
      ...previousDraft,
      chapters: [
        { key: "renamed-1", title: "HTTP Basics", description: "", prerequisiteKeys: [], steps: [makeStep("HTTP")] },
        { key: "renamed-2", title: "XSS", description: "", prerequisiteKeys: ["renamed-1"], steps: [makeStep("XSS")] },
        { key: "renamed-3", title: "SQLi", description: "", prerequisiteKeys: ["renamed-1"], steps: [makeStep("SQLi")] },
      ],
    };
    const badGates = evaluateStage3KeyRetentionGates({
      previousDraft,
      revisedRaw: renamedRevision,
      untouchedKeys: ["http-basics", "xss-defense", "sqli-defense", "capstone"],
      expectNewKeys: true,
    });
    expect(badGates.find(g => g.name === "unchanged-chapter-key-retention")?.pass).toBe(false);
  });
});
