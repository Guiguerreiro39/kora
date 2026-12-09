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

    // Violates width <= 3 when 4 branches unlock simultaneously
    const tooWide: RawDraftPath = {
      title: "Wide",
      description: "Width 4",
      chapters: [
        { key: "r", title: "Root", description: "", prerequisiteKeys: [], steps: [makeStep("R")] },
        { key: "b1", title: "B1", description: "", prerequisiteKeys: ["r"], steps: [makeStep("1")] },
        { key: "b2", title: "B2", description: "", prerequisiteKeys: ["r"], steps: [makeStep("2")] },
        { key: "b3", title: "B3", description: "", prerequisiteKeys: ["r"], steps: [makeStep("3")] },
        { key: "b4", title: "B4", description: "", prerequisiteKeys: ["r"], steps: [makeStep("4")] },
      ],
    };
    const wideGates = evaluateBranchingDraftGates(tooWide, { expectedStructure: "branching" });
    expect(wideGates.find(g => g.name === "max-parallel-width")?.pass).toBe(false);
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
      expectNewKeys: true,
    });
    expect(goodGates.every(g => g.pass)).toBe(true);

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
