import { describe, expect, it } from "vitest";
import {
  computeDraftPathDiff,
  type DiffableDraftPath,
  resolveSelectedChapterKeyAfterRevision,
} from "@/features/intakes/model/draft-path-diff";

function makeDraft(): DiffableDraftPath {
  return {
    title: "Application Security",
    description: "Structured security training.",
    chapters: [
      {
        key: "http-basics",
        title: "HTTP Basics",
        description: "Requests and headers.",
        prerequisiteKeys: [],
        steps: [
          {
            title: "Trace requests",
            xp: 50,
            resources: [{ title: "MDN HTTP", url: "https://developer.mozilla.org", kind: "docs" }],
          },
        ],
      },
      {
        key: "xss-defense",
        title: "XSS Defense",
        description: "Prevent script injection.",
        prerequisiteKeys: ["http-basics"],
        steps: [
          {
            title: "Encode contexts",
            xp: 50,
            resources: [],
          },
        ],
      },
      {
        key: "capstone",
        title: "Security Audit Capstone",
        description: "End-to-end threat review.",
        prerequisiteKeys: ["xss-defense"],
        steps: [
          {
            title: "Write threat report",
            xp: 75,
            resources: [],
          },
        ],
      },
    ],
  };
}

describe("draft-path-diff", () => {
  it("computes incremental diffs by key with priority New > Rewired > Updated and Inspector notes", () => {
    const prev = makeDraft();
    const next: DiffableDraftPath = {
      ...prev,
      chapters: [
        // Updated only (step added)
        {
          ...prev.chapters[0]!,
          steps: [
            ...prev.chapters[0]!.steps,
            { title: "Inspect TLS & cookies", xp: 50, resources: [] },
          ],
        },
        // Both prerequisiteKeys AND content changed -> Rewired wins over Updated
        {
          ...prev.chapters[2]!,
          title: "Combined Audit Capstone",
          prerequisiteKeys: ["http-basics", "sqli-defense"],
        },
        // New parallel Branch
        {
          key: "sqli-defense",
          title: "SQL Injection Defense",
          description: "Parameterized queries.",
          prerequisiteKeys: ["http-basics"],
          steps: [{ title: "Parameterize SQL", xp: 50, resources: [] }],
        },
      ],
    };

    const diff = computeDraftPathDiff(prev, next);
    expect(diff?.kind).toBe("incremental");
    if (!diff || diff.kind !== "incremental") {
      throw new Error("Expected incremental diff");
    }

    expect(diff.addedKeys).toEqual(["sqli-defense"]);
    expect(diff.removedTitles).toEqual(["XSS Defense"]);
    expect(diff.rewiredKeys).toEqual(["capstone"]);
    expect(diff.updatedKeys).toEqual(["http-basics"]);
    expect(diff.markersByKey).toEqual({
      "http-basics": "Updated",
      capstone: "Rewired",
      "sqli-defense": "New",
    });
    expect(diff.notesByKey["http-basics"]).toBe("Steps updated (1 → 2)");
    expect(diff.notesByKey.capstone).toContain("Requires HTTP Basics, SQL Injection Defense");
    expect(diff.notesByKey["sqli-defense"]).toBe("Added in revision · Requires HTTP Basics");
  });

  it("treats prerequisite-only reordering as unchanged", () => {
    const prev = makeDraft();
    const diamondPrev: DiffableDraftPath = {
      ...prev,
      chapters: [
        prev.chapters[0]!,
        prev.chapters[1]!,
        {
          key: "sqli-defense",
          title: "SQLi",
          description: "Queries.",
          prerequisiteKeys: ["http-basics"],
          steps: [{ title: "SQLi lab", xp: 50, resources: [] }],
        },
        {
          ...prev.chapters[2]!,
          prerequisiteKeys: ["xss-defense", "sqli-defense"],
        },
      ],
    };
    const reordered: DiffableDraftPath = {
      ...diamondPrev,
      chapters: diamondPrev.chapters.map((ch) =>
        ch.key === "capstone" ? { ...ch, prerequisiteKeys: ["sqli-defense", "xss-defense"] } : ch,
      ),
    };

    const diff = computeDraftPathDiff(diamondPrev, reordered);
    expect(diff?.kind).toBe("incremental");
    if (diff?.kind === "incremental") {
      expect(diff.markersByKey).toEqual({});
      expect(diff.hasChapterChanges).toBe(false);
    }
  });

  it("collapses 0-overlap revisions into a single replacement notice without noisy per-card badges", () => {
    const prev = makeDraft();
    const replaced: DiffableDraftPath = {
      title: "Completely New Path",
      description: "Different topic.",
      chapters: [
        {
          key: "raft-elections",
          title: "Raft Elections",
          description: "",
          prerequisiteKeys: [],
          steps: [{ title: "Terms", xp: 50, resources: [] }],
        },
        {
          key: "raft-logs",
          title: "Log Replication",
          description: "",
          prerequisiteKeys: ["raft-elections"],
          steps: [{ title: "Commit index", xp: 50, resources: [] }],
        },
      ],
    };

    const diff = computeDraftPathDiff(prev, replaced);
    expect(diff).toEqual({
      kind: "replaced",
      chapterCount: 2,
      summaryText: "Draft Path replaced with 2 Chapters",
      markersByKey: {},
      notesByKey: {},
    });
  });

  it("preserves selected Chapter by key, falling back to first New then first root", () => {
    const prev = makeDraft();
    const nextWithNew: DiffableDraftPath = {
      ...prev,
      chapters: [
        prev.chapters[0]!,
        {
          key: "csrf-defense",
          title: "CSRF Defense",
          description: "",
          prerequisiteKeys: ["http-basics"],
          steps: [{ title: "Tokens", xp: 50, resources: [] }],
        },
        prev.chapters[2]!,
      ],
    };
    const incDiff = computeDraftPathDiff(prev, nextWithNew);

    // Previous key still exists -> preserve it
    expect(resolveSelectedChapterKeyAfterRevision("capstone", nextWithNew, incDiff)).toBe(
      "capstone",
    );
    // Previous key removed, fallback to first New
    expect(resolveSelectedChapterKeyAfterRevision("xss-defense", nextWithNew, incDiff)).toBe(
      "csrf-defense",
    );
    // Previous key removed and no New -> fallback to first root
    const withoutXss = {
      ...prev,
      chapters: [prev.chapters[0]!, prev.chapters[2]!],
    };
    expect(
      resolveSelectedChapterKeyAfterRevision(
        "xss-defense",
        withoutXss,
        computeDraftPathDiff(prev, withoutXss),
      ),
    ).toBe("http-basics");
  });
});
