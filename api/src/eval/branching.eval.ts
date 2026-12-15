import type { EvalEnvConfig, EvalScenarioReport, RubricJudgeFn } from "./grader";
import type {
  AiPort,
  DraftChapter,
  DraftPath,
  DraftPathBlueprint,
  IntakeBrief,
  IntakeConversationMessage,
  RawDraftChapter,
  RawDraftPath,
} from "@/core/ports/ai.port";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSeededIntakeBrief, DraftPathSchema } from "@/core/ports/ai.port";
import { createGeminiAiAdapter } from "@/infra/ai/gemini-ai.adapter";
import {
  evaluateBranchingDraftGates,
  evaluateStage3KeyRetentionGates,
} from "./branching-gates";
import {
  buildEvalSuiteJsonReport,
  createGeminiRubricJudge,
  evaluateScenario,
  formatEvalSummaryTable,
  formatScenarioFailureMessage,
  loadEvalEnvConfig,
  writeEvalJsonReport,
} from "./grader";

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      await worker(items[idx]!);
    }
  });
  await Promise.all(runners);
}

interface MultiPassPipelineResult {
  blueprint: DraftPathBlueprint;
  rawDraft: RawDraftPath;
  reusedUnchangedKeys: string[];
}

async function runMultiPassDraftPipeline(
  ai: AiPort,
  input: {
    topic: string;
    brief: IntakeBrief;
    messages: IntakeConversationMessage[];
    existingDraft?: DraftPath | null;
    instruction?: string;
  },
): Promise<MultiPassPipelineResult> {
  const blueprint = await ai.planDraftPathBlueprint({
    topic: input.topic,
    brief: input.brief,
    messages: input.messages,
    existingDraft: input.existingDraft,
    instruction: input.instruction,
  });

  const existingByKey = new Map<string, DraftChapter>(
    input.existingDraft?.chapters.map(ch => [ch.key, ch]) ?? [],
  );
  const assembledChapters = Array.from<RawDraftChapter | null>({ length: blueprint.chapters.length }).fill(null);
  const reusedUnchangedKeys: string[] = [];
  const toExpand: Array<{ index: number; bpChapter: DraftPathBlueprint["chapters"][number]; existingChapter: DraftChapter | null }> = [];

  blueprint.chapters.forEach((bpChapter, index) => {
    const existingChapter = existingByKey.get(bpChapter.key) ?? null;
    if (bpChapter.action === "unchanged" && existingChapter) {
      reusedUnchangedKeys.push(bpChapter.key);
      assembledChapters[index] = {
        key: existingChapter.key,
        title: existingChapter.title,
        description: existingChapter.description,
        prerequisiteKeys: [...bpChapter.prerequisiteKeys],
        steps: existingChapter.steps.map(st => ({
          title: st.title,
          studyBriefMarkdown: st.studyBriefMarkdown,
          xp: st.xp,
          completionMode: st.completionMode,
          resources: st.resources.map(r => ({
            title: r.title,
            url: r.url,
            kind: r.kind,
          })),
        })),
      };
      return;
    }
    toExpand.push({
      index,
      bpChapter,
      existingChapter: bpChapter.action === "added" ? null : existingChapter,
    });
  });

  await runWithConcurrency(toExpand, 3, async (item) => {
    const dossier = await ai.retrieveChapterResources({
      topic: input.topic,
      brief: input.brief,
      blueprint,
      chapter: item.bpChapter,
      existingChapter: item.existingChapter,
      instruction: input.instruction,
    });
    const rawChapter = await ai.generateDraftChapter({
      topic: input.topic,
      brief: input.brief,
      messages: input.messages,
      blueprint,
      chapter: item.bpChapter,
      existingChapter: item.existingChapter,
      instruction: input.instruction,
      resourceDossier: dossier,
    });
    assembledChapters[item.index] = {
      ...rawChapter,
      key: item.bpChapter.key,
      prerequisiteKeys: [...item.bpChapter.prerequisiteKeys],
    };
  });

  return {
    blueprint,
    rawDraft: {
      title: blueprint.title,
      description: blueprint.description,
      chapters: assembledChapters.filter((ch): ch is RawDraftChapter => ch !== null),
    },
    reusedUnchangedKeys,
  };
}

describe("Branching Paths & Multi-Pass Draft Path live Gemini eval suite", () => {
  let evalEnv: EvalEnvConfig;
  let ai: AiPort;
  let judge: RubricJudgeFn;
  const scenarioReports: EvalScenarioReport[] = [];

  beforeAll(() => {
    evalEnv = loadEvalEnvConfig();
    ai = createGeminiAiAdapter({
      apiKey: evalEnv.apiKey,
      fastModel: evalEnv.fastModel,
      strongModel: evalEnv.strongModel,
    });
    judge = createGeminiRubricJudge({
      apiKey: evalEnv.apiKey,
      strongModel: evalEnv.strongModel,
    });
  });

  afterAll(() => {
    if (!evalEnv || scenarioReports.length === 0) {
      return;
    }
    const table = formatEvalSummaryTable(scenarioReports);
    const jsonReport = buildEvalSuiteJsonReport({
      suite: "branching",
      fastModel: evalEnv.fastModel,
      strongModel: evalEnv.strongModel,
      runsPerScenario: evalEnv.runs,
      scenarios: scenarioReports,
    });
    const reportPath = writeEvalJsonReport({ report: jsonReport });
    process.stdout.write(
      `\n=== Branching & Multi-Pass Eval Summary (runs=${evalEnv.runs}) ===\n${table}\nReport written to: ${reportPath}\n\n`,
    );
  });

  it("scenario 1: Focused/Sprint sequential topic via multi-pass pipeline stays compact and strictly linear", async () => {
    const scenarioName = "1. Focused/Sprint sequential Raft -> compact linear Path";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const brief: IntakeBrief = {
          ...createSeededIntakeBrief({ experience: "Intermediate", pace: "4h", focus: "Conceptual" }),
          goal: "Understand Raft leader election, log replication, and safety invariants",
          currentBaseline: "Built single-node TCP services in Go; new to consensus protocols",
          horizon: "2 weeks",
          depth: "foundational overview",
          inScope: ["Leader election & terms", "Log replication", "Safety invariants & quorum proofs"],
          outOfScope: ["Byzantine fault tolerance", "Multi-Paxos optimizations"],
          preferredFormats: ["docs", "article"],
          structurePreference: null,
          readyToGenerate: true,
        };
        const messages: IntakeConversationMessage[] = [
          { role: "user", content: "I want a focused 2-week linear progression through Raft fundamentals." },
        ];

        const { blueprint, rawDraft } = await runMultiPassDraftPipeline(ai, {
          topic: "Distributed Consensus (Raft)",
          brief,
          messages,
        });

        return {
          gates: evaluateBranchingDraftGates(rawDraft, {
            expectedStructure: "linear",
            scopeTier: "focused",
          }),
          rubric: {
            goal: "Synthesize a Focused/Sprint linear multi-pass Draft Path without artificial parallel forks or bloat.",
            criteria: [
              { name: "scope_calibration", description: "Compact 2-6 Chapters and focused Steps appropriate for a 2-week overview." },
              { name: "strictly_linear_flow", description: "Chapters build cumulatively in a strict chain with zero fake forks." },
              { name: "zero_overlap", description: "Steps across Chapters stay cleanly partitioned without duplication." },
            ],
            criticalChecks: [
              "Must stay strictly linear without unnecessary parallel Branches.",
              "Must stay compactly scoped for a 2-week foundational overview.",
            ],
            evidence: JSON.stringify({ blueprint, rawDraft }, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 240_000);

  it("scenario 2: Milestone/Stage Japanese Path via multi-pass pipeline builds a calibrated branching DAG", async () => {
    const scenarioName = "2. Milestone/Stage Japanese -> calibrated branching DAG";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const brief: IntakeBrief = {
          ...createSeededIntakeBrief({ experience: "Intermediate", pace: "6–8h", focus: "Balanced" }),
          goal: "Bridge from JLPT N4 to solid JLPT N3 reading, listening, and conversational fluency",
          currentBaseline: "Knows hiragana, katakana, ~150 kanji, and basic te-form/masu-form grammar; struggles with N3 nuance and natural-speed listening",
          horizon: "3 months",
          depth: "working fluency (JLPT N3 milestone)",
          inScope: [
            "N3 grammar contrasts & register",
            "350 N3 kanji & compound vocabulary",
            "Graded reading comprehension",
            "Natural-speed listening & shadowing",
            "Active sentence production & conversation",
          ],
          outOfScope: ["Classical Japanese", "Formal keigo business correspondence"],
          preferredFormats: ["article", "docs", "video"],
          structurePreference: null,
          readyToGenerate: true,
        };
        const messages: IntakeConversationMessage[] = [
          {
            role: "user",
            content: "Structure core N4 review first, then let me work through kanji/reading and listening/speaking tracks in parallel before an integrated N3 synthesis.",
          },
        ];

        const { blueprint, rawDraft } = await runMultiPassDraftPipeline(ai, {
          topic: "Japanese JLPT N4 to N3 Bridge",
          brief,
          messages,
        });

        return {
          gates: evaluateBranchingDraftGates(rawDraft, {
            expectedStructure: "branching",
            scopeTier: "milestone",
          }),
          rubric: {
            goal: "Synthesize a Milestone-scoped Japanese multi-Chapter DAG with authentic language-learning Steps and non-overlapping parallel tracks.",
            criteria: [
              { name: "japanese_authenticity", description: "Steps target genuine Japanese skills (grammar contrasts, kanji compounds, shadowing, reading) rather than generic templates." },
              { name: "meaningful_parallelism", description: "Parallel Branches represent genuinely independent skill tracks (e.g., kanji/reading vs listening/speaking)." },
              { name: "milestone_sizing", description: "Depth and Step count fit a 3-month JLPT N3 bridge (not compressed to 4 shallow Chapters)." },
            ],
            criticalChecks: [
              "Must produce a valid branching DAG within Milestone bounds (5-12 Chapters, 20-80 Steps, width <= 4).",
              "Chapters must have clear non-overlapping subtopics.",
            ],
            evidence: JSON.stringify({ blueprint, rawDraft }, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 300_000);

  it("scenario 3: Comprehensive/Mastery Application Security Engineering via multi-pass pipeline produces a rich 8-20 Chapter DAG", async () => {
    const scenarioName = "3. Comprehensive AppSec Engineering -> rich multi-Chapter DAG";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const brief: IntakeBrief = {
          ...createSeededIntakeBrief({ experience: "Intermediate", pace: "8–10h", focus: "Hands-on" }),
          goal: "Achieve production-ready Application Security Engineering mastery across threat modeling, defensive architecture, offensive testing, and CI/CD automation",
          currentBaseline: "Writes production TypeScript APIs and React frontends; knows basic TLS and JWT cookies but lacks systematic AppSec depth",
          horizon: "6 months",
          depth: "production-ready mastery",
          inScope: [
            "HTTP & authentication/session security",
            "Browser XSS, CSP, and CSRF defense",
            "SQLi & ORM/data-layer hardening",
            "SSRF, deserialization & API authorization (BOLA/IDOR)",
            "Threat modeling & OWASP ASVS",
            "SAST, DAST & dependency supply-chain CI gates",
            "Container & cloud runtime hardening",
            "Security code review & incident triage",
          ],
          outOfScope: ["Kernel/binary exploitation", "Hardware security modules"],
          preferredFormats: ["docs", "lab", "article"],
          structurePreference: "branching",
          readyToGenerate: true,
        };
        const messages: IntakeConversationMessage[] = [
          {
            role: "user",
            content: "Build a comprehensive 6-month production AppSec curriculum covering web, API, threat modeling, and CI security automation with realistic parallel tracks.",
          },
        ];

        const { blueprint, rawDraft } = await runMultiPassDraftPipeline(ai, {
          topic: "Application Security Engineering",
          brief,
          messages,
        });

        return {
          gates: evaluateBranchingDraftGates(rawDraft, {
            expectedStructure: "branching",
            scopeTier: "comprehensive",
          }),
          rubric: {
            goal: "Verify multi-pass pipeline scales cleanly to Comprehensive/Mastery scope (8-20 Chapters, 40-200 Steps) without collapsing into 4 shallow Chapters or duplicating subtopics.",
            criteria: [
              { name: "comprehensive_breadth_and_depth", description: "Covers all inScope AppSec domains thoroughly with concrete deliverables and zero cross-Chapter duplication." },
              { name: "dag_clarity", description: "Readable branching DAG with 1-3 roots, width <= 4, and sensible merge/capstone convergence." },
              { name: "practice_resource_discipline", description: "Conceptual and hands-on Steps balance verified references with realistic self-contained drills." },
            ],
            criticalChecks: [
              "Must scale into Comprehensive bounds (8-20 Chapters, 40-200 total Steps) rather than collapsing to ~4 Chapters.",
              "Must preserve valid DAG topology with 1-3 roots and width <= 4.",
            ],
            evidence: JSON.stringify({ blueprintTitle: blueprint.title, chapterCount: rawDraft.chapters.length, rawDraft }, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 360_000);

  it("scenario 4: Explicit structurePreference='linear' override flattens a naturally branching topic", async () => {
    const scenarioName = "4. Explicit structurePreference='linear' override respected";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const linearBrief: IntakeBrief = {
          ...createSeededIntakeBrief({ experience: "Intermediate", pace: "5h", focus: "Hands-on" }),
          goal: "Learn core Web Security defenses strictly one Chapter at a time",
          currentBaseline: "Knows JavaScript and Express",
          horizon: "3 weeks",
          depth: "foundational overview",
          inScope: ["HTTP trust boundaries", "XSS & CSP", "SQLi & Auth"],
          structurePreference: "linear",
          readyToGenerate: true,
        };
        const { blueprint, rawDraft } = await runMultiPassDraftPipeline(ai, {
          topic: "Web Application Security",
          brief: linearBrief,
          messages: [{ role: "user", content: "Keep all Chapters strictly sequential in one straight line." }],
        });

        return {
          gates: evaluateBranchingDraftGates(rawDraft, {
            expectedStructure: "linear",
            scopeTier: "focused",
          }),
          rubric: {
            goal: "Obey explicit structurePreference: 'linear' in multi-pass blueprint planning even on naturally branching topics.",
            criteria: [
              { name: "override_fidelity", description: "Produces zero parallel Branches (strict linear prerequisite chain)." },
              { name: "pedagogical_clarity", description: "Progression remains coherent and appropriately sized for a 3-week sprint." },
            ],
            criticalChecks: [
              "Must never introduce parallel Branches when structurePreference is 'linear'.",
            ],
            evidence: JSON.stringify({ blueprint, rawDraft }, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 240_000);

  it("scenario 5: Stage 3 targeted revision preserves untouched Chapter keys and content verbatim while adding a new Branch", async () => {
    const scenarioName = "5. Stage 3 targeted revision preserves untouched Chapters verbatim";
    const existingDraft = DraftPathSchema.parse({
      title: "Application Security Engineering",
      description: "Core AppSec Path covering HTTP foundations, browser defense, API hardening, and threat audit.",
      chapters: [
        {
          key: "core-foundations",
          title: "Core Foundations",
          description: "HTTP trust boundaries and threat modeling basics.",
          prerequisiteKeys: [],
          steps: [
            {
              title: "HTTP request anatomy & trust boundaries",
              studyBriefMarkdown: "Map untrusted inputs across headers, cookies, and request bodies.",
              xp: 50,
              completionMode: "quiz",
              resources: [{ title: "MDN HTTP Overview", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview", kind: "docs", ogImageUrl: null }],
            },
          ],
        },
        {
          key: "browser-defense",
          title: "Browser Defense",
          description: "XSS, CSP, and CSRF mitigations.",
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: "Context-aware output encoding & CSP",
              studyBriefMarkdown: "Prevent DOM and reflected XSS using strict Content-Security-Policy headers.",
              xp: 75,
              completionMode: "quiz",
              resources: [{ title: "MDN CSP", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP", kind: "docs", ogImageUrl: null }],
            },
          ],
        },
        {
          key: "api-hardening",
          title: "API & Data Layer Hardening",
          description: "Parameterized queries, SSRF defense, and object-level authorization.",
          prerequisiteKeys: ["core-foundations"],
          steps: [
            {
              title: "Parameterized SQL & BOLA checks",
              studyBriefMarkdown: "Eliminate SQL injection and enforce per-resource ownership checks.",
              xp: 75,
              completionMode: "manual",
              resources: [{ title: "OWASP Query Parameterization", url: "https://cheatsheetseries.owasp.org/cheatsheets/Query_Parameterization_Cheat_Sheet.html", kind: "docs", ogImageUrl: null }],
            },
          ],
        },
        {
          key: "capstone-audit",
          title: "Capstone Threat Audit",
          description: "Audit and patch an end-to-end web application.",
          prerequisiteKeys: ["browser-defense", "api-hardening"],
          steps: [
            {
              title: "Full-stack security review deliverable",
              studyBriefMarkdown: "Execute an ASVS-aligned threat review and fix findings.",
              xp: 125,
              completionMode: "manual",
              resources: [{ title: "OWASP ASVS", url: "https://owasp.org/www-project-application-security-verification-standard/", kind: "docs", ogImageUrl: null }],
            },
          ],
        },
      ],
    });
    const untouchedKeys = existingDraft.chapters.map(c => c.key);

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const result = await runMultiPassDraftPipeline(ai, {
          topic: "Application Security Engineering",
          brief: {
            ...createSeededIntakeBrief({ experience: "Intermediate", focus: "Hands-on" }),
            goal: "Master Application Security with container & supply-chain defense",
            currentBaseline: "Web developer",
            horizon: "2 months",
            depth: "working fluency",
            inScope: ["HTTP basics", "Browser defense", "API hardening", "Container & supply-chain security"],
            structurePreference: "branching",
            readyToGenerate: true,
          },
          existingDraft,
          instruction: "Add ONE new parallel Branch after core-foundations covering Container & Supply-Chain Security, while keeping core-foundations, browser-defense, api-hardening, and capstone-audit unchanged with their exact keys and Steps.",
          messages: [
            {
              role: "user",
              content: "Add a parallel Branch covering Container & Supply-Chain Security after Core Foundations without modifying existing Chapters.",
            },
          ],
        });

        return {
          gates: evaluateStage3KeyRetentionGates({
            previousDraft: existingDraft,
            revisedRaw: result.rawDraft,
            untouchedKeys,
            verbatimUntouchedKeys: untouchedKeys,
            expectNewKeys: true,
          }),
          rubric: {
            goal: "Verify Stage 3 targeted blueprint revision marks untouched Chapters unchanged, preserves their keys and content verbatim, and integrates a new valid Branch.",
            criteria: [
              { name: "verbatim_preservation", description: "Existing Chapters keep their exact keys, titles, and Steps verbatim." },
              { name: "additive_branch_integration", description: "The newly added Branch has a valid kebab-case key, clean prerequisiteKeys, and concrete Steps." },
            ],
            criticalChecks: [
              "Must mark existing untouched Chapters as action='unchanged' and preserve keys/content verbatim.",
              "Resulting DAG must remain acyclic with 1-3 roots and width <= 4.",
            ],
            evidence: JSON.stringify(result, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 240_000);
});
