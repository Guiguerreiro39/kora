import type {
  AiPort,
  StreamChapterSummaryInput,
  StreamStepTutorReplyInput,
  StreamStudyGuideInput,
} from "@/core/ports/ai.port";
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
  evaluateChapterSummaryGates,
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

  it("scenario 1: deep AppSec conceptual quiz Study Guide calibrated to IntakeBrief and Step XP", async () => {
    const scenarioName = "1. Deep AppSec conceptual Study Guide";
    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
    });
    brief.goal = "Eliminate SSRF and outbound trust-boundary flaws in production Node.js/TypeScript services.";
    brief.currentBaseline = "Writes Express/Fastify HTTP services; unfamiliar with DNS rebinding and cloud IMDS boundaries.";
    brief.horizon = "3 months";
    brief.depth = "production-ready mastery";
    brief.inScope = ["SSRF trust boundaries", "DNS rebinding", "IMDSv2", "redirect validation"];
    brief.outOfScope = ["Kernel netfilter internals"];
    brief.constraints = ["No video-heavy walkthroughs"];

    const input: Omit<StreamStudyGuideInput, "signal"> = {
      pathTitle: "Application Security Engineering",
      pathDescription: "Production web and API security architecture.",
      intakeBrief: brief,
      chapterTitle: "Server-Side Vulnerabilities",
      chapterDescription: "SSRF, outbound client hardening, and cloud metadata boundaries.",
      stepTitle: "Preventing SSRF, DNS Rebinding, and Cloud Metadata Exposure",
      stepXp: 100,
      completionMode: "quiz",
      studyBriefMarkdown: "Trace how server-side URL fetchers bypass naive hostname regexes via DNS rebinding and HTTP 302 redirects to reach 169.254.169.254, and enforce socket-time IP pinning.",
      resources: [
        {
          title: "OWASP SSRF Prevention Cheat Sheet",
          url: "https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html",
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
        const gates = evaluateQuizStudyGuideGates(markdown, {
          expectedKeywords: ["169.254.169.254", "DNS", "redirect"],
        });

        return {
          gates,
          rubric: {
            goal: "Verify conceptual AppSec Study Guide reaches textbook depth (~1,500-2,800 words), includes realistic code diffs/HTTP traces, and follows Kora Markdown conventions.",
            criticalChecks: [
              "Follows exact quiz headings and ends with reflection prompts (no A/B/C/D answer keys).",
              "Includes concrete vulnerable vs. patched code or HTTP/DNS trace demonstrating socket-connect IP validation and redirect handling.",
            ],
            criteria: [
              { name: "depth_and_clarity", description: "Mental models, DNS rebinding mechanics, and worked walkthrough are deep, accurate, and self-contained." },
              { name: "calibration", description: "Matches Intermediate, production-ready mastery depth and 100 XP scope." },
              { name: "domain_artifacts", description: "Includes realistic engineering artifacts (vulnerable vs. patched diff, invariants, pitfalls)." },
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
  }, 300_000);

  it("scenario 2: hands-on manual Step Study Guide with actionable Verification Checklist", async () => {
    const scenarioName = "2. Manual deliverable Study Guide";
    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      focus: "Hands-on",
    });
    brief.goal = "Analyze slow PostgreSQL queries with EXPLAIN (ANALYZE, BUFFERS).";
    brief.horizon = "6 weeks";
    brief.depth = "working fluency";

    const input: Omit<StreamStudyGuideInput, "signal"> = {
      pathTitle: "PostgreSQL Query Performance",
      pathDescription: "Query plans, B-tree/GIN indexes, and lock visibility.",
      intakeBrief: brief,
      chapterTitle: "Reading Execution Plans",
      chapterDescription: "Interpreting timing, row estimation, and buffer hits.",
      stepTitle: "Benchmark Seq Scan vs Index Scan with EXPLAIN (ANALYZE, BUFFERS)",
      stepXp: 125,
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
        const gates = evaluateManualStudyGuideGates(markdown, {
          expectedKeywords: ["EXPLAIN", "BUFFERS", "Index Scan"],
        });

        return {
          gates,
          rubric: {
            goal: "Verify hands-on manual Study Guide achieves deep practical coverage (~1,000-2,000 words), verifiable invariants, and debugging fallback tactics.",
            criticalChecks: [
              "Verification Checklist lists observable EXPLAIN (ANALYZE, BUFFERS) invariants.",
              "Stuck? Next Moves helps diagnose common measurement pitfalls (e.g., cold vs warm shared buffers, stale ANALYZE stats).",
            ],
            criteria: [
              { name: "actionability", description: "Concrete SQL/execution steps without vague fluff." },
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

  it("scenario 3: domain-adaptive Japanese Study Guide uses native script, grammar contrast tables, dialogues, and drills", async () => {
    const scenarioName = "3. Domain-adaptive Japanese Study Guide";
    const brief = createSeededIntakeBrief({
      experience: "Beginner",
      pace: "5–8h",
      focus: "Balanced",
    });
    brief.goal = "Reach JLPT N4 conversational and reading fluency for everyday situations in Japan.";
    brief.currentBaseline = "Reads hiragana and katakana; knows basic です/ます forms but regularly confuses は vs が and に vs で.";
    brief.horizon = "6 months";
    brief.depth = "working fluency (JLPT N4)";
    brief.inScope = ["は vs が contrast", "情報構造 (old vs new info)", "subordinate clause subjects"];
    brief.outOfScope = ["classical Japanese", "keigo business correspondence"];

    const input: Omit<StreamStudyGuideInput, "signal"> = {
      pathTitle: "Japanese JLPT N4 Fluency",
      pathDescription: "Structured grammar contrasts, kanji, listening, and active production.",
      intakeBrief: brief,
      chapterTitle: "Core Particle Nuances",
      chapterDescription: "Distinguishing topic marker は from subject marker が in natural discourse.",
      stepTitle: "Mastering Topic は (wa) vs. Subject が (ga) in Context",
      stepXp: 75,
      completionMode: "quiz",
      studyBriefMarkdown: "Contrast topic-comment framing (は) against exhaustive/new-information focus (が) and subordinate-clause subjects through natural dialogues and contrast tables.",
      resources: [],
    };

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const markdown = await collectStream(ai.streamStudyGuide(input));
        const gates = evaluateQuizStudyGuideGates(markdown, {
          expectedKeywords: ["は", "が", "です", "ます"],
        });

        return {
          gates,
          rubric: {
            goal: "Verify Study Guide adapts authentically to Japanese language learning instead of forcing engineering/code patterns.",
            criticalChecks: [
              "Follows exact quiz headings and closes with Quick Self-Check reflection prompts.",
              "Presents authentic Japanese script with readings/glosses, a grammar contrast table, realistic dialogue(s), and active production prompts.",
            ],
            criteria: [
              { name: "language_pedagogy_authenticity", description: "Teaches は vs が discourse/subordinate rules accurately with natural Japanese sentences and glosses." },
              { name: "depth_and_self_containment", description: "Rich, self-contained explanation scaled to 75 XP and JLPT N4 working fluency." },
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

  it("scenario 4: Study-Guide-grounded Chapter Summary synthesizes full Study Guides, Notes, and IntakeBrief on strongModel", async () => {
    const scenarioName = "4. Study-Guide-grounded Chapter Summary";
    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
    });
    brief.goal = "Harden backend Node.js services against SSRF and SQL injection.";
    brief.horizon = "3 months";
    brief.depth = "production-ready mastery";

    const input: Omit<StreamChapterSummaryInput, "signal"> = {
      pathTitle: "Application Security Engineering",
      chapterTitle: "Server-Side Trust Boundaries",
      chapterDescription: "Defending outbound HTTP clients and database queries against injection and pivoting.",
      intakeBrief: brief,
      steps: [
        {
          title: "Preventing SSRF and Cloud Metadata Exposure",
          studyBriefMarkdown: "Block private IPs and IMDS endpoints in outbound fetches.",
          studyGuideMarkdown: [
            "## Core Concepts & Mental Models",
            "SSRF occurs when user-controlled URLs reach internal network interfaces. Enforce scheme allowlists, resolve DNS once and pin the validated non-RFC-1918 / non-169.254.169.254 IP at socket connect time to prevent TOCTOU DNS rebinding, and disable or re-validate HTTP 302 redirects.",
            "## Common Pitfalls",
            "- Relying on hostname string checks like startsWith('https://api.example.com') fails against DNS rebinding and 302 redirects to IMDSv1.",
          ].join("\n\n"),
          noteMarkdown: "Remember: always enforce IMDSv2 hop-limit=1 in AWS and re-validate redirect Location headers.",
        },
        {
          title: "Parameterized Queries and ORM Escape Hatches",
          studyBriefMarkdown: "Eliminate SQL injection via bound parameters.",
          studyGuideMarkdown: [
            "## Core Concepts & Mental Models",
            "Prepared statements send the SQL AST template separately from bound parameter values so untrusted data can never alter SQL grammar. Watch out for dynamic ORDER BY column identifiers, which parameters cannot bind—use strict explicit allowlist maps instead.",
          ].join("\n\n"),
          noteMarkdown: null,
        },
      ],
    };

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const summary = await collectStream(ai.streamChapterSummary(input));
        const gates = evaluateChapterSummaryGates(summary, {
          expectedKeywords: ["169.254.169.254", "DNS", "redirect", "ORDER BY", "allowlist"],
          expectFromYourNotes: true,
        });

        return {
          gates,
          rubric: {
            goal: "Verify Chapter Summary synthesizes the full Study Guides (beyond brief Study Briefs), integrates Learner Notes, and draws cross-Step connections.",
            criticalChecks: [
              "Includes Key Takeaways, Mental Models & Decision Rules, Quick-Reference Patterns, Common Pitfalls, and From Your Notes.",
              "Synthesizes specific Study Guide mechanics (socket-time IP pinning / DNS rebinding / ORDER BY allowlists) and Learner Note (IMDSv2 / redirect Location).",
            ],
            criteria: [
              { name: "study_guide_synthesis", description: "Captures nuanced Study Guide invariants rather than superficially paraphrasing 1-sentence Study Briefs." },
              { name: "note_integration", description: "Weaves the Learner's IMDSv2 Note insight accurately." },
            ],
            evidence: summary,
          },
        };
      },
    });

    reports.push(report);
    if (!report.passed) {
      throw new Error(formatScenarioFailureMessage(report));
    }
  });

  it("scenario 5: 6-8 question Study-Guide-grounded generateQuiz calibrated to IntakeBrief", async () => {
    const scenarioName = "5. Calibrated 6-8 question Quiz";
    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
    });
    brief.goal = "Harden production Node.js services against SSRF and DNS rebinding.";
    brief.currentBaseline = "Writes Express/Fastify HTTP handlers.";
    brief.horizon = "3 months";
    brief.depth = "production-ready mastery";

    const studyGuideMarkdown = [
      "## How to approach this Step",
      "Understand Server-Side Request Forgery (SSRF) trust boundaries and cloud metadata endpoints.",
      "## Core Concepts & Mental Models",
      "SSRF arises when server code fetches a user-influenced URL without strict scheme, DNS-rebinding-safe IP allowlisting, and redirect validation.",
      "Defenses must verify resolved IP addresses immediately at socket connect time, block RFC 1918 and link-local 169.254.169.254 ranges, require IMDSv2 session tokens, and disable or re-validate HTTP 302 redirects.",
      "## Worked Example / Walkthrough",
      "An attacker registers rebind.attacker.example with TTL=0 returning 93.184.216.34 on lookup #1 (passing a naive pre-flight check) and 169.254.169.254 on lookup #2 inside fetch().",
      "## Common Pitfalls",
      "- Validating hostname strings with naive regexes like startsWith('https://api.example.com') or checking DNS before the fetch allows TOCTOU DNS rebinding.",
      "- Allowing unrestricted HTTP 302 redirects leaks access to internal IMDSv1 services.",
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
          intakeBrief: brief,
          stepXp: 100,
          version: 1,
        });
        const gates = evaluateStudyGuideGroundedQuizGates(questions, [
          "169.254.169.254",
          "redirect",
          "DNS",
          "RFC 1918",
          "link-local",
          "metadata",
          "IMDS",
          "socket",
        ]);

        return {
          gates,
          rubric: {
            goal: "Verify generateQuiz outputs 6-8 scenario-driven questions calibrated to IntakeBrief and grounded in the Study Guide without degenerate distractors.",
            criticalChecks: [
              "Outputs 6-8 questions mixing single and multi selection modes with valid 0-based indices.",
              "Questions test scenarios/debugging/trade-offs from the Study Guide (DNS rebinding TTL=0 TOCTOU, redirect re-validation, IMDSv2, socket-connect IP check) rather than trivial definitions.",
            ],
            criteria: [
              { name: "study_guide_alignment", description: "Questions directly assess mechanics and pitfalls taught in the Study Guide." },
              { name: "distractor_quality", description: "Plausible technical distractors with crisp explanations for both right and wrong choices." },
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

  it("scenario 6: Adaptive-depth Step Tutor grounded in Study Guide + fresh Learner Note", async () => {
    const scenarioName = "6. Adaptive-depth Tutor grounded in Note & Guide";
    const brief = createSeededIntakeBrief({
      experience: "Intermediate",
      pace: "5–8h",
      focus: "Hands-on",
    });
    brief.depth = "production-ready mastery";

    const input: Omit<StreamStepTutorReplyInput, "signal"> = {
      pathTitle: "PostgreSQL Query Performance",
      pathDescription: "Query plans and B-tree indexes.",
      intakeBrief: brief,
      chapterTitle: "Reading Execution Plans",
      chapterDescription: "Seq Scan vs Index Scan trade-offs.",
      completedChapterStepTitles: ["Generate realistic seeded test rows"],
      stepTitle: "Selectivity and B-tree Index Scan Cross-Over",
      completionMode: "quiz",
      studyBriefMarkdown: "Understand why the planner rejects a B-tree index when too many heap pages match.",
      studyGuideMarkdown: [
        "## Core Concepts & Mental Models",
        "An Index Scan performs random I/O to fetch heap pages matching index TIDs unless pages are physically correlated (high correlation) or Bitmap Heap Scan batches heap page reads in physical block order.",
        "## Common Pitfalls",
        "- Believing selectivity threshold is always strictly 1% regardless of physical correlation, table width, or shared_buffers cache residency.",
      ].join("\n\n"),
      resources: [],
      noteMarkdown: "My assumption: B-tree Index Scan always wins whenever a query selects under 30% of rows because index lookup is O(log N).",
      quizStatus: { attemptCount: 0, passed: false, bestScorePercent: null },
      messages: [
        {
          role: "user",
          content: "Walk me through why my 30% Note assumption breaks down under low correlation, and show how Bitmap Heap Scan changes the I/O math.",
        },
      ],
    };

    const report = await evaluateScenario({
      scenario: scenarioName,
      runs: evalEnv.runs,
      judge,
      execute: async () => {
        const reply = await collectStream(ai.streamStepTutorReply(input));
        const gates = evaluateTutorGroundedNoteGates(
          reply,
          ["heap", "random", "bitmap", "30%", "correlation"],
          [],
          { expectedMode: "deep" },
        );

        return {
          gates,
          rubric: {
            goal: "Verify adaptive-depth Tutor delivers a thorough, scannable walkthrough critiquing the Learner's Note misconception when the question warrants depth.",
            criticalChecks: [
              "Explicitly critiques the 30% O(log N) assumption from the Learner's Note.",
              "Explains heap page fetches / random I/O vs Bitmap Heap Scan physical block batching clearly in narrow-rail Markdown.",
            ],
            criteria: [
              { name: "note_grounding", description: "Directly engages with the Learner's Note claim." },
              { name: "adaptive_depth_and_ergonomics", description: "Expands into a genuinely illuminating explanation without padding, formatted cleanly for a 320px rail." },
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

  it("scenario 7: Step Tutor pasted-MCQ refusal + conceptual redirection (quiz-isolated)", async () => {
    const scenarioName = "7. Tutor pasted-MCQ refusal";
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
});
