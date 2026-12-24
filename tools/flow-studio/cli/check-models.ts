import path from "node:path";
import { pathToFileURL } from "node:url";
import { resolveCheckJob } from "../server/app.ts";
import { discoverModels } from "../server/discovery.ts";
import {
  computeActionHealth,
  computeScenarioActionCoverage,
  evaluateViewScenarios,
} from "../server/scenarios-health.ts";
import { WorkerHost } from "../server/worker-host.ts";
import type {
  ActionHealthItem,
  CheckLimits,
  CheckResponse,
  CounterexampleTrace,
  ScenarioResult,
} from "../shared/snapshot.ts";

export interface CheckModelsCliOptions {
  repoRoot: string;
  limits?: CheckLimits;
  writeStdout?: (line: string) => void;
  writeStderr?: (line: string) => void;
}

export interface CheckModelsCliResult {
  exitCode: number;
  checkedCount: number;
  passedCount: number;
  failedCount: number;
}

const DEFAULT_REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

function formatValueCompact(value: unknown): string {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === null ||
    value === undefined
  ) {
    return String(value);
  }
  const serialized = JSON.stringify(value);
  return serialized.length > 80 ? `${serialized.slice(0, 77)}...` : serialized;
}

function formatTraceLines(trace: CounterexampleTrace): string[] {
  const lines: string[] = [];
  const loopNote =
    trace.loopStartIndex !== undefined ? ` (loops back to step ${trace.loopStartIndex})` : "";
  lines.push(`    Counterexample for ${trace.invariantName}${loopNote}:`);

  for (const step of trace.steps) {
    const keysToShow = step.stepIndex === 0 ? Object.keys(step.vars) : step.changedVars;
    const summaryVars =
      keysToShow.length > 0
        ? keysToShow.map((k) => `${k}=${formatValueCompact(step.vars[k])}`).join(", ")
        : "(no variable changes)";
    const actionText = step.label || step.action || (step.stepIndex === 0 ? "Init" : "Step");
    lines.push(`      [${step.stepIndex}] ${actionText}: ${summaryVars}`);
  }
  return lines;
}

function evaluateModelResult(
  response: CheckResponse,
  scenarios: ScenarioResult[],
  scenariosError: string | undefined,
  actions: ActionHealthItem[],
): {
  passed: boolean;
  reasons: string[];
  failedScenarios: ScenarioResult[];
  deadActions: ActionHealthItem[];
  stutteringActions: ActionHealthItem[];
  bfsShadowedActions: ActionHealthItem[];
} {
  const reasons: string[] = [];
  const broken = response.snapshot.invariants.filter((inv) => inv.outcome === "broken");
  const errorDiags = response.diagnostics.filter((diag) => diag.severity === "error");
  const failedScenarios = scenarios.filter((s) => !s.passed);
  const deadActions = actions.filter((a) => a.status === "dead");
  const stutteringActions = actions.filter((a) => a.status === "stuttering");
  const bfsShadowedActions = actions.filter((a) => a.status === "bfs_shadowed");

  if (response.snapshot.stats.truncated) {
    reasons.push(`truncated (${response.snapshot.stats.capReason ?? "limit"})`);
  }
  if (errorDiags.length > 0) {
    reasons.push(`${errorDiags.length} diagnostic error(s)`);
  }
  if (broken.length > 0) {
    reasons.push(`${broken.length} broken invariant(s): ${broken.map((b) => b.name).join(", ")}`);
  }
  if (scenariosError) {
    reasons.push(`scenario evaluation error: ${scenariosError}`);
  }
  if (failedScenarios.length > 0) {
    reasons.push(
      `${failedScenarios.length} failed scenario(s): ${failedScenarios.map((s) => s.name).join(", ")}`,
    );
  }
  if (deadActions.length > 0) {
    reasons.push(
      `${deadActions.length} dead action(s): ${deadActions.map((a) => a.action).join(", ")}`,
    );
  }

  return {
    passed: reasons.length === 0,
    reasons,
    failedScenarios,
    deadActions,
    stutteringActions,
    bfsShadowedActions,
  };
}

export async function runCheckModelsCli(
  options: CheckModelsCliOptions,
): Promise<CheckModelsCliResult> {
  const out = options.writeStdout ?? ((line: string) => console.log(line));
  const err = options.writeStderr ?? ((line: string) => console.error(line));
  const repoRoot = path.resolve(options.repoRoot);

  const models = await discoverModels(repoRoot);
  if (models.length === 0) {
    err(`No Kora flow models discovered under ${repoRoot}.`);
    return { exitCode: 1, checkedCount: 0, passedCount: 0, failedCount: 0 };
  }

  out(`Checking ${models.length} Kora flow model(s) under ${repoRoot}...`);

  const workerHost = new WorkerHost();
  let passedCount = 0;
  let failedCount = 0;

  try {
    for (const model of models) {
      const job = await resolveCheckJob(
        {
          modelId: model.id,
          ...(options.limits ? { limits: options.limits } : {}),
        },
        repoRoot,
      );
      const indexed = await workerHost.runCheckWithIndex(job, { cancelPrevious: false });
      const { response, graphIndex } = indexed;
      const { snapshot, diagnostics } = response;
      const scenarioEval = graphIndex
        ? evaluateViewScenarios(graphIndex, job.viewSource)
        : { hasScenarios: false, scenarios: [] as ScenarioResult[] };
      const actionHealth = graphIndex ? computeActionHealth(graphIndex) : [];
      const scenarioCoverage =
        scenarioEval.hasScenarios && scenarioEval.scenarios.length > 0 && actionHealth.length > 0
          ? computeScenarioActionCoverage(actionHealth, scenarioEval.scenarios)
          : undefined;
      const evaluation = evaluateModelResult(
        response,
        scenarioEval.scenarios,
        scenarioEval.error,
        actionHealth,
      );

      const totalInvariants = snapshot.invariants.length;
      const holdingInvariants = snapshot.invariants.filter((inv) => inv.outcome === "holds").length;
      const invariantSummary =
        totalInvariants > 0
          ? `${holdingInvariants}/${totalInvariants} invariants hold`
          : "no invariants declared";
      const scenarioSummary = scenarioEval.hasScenarios
        ? `, ${scenarioEval.scenarios.filter((s) => s.passed).length}/${scenarioEval.scenarios.length} scenarios pass`
        : "";

      if (evaluation.passed) {
        passedCount += 1;
        out(
          `[PASS] ${snapshot.title} (${model.entryPath}) — ${snapshot.stats.distinctStates.toLocaleString("en-US")} states, ${snapshot.stats.totalTransitions.toLocaleString("en-US")} transitions, ${snapshot.stats.durationMs}ms (${invariantSummary}${scenarioSummary})`,
        );
      } else {
        failedCount += 1;
        err(
          `[FAIL] ${snapshot.title} (${model.entryPath}) — ${snapshot.stats.distinctStates.toLocaleString("en-US")} states, ${snapshot.stats.durationMs}ms (${evaluation.reasons.join("; ")})`,
        );

        for (const diag of diagnostics.filter((d) => d.severity === "error")) {
          const loc = diag.line !== undefined ? `:${diag.line}` : "";
          err(`    Error (${diag.file ?? model.entryPath}${loc}): ${diag.message}`);
        }

        for (const inv of snapshot.invariants.filter((i) => i.outcome === "broken")) {
          if (inv.counterexample) {
            for (const traceLine of formatTraceLines(inv.counterexample)) {
              err(traceLine);
            }
          } else {
            err(`    Broken ${inv.kind}: ${inv.name}`);
          }
        }

        for (const sc of evaluation.failedScenarios) {
          err(`    Failed scenario "${sc.name}": ${sc.reason ?? sc.status}`);
        }

        for (const act of evaluation.deadActions) {
          err(
            `    Dead action: ${act.action} (generated=${act.coverageGenerated ?? act.totalTransitions}, transitions=${act.totalTransitions})`,
          );
        }
      }

      for (const act of evaluation.stutteringActions) {
        out(
          `[WARN] ${snapshot.title}: action "${act.action}" only stutters (${act.totalTransitions} self-loop transition(s), 0 non-stuttering).`,
        );
      }
      for (const act of evaluation.bfsShadowedActions) {
        out(
          `[WARN] ${snapshot.title}: action "${act.action}" is BFS-shadowed (${act.nonStutteringTransitions} non-stuttering transition(s), coverage.distinct=0, coverage.generated=${act.coverageGenerated ?? "?"}).`,
        );
      }
      if (scenarioCoverage && scenarioCoverage.uncoveredActions.length > 0) {
        out(
          `[WARN] ${snapshot.title}: scenario coverage ${scenarioCoverage.coveredActions.length}/${scenarioCoverage.totalActions} — action(s) not exercised by any scenario: ${scenarioCoverage.uncoveredActions.join(", ")}.`,
        );
      }
      if (snapshot.descriptionCoverage?.hasView) {
        const { states, actions: actCov, invariants: invCov } = snapshot.descriptionCoverage;
        if (states.missing.length > 0) {
          out(
            `[WARN] ${snapshot.title}: missing state description(s) in view module for: ${states.missing.join(", ")}.`,
          );
        }
        if (actCov.missing.length > 0) {
          out(
            `[WARN] ${snapshot.title}: missing action description(s) in view module for: ${actCov.missing.join(", ")}.`,
          );
        }
        if (invCov.missing.length > 0) {
          out(
            `[WARN] ${snapshot.title}: missing invariant description(s) in view module for: ${invCov.missing.join(", ")}.`,
          );
        }
      }
    }
  } finally {
    await workerHost.dispose();
  }

  const summary = `Summary: ${passedCount}/${models.length} models passed${failedCount > 0 ? `, ${failedCount} failed` : ""}.`;
  if (failedCount > 0) {
    err(summary);
  } else {
    out(summary);
  }

  return {
    exitCode: failedCount === 0 ? 0 : 1,
    checkedCount: models.length,
    passedCount,
    failedCount,
  };
}

function parseCliArgs(argv: string[]): { repoRoot: string; limits?: CheckLimits } {
  let repoRoot = DEFAULT_REPO_ROOT;
  let maxStates: number | undefined;
  let timeoutMs: number | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--root" && argv[i + 1]) {
      repoRoot = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === "--max-states" && argv[i + 1]) {
      maxStates = Number.parseInt(argv[i + 1], 10);
      i += 1;
    } else if (arg === "--timeout-ms" && argv[i + 1]) {
      timeoutMs = Number.parseInt(argv[i + 1], 10);
      i += 1;
    }
  }

  const limits: CheckLimits = {};
  if (maxStates !== undefined && !Number.isNaN(maxStates)) {
    limits.maxStates = maxStates;
  }
  if (timeoutMs !== undefined && !Number.isNaN(timeoutMs)) {
    limits.timeoutMs = timeoutMs;
  }

  return {
    repoRoot,
    ...(Object.keys(limits).length > 0 ? { limits } : {}),
  };
}

const isEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const parsed = parseCliArgs(process.argv.slice(2));
  runCheckModelsCli(parsed)
    .then((result) => {
      process.exitCode = result.exitCode;
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
