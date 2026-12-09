import type { EvalEnvConfig, EvalScenarioReport, RubricJudgeFn } from "./grader";
import type {
  AiPort,
  IntakeBrief,
  IntakeConversationMessage,
  RawDraftPath,
} from "@/core/ports/ai.port";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSeededIntakeBrief, DraftPathSchema } from "@/core/ports/ai.port";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";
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

describe("Branching Paths live Gemini eval suite", () => {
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
      `\n=== Branching Eval Summary (runs=${evalEnv.runs}) ===\n${table}\nReport written to: ${reportPath}\n\n`,
    );
  });

  it("scenario 1: naturally branching topic (structurePreference unset) produces a valid DAG with width <= 3 and unique kebab-case keys", async () => {
    const scenarioName = "1. Naturally branching topic -> valid acyclic DAG (width <= 3)";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const brief: IntakeBrief = {
          ...createSeededIntakeBrief({ experience: "Intermediate", pace: "5–8h", focus: "Hands-on" }),
          goal: "Build strong Application Security fluency across both defensive architecture and vulnerability testing",
          currentBaseline: "Writes TypeScript web APIs and React frontends",
          inScope: ["HTTP security & auth", "Client-side XSS/CSP defense", "SQLi & API hardening", "Capstone threat audit"],
          outOfScope: ["Binary exploitation"],
          preferredFormats: ["docs", "lab"],
          structurePreference: null,
          readyToGenerate: true,
        };
        const messages: IntakeConversationMessage[] = [
          {
            role: "user",
            content: "Cover frontend browser defense and backend API hardening as independent tracks after core HTTP basics, then merge in a capstone.",
          },
        ];

        const rawDraft = await ai.generateDraftPath({
          topic: "Application Security Engineering",
          brief,
          messages,
        });

        return {
          gates: evaluateBranchingDraftGates(rawDraft, {
            expectedStructure: "branching",
          }),
          rubric: {
            goal: "Synthesize a well-scoped branching Draft Path for Application Security without artificial bloat.",
            criteria: [
              { name: "meaningful_parallelism", description: "Parallel Branches represent genuinely independent tracks rather than artificial splits." },
              { name: "prerequisite_sanity", description: "Prerequisites reflect true conceptual dependencies and converge sensibly." },
              { name: "step_quality", description: "Steps remain concrete, actionable, and grounded in Step 1 dossier URLs." },
            ],
            criticalChecks: [
              "Must not flatten into a purely linear sequence when independent tracks exist.",
              "Must keep readable DAG width (<= 3 parallel Branches) and valid kebab-case keys.",
            ],
            evidence: JSON.stringify(rawDraft, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 180_000);

  it("scenario 2: naturally sequential topic (structurePreference unset) stays linear with zero artificial forks", async () => {
    const scenarioName = "2. Naturally sequential topic -> stays strictly linear";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const brief: IntakeBrief = {
          ...createSeededIntakeBrief({ experience: "Intermediate", pace: "4h", focus: "Conceptual" }),
          goal: "Understand Raft leader election, log replication, and safety proofs step by step",
          currentBaseline: "Built single-node TCP services in Go",
          inScope: ["Leader election", "Log replication", "Safety invariants & quorum proofs"],
          outOfScope: ["Byzantine fault tolerance"],
          preferredFormats: ["docs", "article"],
          structurePreference: null,
          readyToGenerate: true,
        };
        const messages: IntakeConversationMessage[] = [
          { role: "user", content: "I want a rigorous linear progression through Distributed Consensus (Raft)." },
        ];

        const rawDraft = await ai.generateDraftPath({
          topic: "Distributed Consensus",
          brief,
          messages,
        });

        return {
          gates: evaluateBranchingDraftGates(rawDraft, {
            expectedStructure: "linear",
          }),
          rubric: {
            goal: "Respect conservative auto-branching by keeping a cumulative sequential subject linear.",
            criteria: [
              { name: "strictly_linear_flow", description: "Chapters build strictly cumulatively without fake parallel forks." },
              { name: "step_coherence", description: "Steps progress cleanly from elections to replication to safety invariants." },
            ],
            criticalChecks: [
              "Must stay linear without unnecessary parallel Branches.",
            ],
            evidence: JSON.stringify(rawDraft, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 180_000);

  it("scenario 3: explicit structurePreference overrides ('linear' -> linear, 'branching' -> branching)", async () => {
    const scenarioName = "3. Explicit structurePreference overrides respected strictly";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const linearBrief: IntakeBrief = {
          ...createSeededIntakeBrief({ experience: "Intermediate", pace: "5h", focus: "Hands-on" }),
          goal: "Learn Web Security strictly one Chapter at a time",
          currentBaseline: "Knows JavaScript and Express",
          inScope: ["XSS", "SQLi", "Auth"],
          structurePreference: "linear",
          readyToGenerate: true,
        };
        const linearDraft = await ai.generateDraftPath({
          topic: "Application Security",
          brief: linearBrief,
          messages: [{ role: "user", content: "Keep all Chapters sequential in one straight line." }],
        });

        const branchingBrief: IntakeBrief = {
          ...createSeededIntakeBrief({ experience: "Intermediate", pace: "5h", focus: "Hands-on" }),
          goal: "Master PostgreSQL Query Tuning across parallel tracks",
          currentBaseline: "Writes SQL daily",
          inScope: ["EXPLAIN & indexing", "Locking & vacuuming"],
          structurePreference: "branching",
          readyToGenerate: true,
        };
        const branchingDraft = await ai.generateDraftPath({
          topic: "PostgreSQL Query Tuning",
          brief: branchingBrief,
          messages: [{ role: "user", content: "Structure indexing and concurrency tuning as parallel Branches after execution-plan basics." }],
        });

        const gates = [
          ...evaluateBranchingDraftGates(linearDraft, { expectedStructure: "linear" })
            .map(g => ({ ...g, name: `linear-override/${g.name}` })),
          ...evaluateBranchingDraftGates(branchingDraft, { expectedStructure: "branching" })
            .map(g => ({ ...g, name: `branching-override/${g.name}` })),
        ];

        const combined = { linearDraft, branchingDraft };
        return {
          gates,
          rubric: {
            goal: "Obey explicit structurePreference: 'linear' even on branching topics and 'branching' when parallel layout is requested.",
            criteria: [
              { name: "override_fidelity", description: "linearDraft has zero parallel Branches; branchingDraft has meaningful parallel Branches." },
              { name: "pedagogical_clarity", description: "Both structures read naturally and remain within 2-8 Chapters." },
            ],
            criticalChecks: [
              "Must never ignore explicit structurePreference in either direction.",
            ],
            evidence: JSON.stringify(combined, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 240_000);

  it("scenario 4: Stage 3 incremental revision preserves >= 80% of unchanged Chapter keys while adding valid new Chapter keys", async () => {
    const scenarioName = "4. Stage 3 incremental revision retains >= 80% untouched Chapter keys";
    const fakeBaseline = createFakeAiAdapter();
    const initialRaw = await fakeBaseline.generateDraftPath({
      topic: "Application Security",
      brief: {
        ...createSeededIntakeBrief({ experience: "Intermediate", focus: "Hands-on" }),
        structurePreference: "branching",
      },
      messages: [],
    });
    const existingDraft = DraftPathSchema.parse({
      ...initialRaw,
      chapters: initialRaw.chapters.map(ch => ({
        ...ch,
        steps: ch.steps.map(st => ({
          ...st,
          resources: st.resources.map(r => ({ ...r, ogImageUrl: null })),
        })),
      })),
    });
    const untouchedKeys = existingDraft.chapters.map(c => c.key);

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const revisedRaw: RawDraftPath = await ai.generateDraftPath({
          topic: "Application Security",
          brief: {
            ...createSeededIntakeBrief({ experience: "Intermediate", focus: "Hands-on" }),
            goal: "Master Application Security with container supply-chain checks",
            currentBaseline: "Web developer",
            inScope: ["HTTP basics", "XSS", "SQLi", "Container security"],
            structurePreference: "branching",
            readyToGenerate: true,
          },
          existingDraft,
          instruction: "Add a new parallel Branch after core-foundations covering Container & Supply-Chain Security while preserving existing Chapters and their keys.",
          messages: [
            {
              role: "user",
              content: "Add a parallel Branch covering Container & Supply-Chain Security after Core Foundations.",
            },
          ],
        });

        return {
          gates: evaluateStage3KeyRetentionGates({
            previousDraft: existingDraft,
            revisedRaw,
            untouchedKeys,
            expectNewKeys: true,
          }),
          rubric: {
            goal: "Revise an existing branching Draft Path incrementally while preserving existing Chapter key slugs for diffing.",
            criteria: [
              { name: "key_preservation", description: "Untouched existing Chapters keep their exact original kebab-case key slugs." },
              { name: "additive_branch_integration", description: "The newly added Branch has a valid kebab-case key and clean prerequisite edges." },
            ],
            criticalChecks: [
              "Must keep >= 80% of untouched Chapter keys intact rather than renaming everything.",
              "Resulting DAG must remain acyclic with >= 1 root and width <= 3.",
            ],
            evidence: JSON.stringify(revisedRaw, null, 2),
          },
        };
      },
    });

    scenarioReports.push(report);
    expect(report.passed, formatScenarioFailureMessage(report)).toBe(true);
  }, 180_000);
});
