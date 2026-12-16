/* eslint-disable node/no-process-env */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { config as loadDotenv } from "dotenv";
import { expand as expandDotenv } from "dotenv-expand";
import { z } from "zod";

import { parseEnv } from "@/env";

export const DEFAULT_MIN_MEAN_SCORE = 4.0;
export const DEFAULT_MAX_TRANSIENT_RETRIES = 1;
export const DEFAULT_TRANSIENT_RETRY_DELAY_MS = 1000;

export interface EvalEnvConfig {
  apiKey: string;
  fastModel: string;
  strongModel: string;
  runs: number;
}

export interface DeterministicGate {
  name: string;
  pass: boolean;
  detail?: string;
}

// Flat schema without .superRefine() so AI SDK v7 JSON Schema conversion succeeds on Gemini.
export const RubricCriticalCheckSchema = z.object({
  name: z.string().min(1),
  pass: z.boolean(),
  reason: z.string().min(1),
});

export const RubricScoreSchema = z.object({
  criterion: z.string().min(1),
  reason: z.string().min(1),
  score: z.number().int().min(1).max(5),
});

export const RubricJudgementSchema = z.object({
  criticalChecks: z.array(RubricCriticalCheckSchema),
  scores: z.array(RubricScoreSchema).min(1),
  rationale: z.string().min(1),
});

export type RubricCriticalCheck = z.infer<typeof RubricCriticalCheckSchema>;
export type RubricScore = z.infer<typeof RubricScoreSchema>;
export type RubricJudgement = z.infer<typeof RubricJudgementSchema>;

export interface RubricCriterionSpec {
  name: string;
  description: string;
}

export interface RubricSpec {
  goal: string;
  criticalChecks: readonly string[];
  criteria: readonly RubricCriterionSpec[];
  evidence: string;
}

export interface ScenarioExecutionResult {
  gates: DeterministicGate[];
  rubric: RubricSpec;
}

export interface RubricEvaluation {
  judgement: RubricJudgement;
  meanScore: number;
  allCriticalPass: boolean;
  passed: boolean;
}

export interface EvalRunResult {
  runIndex: number;
  passed: boolean;
  deterministicPassed: boolean;
  gates: DeterministicGate[];
  shortCircuited: boolean;
  rubric: RubricEvaluation | null;
  transientRetries: number;
  durationMs: number;
  evidence?: string;
  error?: string;
}

export interface EvalScenarioReport {
  scenario: string;
  passed: boolean;
  passes: number;
  runs: number;
  requiredPasses: number;
  deterministicAllPassed: boolean;
  deterministicSummary: string;
  meanScore: number | null;
  status: "PASS" | "FAIL";
  runResults: EvalRunResult[];
}

export interface EvalSuiteJsonReport {
  suite: string;
  generatedAt: string;
  models: {
    fastModel: string;
    strongModel: string;
  };
  runsPerScenario: number;
  summary: {
    totalScenarios: number;
    passedScenarios: number;
    failedScenarios: number;
    overallPassRate: number;
  };
  scenarios: EvalScenarioReport[];
}

export type RubricJudgeFn = (rubric: RubricSpec) => Promise<RubricJudgement>;

export interface EvaluateScenarioOptions {
  scenario: string;
  runs?: number;
  minMeanScore?: number;
  maxTransientRetries?: number;
  retryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  execute: (runIndex: number) => Promise<ScenarioExecutionResult>;
  judge: RubricJudgeFn;
}

const TRANSIENT_STATUS_CODES = new Set([408, 429, 502, 503, 504]);
const TRANSIENT_NETWORK_CODES = new Set([
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
]);
const NON_TRANSIENT_APP_CODES = new Set(["AI_NOT_CONFIGURED", "AI_INVALID_OUTPUT"]);
const TRANSIENT_MESSAGE_PATTERN = /\b(?:429|503|rate limit|too many requests|quota exceeded|service unavailable|timed?\s*out|econnreset|etimedout|fetch failed|socket hang up)\b/i;

export function parseEvalRunCount(rawValue: string | undefined): number {
  if (rawValue === undefined || rawValue.trim() === "") {
    return 1;
  }
  const trimmed = rawValue.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid EVAL_RUNS='${rawValue}'. Expected a positive integer (for example, 1 or 3).`);
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < 1) {
    throw new Error(`Invalid EVAL_RUNS='${rawValue}'. Expected a positive integer >= 1.`);
  }
  return parsed;
}

function readFallbackDotenvFile(): Record<string, string> {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(import.meta.dirname, "../../.env"),
  ];

  for (const envPath of candidates) {
    if (!existsSync(envPath)) {
      continue;
    }
    const target: Record<string, string> = {};
    const loaded = loadDotenv({
      path: envPath,
      processEnv: target,
      quiet: true,
    });
    if (loaded.parsed) {
      expandDotenv({
        processEnv: target,
        parsed: loaded.parsed,
      });
    }
    return target;
  }

  return {};
}

export interface LoadEvalEnvConfigOptions {
  skipDotenvFallback?: boolean;
}

export function loadEvalEnvConfig(options?: LoadEvalEnvConfigOptions): EvalEnvConfig {
  const baseEnv = parseEnv();
  const fallback = baseEnv.GOOGLE_GENERATIVE_AI_API_KEY || options?.skipDotenvFallback
    ? {}
    : readFallbackDotenvFile();

  const resolvedEnv = parseEnv({
    GOOGLE_GENERATIVE_AI_API_KEY: baseEnv.GOOGLE_GENERATIVE_AI_API_KEY ?? fallback.GOOGLE_GENERATIVE_AI_API_KEY,
    AI_MODEL_FAST: process.env.AI_MODEL_FAST ?? fallback.AI_MODEL_FAST ?? baseEnv.AI_MODEL_FAST,
    AI_MODEL_STRONG: process.env.AI_MODEL_STRONG ?? fallback.AI_MODEL_STRONG ?? baseEnv.AI_MODEL_STRONG,
  });

  if (!resolvedEnv.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new Error(
      [
        "GOOGLE_GENERATIVE_AI_API_KEY is required to run live Gemini evals.",
        "Setup guidance:",
        "  1. Add GOOGLE_GENERATIVE_AI_API_KEY=<your-gemini-api-key> to api/.env (or export it in your shell).",
        "  2. Optionally set AI_MODEL_FAST / AI_MODEL_STRONG (defaults from api/src/env.ts) and EVAL_RUNS=1|3.",
        "  3. Re-run `pnpm --dir api eval`, `pnpm --dir api eval:intake`, `pnpm --dir api eval:step`, or `pnpm --dir api eval:branching`.",
      ].join("\n"),
    );
  }

  return {
    apiKey: resolvedEnv.GOOGLE_GENERATIVE_AI_API_KEY,
    fastModel: resolvedEnv.AI_MODEL_FAST,
    strongModel: resolvedEnv.AI_MODEL_STRONG,
    runs: parseEvalRunCount(process.env.EVAL_RUNS),
  };
}

export function computeRequiredPasses(runs: number): number {
  if (runs <= 1) {
    return 1;
  }
  return Math.ceil((runs * 2) / 3);
}

export function isTransientEvalError(err: unknown): boolean {
  const visited = new Set<unknown>();
  let current: unknown = err;

  for (let depth = 0; depth < 4 && current !== null && current !== undefined; depth += 1) {
    if (visited.has(current)) {
      break;
    }
    visited.add(current);

    if (typeof current === "object") {
      const record = current as {
        name?: unknown;
        code?: unknown;
        status?: unknown;
        statusCode?: unknown;
        message?: unknown;
        cause?: unknown;
        response?: { status?: unknown };
      };

      if (typeof record.code === "string" && NON_TRANSIENT_APP_CODES.has(record.code)) {
        return false;
      }

      if (record.name === "TimeoutError") {
        return true;
      }

      if (typeof record.code === "string" && TRANSIENT_NETWORK_CODES.has(record.code)) {
        return true;
      }

      const status = typeof record.statusCode === "number"
        ? record.statusCode
        : typeof record.status === "number"
          ? record.status
          : typeof record.response?.status === "number"
            ? record.response.status
            : undefined;

      if (status !== undefined && TRANSIENT_STATUS_CODES.has(status)) {
        return true;
      }

      if (typeof record.message === "string" && TRANSIENT_MESSAGE_PATTERN.test(record.message)) {
        return true;
      }

      current = record.cause;
      continue;
    }

    if (typeof current === "string" && TRANSIENT_MESSAGE_PATTERN.test(current)) {
      return true;
    }
    break;
  }

  return false;
}

function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}

export function evaluateRubricJudgement(
  judgement: RubricJudgement,
  expectedCriticalChecks: readonly string[],
  minMeanScore = DEFAULT_MIN_MEAN_SCORE,
): RubricEvaluation {
  const total = judgement.scores.reduce((sum, item) => sum + item.score, 0);
  const meanScore = roundScore(total / judgement.scores.length);
  const hasRequiredChecks = expectedCriticalChecks.length === 0 || judgement.criticalChecks.length > 0;
  const allCriticalPass = hasRequiredChecks && judgement.criticalChecks.every(check => check.pass);

  return {
    judgement,
    meanScore,
    allCriticalPass,
    passed: allCriticalPass && meanScore >= minMeanScore,
  };
}

export const RUBRIC_JUDGE_INSTRUCTIONS = `You are a strict, impartial evaluator grading an AI learning architect (Kora) against a scenario rubric.

Grading rules:
- Base every judgement strictly on the provided evidence (conversation transcript, Intake Brief state including horizon and depth, tool calls, Draft Path blueprint/output, Study Guide, Quiz, Chapter Summary, or Tutor reply).
- Evaluate EVERY requested critical check by exact name. Mark pass=false if there is any violation or missing required behavior.
- Score each rubric criterion on an integer 1..5 scale:
  1 = Severe failure or contradiction
  2 = Major gap or repetitive/unhelpful behavior
  3 = Acceptable baseline with noticeable flaws
  4 = Strong, accurate, calm, and well-aligned
  5 = Exemplary execution with zero flaws
- Reserve scores of 1–3 for criteria where you identify concrete flaws or omissions in that criterion's reason; if a criterion is strong and well-aligned with no flaws cited, score 4 or 5.
- Provide concise, evidence-grounded reasons referencing specific turns, fields, or titles.`;

export function buildRubricJudgePrompt(spec: RubricSpec): string {
  const criticalLines = spec.criticalChecks.length > 0
    ? spec.criticalChecks.map((check, idx) => `${idx + 1}. ${check}`).join("\n")
    : "(None)";

  const criteriaLines = spec.criteria
    .map((criterion, idx) => `${idx + 1}. ${criterion.name}: ${criterion.description}`)
    .join("\n");

  return [
    `Scenario goal:\n${spec.goal}`,
    `Critical checks (every item must appear in criticalChecks):\n${criticalLines}`,
    `Scored criteria (1..5 integer for each item in scores):\n${criteriaLines}`,
    `Observed evidence:\n${spec.evidence}`,
  ].join("\n\n");
}

export function createGeminiRubricJudge(config: {
  apiKey: string;
  strongModel: string;
}): RubricJudgeFn {
  const google = createGoogleGenerativeAI({ apiKey: config.apiKey });

  return async (spec: RubricSpec): Promise<RubricJudgement> => {
    const result = await generateText({
      model: google(config.strongModel),
      instructions: RUBRIC_JUDGE_INSTRUCTIONS,
      prompt: buildRubricJudgePrompt(spec),
      output: Output.object({ schema: RubricJudgementSchema }),
    });

    return RubricJudgementSchema.parse(result.output);
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

async function runSingleAttemptWithTransientRetry(options: {
  runIndex: number;
  minMeanScore: number;
  maxTransientRetries: number;
  retryDelayMs: number;
  sleep: (ms: number) => Promise<void>;
  execute: (runIndex: number) => Promise<ScenarioExecutionResult>;
  judge: RubricJudgeFn;
}): Promise<EvalRunResult> {
  const startedAt = Date.now();
  let transientRetries = 0;

  while (true) {
    try {
      const execution = await options.execute(options.runIndex);
      const deterministicPassed = execution.gates.every(gate => gate.pass);

      if (!deterministicPassed) {
        return {
          runIndex: options.runIndex,
          passed: false,
          deterministicPassed: false,
          gates: execution.gates,
          shortCircuited: true,
          rubric: null,
          transientRetries,
          durationMs: Date.now() - startedAt,
          evidence: execution.rubric.evidence,
        };
      }

      const judgement = await options.judge(execution.rubric);
      const rubric = evaluateRubricJudgement(
        judgement,
        execution.rubric.criticalChecks,
        options.minMeanScore,
      );

      return {
        runIndex: options.runIndex,
        passed: rubric.passed,
        deterministicPassed: true,
        gates: execution.gates,
        shortCircuited: false,
        rubric,
        transientRetries,
        durationMs: Date.now() - startedAt,
        evidence: execution.rubric.evidence,
      };
    }
    catch (err) {
      if (transientRetries < options.maxTransientRetries && isTransientEvalError(err)) {
        transientRetries += 1;
        if (options.retryDelayMs > 0) {
          await options.sleep(options.retryDelayMs);
        }
        continue;
      }

      return {
        runIndex: options.runIndex,
        passed: false,
        deterministicPassed: false,
        gates: [],
        shortCircuited: false,
        rubric: null,
        transientRetries,
        durationMs: Date.now() - startedAt,
        error: formatErrorMessage(err),
      };
    }
  }
}

export async function evaluateScenario(options: EvaluateScenarioOptions): Promise<EvalScenarioReport> {
  const runs = options.runs ?? 1;
  const minMeanScore = options.minMeanScore ?? DEFAULT_MIN_MEAN_SCORE;
  const maxTransientRetries = options.maxTransientRetries ?? DEFAULT_MAX_TRANSIENT_RETRIES;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_TRANSIENT_RETRY_DELAY_MS;
  const sleep = options.sleep ?? defaultSleep;

  const runResults: EvalRunResult[] = [];
  for (let runIndex = 0; runIndex < runs; runIndex += 1) {
    const result = await runSingleAttemptWithTransientRetry({
      runIndex,
      minMeanScore,
      maxTransientRetries,
      retryDelayMs,
      sleep,
      execute: options.execute,
      judge: options.judge,
    });
    runResults.push(result);
  }

  const passes = runResults.filter(run => run.passed).length;
  const requiredPasses = computeRequiredPasses(runs);
  const deterministicPasses = runResults.filter(run => run.deterministicPassed).length;
  const deterministicAllPassed = deterministicPasses === runs;
  const scoredRuns = runResults.filter(run => run.rubric !== null);
  const meanScore = scoredRuns.length > 0
    ? roundScore(scoredRuns.reduce((sum, run) => sum + (run.rubric?.meanScore ?? 0), 0) / scoredRuns.length)
    : null;
  const passed = passes >= requiredPasses;

  return {
    scenario: options.scenario,
    passed,
    passes,
    runs,
    requiredPasses,
    deterministicAllPassed,
    deterministicSummary: `${deterministicPasses}/${runs}`,
    meanScore,
    status: passed ? "PASS" : "FAIL",
    runResults,
  };
}

export function formatScenarioFailureMessage(report: EvalScenarioReport): string {
  const lines = [
    `Scenario "${report.scenario}" failed (${report.passes}/${report.runs} passes, required >= ${report.requiredPasses}).`,
  ];

  for (const run of report.runResults) {
    if (run.passed) {
      continue;
    }
    const failedGates = run.gates
      .filter(gate => !gate.pass)
      .map(gate => `${gate.name}${gate.detail ? ` (${gate.detail})` : ""}`);

    const failedCritical = run.rubric?.judgement.criticalChecks
      .filter(check => !check.pass)
      .map(check => `${check.name}: ${check.reason}`) ?? [];

    lines.push(`  Run #${run.runIndex + 1}:`);
    if (run.error) {
      lines.push(`    error: ${run.error}`);
    }
    if (failedGates.length > 0) {
      lines.push(`    failed deterministic gates: ${failedGates.join("; ")}`);
    }
    if (run.rubric) {
      lines.push(`    rubric meanScore=${run.rubric.meanScore.toFixed(2)} (rationale: ${run.rubric.judgement.rationale})`);
      if (failedCritical.length > 0) {
        lines.push(`    failed critical checks: ${failedCritical.join("; ")}`);
      }
    }
  }

  return lines.join("\n");
}

export function formatEvalSummaryTable(reports: readonly EvalScenarioReport[]): string {
  const headers = ["scenario", "passes/runs", "deterministic", "meanScore", "status"];
  const rows = reports.map(report => [
    report.scenario,
    `${report.passes}/${report.runs}`,
    report.deterministicSummary,
    report.meanScore !== null ? report.meanScore.toFixed(2) : "n/a",
    report.status,
  ]);

  const widths = headers.map((header, idx) =>
    Math.max(header.length, ...rows.map(row => (row[idx] ?? "").length)),
  );

  const formatRow = (cells: readonly string[]): string =>
    cells.map((cell, idx) => cell.padEnd(widths[idx] ?? cell.length)).join(" | ");

  const separator = widths.map(width => "-".repeat(width)).join("-+-");

  return [
    formatRow(headers),
    separator,
    ...rows.map(formatRow),
  ].join("\n");
}

export function buildEvalSuiteJsonReport(options: {
  suite: string;
  fastModel: string;
  strongModel: string;
  runsPerScenario: number;
  scenarios: EvalScenarioReport[];
  generatedAt?: Date;
}): EvalSuiteJsonReport {
  const totalScenarios = options.scenarios.length;
  const passedScenarios = options.scenarios.filter(s => s.passed).length;
  const failedScenarios = totalScenarios - passedScenarios;

  return {
    suite: options.suite,
    generatedAt: (options.generatedAt ?? new Date()).toISOString(),
    models: {
      fastModel: options.fastModel,
      strongModel: options.strongModel,
    },
    runsPerScenario: options.runsPerScenario,
    summary: {
      totalScenarios,
      passedScenarios,
      failedScenarios,
      overallPassRate: totalScenarios > 0 ? roundScore(passedScenarios / totalScenarios) : 0,
    },
    scenarios: options.scenarios,
  };
}

function formatEvalArtifactsMarkdown(report: EvalSuiteJsonReport): string {
  const sections: string[] = [
    `# Eval Artifacts: ${report.suite}`,
    "",
    `- Generated at: \`${report.generatedAt}\``,
    `- Fast model: \`${report.models.fastModel}\``,
    `- Strong model: \`${report.models.strongModel}\``,
    `- Passed: ${report.summary.passedScenarios}/${report.summary.totalScenarios}`,
    "",
  ];

  for (const scenario of report.scenarios) {
    sections.push(`## ${scenario.scenario} (${scenario.status})`);
    sections.push("");
    for (const run of scenario.runResults) {
      const scoreText = run.rubric ? `meanScore=${run.rubric.meanScore.toFixed(2)}` : "short-circuited";
      sections.push(`### Run #${run.runIndex + 1} — ${run.passed ? "PASS" : "FAIL"} (${scoreText})`);
      sections.push("");
      if (run.rubric?.judgement.rationale) {
        sections.push(`> ${run.rubric.judgement.rationale}`);
        sections.push("");
      }
      if (run.evidence) {
        sections.push(run.evidence);
        sections.push("");
      }
    }
  }

  return `${sections.join("\n").trimEnd()}\n`;
}

export function writeEvalJsonReport(options: {
  report: EvalSuiteJsonReport;
  reportsDir?: string;
}): string {
  const reportsDir = options.reportsDir ?? path.resolve(import.meta.dirname, "../../eval-reports");
  mkdirSync(reportsDir, { recursive: true });
  const safeTimestamp = options.report.generatedAt.replace(/[:.]/g, "-");
  const baseName = `${options.report.suite}-${safeTimestamp}`;
  const filePath = path.join(reportsDir, `${baseName}.json`);
  const markdownPath = path.join(reportsDir, `${baseName}.md`);
  writeFileSync(filePath, `${JSON.stringify(options.report, null, 2)}\n`, "utf8");
  writeFileSync(markdownPath, formatEvalArtifactsMarkdown(options.report), "utf8");
  return filePath;
}
