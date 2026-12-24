import { useState } from "react";
import type {
  ActionHealthStatus,
  ModelHealthReport,
  MutantAuditResult,
  ScenarioResult,
  TerminalOutcomeItem,
  WitnessRequest,
} from "../../shared/snapshot.ts";

export interface ScenariosHealthPanelProps {
  health: ModelHealthReport | null;
  healthLoading?: boolean;
  healthError?: string | null;
  auditResult?: MutantAuditResult | null;
  auditLoading?: boolean;
  auditError?: string | null;
  onShowWitnessTrace?: (target: WitnessRequest) => void;
  onRunVacuityAudit?: () => void;
}

const ACTION_BADGE: Record<ActionHealthStatus, { label: string; className: string }> = {
  dead: {
    label: "dead",
    className: "border-alarm bg-alarm-wash text-alarm",
  },
  stuttering: {
    label: "stutter",
    className: "border-accent-border bg-accent-wash text-accent",
  },
  bfs_shadowed: {
    label: "bfs-shadow",
    className: "border-rule-strong bg-paper text-graphite",
  },
  healthy: {
    label: "ok",
    className: "border-rule bg-paper-2 text-pencil",
  },
};

const SCENARIO_BADGE: Record<ScenarioResult["status"], { label: string; className: string }> = {
  pass: {
    label: "pass",
    className: "border-accent-border bg-accent-wash text-accent",
  },
  fail: {
    label: "fail",
    className: "border-alarm bg-alarm-wash text-alarm",
  },
  bounded: {
    label: "bounded",
    className: "border-accent-border bg-accent-wash text-accent",
  },
  error: {
    label: "error",
    className: "border-alarm bg-alarm-wash text-alarm",
  },
};

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      aria-hidden="true"
      className={`shrink-0 transition-transform duration-150 ${open ? "rotate-90" : ""}`}
    >
      <path d="M4.5 2.5L8 6l-3.5 3.5" />
    </svg>
  );
}

export function ScenariosHealthPanel({
  health,
  healthLoading = false,
  healthError = null,
  auditResult = null,
  auditLoading = false,
  auditError = null,
  onShowWitnessTrace,
  onRunVacuityAudit,
}: ScenariosHealthPanelProps) {
  const [scenariosOpen, setScenariosOpen] = useState(true);
  const [healthOpen, setHealthOpen] = useState(true);

  if (!health && !healthLoading && !healthError && !onRunVacuityAudit) {
    return null;
  }

  const passedScenarios = health ? health.scenarios.filter((s) => s.passed).length : 0;
  const totalScenarios = health ? health.scenarios.length : 0;
  const deadCount = health ? health.actions.filter((a) => a.status === "dead").length : 0;
  const warnCount = health
    ? health.actions.filter((a) => a.status === "stuttering" || a.status === "bfs_shadowed").length
    : 0;

  return (
    <>
      {/* Collapsible Scenarios section */}
      {health && (health.hasScenarios || health.scenariosError) ? (
        <section
          aria-label="Scenarios"
          data-slot="sidebar-scenarios"
          className="border-rule shrink-0 border-t px-3 py-3"
        >
          <button
            type="button"
            onClick={() => setScenariosOpen((prev) => !prev)}
            aria-expanded={scenariosOpen}
            className="text-ink flex w-full items-center justify-between gap-2 text-left text-xs font-semibold"
          >
            <span className="flex items-center gap-1.5">
              <Chevron open={scenariosOpen} />
              <span>Scenarios</span>
            </span>
            <span className="text-pencil font-mono text-xs tabular-nums">
              {passedScenarios}/{totalScenarios}
            </span>
          </button>

          {scenariosOpen ? (
            <div className="mt-2 flex flex-col gap-1.5">
              {health.scenariosError ? (
                <div
                  role="alert"
                  className="border-alarm bg-alarm-wash text-alarm rounded-md border px-2 py-1.5 text-xs"
                >
                  {health.scenariosError}
                </div>
              ) : null}

              {health.scenarios.map((scenario) => {
                const badge = SCENARIO_BADGE[scenario.status];
                const canShowWitness = Boolean(scenario.witness && onShowWitnessTrace);
                return (
                  <div
                    key={scenario.name}
                    data-slot="scenario-item"
                    data-scenario-status={scenario.status}
                    className="border-rule bg-paper rounded-md border px-2 py-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-ink min-w-0 font-medium">{scenario.name}</span>
                      <span
                        className={`shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    {scenario.reason ? (
                      <p className="text-graphite mt-1 text-xs">{scenario.reason}</p>
                    ) : null}
                    {scenario.boundedIncomplete ? (
                      <p className="text-accent mt-1 font-mono text-xs">bounded incomplete</p>
                    ) : null}
                    {canShowWitness && scenario.witness ? (
                      <button
                        type="button"
                        onClick={() => {
                          const steps = scenario.witness?.steps ?? [];
                          if (steps.length > 0) {
                            onShowWitnessTrace?.({
                              concretePath: steps.map((step) => ({
                                action: step.action,
                                signature: step.signature,
                                concreteStateId: step.concreteStateId,
                              })),
                              title: `Scenario: ${scenario.name}`,
                            });
                            return;
                          }
                          onShowWitnessTrace?.({
                            targetStateId: scenario.witness?.targetStateId,
                            targetBucketId: scenario.witness?.targetBucketId,
                            title: `Scenario: ${scenario.name}`,
                          });
                        }}
                        className="text-accent hover:text-accent-hover mt-1.5 text-xs font-medium"
                      >
                        Show witness trace
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Collapsible Model Health section */}
      <section
        aria-label="Model Health"
        data-slot="sidebar-model-health"
        className="border-rule shrink-0 border-t px-3 py-3"
      >
        <button
          type="button"
          onClick={() => setHealthOpen((prev) => !prev)}
          aria-expanded={healthOpen}
          className="text-ink flex w-full items-center justify-between gap-2 text-left text-xs font-semibold"
        >
          <span className="flex items-center gap-1.5">
            <Chevron open={healthOpen} />
            <span>Model Health</span>
          </span>
          {health ? (
            <span
              className={`font-mono text-xs tabular-nums ${
                deadCount > 0 ? "text-alarm" : warnCount > 0 ? "text-accent" : "text-pencil"
              }`}
            >
              {deadCount > 0
                ? `${deadCount} dead`
                : warnCount > 0
                  ? `${warnCount} warn`
                  : `${health.actions.length} ok`}
            </span>
          ) : null}
        </button>

        {healthOpen ? (
          <div className="mt-2 flex flex-col gap-3 text-xs">
            {healthLoading && !health ? (
              <div className="text-pencil text-xs">Computing model health…</div>
            ) : healthError ? (
              <div
                role="alert"
                className="border-alarm bg-alarm-wash text-alarm rounded-md border px-2 py-1.5 text-xs"
              >
                {healthError}
              </div>
            ) : null}

            {health?.boundedIncomplete ? (
              <div
                data-slot="health-bounded-notice"
                className="border-accent-border bg-accent-wash text-accent rounded-md border px-2 py-1.5 text-xs"
              >
                Bounded run ({health.capReason ?? "limit"}): unreached items may be incomplete.
              </div>
            ) : null}

            {/* Action health */}
            {health && health.actions.length > 0 ? (
              <div>
                <h3 className="text-pencil mb-1.5 font-medium">Actions</h3>
                <ul className="flex flex-col gap-1.5">
                  {health.actions.map((act) => {
                    const badge = ACTION_BADGE[act.status];
                    return (
                      <li
                        key={act.action}
                        data-slot="health-action-item"
                        data-action-name={act.action}
                        data-action-status={act.status}
                        title={act.description || undefined}
                        className="flex flex-col gap-0.5 rounded-md px-1.5 py-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-ink min-w-0 truncate font-mono">{act.action}</span>
                          <span
                            title={`transitions=${act.totalTransitions}, nonStuttering=${act.nonStutteringTransitions}, generated=${act.coverageGenerated ?? "?"}, distinct=${act.coverageDistinct ?? "?"}`}
                            className={`shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        {act.description ? (
                          <p
                            data-slot="health-action-description"
                            className="text-graphite line-clamp-2 text-xs leading-snug"
                          >
                            {act.description}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {/* Scenario action coverage */}
            {health?.hasScenarios &&
            health.scenarioCoverage &&
            health.scenarioCoverage.totalActions > 0 ? (
              <div data-slot="scenario-coverage">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h3 className="text-pencil font-medium">Scenario coverage</h3>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      health.scenarioCoverage.uncoveredActions.length === 0
                        ? "text-accent"
                        : "text-graphite"
                    }`}
                  >
                    {health.scenarioCoverage.coveredActions.length}/
                    {health.scenarioCoverage.totalActions} actions
                  </span>
                </div>
                {health.scenarioCoverage.uncoveredActions.length > 0 ? (
                  <div>
                    <p className="text-graphite mb-1 text-xs">Not in any scenario:</p>
                    <div className="flex flex-wrap gap-1">
                      {health.scenarioCoverage.uncoveredActions.map((action) => (
                        <span
                          key={action}
                          data-slot="scenario-coverage-uncovered"
                          className="border-rule-strong bg-paper text-graphite rounded-[3px] border px-1.5 py-0.5 font-mono text-xs"
                        >
                          {action}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-pencil text-xs">All actions exercised by scenarios.</p>
                )}
              </div>
            ) : null}

            {/* Implication coverage */}
            {health && health.implicationCoverage.length > 0 ? (
              <div>
                <h3 className="text-pencil mb-1.5 font-medium">Implication coverage</h3>
                <ul className="flex flex-col gap-1">
                  {health.implicationCoverage.map((imp) => (
                    <li
                      key={imp.invariantName}
                      data-slot="implication-coverage-item"
                      data-vacuous={imp.vacuouslyTrue ? "true" : "false"}
                      className="flex items-center justify-between gap-2 rounded-md px-1.5 py-0.5"
                    >
                      <span className="text-graphite min-w-0 truncate font-mono">
                        {imp.invariantName}
                      </span>
                      <span
                        className={`shrink-0 font-mono text-xs tabular-nums ${
                          imp.vacuouslyTrue
                            ? "text-alarm"
                            : imp.antecedentReached
                              ? "text-accent"
                              : "text-pencil"
                        }`}
                      >
                        {imp.vacuouslyTrue
                          ? "vacuous"
                          : imp.antecedentReached === null
                            ? "n/a"
                            : `${imp.matchedStates} hits`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Terminal outcomes */}
            {health && health.terminalOutcomes.length > 0 ? (
              <div>
                <h3 className="text-pencil mb-1.5 font-medium">Terminal outcomes</h3>
                <ul className="flex flex-col gap-1.5">
                  {health.terminalOutcomes.map((outcome: TerminalOutcomeItem) => (
                    <li
                      key={outcome.bucketId}
                      data-slot="terminal-outcome-item"
                      className="border-rule bg-paper rounded-md border px-2 py-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink min-w-0 truncate font-medium">
                          {outcome.bucketId}
                        </span>
                        <span className="text-pencil shrink-0 font-mono text-xs tabular-nums">
                          {outcome.concreteStateCount}
                        </span>
                      </div>
                      {onShowWitnessTrace ? (
                        <button
                          type="button"
                          onClick={() =>
                            onShowWitnessTrace({
                              targetBucketId: outcome.targetBucketId,
                              targetStateId: outcome.targetStateId,
                            })
                          }
                          data-slot="show-shortest-trace-button"
                          className="text-accent hover:text-accent-hover mt-1 text-xs font-medium"
                        >
                          Show shortest example trace
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* On-demand Vacuity & Fault Audit */}
            {onRunVacuityAudit ? (
              <div className="border-rule border-t pt-2.5">
                <button
                  type="button"
                  onClick={onRunVacuityAudit}
                  disabled={auditLoading}
                  aria-busy={auditLoading}
                  data-slot="run-vacuity-audit-button"
                  className="border-rule-strong bg-paper text-ink hover:border-accent hover:text-accent w-full rounded-md border px-2.5 py-1.5 text-xs font-medium transition-[border-color,color] duration-150 disabled:opacity-45"
                >
                  {auditLoading ? "Running audit…" : "Run Vacuity & Fault Audit"}
                </button>

                {auditError ? (
                  <div
                    role="alert"
                    className="border-alarm bg-alarm-wash text-alarm mt-2 rounded-md border px-2 py-1.5 text-xs"
                  >
                    {auditError}
                  </div>
                ) : null}

                {auditResult ? (
                  <div data-slot="vacuity-audit-results" className="mt-2 flex flex-col gap-2">
                    <div className="text-graphite flex items-center justify-between font-mono text-xs tabular-nums">
                      <span>
                        {auditResult.killedCount}/{auditResult.mutants.length} killed
                      </span>
                      <span>{auditResult.durationMs}ms</span>
                    </div>

                    <ul className="flex flex-col gap-1">
                      {auditResult.mutants.map((mutant) => (
                        <li
                          key={mutant.mutantId}
                          data-slot="mutant-record"
                          data-mutant-status={mutant.status}
                          className="border-rule bg-paper rounded-md border px-2 py-1.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-ink min-w-0">{mutant.description}</span>
                            <span
                              className={`shrink-0 rounded-[3px] border px-1 py-0.5 font-mono text-xs leading-none ${
                                mutant.status === "killed"
                                  ? "border-accent-border bg-accent-wash text-accent"
                                  : mutant.status === "survived"
                                    ? "border-alarm bg-alarm-wash text-alarm"
                                    : "border-rule-strong bg-paper-2 text-graphite"
                              }`}
                            >
                              {mutant.status}
                            </span>
                          </div>
                          {mutant.killedByInvariants.length > 0 ? (
                            <div className="text-pencil mt-1 font-mono text-xs">
                              caught by: {mutant.killedByInvariants.join(", ")}
                            </div>
                          ) : mutant.error ? (
                            <div className="text-graphite mt-1 text-xs">{mutant.error}</div>
                          ) : null}
                        </li>
                      ))}
                    </ul>

                    {auditResult.survivingInvariants.length > 0 ? (
                      <div
                        data-slot="surviving-invariants-warning"
                        className="border-alarm bg-alarm-wash text-alarm rounded-md border px-2 py-1.5 text-xs"
                      >
                        <div className="font-semibold">Surviving invariants</div>
                        <ul className="mt-1 flex flex-col gap-1">
                          {auditResult.survivingInvariants.map((item) => (
                            <li key={item.name}>
                              <span className="font-mono">{item.name}</span>: {item.warning}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}
