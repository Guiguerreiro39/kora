import type { RubricJudgement, RubricSpec } from "@/eval/grader";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { ServiceUnavailableError } from "@/core/errors";
import {
  buildEvalSuiteJsonReport,
  buildRubricJudgePrompt,
  computeRequiredPasses,
  evaluateRubricJudgement,
  evaluateScenario,
  formatEvalSummaryTable,
  formatScenarioFailureMessage,
  isTransientEvalError,
  loadEvalEnvConfig,
  parseEvalRunCount,
  RUBRIC_JUDGE_INSTRUCTIONS,
  writeEvalJsonReport,
} from "@/eval/grader";

function createRubricSpec(): RubricSpec {
  return {
    goal: "Test scenario",
    criticalChecks: ["no_repetition"],
    criteria: [
      { name: "clarity", description: "Clear and concise" },
      { name: "accuracy", description: "Accurate details" },
    ],
    evidence: "Assistant: Clear response.",
  };
}

function createPassingJudgement(scores: number[] = [4, 5]): RubricJudgement {
  return {
    criticalChecks: [
      { name: "no_repetition", pass: true, reason: "No repetition observed." },
    ],
    scores: scores.map((score, idx) => ({
      criterion: `criterion_${idx + 1}`,
      score,
      reason: `Score ${score}`,
    })),
    rationale: "Met all criteria cleanly.",
  };
}

describe("eval grader", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("short-circuits immediately without calling rubric judge or retrying when a deterministic gate fails", async () => {
    let executeCalls = 0;
    let judgeCalls = 0;

    const report = await evaluateScenario({
      scenario: "deterministic-gate-failure",
      runs: 1,
      retryDelayMs: 0,
      execute: async () => {
        executeCalls += 1;
        return {
          gates: [
            { name: "non_empty", pass: true },
            { name: "tool_invoked", pass: false, detail: "triggerCalls=0" },
          ],
          rubric: createRubricSpec(),
        };
      },
      judge: async () => {
        judgeCalls += 1;
        return createPassingJudgement([5, 5]);
      },
    });

    expect(executeCalls).toBe(1);
    expect(judgeCalls).toBe(0);
    expect(report.passed).toBe(false);
    expect(report.status).toBe("FAIL");
    expect(report.meanScore).toBeNull();
    expect(report.deterministicAllPassed).toBe(false);
    expect(report.deterministicSummary).toBe("0/1");
    expect(report.runResults[0]?.shortCircuited).toBe(true);
    expect(report.runResults[0]?.rubric).toBeNull();
    expect(formatScenarioFailureMessage(report)).toContain("tool_invoked (triggerCalls=0)");
  });

  it("enforces meanScore >= 4.0 and all criticalChecks passing without retrying rubric failures", async () => {
    const exactBoundary = evaluateRubricJudgement(createPassingJudgement([4, 4]), ["no_repetition"]);
    expect(exactBoundary.meanScore).toBe(4);
    expect(exactBoundary.passed).toBe(true);

    let judgeCalls = 0;
    const lowScoreReport = await evaluateScenario({
      scenario: "low-rubric-score",
      runs: 1,
      retryDelayMs: 0,
      execute: async () => ({
        gates: [{ name: "non_empty", pass: true }],
        rubric: createRubricSpec(),
      }),
      judge: async () => {
        judgeCalls += 1;
        return createPassingJudgement([4, 4, 3]);
      },
    });

    expect(judgeCalls).toBe(1);
    expect(lowScoreReport.passed).toBe(false);
    expect(lowScoreReport.meanScore).toBe(3.67);
    expect(lowScoreReport.runResults[0]?.transientRetries).toBe(0);

    const failedCriticalReport = await evaluateScenario({
      scenario: "failed-critical-check",
      runs: 1,
      retryDelayMs: 0,
      execute: async () => ({
        gates: [{ name: "non_empty", pass: true }],
        rubric: createRubricSpec(),
      }),
      judge: async () => ({
        criticalChecks: [
          { name: "no_repetition", pass: false, reason: "Re-asked weekly pace." },
        ],
        scores: [
          { criterion: "clarity", score: 5, reason: "Clear" },
          { criterion: "accuracy", score: 5, reason: "Accurate" },
        ],
        rationale: "High score overall, but violated a critical check.",
      }),
    });

    expect(failedCriticalReport.passed).toBe(false);
    expect(failedCriticalReport.meanScore).toBe(5);
    expect(formatScenarioFailureMessage(failedCriticalReport)).toContain("no_repetition: Re-asked weekly pace.");

    const missingChecksEval = evaluateRubricJudgement(
      {
        criticalChecks: [],
        scores: [{ criterion: "clarity", score: 5, reason: "Great" }],
        rationale: "Good",
      },
      ["expected_check"],
    );
    expect(missingChecksEval.allCriticalPass).toBe(false);
    expect(missingChecksEval.passed).toBe(false);
  });

  it("applies EVAL_RUNS=3 >= 2/3 majority rule", async () => {
    expect(parseEvalRunCount(undefined)).toBe(1);
    expect(parseEvalRunCount("")).toBe(1);
    expect(parseEvalRunCount("3")).toBe(3);
    expect(() => parseEvalRunCount("0")).toThrow(/EVAL_RUNS/);
    expect(() => parseEvalRunCount("-1")).toThrow(/EVAL_RUNS/);
    expect(() => parseEvalRunCount("abc")).toThrow(/EVAL_RUNS/);

    expect(computeRequiredPasses(1)).toBe(1);
    expect(computeRequiredPasses(3)).toBe(2);

    const twoOfThree = await evaluateScenario({
      scenario: "majority-pass",
      runs: 3,
      retryDelayMs: 0,
      execute: async runIndex => ({
        gates: [{ name: "gate", pass: runIndex !== 1 }],
        rubric: createRubricSpec(),
      }),
      judge: async () => createPassingJudgement([4, 5]),
    });

    expect(twoOfThree.passed).toBe(true);
    expect(twoOfThree.passes).toBe(2);
    expect(twoOfThree.requiredPasses).toBe(2);
    expect(twoOfThree.deterministicAllPassed).toBe(false);
    expect(twoOfThree.deterministicSummary).toBe("2/3");
    expect(twoOfThree.status).toBe("PASS");

    const oneOfThree = await evaluateScenario({
      scenario: "majority-fail",
      runs: 3,
      retryDelayMs: 0,
      execute: async () => ({
        gates: [{ name: "gate", pass: true }],
        rubric: createRubricSpec(),
      }),
      judge: async () => {
        // Alternate pass/fail by using closure index via execute/judge shared counter
        return createPassingJudgement([3, 3]);
      },
    });

    expect(oneOfThree.passed).toBe(false);
    expect(oneOfThree.passes).toBe(0);

    let call = 0;
    const onePassTwoFail = await evaluateScenario({
      scenario: "one-of-three",
      runs: 3,
      retryDelayMs: 0,
      execute: async () => ({
        gates: [{ name: "gate", pass: true }],
        rubric: createRubricSpec(),
      }),
      judge: async () => {
        call += 1;
        return call === 1 ? createPassingJudgement([5, 5]) : createPassingJudgement([3, 3]);
      },
    });

    expect(onePassTwoFail.passed).toBe(false);
    expect(onePassTwoFail.passes).toBe(1);
    expect(onePassTwoFail.status).toBe("FAIL");
  });

  it("retries at most once only on transient network, 503, 429, or timeout errors", async () => {
    expect(isTransientEvalError(Object.assign(new Error("Upstream busy"), { statusCode: 503 }))).toBe(true);
    expect(isTransientEvalError(Object.assign(new Error("Rate limited"), { status: 429 }))).toBe(true);
    expect(isTransientEvalError(Object.assign(new Error("Socket timeout"), { code: "ETIMEDOUT" }))).toBe(true);
    expect(isTransientEvalError(new Error("fetch failed"))).toBe(true);
    expect(isTransientEvalError(new ServiceUnavailableError("Missing key", { code: "AI_NOT_CONFIGURED" }))).toBe(false);
    expect(isTransientEvalError(new ServiceUnavailableError("Invalid output", { code: "AI_INVALID_OUTPUT" }))).toBe(false);
    expect(isTransientEvalError(new Error("Invalid schema"))).toBe(false);

    // 1) Recovers on single transient retry during execute
    let transientThenSuccessCalls = 0;
    let sleepCalls = 0;
    const recoveredReport = await evaluateScenario({
      scenario: "transient-recover",
      runs: 1,
      retryDelayMs: 10,
      sleep: async () => {
        sleepCalls += 1;
      },
      execute: async () => {
        transientThenSuccessCalls += 1;
        if (transientThenSuccessCalls === 1) {
          throw Object.assign(new Error("Service Unavailable"), { statusCode: 503 });
        }
        return {
          gates: [{ name: "ok", pass: true }],
          rubric: createRubricSpec(),
        };
      },
      judge: async () => createPassingJudgement([4, 5]),
    });

    expect(transientThenSuccessCalls).toBe(2);
    expect(sleepCalls).toBe(1);
    expect(recoveredReport.passed).toBe(true);
    expect(recoveredReport.runResults[0]?.transientRetries).toBe(1);

    // 2) Stops after 1 retry when transient error persists during judge
    let judgeAttempts = 0;
    const exhaustedRetryReport = await evaluateScenario({
      scenario: "transient-exhausted",
      runs: 1,
      retryDelayMs: 0,
      execute: async () => ({
        gates: [{ name: "ok", pass: true }],
        rubric: createRubricSpec(),
      }),
      judge: async () => {
        judgeAttempts += 1;
        throw Object.assign(new Error("Too Many Requests"), { status: 429 });
      },
    });

    expect(judgeAttempts).toBe(2);
    expect(exhaustedRetryReport.passed).toBe(false);
    expect(exhaustedRetryReport.runResults[0]?.transientRetries).toBe(1);
    expect(exhaustedRetryReport.runResults[0]?.error).toContain("Too Many Requests");

    // 3) Never retries non-transient errors
    let nonTransientAttempts = 0;
    const nonTransientReport = await evaluateScenario({
      scenario: "non-transient-error",
      runs: 1,
      retryDelayMs: 0,
      execute: async () => {
        nonTransientAttempts += 1;
        throw new ServiceUnavailableError("Invalid Draft Path payload", { code: "AI_INVALID_OUTPUT" });
      },
      judge: async () => createPassingJudgement([5, 5]),
    });

    expect(nonTransientAttempts).toBe(1);
    expect(nonTransientReport.passed).toBe(false);
    expect(nonTransientReport.runResults[0]?.transientRetries).toBe(0);
  });

  it("formats console summary table and writes structured JSON report", async () => {
    const passReport = await evaluateScenario({
      scenario: "1. Vague topic",
      runs: 1,
      retryDelayMs: 0,
      execute: async () => ({
        gates: [{ name: "non_empty", pass: true }],
        rubric: createRubricSpec(),
      }),
      judge: async () => createPassingJudgement([4, 5]),
    });

    const table = formatEvalSummaryTable([passReport]);
    expect(table).toContain("scenario");
    expect(table).toContain("passes/runs");
    expect(table).toContain("deterministic");
    expect(table).toContain("meanScore");
    expect(table).toContain("status");
    expect(table).toContain("1. Vague topic");
    expect(table).toContain("1/1");
    expect(table).toContain("4.50");
    expect(table).toContain("PASS");

    const tempDir = mkdtempSync(path.join(os.tmpdir(), "kora-eval-reports-"));
    tempDirs.push(tempDir);

    const jsonReport = buildEvalSuiteJsonReport({
      suite: "intake",
      fastModel: "gemini-3.5-flash-lite",
      strongModel: "gemini-4-hydrogen",
      runsPerScenario: 1,
      scenarios: [passReport],
      generatedAt: new Date("2026-12-09T01:00:00.000Z"),
    });

    const outputPath = writeEvalJsonReport({
      report: jsonReport,
      reportsDir: tempDir,
    });

    expect(existsSync(outputPath)).toBe(true);
    expect(path.basename(outputPath)).toBe("intake-2026-12-09T01-00-00-000Z.json");

    const markdownPath = outputPath.replace(/\.json$/, ".md");
    expect(existsSync(markdownPath)).toBe(true);
    const markdownContent = readFileSync(markdownPath, "utf8");
    expect(markdownContent).toContain("# Eval Artifacts: intake");
    expect(markdownContent).toContain("## 1. Vague topic (PASS)");
    expect(markdownContent).toContain("Assistant: Clear response.");

    const parsed = JSON.parse(readFileSync(outputPath, "utf8")) as {
      suite: string;
      summary: { totalScenarios: number; passedScenarios: number };
      scenarios: Array<{ runResults: Array<{ evidence?: string }> }>;
    };
    expect(parsed.suite).toBe("intake");
    expect(parsed.summary.totalScenarios).toBe(1);
    expect(parsed.summary.passedScenarios).toBe(1);
    expect(parsed.scenarios[0]?.runResults[0]?.evidence).toContain("Assistant: Clear response.");
  });

  it("throws actionable setup guidance when GOOGLE_GENERATIVE_AI_API_KEY is missing and resolves Spec #139 model defaults", () => {
    // eslint-disable-next-line node/no-process-env
    const originalKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    // eslint-disable-next-line node/no-process-env
    const originalFast = process.env.AI_MODEL_FAST;
    // eslint-disable-next-line node/no-process-env
    const originalStrong = process.env.AI_MODEL_STRONG;
    // eslint-disable-next-line node/no-process-env
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    // eslint-disable-next-line node/no-process-env
    delete process.env.AI_MODEL_FAST;
    // eslint-disable-next-line node/no-process-env
    delete process.env.AI_MODEL_STRONG;

    try {
      expect(() => loadEvalEnvConfig({ skipDotenvFallback: true })).toThrow(/GOOGLE_GENERATIVE_AI_API_KEY is required/);

      // eslint-disable-next-line node/no-process-env
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
      const resolved = loadEvalEnvConfig({ skipDotenvFallback: true });
      expect(resolved.fastModel).toBe("gemini-3.5-flash-lite");
      expect(resolved.strongModel).toBe("gemini-4-hydrogen");
      expect(resolved.runs).toBe(1);
    }
    finally {
      if (originalKey !== undefined) {
        // eslint-disable-next-line node/no-process-env
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalKey;
      }
      else {
        // eslint-disable-next-line node/no-process-env
        delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      }
      if (originalFast !== undefined) {
        // eslint-disable-next-line node/no-process-env
        process.env.AI_MODEL_FAST = originalFast;
      }
      if (originalStrong !== undefined) {
        // eslint-disable-next-line node/no-process-env
        process.env.AI_MODEL_STRONG = originalStrong;
      }
    }
  });

  it("includes all six Spec #139 AI surfaces in rubric judge instructions and formats rubric prompts", () => {
    expect(RUBRIC_JUDGE_INSTRUCTIONS).toContain("horizon and depth");
    expect(RUBRIC_JUDGE_INSTRUCTIONS).toContain("Study Guide");
    expect(RUBRIC_JUDGE_INSTRUCTIONS).toContain("Quiz");
    expect(RUBRIC_JUDGE_INSTRUCTIONS).toContain("Chapter Summary");
    expect(RUBRIC_JUDGE_INSTRUCTIONS).toContain("Tutor reply");

    const prompt = buildRubricJudgePrompt(createRubricSpec());
    expect(prompt).toContain("Scenario goal:");
    expect(prompt).toContain("no_repetition");
  });
});
