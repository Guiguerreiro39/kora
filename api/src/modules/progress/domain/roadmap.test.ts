import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { loadRoadmap, parseRoadmap, RoadmapValidationError } from "@/modules/progress/domain/roadmap";

interface RawRoadmapFixture {
  phases: Array<{
    id: string;
    title: string;
    months: string;
    steps: Array<{
      id: string;
      title: string;
      xp: number;
      resources: Array<{ title: string; url: string; domain?: string }>;
    }>;
  }>;
  badges: Array<{
    id: string;
    name: string;
    description: string;
    glyph: string;
    rule: Record<string, string>;
  }>;
}

const fixturePath = path.join(import.meta.dirname, "__fixtures__", "valid-roadmap.json");
const validFixture: RawRoadmapFixture = JSON.parse(readFileSync(fixturePath, "utf8"));

describe("parseRoadmap", () => {
  it("accepts a valid Roadmap and preserves Phase and Step order", () => {
    const roadmap = parseRoadmap(structuredClone(validFixture));

    expect(roadmap.phases.map(phase => phase.id)).toEqual(["p1-alpha", "p2-beta"]);
    expect(roadmap.phases.map(phase => phase.steps.map(step => step.id))).toEqual([
      ["alpha-one", "alpha-two"],
      ["beta-one"],
    ]);
    expect(roadmap.badges.map(badge => badge.id)).toEqual(["first-step", "phase-alpha"]);
  });

  it("rejects a duplicate id with the path of the duplicate", () => {
    const candidate = structuredClone(validFixture);
    candidate.phases[0].steps[1].id = candidate.phases[0].steps[0].id;

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("phases.0.steps.1.id");
    expect(() => parseRoadmap(candidate)).toThrow("Duplicate");
  });

  it("rejects a Badge id that duplicates a Phase id", () => {
    const candidate = structuredClone(validFixture);
    candidate.badges[0].id = candidate.phases[0].id;

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("badges.0.id");
    expect(() => parseRoadmap(candidate)).toThrow("Duplicate");
  });

  it.each([
    {
      label: "Not A Slug on Step",
      apply: (candidate: RawRoadmapFixture) => {
        candidate.phases[0].steps[0].id = "Not A Slug";
      },
      expectedPath: "phases.0.steps.0.id",
    },
    {
      label: "uppercase on Step",
      apply: (candidate: RawRoadmapFixture) => {
        candidate.phases[0].steps[0].id = "UpperCase";
      },
      expectedPath: "phases.0.steps.0.id",
    },
    {
      label: "spaces on Step",
      apply: (candidate: RawRoadmapFixture) => {
        candidate.phases[0].steps[0].id = "has spaces";
      },
      expectedPath: "phases.0.steps.0.id",
    },
    {
      label: "leading hyphen on Step",
      apply: (candidate: RawRoadmapFixture) => {
        candidate.phases[0].steps[0].id = "-x";
      },
      expectedPath: "phases.0.steps.0.id",
    },
    {
      label: "double hyphen on Step",
      apply: (candidate: RawRoadmapFixture) => {
        candidate.phases[0].steps[0].id = "a--b";
      },
      expectedPath: "phases.0.steps.0.id",
    },
    {
      label: "underscore on Step",
      apply: (candidate: RawRoadmapFixture) => {
        candidate.phases[0].steps[0].id = "snake_case";
      },
      expectedPath: "phases.0.steps.0.id",
    },
    {
      label: "non-slug on Badge",
      apply: (candidate: RawRoadmapFixture) => {
        candidate.badges[0].id = "Not A Slug";
      },
      expectedPath: "badges.0.id",
    },
    {
      label: "non-slug on Phase",
      apply: (candidate: RawRoadmapFixture) => {
        candidate.phases[0].id = "Not A Slug";
      },
      expectedPath: "phases.0.id",
    },
  ])("rejects a non-slug id ($label)", ({ apply, expectedPath }) => {
    const candidate = structuredClone(validFixture);
    apply(candidate);

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow(expectedPath);
  });

  it.each([0, -50, 1001, 12.5])("rejects xp %s", (xp) => {
    const candidate = structuredClone(validFixture);
    candidate.phases[1].steps[0].xp = xp;

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("phases.1.steps.0.xp");
  });

  it("accepts boundary xp values 1 and 1000", () => {
    const candidate = structuredClone(validFixture);
    candidate.phases[0].steps[0].xp = 1;
    candidate.phases[1].steps[0].xp = 1000;

    const roadmap = parseRoadmap(candidate);

    expect(roadmap.phases[0].steps[0].xp).toBe(1);
    expect(roadmap.phases[1].steps[0].xp).toBe(1000);
  });

  it.each([
    "ftp://example.com",
    "javascript:alert(1)",
    "example.com",
    "mailto:a@b.c",
  ])("rejects a non-http Resource url %s", (url) => {
    const candidate = structuredClone(validFixture);
    candidate.phases[0].steps[0].resources[0].url = url;

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("phases.0.steps.0.resources.0.url");
  });

  it("rejects a Resource with an authored domain key", () => {
    const candidate = structuredClone(validFixture);
    candidate.phases[0].steps[0].resources[0].domain = "owasp.org";

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("phases.0.steps.0.resources.0");
  });

  it("rejects an empty Phase", () => {
    const candidate = structuredClone(validFixture);
    candidate.phases[1].steps = [];

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("phases.1.steps");
  });

  it("rejects a Roadmap with no Phases", () => {
    const candidate = structuredClone(validFixture);
    candidate.phases = [];

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("phases");
  });

  it("rejects a Badge rule that points at a missing Phase", () => {
    const candidate = structuredClone(validFixture);
    candidate.badges[1].rule.phaseId = "p9-missing";

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("badges.1.rule.phaseId");
    expect(() => parseRoadmap(candidate)).toThrow("p9-missing");
  });

  it("rejects a Badge rule that points at a missing Step", () => {
    const candidate = structuredClone(validFixture);
    candidate.badges[0].rule = { kind: "stepComplete", stepId: "no-such-step" };

    expect(() => parseRoadmap(candidate)).toThrow(RoadmapValidationError);
    expect(() => parseRoadmap(candidate)).toThrow("badges.0.rule.stepId");
  });

  it("accepts a stepComplete rule that points at an existing Step", () => {
    const candidate = structuredClone(validFixture);
    candidate.badges[0].rule = { kind: "stepComplete", stepId: "beta-one" };

    const roadmap = parseRoadmap(candidate);

    expect(roadmap.badges[0].rule).toEqual({ kind: "stepComplete", stepId: "beta-one" });
  });
});

describe("committed roadmap.json", () => {
  it("parses cleanly and matches the authored Roadmap Phases, Steps, XP totals, and Badges", () => {
    const roadmapPath = path.join(import.meta.dirname, "../../../../roadmap.json");
    const raw: unknown = JSON.parse(readFileSync(roadmapPath, "utf8"));
    const roadmap = parseRoadmap(raw);

    expect(roadmap.phases.map(phase => phase.id)).toEqual([
      "p1-learn-the-attacks",
      "p2-prove-it",
      "p3-get-the-title",
      "p4-if-still-blocked",
    ]);
    expect(roadmap.phases.map(phase => phase.title)).toEqual([
      "Learn the attacks",
      "Prove it",
      "Get the title",
      "If still blocked",
    ]);
    expect(roadmap.phases.map(phase => phase.months)).toEqual([
      "0 to 3",
      "3 to 6",
      "6 to 12",
      "12 to 15",
    ]);

    const stepCounts = roadmap.phases.map(phase => phase.steps.length);
    expect(stepCounts).toEqual([28, 9, 8, 3]);
    expect(stepCounts.reduce((sum, count) => sum + count, 0)).toBe(48);

    const xpPerPhase = roadmap.phases.map(phase =>
      phase.steps.reduce((sum, step) => sum + step.xp, 0),
    );
    expect(xpPerPhase).toEqual([1400, 900, 600, 350]);
    expect(xpPerPhase.reduce((sum, xp) => sum + xp, 0)).toBe(3250);

    expect(roadmap.phases[0].steps.map(step => [step.title, step.xp])).toEqual([
      ["Apprentice labs: SQL injection", 50],
      ["Apprentice labs: Authentication", 50],
      ["Apprentice labs: Path traversal", 50],
      ["Apprentice labs: OS command injection", 50],
      ["Apprentice labs: Business logic vulnerabilities", 50],
      ["Apprentice labs: Information disclosure", 50],
      ["Apprentice labs: Access control", 50],
      ["Apprentice labs: File upload vulnerabilities", 50],
      ["Apprentice labs: SSRF", 50],
      ["Apprentice labs: XXE injection", 50],
      ["Apprentice labs: XSS", 50],
      ["Apprentice labs: CSRF", 50],
      ["Apprentice labs: Clickjacking", 50],
      ["Apprentice labs: CORS", 50],
      ["Practitioner labs: XSS", 50],
      ["Practitioner labs: CSRF", 50],
      ["Practitioner labs: DOM-based", 50],
      ["Practitioner labs: CORS", 50],
      ["Practitioner labs: Clickjacking", 50],
      ["Practitioner labs: JWT", 50],
      ["Practitioner labs: OAuth", 50],
      ["Practitioner labs: Prototype pollution", 50],
      ["Practitioner labs: Access control", 50],
      ["Read OWASP Top 10:2025 and its cheat sheets", 50],
      ["Run OWASP Juice Shop", 50],
      ["Audit one app you own against ASVS and write it up", 100],
      ["Go to an OWASP Porto or Lisboa meetup", 25],
      ["Tell your manager you want security work", 25],
    ]);

    expect(roadmap.phases[1].steps.slice(0, 4).map(step => [step.title, step.xp])).toEqual([
      ["Finish the remaining Practitioner labs", 100],
      ["Do the mystery labs", 50],
      ["Buy Burp Suite Professional", 25],
      ["Pass the BSCP exam", 250],
    ]);

    const managerStep = roadmap.phases[0].steps.find(
      step => step.title === "Tell your manager you want security work",
    );
    expect(managerStep?.resources).toEqual([]);

    expect(roadmap.badges.map(badge => [badge.id, badge.name])).toEqual([
      ["first-step", "First Step"],
      ["learned-the-attacks", "Learned the attacks"],
      ["proved-it", "Proved it"],
      ["bscp-passed", "BSCP passed"],
      ["first-report", "First report"],
      ["first-write-up", "First write-up"],
      ["got-the-title", "Got the title"],
      ["kept-going", "Kept going"],
    ]);
  });

  it("roadmap.lock.json lists every Step id, sorted", () => {
    const roadmapPath = path.join(import.meta.dirname, "../../../../roadmap.json");
    const lockPath = path.join(import.meta.dirname, "../../../../roadmap.lock.json");

    const roadmap = parseRoadmap(JSON.parse(readFileSync(roadmapPath, "utf8")));
    const lockedIds: unknown = JSON.parse(readFileSync(lockPath, "utf8"));
    const stepIds = roadmap.phases.flatMap(phase => phase.steps.map(step => step.id));

    expect(lockedIds).toEqual([...stepIds].sort());
  });
});

describe("loadRoadmap", () => {
  it("loads and validates a Roadmap file", () => {
    const validPath = path.join(import.meta.dirname, "__fixtures__", "valid-roadmap.json");

    const roadmap = loadRoadmap(validPath);

    expect(roadmap.phases.map(phase => phase.id)).toEqual(["p1-alpha", "p2-beta"]);
  });

  it("fails fast on an invalid Roadmap file with the offending path", () => {
    const invalidPath = path.join(import.meta.dirname, "__fixtures__", "invalid-roadmap.json");

    expect(() => loadRoadmap(invalidPath)).toThrow(RoadmapValidationError);
    expect(() => loadRoadmap(invalidPath)).toThrow("phases.0.steps.0.xp");
    expect(() => loadRoadmap(invalidPath)).toThrow(invalidPath);
  });

  it("fails fast when the file is not valid JSON", () => {
    const malformedPath = path.join(import.meta.dirname, "__fixtures__", "malformed-roadmap.json");

    expect(() => loadRoadmap(malformedPath)).toThrow(malformedPath);
  });
});
