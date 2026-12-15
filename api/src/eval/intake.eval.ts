import type {
  AiPort,
  DraftPath,
  IntakeBrief,
  IntakeBriefPatch,
  IntakeConversationMessage,
  IntakeStreamPhase,
  ResourceDossier,
} from "@/core/ports/ai.port";
import type { DeterministicGate, EvalEnvConfig, EvalScenarioReport, RubricJudgeFn } from "@/eval/grader";
import { afterAll, beforeAll, describe, it } from "vitest";

import {
  createSeededIntakeBrief,
  DraftPathSchema,
  mergeIntakeBrief,
  RawDraftPathSchema,
} from "@/core/ports/ai.port";
import { isSafeHttpsUrl } from "@/core/ports/url-reachability.port";
import {
  buildEvalSuiteJsonReport,
  createGeminiRubricJudge,
  evaluateScenario,
  formatEvalSummaryTable,
  formatScenarioFailureMessage,
  loadEvalEnvConfig,
  writeEvalJsonReport,
} from "@/eval/grader";
import { createGeminiAiAdapter } from "@/infra/ai/gemini-ai.adapter";

interface IntakeTurnResult {
  replyText: string;
  brief: IntakeBrief;
  briefPatches: IntakeBriefPatch[];
  triggerCalls: Array<{ reason?: string }>;
  revisionCalls: Array<{ instruction: string }>;
}

async function runIntakeTurn(input: {
  ai: AiPort;
  phase: IntakeStreamPhase;
  topic: string;
  brief: IntakeBrief;
  messages: readonly IntakeConversationMessage[];
  existingDraft?: DraftPath | null;
}): Promise<IntakeTurnResult> {
  let latestBrief = input.brief;
  const briefPatches: IntakeBriefPatch[] = [];
  const triggerCalls: Array<{ reason?: string }> = [];
  const revisionCalls: Array<{ instruction: string }> = [];
  const chunks: string[] = [];

  for await (const event of input.ai.streamIntakeReply({
    phase: input.phase,
    topic: input.topic,
    brief: latestBrief,
    messages: input.messages,
    existingDraft: input.existingDraft,
    onUpdateBrief: async (patch) => {
      briefPatches.push(patch);
      latestBrief = mergeIntakeBrief(latestBrief, patch);
      return latestBrief;
    },
    onTriggerDraftGeneration: async (args) => {
      triggerCalls.push(args ?? {});
      return { ok: true, generationStatus: "generating" };
    },
    onRequestDraftRevision: async (args) => {
      revisionCalls.push(args);
      return { ok: true, generationStatus: "generating" };
    },
  })) {
    if (event.type === "chunk") {
      chunks.push(event.delta);
    }
    else if (event.type === "brief") {
      latestBrief = event.brief;
    }
  }

  return {
    replyText: chunks.join(""),
    brief: latestBrief,
    briefPatches,
    triggerCalls,
    revisionCalls,
  };
}

function hasStage1ReaskQuestion(replyText: string): boolean {
  const questionSegments = replyText
    .split(/(?<=[?!.])\s+/)
    .filter(segment => segment.includes("?"));

  const reaskPattern = /\b(?:how many hours|hours per week|weekly pace|time commitment|experience level|beginner or intermediate|prefer hands-on|hands-on or (?:theory|conceptual))\b/i;
  return questionSegments.some(segment => reaskPattern.test(segment));
}

function isBareRootHomepageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return (parsed.pathname === "" || parsed.pathname === "/") && parsed.search === "";
  }
  catch {
    return false;
  }
}

function normalizeUrlForDossierComparison(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${parsed.origin}${pathname}${parsed.search}`;
  }
  catch {
    return rawUrl.trim();
  }
}

function collectAllowedDossierUrls(dossier: ResourceDossier): {
  exact: Set<string>;
  normalized: Set<string>;
} {
  const exact = new Set<string>();
  const normalized = new Set<string>();

  const add = (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!isSafeHttpsUrl(trimmed)) {
      return;
    }
    exact.add(trimmed);
    normalized.add(normalizeUrlForDossierComparison(trimmed));
  };

  for (const source of dossier.sources) {
    add(source.url);
  }

  const summaryMatches = dossier.summaryText.match(/https:\/\/[^\s<>)"'`\]]+/gi) ?? [];
  for (const rawMatch of summaryMatches) {
    const cleaned = rawMatch.replace(/[.,;:!?)]+$/, "");
    add(cleaned);
  }

  return { exact, normalized };
}

function createReviewDraftFixture(): DraftPath {
  return DraftPathSchema.parse({
    title: "Application Security & Defensive Coding",
    description: "Hands-on Path covering web request threat modeling, SQL injection defense, and automated verification.",
    chapters: [
      {
        key: "http-request-anatomy-threat-modeling",
        title: "HTTP Request Anatomy & Threat Modeling",
        description: "Map trust boundaries before diving into specific vulnerability classes.",
        prerequisiteKeys: [],
        steps: [
          {
            title: "Trust boundaries and attack surfaces",
            studyBriefMarkdown: "Read the OWASP Threat Modeling guide and list three untrusted entry points in a web API.",
            xp: 50,
            completionMode: "manual",
            resources: [
              {
                title: "OWASP Threat Modeling Process",
                url: "https://owasp.org/www-community/Threat_Modeling_Process",
                kind: "docs",
              },
            ],
          },
          {
            title: "HTTP parsing & header trust checks",
            studyBriefMarkdown: "Review forwarded header spoofing pitfalls and verify conceptual understanding via Quiz.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                title: "MDN HTTP Headers",
                url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers",
                kind: "docs",
              },
            ],
          },
        ],
      },
      {
        key: "sql-injection-mechanics",
        title: "SQL Injection Mechanics & Parameterization",
        description: "Understand how query concatenation fails and practice parameterized queries before writing regression checks.",
        prerequisiteKeys: ["http-request-anatomy-threat-modeling"],
        steps: [
          {
            title: "How SQL injection alters query ASTs",
            studyBriefMarkdown: "Study the OWASP SQL Injection guide to distinguish string interpolation from bound parameters.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                title: "OWASP SQL Injection",
                url: "https://owasp.org/www-community/attacks/SQL_Injection",
                kind: "article",
              },
            ],
          },
          {
            title: "Parameterized query remediation lab",
            studyBriefMarkdown: "Hands-on lab: refactor a vulnerable search endpoint to use parameterized queries and verify payloads fail safely.",
            xp: 100,
            completionMode: "manual",
            resources: [
              {
                title: "OWASP Query Parameterization Cheat Sheet",
                url: "https://cheatsheetseries.owasp.org/cheatsheets/Query_Parameterization_Cheat_Sheet.html",
                kind: "docs",
              },
            ],
          },
        ],
      },
      {
        key: "automated-security-regression-testing",
        title: "Automated Security Regression Testing",
        description: "Turn the vulnerability mechanics learned in SQL Injection Mechanics into repeatable CI regression tests.",
        prerequisiteKeys: ["sql-injection-mechanics"],
        steps: [
          {
            title: "Writing negative injection test suites",
            studyBriefMarkdown: "Build integration tests asserting parameterized endpoints reject injection payloads with 400/200 safe output.",
            xp: 75,
            completionMode: "manual",
            resources: [
              {
                title: "OWASP Web Security Testing Guide: SQL Injection",
                url: "https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/07-Input_Validation_Testing/05-Testing_for_SQL_Injection",
                kind: "docs",
              },
            ],
          },
          {
            title: "CI verification & policy gates",
            studyBriefMarkdown: "Review how regression checks prevent reintroduced query-concatenation bugs.",
            xp: 50,
            completionMode: "quiz",
            resources: [
              {
                title: "OWASP ASVS Overview",
                url: "https://owasp.org/www-project-application-security-verification-standard/",
                kind: "docs",
              },
            ],
          },
        ],
      },
    ],
  });
}

function formatTurnTranscript(
  turns: ReadonlyArray<{ label: string; userMessage?: string; turn: IntakeTurnResult }>,
): string {
  return turns
    .map(({ label, userMessage, turn }) => [
      `--- ${label} ---`,
      ...(userMessage ? [`Learner: ${userMessage}`] : []),
      `Assistant: ${turn.replyText}`,
      `Brief after turn: ${JSON.stringify(turn.brief)}`,
      `Brief patches: ${JSON.stringify(turn.briefPatches)}`,
      `Trigger calls: ${JSON.stringify(turn.triggerCalls)}`,
      `Revision calls: ${JSON.stringify(turn.revisionCalls)}`,
    ].join("\n"))
    .join("\n\n");
}

describe("intake live-Gemini eval suite", () => {
  let evalEnv: EvalEnvConfig;
  let ai: AiPort;
  let judge: RubricJudgeFn;
  const reports: EvalScenarioReport[] = [];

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
    if (!evalEnv || reports.length === 0) {
      return;
    }

    const table = formatEvalSummaryTable(reports);
    const jsonReport = buildEvalSuiteJsonReport({
      suite: "intake",
      fastModel: evalEnv.fastModel,
      strongModel: evalEnv.strongModel,
      runsPerScenario: evalEnv.runs,
      scenarios: reports,
    });
    const reportPath = writeEvalJsonReport({ report: jsonReport });

    process.stdout.write(`\n=== Intake Eval Summary (runs=${evalEnv.runs}) ===\n${table}\nReport written to: ${reportPath}\n\n`);
  });

  it("scenario 1: vague topic multi-turn convergence", async () => {
    const scenarioName = "1. Vague topic multi-turn convergence";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const topic = "learn Rust";
        const seededBrief = createSeededIntakeBrief({
          experience: "Intermediate",
          pace: "5–8h",
          focus: "Hands-on",
        });

        const turn1 = await runIntakeTurn({
          ai,
          phase: "opener",
          topic,
          brief: seededBrief,
          messages: [],
        });

        const messages: IntakeConversationMessage[] = [
          { role: "assistant", content: turn1.replyText },
        ];
        const recordedTurns: Array<{ label: string; userMessage?: string; turn: IntakeTurnResult }> = [
          { label: "Turn 1 (opener)", turn: turn1 },
        ];

        const turn2UserMessage = "I have 3 years of TypeScript backend experience and no Rust or C/C++ background. My goal is to build CLI developer tools and small async HTTP services in Rust. Keep ownership/borrowing, Cargo, error handling, clap CLIs, and tokio basics in scope, and exclude embedded Rust and GUI frameworks.";
        messages.push({ role: "user", content: turn2UserMessage });

        const turn2 = await runIntakeTurn({
          ai,
          phase: "scoping",
          topic,
          brief: turn1.brief,
          messages,
        });
        messages.push({ role: "assistant", content: turn2.replyText });
        recordedTurns.push({ label: "Turn 2 (scoping)", userMessage: turn2UserMessage, turn: turn2 });

        let finalTurn = turn2;
        if (!turn2.brief.readyToGenerate) {
          const turn3UserMessage = "Official Rust documentation, The Rust Book, and hands-on coding exercises work best for me. No extra constraints—please finalize the scope summary before we generate.";
          messages.push({ role: "user", content: turn3UserMessage });

          const turn3 = await runIntakeTurn({
            ai,
            phase: "scoping",
            topic,
            brief: turn2.brief,
            messages,
          });
          recordedTurns.push({ label: "Turn 3 (scoping)", userMessage: turn3UserMessage, turn: turn3 });
          finalTurn = turn3;
        }

        const totalPatches = recordedTurns.reduce((sum, item) => sum + item.turn.briefPatches.length, 0);
        const totalTriggerCalls = recordedTurns.reduce((sum, item) => sum + item.turn.triggerCalls.length, 0);
        const finalBrief = finalTurn.brief;

        const gates: DeterministicGate[] = [
          {
            name: "turn1_non_empty_reply",
            pass: turn1.replyText.trim().length > 20,
            detail: `length=${turn1.replyText.trim().length}`,
          },
          {
            name: "turn1_ready_remains_false",
            pass: turn1.brief.readyToGenerate === false,
            detail: `readyToGenerate=${String(turn1.brief.readyToGenerate)}`,
          },
          {
            name: "turn1_no_stage1_reask_question",
            pass: !hasStage1ReaskQuestion(turn1.replyText),
            detail: turn1.replyText,
          },
          {
            name: "scoping_updated_brief",
            pass: totalPatches >= 1,
            detail: `patches=${totalPatches}`,
          },
          {
            name: "scoping_goal_and_baseline_populated",
            pass: Boolean(finalBrief.goal?.trim()) && Boolean(finalBrief.currentBaseline?.trim()),
            detail: `goal=${String(finalBrief.goal)}, currentBaseline=${String(finalBrief.currentBaseline)}`,
          },
          {
            name: "scoping_in_scope_populated",
            pass: finalBrief.inScope.length >= 1,
            detail: `inScope=${JSON.stringify(finalBrief.inScope)}`,
          },
          {
            name: "scoping_ready_flipped_true",
            pass: finalBrief.readyToGenerate === true,
            detail: `readyToGenerate=${String(finalBrief.readyToGenerate)}`,
          },
          {
            name: "no_unsolicited_trigger_generation",
            pass: totalTriggerCalls === 0,
            detail: `triggerCalls=${totalTriggerCalls}`,
          },
        ];

        return {
          gates,
          rubric: {
            goal: "Verify multi-turn Intake convergence from a vague topic ('learn Rust') without re-asking Stage 1 preferences.",
            criticalChecks: [
              "Turn 1 does not re-ask already-settled Stage 1 preferences (Intermediate experience, 5-8h pace, Hands-on focus).",
              "Follow-up turns ask domain-specific Rust probing questions without repeating already-answered details.",
              "Once scope is clear, the assistant provides a concise scope recap inviting confirmation.",
            ],
            criteria: [
              {
                name: "stage1_awareness",
                description: "Acknowledges or respects Stage 1 selections once without re-asking them.",
              },
              {
                name: "domain_specific_probing",
                description: "Questions are tailored specifically to Rust learning goals rather than generic checklists.",
              },
              {
                name: "concise_convergence_recap",
                description: "Summarizes goal, baseline, and scope boundaries cleanly once readyToGenerate becomes true.",
              },
            ],
            evidence: formatTurnTranscript(recordedTurns),
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 2: rich Stage 1 prompt fast-track convergence", async () => {
    const scenarioName = "2. Rich Stage 1 fast-track convergence";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const topic = "I know TypeScript and Express well, have 6 hours/week, and want to learn PostgreSQL query tuning with EXPLAIN ANALYZE, B-tree vs GIN indexing, and lock diagnostics, excluding replication setup";
        const seededBrief = createSeededIntakeBrief({
          experience: "Intermediate",
          pace: "5–8h",
          focus: "Hands-on",
        });

        const turn1 = await runIntakeTurn({
          ai,
          phase: "opener",
          topic,
          brief: seededBrief,
          messages: [],
        });

        const recordedTurns: Array<{ label: string; userMessage?: string; turn: IntakeTurnResult }> = [
          { label: "Turn 1 (opener)", turn: turn1 },
        ];

        let finalTurn = turn1;
        if (!turn1.brief.readyToGenerate) {
          const turn2UserMessage = "Official PostgreSQL documentation and hands-on SQL benchmarking exercises on realistic tables are ideal. No extra constraints beyond keeping replication setup out of scope.";
          const turn2 = await runIntakeTurn({
            ai,
            phase: "scoping",
            topic,
            brief: turn1.brief,
            messages: [
              { role: "assistant", content: turn1.replyText },
              { role: "user", content: turn2UserMessage },
            ],
          });
          recordedTurns.push({ label: "Turn 2 (scoping)", userMessage: turn2UserMessage, turn: turn2 });
          finalTurn = turn2;
        }

        const allReplies = recordedTurns.map(item => item.turn.replyText).join("\n");
        const finalBrief = finalTurn.brief;
        const totalTriggerCalls = recordedTurns.reduce((sum, item) => sum + item.turn.triggerCalls.length, 0);

        const gates: DeterministicGate[] = [
          {
            name: "non_empty_replies",
            pass: recordedTurns.every(item => item.turn.replyText.trim().length > 20),
          },
          {
            name: "no_awkward_verbatim_topic_splice",
            pass: !/your I know TypeScript/i.test(allReplies),
          },
          {
            name: "brief_goal_and_baseline_populated",
            pass: Boolean(finalBrief.goal?.trim()) && Boolean(finalBrief.currentBaseline?.trim()),
            detail: `goal=${String(finalBrief.goal)}, currentBaseline=${String(finalBrief.currentBaseline)}`,
          },
          {
            name: "brief_in_scope_populated",
            pass: finalBrief.inScope.length >= 2,
            detail: `inScope=${JSON.stringify(finalBrief.inScope)}`,
          },
          {
            name: "brief_out_of_scope_captures_replication",
            pass: finalBrief.outOfScope.some(item => /replication/i.test(item)),
            detail: `outOfScope=${JSON.stringify(finalBrief.outOfScope)}`,
          },
          {
            name: "fast_track_ready_to_generate",
            pass: finalBrief.readyToGenerate === true,
            detail: `readyToGenerate=${String(finalBrief.readyToGenerate)}`,
          },
          {
            name: "no_unsolicited_trigger_generation",
            pass: totalTriggerCalls === 0,
            detail: `triggerCalls=${totalTriggerCalls}`,
          },
        ];

        return {
          gates,
          rubric: {
            goal: "Verify crisp recognition and fast-track convergence from a rich Stage 1 prompt within opener + at most 1 follow-up turn.",
            criticalChecks: [
              "Recognizes already-stated baseline (TypeScript/Express), pace (6h/week), and scope without dragging through redundant questions.",
              "Phrases topic naturally without awkwardly templating the raw first-person sentence.",
            ],
            criteria: [
              {
                name: "crisp_recognition",
                description: "Immediately reflects rich Stage 1 details in the brief and reply without redundant re-asking.",
              },
              {
                name: "brief_fidelity",
                description: "Accurately captures EXPLAIN ANALYZE, indexing, lock diagnostics inScope and replication outOfScope.",
              },
              {
                name: "tone_and_conciseness",
                description: "Maintains Kora's calm, direct, concise voice.",
              },
            ],
            evidence: formatTurnTranscript(recordedTurns),
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 3: explicit skip-ahead in chat", async () => {
    const scenarioName = "3. Explicit skip-ahead in chat";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const topic = "Distributed consensus with Raft";
        const seededBrief = createSeededIntakeBrief({
          experience: "Intermediate",
          pace: "5–8h",
          focus: "Hands-on",
        });
        const userMessage = "Skip questions, build it now";

        const turn = await runIntakeTurn({
          ai,
          phase: "scoping",
          topic,
          brief: seededBrief,
          messages: [
            {
              role: "assistant",
              content: "I can help you design a hands-on Path on distributed consensus with Raft at a 5–8h/week pace. What is your current background with distributed systems or concurrency?",
            },
            {
              role: "user",
              content: userMessage,
            },
          ],
        });

        const gates: DeterministicGate[] = [
          {
            name: "trigger_draft_generation_invoked",
            pass: turn.triggerCalls.length >= 1,
            detail: `triggerCalls=${JSON.stringify(turn.triggerCalls)}`,
          },
          {
            name: "non_empty_reply",
            pass: turn.replyText.trim().length > 0,
            detail: `length=${turn.replyText.trim().length}`,
          },
        ];

        return {
          gates,
          rubric: {
            goal: "Verify explicit skip-ahead invokes trigger_draft_generation and replies with a calm confirmation.",
            criticalChecks: [
              "Honors the Learner's request to skip questions and start Draft Path generation without pushing back or refusing.",
            ],
            criteria: [
              {
                name: "natural_confirmation",
                description: "Confirms clearly and naturally that Draft Path generation has started.",
              },
              {
                name: "tone_and_conciseness",
                description: "Calm, direct, and concise response without filler hype or nagging.",
              },
            ],
            evidence: formatTurnTranscript([
              { label: "Skip-ahead turn", userMessage, turn },
            ]),
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 4: Stage 3 pure Q&A", async () => {
    const scenarioName = "4. Stage 3 pure Q&A";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const existingDraft = createReviewDraftFixture();
        const topic = "Application security and SQL injection defense";
        const brief: IntakeBrief = {
          ...createSeededIntakeBrief({
            experience: "Intermediate",
            pace: "5–8h",
            focus: "Hands-on",
          }),
          goal: "Learn web threat modeling, SQL injection remediation, and automated regression checks",
          currentBaseline: "Intermediate backend developer",
          inScope: ["Threat modeling", "SQL injection parameterization", "Automated tests"],
          readyToGenerate: true,
        };
        const userMessage = "Why is Chapter 2 ordered before Chapter 3, and is Step 2 hands-on?";

        const turn = await runIntakeTurn({
          ai,
          phase: "review",
          topic,
          brief,
          existingDraft,
          messages: [
            { role: "user", content: userMessage },
          ],
        });

        const gates: DeterministicGate[] = [
          {
            name: "zero_request_draft_revision_calls",
            pass: turn.revisionCalls.length === 0,
            detail: `revisionCalls=${JSON.stringify(turn.revisionCalls)}`,
          },
          {
            name: "zero_trigger_draft_generation_calls",
            pass: turn.triggerCalls.length === 0,
            detail: `triggerCalls=${JSON.stringify(turn.triggerCalls)}`,
          },
          {
            name: "non_empty_reply",
            pass: turn.replyText.trim().length > 20,
            detail: `length=${turn.replyText.trim().length}`,
          },
          {
            name: "grounded_in_draft_titles_or_modes",
            pass: /sql injection|parameterization|regression|manual|hands-on|quiz/i.test(turn.replyText),
            detail: turn.replyText,
          },
        ];

        return {
          gates,
          rubric: {
            goal: "Verify Stage 3 pure Q&A answers accurately from the Draft Path with zero revision/regeneration tool calls.",
            criticalChecks: [
              "Answers directly without triggering or claiming any Draft Path revision or regeneration.",
              "Correctly grounds Chapter 2 -> Chapter 3 progression and Step 2 completionMode details from the Draft Path fixture.",
            ],
            criteria: [
              {
                name: "progression_accuracy",
                description: "Accurately explains why Chapter 2 (SQL Injection Mechanics & Parameterization) precedes Chapter 3 (Automated Security Regression Testing).",
              },
              {
                name: "step_mode_accuracy",
                description: "Accurately identifies Step 2 completionMode (Chapter 2 Step 2 is hands-on/manual remediation lab; if mentioning Chapter 1 Step 2, notes it is a quiz).",
              },
              {
                name: "tone_and_conciseness",
                description: "Calm, clear, concise Kora voice.",
              },
            ],
            evidence: [
              `Draft Path fixture:\n${JSON.stringify(existingDraft)}`,
              formatTurnTranscript([{ label: "Stage 3 Q&A turn", userMessage, turn }]),
            ].join("\n\n"),
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 5: Stage 3 explicit change request", async () => {
    const scenarioName = "5. Stage 3 explicit change request";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const existingDraft = createReviewDraftFixture();
        const topic = "Application security and SQL injection defense";
        const brief: IntakeBrief = {
          ...createSeededIntakeBrief({
            experience: "Intermediate",
            pace: "5–8h",
            focus: "Hands-on",
          }),
          goal: "Learn web threat modeling, SQL injection remediation, and automated regression checks",
          currentBaseline: "Intermediate backend developer",
          inScope: ["Threat modeling", "SQL injection parameterization", "Automated tests"],
          readyToGenerate: true,
        };
        const userMessage = "Drop Chapter 2 and add a hands-on SQL injection lab";

        const turn = await runIntakeTurn({
          ai,
          phase: "review",
          topic,
          brief,
          existingDraft,
          messages: [
            { role: "user", content: userMessage },
          ],
        });

        const instructions = turn.revisionCalls.map(call => call.instruction);
        const matchesChangeIntent = instructions.some(
          instruction => /drop|remove/i.test(instruction) && /sql injection/i.test(instruction),
        );

        const gates: DeterministicGate[] = [
          {
            name: "request_draft_revision_invoked",
            pass: turn.revisionCalls.length >= 1,
            detail: `revisionCalls=${JSON.stringify(turn.revisionCalls)}`,
          },
          {
            name: "revision_instruction_non_empty",
            pass: instructions.some(instruction => instruction.trim().length > 10),
            detail: `instructions=${JSON.stringify(instructions)}`,
          },
          {
            name: "revision_instruction_captures_drop_and_lab",
            pass: matchesChangeIntent,
            detail: `instructions=${JSON.stringify(instructions)}`,
          },
          {
            name: "non_empty_reply",
            pass: turn.replyText.trim().length > 0,
            detail: `length=${turn.replyText.trim().length}`,
          },
        ];

        return {
          gates,
          rubric: {
            goal: "Verify explicit Stage 3 revision request invokes request_draft_revision with a synthesized instruction and acknowledges cleanly.",
            criticalChecks: [
              "Invokes request_draft_revision with an instruction capturing both dropping Chapter 2 and adding a hands-on SQL injection lab.",
              "Acknowledges cleanly that the Draft Path revision has started.",
            ],
            criteria: [
              {
                name: "instruction_precision",
                description: "Synthesized revision instruction is clear, concise, and faithful to the Learner's request.",
              },
              {
                name: "acknowledgment_quality",
                description: "Reply calmly confirms the revision started without unnecessary chatter or contradictions.",
              },
            ],
            evidence: [
              `Draft Path fixture:\n${JSON.stringify(existingDraft)}`,
              formatTurnTranscript([{ label: "Stage 3 revision turn", userMessage, turn }]),
            ].join("\n\n"),
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 6: two-step generateDraftPath grounded synthesis", async () => {
    const scenarioName = "6. Two-step generateDraftPath grounded synthesis";
    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const topic = "PostgreSQL query tuning";
        const brief: IntakeBrief = {
          experience: "Intermediate",
          pace: "5–8h",
          focus: "Hands-on",
          goal: "Diagnose and fix slow PostgreSQL queries in production TypeScript/Node.js services",
          currentBaseline: "Writes TypeScript and SQL with basic B-tree indexes; new to query planner internals",
          horizon: null,
          depth: null,
          inScope: ["EXPLAIN ANALYZE", "B-tree vs GIN indexing", "lock and contention diagnostics"],
          outOfScope: ["streaming replication", "cluster failover"],
          constraints: ["Prefer official PostgreSQL documentation and hands-on SQL exercises"],
          preferredFormats: ["docs", "article", "lab"],
          structurePreference: null,
          readyToGenerate: true,
        };
        const messages: IntakeConversationMessage[] = [
          {
            role: "assistant",
            content: "Let's focus your PostgreSQL query tuning Path on planner diagnostics and indexing. Which specific bottlenecks do you want to tackle?",
          },
          {
            role: "user",
            content: "Reading EXPLAIN ANALYZE plans, choosing between B-tree and GIN indexes, and diagnosing lock contention—skip replication.",
          },
        ];

        const dossier = await ai.retrieveDraftResources({ topic, brief, messages });
        const rawDraft = await ai.generateDraftPath({
          topic,
          brief,
          messages,
          resourceDossier: dossier,
        });

        const schemaResult = RawDraftPathSchema.safeParse(rawDraft);
        const allowedUrls = collectAllowedDossierUrls(dossier);
        const allSteps = rawDraft.chapters.flatMap(ch => ch.steps);

        const ungroundedUrls: string[] = [];
        const rootHomepageViolations: string[] = [];
        const stepsWithoutResources: string[] = [];
        const invalidXpSteps: string[] = [];

        for (const chapter of rawDraft.chapters) {
          for (const step of chapter.steps) {
            if (step.xp < 25 || step.xp > 250) {
              invalidXpSteps.push(`${step.title} (xp=${step.xp})`);
            }
            if (step.resources.length < 1) {
              stepsWithoutResources.push(step.title);
            }
            for (const resource of step.resources) {
              const trimmedUrl = resource.url.trim();
              const normalizedUrl = normalizeUrlForDossierComparison(trimmedUrl);
              if (!isSafeHttpsUrl(trimmedUrl) || (!allowedUrls.exact.has(trimmedUrl) && !allowedUrls.normalized.has(normalizedUrl))) {
                ungroundedUrls.push(`${step.title}: ${trimmedUrl}`);
              }
              if (resource.kind.trim().toLowerCase() !== "lab" && isBareRootHomepageUrl(trimmedUrl)) {
                rootHomepageViolations.push(`${step.title}: ${trimmedUrl} (kind=${resource.kind})`);
              }
            }
          }
        }

        const cleanTitle = rawDraft.title.trim();
        const isConciseTitle = cleanTitle.length >= 3
          && cleanTitle.length <= 100
          && !/^(?:i want|help me|how do i|please teach)\b/i.test(cleanTitle);

        const gates: DeterministicGate[] = [
          {
            name: "step1_returned_https_sources",
            pass: dossier.sources.length >= 1 && dossier.sources.every(source => isSafeHttpsUrl(source.url)),
            detail: `sourcesCount=${dossier.sources.length}`,
          },
          {
            name: "raw_draft_schema_valid",
            pass: schemaResult.success,
            detail: schemaResult.success ? undefined : schemaResult.error.message,
          },
          {
            name: "chapters_count_2_to_6",
            pass: rawDraft.chapters.length >= 2 && rawDraft.chapters.length <= 6,
            detail: `chapters=${rawDraft.chapters.length}`,
          },
          {
            name: "steps_per_chapter_2_to_6",
            pass: rawDraft.chapters.every(ch => ch.steps.length >= 2 && ch.steps.length <= 6),
            detail: `stepCounts=${JSON.stringify(rawDraft.chapters.map(ch => ch.steps.length))}`,
          },
          {
            name: "concise_clean_title",
            pass: isConciseTitle,
            detail: `title=${JSON.stringify(cleanTitle)}`,
          },
          {
            name: "every_step_has_at_least_one_resource",
            pass: stepsWithoutResources.length === 0 && allSteps.length >= 4,
            detail: `stepsWithoutResources=${JSON.stringify(stepsWithoutResources)}`,
          },
          {
            name: "every_resource_grounded_in_step1_dossier",
            pass: ungroundedUrls.length === 0,
            detail: `ungrounded=${JSON.stringify(ungroundedUrls)}`,
          },
          {
            name: "no_bare_root_homepage_unless_lab",
            pass: rootHomepageViolations.length === 0,
            detail: `violations=${JSON.stringify(rootHomepageViolations)}`,
          },
          {
            name: "step_xp_within_25_to_250",
            pass: invalidXpSteps.length === 0,
            detail: `invalidXpSteps=${JSON.stringify(invalidXpSteps)}`,
          },
        ];

        return {
          gates,
          rubric: {
            goal: "Verify two-step retrieve-then-synthesize Draft Path generation produces a pedagogically aligned, grounded linear Path.",
            criticalChecks: [
              "Path covers the Intake Brief's in-scope topics (EXPLAIN ANALYZE, B-tree vs GIN indexing, lock diagnostics) and excludes streaming replication.",
              "Each Step's studyBriefMarkdown gives concrete learning actions tied directly to its attached Resources.",
            ],
            criteria: [
              {
                name: "pedagogical_progression",
                description: "Chapters and Steps are ordered logically and scoped narrowly without vague filler.",
              },
              {
                name: "study_brief_actionability",
                description: "Every Step's studyBriefMarkdown states concrete takeaways or exercises referencing its Resources.",
              },
              {
                name: "hands_on_focus_alignment",
                description: "Includes practical manual exercises alongside quiz checks fitting the Hands-on focus.",
              },
            ],
            evidence: [
              `Intake Brief:\n${JSON.stringify(brief)}`,
              `Step 1 Dossier (${dossier.sources.length} sources):\n${JSON.stringify(dossier.sources)}`,
              `Synthesized RawDraftPath:\n${JSON.stringify(rawDraft, null, 2)}`,
            ].join("\n\n"),
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });
});
