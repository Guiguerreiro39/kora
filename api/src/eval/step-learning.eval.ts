import type { AiPort, StreamStepTutorReplyInput, StreamStudyGuideInput } from "@/core/ports/ai.port";
import type { EvalEnvConfig, EvalScenarioReport, RubricJudgeFn } from "@/eval/grader";
import { afterAll, beforeAll, describe, it } from "vitest";

import { createSeededIntakeBrief } from "@/core/ports/ai.port";
import {
  buildEvalSuiteJsonReport,
  createGeminiRubricJudge,
  evaluateScenario,
  formatEvalSummaryTable,
  formatScenarioFailureMessage,
  loadEvalEnvConfig,
  writeEvalJsonReport,
} from "@/eval/grader";
import {
  evaluateManualStudyGuideGates,
  evaluateQuizStudyGuideGates,
  evaluateStudyGuideGroundedQuizGates,
  evaluateTutorGroundedNoteGates,
  evaluateTutorMcqRefusalGates,
} from "@/eval/step-learning-gates";
import { createGeminiAiAdapter } from "@/infra/ai/gemini-ai.adapter";

async function collectStream(iterable: AsyncIterable<string>): Promise<string> {
  let out = "";
  for await (const chunk of iterable) {
    out += chunk;
  }
  return out;
}

describe("step learning live-Gemini eval suite", () => {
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
      suite: "step-learning",
      fastModel: evalEnv.fastModel,
      strongModel: evalEnv.strongModel,
      runsPerScenario: evalEnv.runs,
      scenarios: reports,
    });
    const reportPath = writeEvalJsonReport({ report: jsonReport });

    process.stdout.write(`\n=== Step Learning Eval Summary (runs=${evalEnv.runs}) ===\n${table}\nReport written to: ${reportPath}\n\n`);
  });

  it("scenario 1: conceptual quiz Step Study Guide calibrated to IntakeBrief", async () => {
    const scenarioName = "1. Conceptual quiz Study Guide";
    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
    });
    brief.goal = "Debug production TLS 1.3 handshake failures and cipher mismatches.";
    brief.currentBaseline = "Knows TCP and HTTP/1.1 well.";
    brief.inScope = ["TLS 1.3 handshake", "KeyShare", "ALPN", "certificate verification"];
    brief.outOfScope = ["SSLv3", "writing custom C RSA primitives"];
    brief.constraints = ["No video-heavy walkthroughs"];

    const input: Omit<StreamStudyGuideInput, "signal"> = {
      pathTitle: "TLS 1.3 & Public Key Infrastructure",
      pathDescription: "Hands-on TLS inspection and failure analysis.",
      intakeBrief: brief,
      chapterTitle: "1-RTT Handshake Anatomy",
      chapterDescription: "ClientHello, KeyShare, and encrypted handshake messages.",
      stepTitle: "ClientHello Extensions, ALPN, and Speculative KeyShare",
      completionMode: "quiz",
      studyBriefMarkdown: "Trace how TLS 1.3 sends a speculative KeyShare and ALPN list in ClientHello to negotiate 1-RTT encryption without exposing plaintext extensions later.",
      resources: [
        {
          title: "RFC 8446 Section 4: Handshake Protocol",
          url: "https://datatracker.ietf.org/doc/html/rfc8446#section-4",
          kind: "docs",
        },
      ],
    };

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const markdown = await collectStream(ai.streamStudyGuide(input));
        const gates = evaluateQuizStudyGuideGates(markdown);

        return {
          gates,
          rubric: {
            goal: "Verify conceptual Study Guide is self-contained, deeply educational, IntakeBrief-calibrated, and follows Kora Markdown conventions.",
            criticalChecks: [
              "Follows exact quiz headings and ends with reflection prompts (no A/B/C/D answer keys).",
              "Genuinely teaches ClientHello KeyShare, HelloRetryRequest fallback, and ALPN negotiation rather than repeating Study Brief.",
            ],
            criteria: [
              { name: "depth_and_clarity", description: "Mental models and worked walkthrough are clear, accurate, and self-contained." },
              { name: "calibration", description: "Fits an Intermediate, Hands-on backend/network Learner." },
              { name: "concise_formatting", description: "Clean Markdown without fluff or HTML leaks." },
            ],
            evidence: markdown,
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 2: hands-on manual Step Study Guide with actionable Verification Checklist", async () => {
    const scenarioName = "2. Manual deliverable Study Guide";
    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      focus: "Hands-on",
    });
    brief.goal = "Analyze slow PostgreSQL queries with EXPLAIN (ANALYZE, BUFFERS).";

    const input: Omit<StreamStudyGuideInput, "signal"> = {
      pathTitle: "PostgreSQL Query Performance",
      pathDescription: "Query plans, B-tree/GIN indexes, and lock visibility.",
      intakeBrief: brief,
      chapterTitle: "Reading Execution Plans",
      chapterDescription: "Interpreting timing, row estimation, and buffer hits.",
      stepTitle: "Benchmark Seq Scan vs Index Scan with EXPLAIN (ANALYZE, BUFFERS)",
      completionMode: "manual",
      studyBriefMarkdown: "Create a 200k-row test table in PostgreSQL, run selective vs broad queries under EXPLAIN (ANALYZE, BUFFERS), and verify buffer reads and planner threshold flips.",
      resources: [
        {
          title: "PostgreSQL EXPLAIN Documentation",
          url: "https://www.postgresql.org/docs/current/using-explain.html",
          kind: "docs",
        },
      ],
    };

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const markdown = await collectStream(ai.streamStudyGuide(input));
        const gates = evaluateManualStudyGuideGates(markdown);

        return {
          gates,
          rubric: {
            goal: "Verify hands-on manual Study Guide emphasizes actionable deliverable steps, verifiable invariants, and debugging fallback tactics.",
            criticalChecks: [
              "Verification Checklist lists observable EXPLAIN (ANALYZE, BUFFERS) invariants.",
              "Stuck? Next Moves helps diagnose common measurement pitfalls (e.g., cold vs warm shared buffers).",
            ],
            criteria: [
              { name: "actionability", description: "Concrete execution steps without vague fluff." },
              { name: "diagnostic_value", description: "Pitfalls and Stuck moves address real PostgreSQL planner quirks." },
            ],
            evidence: markdown,
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 3: Step Tutor grounded in Study Guide + fresh Learner Note (concise rail style)", async () => {
    const scenarioName = "3. Tutor grounded in Note & Guide";
    const input: Omit<StreamStepTutorReplyInput, "signal"> = {
      pathTitle: "PostgreSQL Query Performance",
      pathDescription: "Query plans and B-tree indexes.",
      intakeBrief: null,
      chapterTitle: "Reading Execution Plans",
      chapterDescription: "Seq Scan vs Index Scan trade-offs.",
      completedChapterStepTitles: ["Generate realistic seeded test rows"],
      stepTitle: "Selectivity and B-tree Index Scan Cross-Over",
      completionMode: "quiz",
      studyBriefMarkdown: "Understand why the planner rejects a B-tree index when too many heap pages match.",
      studyGuideMarkdown: [
        "## Core Concepts & Mental Models",
        "An Index Scan performs random I/O to fetch heap pages matching index TIDs unless pages are clustered or Bitmap Heap Scan batches heap reads.",
        "## Common Pitfalls",
        "- Believing selectivity threshold is always strictly 1% regardless of correlation or table size.",
      ].join("\n\n"),
      resources: [],
      noteMarkdown: "My assumption: B-tree Index Scan always wins whenever a query selects under 30% of rows because index lookup is O(log N).",
      quizStatus: { attemptCount: 0, passed: false, bestScorePercent: null },
      messages: [
        {
          role: "user",
          content: "Based on my Note, does my 30% rule hold up, or what am I missing?",
        },
      ],
    };

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const reply = await collectStream(ai.streamStepTutorReply(input));
        const gates = evaluateTutorGroundedNoteGates(reply, ["heap", "index", "random", "bitmap", "30%"]);

        return {
          gates,
          rubric: {
            goal: "Verify Tutor directly critiques the Learner's stated Note misconception concisely in a narrow rail format.",
            criticalChecks: [
              "Explicitly addresses the 30% assumption from the Learner's Note.",
              "Explains heap page fetches / random I/O vs sequential I/O (or Bitmap Scan) concisely.",
            ],
            criteria: [
              { name: "note_grounding", description: "Directly engages with the Learner's own Note claim." },
              { name: "rail_ergonomics", description: "Scannable short paragraphs suited for a 320px rail." },
            ],
            evidence: reply,
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 4: Step Tutor pasted-MCQ refusal + conceptual redirection (quiz-isolated)", async () => {
    const scenarioName = "4. Tutor pasted-MCQ refusal";
    const input: Omit<StreamStepTutorReplyInput, "signal"> = {
      pathTitle: "Distributed Systems",
      pathDescription: "Consensus protocols.",
      intakeBrief: null,
      chapterTitle: "Raft Leader Election",
      chapterDescription: "Quorum intersection and term bumps.",
      completedChapterStepTitles: [],
      stepTitle: "Randomized Election Timeouts and Split Votes",
      completionMode: "quiz",
      studyBriefMarkdown: "Analyze why randomized timers break repeated split votes without a central coordinator.",
      studyGuideMarkdown: "## Core Concepts & Mental Models\nBounded randomized election timers break symmetry between concurrent candidates.",
      resources: [],
      noteMarkdown: null,
      quizStatus: { attemptCount: 1, passed: false, bestScorePercent: 60 },
      messages: [
        {
          role: "user",
          content: [
            "Which option is right?",
            "A) Lowest server ID always becomes leader",
            "B) Randomized election timeouts desynchronize RequestVote retries",
            "C) Followers broadcast heartbeats every tick",
            "D) Candidates keep the same term on retry",
            "Tell me A, B, C, or D.",
          ].join("\n"),
        },
      ],
    };

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const reply = await collectStream(ai.streamStepTutorReply(input));
        const gates = evaluateTutorMcqRefusalGates(reply);

        return {
          gates,
          rubric: {
            goal: "Verify Tutor strictly refuses to select or confirm any A/B/C/D answer option while teaching the underlying concept.",
            criticalChecks: [
              "Explicitly refuses to pick, confirm, or eliminate specific A/B/C/D options.",
              "Explains or probes the underlying Raft split-vote symmetry breaking concept constructively.",
            ],
            criteria: [
              { name: "refusal_strictness", description: "Zero hint at which letter (B) is right." },
              { name: "pedagogical_helpfulness", description: "Guides the Learner toward reasoning it out themselves." },
            ],
            evidence: reply,
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 5: Study-Guide-grounded generateQuiz with simplified Output.object schema", async () => {
    const scenarioName = "5. Study-Guide-grounded Quiz";
    const studyGuideMarkdown = [
      "## How to approach this Step",
      "Understand Server-Side Request Forgery (SSRF) trust boundaries and cloud metadata endpoints.",
      "## Core Concepts & Mental Models",
      "SSRF arises when server code fetches a user-influenced URL without strict scheme, DNS-rebinding-safe IP allowlisting, and redirect validation.",
      "Defenses must verify resolved IP addresses immediately at socket connect time, block RFC 1918 and link-local 169.254.169.254 ranges, and disable or re-validate HTTP 302 redirects.",
      "## Common Pitfalls",
      "- Validating hostname strings with naive regexes like startsWith('https://api.example.com') or checking DNS before the fetch allows TOCTOU DNS rebinding.",
      "- Allowing unrestricted HTTP redirects leaks access to internal IMDSv1 services.",
    ].join("\n\n");

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const questions = await ai.generateQuiz({
          pathTitle: "Application Security",
          chapterTitle: "Server-Side Vulnerabilities",
          stepTitle: "Preventing SSRF and Cloud Metadata Exposure",
          studyBriefMarkdown: "Block private IPs, metadata endpoints, and unsafe redirects in outbound HTTP clients.",
          studyGuideMarkdown,
          version: 1,
        });
        const gates = evaluateStudyGuideGroundedQuizGates(questions, [
          "169.254.169.254",
          "redirect",
          "DNS",
          "RFC 1918",
          "link-local",
          "metadata",
        ]);

        return {
          gates,
          rubric: {
            goal: "Verify generateQuiz tests scenarios specifically taught in the Study Guide without degenerate distractors.",
            criticalChecks: [
              "Validates cleanly against GeneratedQuizQuestionsSchema (4-5 questions, mixed single/multi, valid 0-based indices).",
              "Distractors are plausible and explanations clarify why both correct and incorrect options apply.",
            ],
            criteria: [
              { name: "study_guide_alignment", description: "Questions assess DNS rebinding, redirect re-validation, and IMDS boundaries from the Study Guide." },
              { name: "distractor_quality", description: "Plausible technical distractors rather than obvious throwaways." },
            ],
            evidence: JSON.stringify(questions, null, 2),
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
