import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelHealthReport,
  ModelsResponse,
  MutantAuditResult,
  PlayInitialStatesResponse,
  PlayStepResponse,
  WitnessResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

const MODEL: DiscoveredModel = {
  id: "web/src/features/demo/demo.tla.ts",
  title: "Demo Lifecycle",
  sourceKind: "tla-ts",
  entryPath: "web/src/features/demo/demo.tla.ts",
  files: [{ path: "web/src/features/demo/demo.tla.ts", role: "entry", editable: true }],
};

const SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODEL.id,
  title: "Demo Lifecycle",
  engine: "tla-ts",
  sourceKind: "tla-ts",
  stats: {
    distinctStates: 2,
    totalTransitions: 2,
    initialStates: 1,
    maxDepth: 1,
    durationMs: 10,
    truncated: false,
  },
  projection: { mode: "raw", availableVariables: ["phase"], activeVariables: ["phase"] },
  invariants: [
    { name: "StrongInv", kind: "invariant", outcome: "holds" },
    { name: "WeakInv", kind: "invariant", outcome: "holds" },
  ],
  groups: [],
  quotientNodes: [
    {
      id: "idle",
      label: "idle",
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
    {
      id: "done",
      label: "done",
      isInitial: false,
      isTerminal: true,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
  ],
  quotientEdges: [
    {
      id: "idle-->done::finish",
      source: "idle",
      target: "done",
      label: "finish",
      actions: ["finish"],
      transitionCount: 1,
      onCounterexampleOf: [],
    },
  ],
};

const HEALTH_REPORT: ModelHealthReport = {
  modelId: MODEL.id,
  boundedIncomplete: false,
  truncated: false,
  hasScenarios: true,
  scenarioCoverage: {
    coveredActions: ["finish"],
    uncoveredActions: ["retry"],
    totalActions: 2,
  },
  scenarios: [
    {
      name: "Happy path to done",
      kind: "steps",
      status: "pass",
      passed: true,
      boundedIncomplete: false,
      steps: ["finish"],
      expectBucket: "done",
      witness: {
        targetBucketId: "done",
        targetStateId: "s1",
        steps: [
          { action: "Init", signature: "Init", concreteStateId: "s0", quotientNodeId: "idle" },
          { action: "finish", signature: "finish", concreteStateId: "s1", quotientNodeId: "done" },
        ],
      },
    },
  ],
  actions: [
    {
      action: "finish",
      totalTransitions: 1,
      nonStutteringTransitions: 1,
      coverageGenerated: 1,
      coverageDistinct: 1,
      status: "healthy",
    },
    {
      action: "retry",
      totalTransitions: 1,
      nonStutteringTransitions: 1,
      coverageGenerated: 1,
      coverageDistinct: 0,
      status: "bfs_shadowed",
    },
  ],
  implicationCoverage: [
    {
      invariantName: "StrongInv",
      antecedent: 'phase === "done"',
      consequent: "saved === true",
      antecedentReached: true,
      matchedStates: 1,
      vacuouslyTrue: false,
      boundedIncomplete: false,
    },
  ],
  terminalOutcomes: [
    {
      bucketId: "done",
      concreteStateCount: 1,
      deadlockStateCount: 1,
      selfLoopOnlyCount: 0,
      targetBucketId: "done",
      targetStateId: "s1",
    },
  ],
};

const AUDIT_RESULT: MutantAuditResult = {
  modelId: MODEL.id,
  mutants: [
    {
      mutantId: "m-1",
      description: "Disable guard in finish",
      mutationKind: "disable_early_return",
      target: "finish:3",
      status: "killed",
      killedByInvariants: ["StrongInv"],
    },
  ],
  killedCount: 1,
  survivedCount: 0,
  errorCount: 0,
  survivingInvariants: [
    {
      name: "WeakInv",
      warning: "Survived all relevant mutations; verify it is not tautological or redundant.",
    },
  ],
  boundedIncomplete: false,
  durationMs: 42,
};

const stubLayout: GraphLayoutFn = async (snapshot) => ({
  nodes: snapshot.quotientNodes.map((node, idx) => ({
    id: node.id,
    type: "quotientStage",
    position: { x: idx * 280, y: 20 },
    style: { width: 248, height: 100 },
    data: { node } satisfies QuotientNodeData,
  })),
  edges: snapshot.quotientEdges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: "orthogonalEdge",
    data: {
      edge,
      points: [
        { x: 248, y: 70 },
        { x: 280, y: 70 },
      ],
      labelPosition: { x: 264, y: 70 },
      parallelIndex: 0,
      parallelTotal: 1,
    },
  })),
});

function createMockClient(): FlowStudioApiClient {
  return {
    fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [MODEL] })),
    runCheck: vi.fn(async (): Promise<CheckResponse> => ({ snapshot: SNAPSHOT, diagnostics: [] })),
    fetchModelHealth: vi.fn(async (): Promise<ModelHealthReport> => HEALTH_REPORT),
    runVacuityAudit: vi.fn(async (): Promise<MutantAuditResult> => AUDIT_RESULT),
    fetchPlayInitial: vi.fn(
      async (): Promise<PlayInitialStatesResponse> => ({
        modelId: MODEL.id,
        truncated: false,
        initialStates: [
          { stateId: "s0", bucketId: "idle", vars: { phase: "idle" }, brokenInvariants: [] },
        ],
      }),
    ),
    fetchPlayStep: vi.fn(
      async (_modelId, stateId): Promise<PlayStepResponse> => ({
        modelId: MODEL.id,
        stateId,
        bucketId: stateId === "s1" ? "done" : "idle",
        isInitial: stateId === "s0",
        truncated: false,
        vars: { phase: stateId === "s1" ? "done" : "idle" },
        brokenInvariants: [],
        enabledTransitions: [],
        enabledByActor: [],
      }),
    ),
    findWitness: vi.fn(
      async (): Promise<WitnessResponse> => ({
        modelId: MODEL.id,
        found: true,
        boundedIncomplete: false,
        truncated: false,
        trace: {
          id: "w-done",
          title: "Path to done",
          tone: "witness",
          steps: [
            {
              stepIndex: 0,
              action: "Init",
              signature: "Init",
              label: "Initial state",
              quotientNodeId: "idle",
              concreteStateId: "s0",
              vars: { phase: "idle" },
              changedVars: [],
            },
            {
              stepIndex: 1,
              action: "finish",
              signature: "finish",
              label: "finish",
              quotientNodeId: "done",
              concreteStateId: "s1",
              vars: { phase: "done" },
              changedVars: ["phase"],
            },
          ],
        },
      }),
    ),
  };
}

describe("Flow Studio Scenarios, Health & Vacuity UI (#201)", () => {
  it("renders Scenarios and Model Health sections, opens shortest example trace, saves trace as scenario, and runs on-demand vacuity audit", async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });

    // Audit must NOT run automatically during initial check
    expect(client.runVacuityAudit).not.toHaveBeenCalled();

    // Scenarios section: clicking "Show witness trace" replays concretePath with scenario title
    const scenariosSection = await screen.findByRole("region", { name: "Scenarios" });
    expect(within(scenariosSection).getByText("Happy path to done")).toBeInTheDocument();
    expect(within(scenariosSection).getByText("pass")).toBeInTheDocument();
    await user.click(within(scenariosSection).getByRole("button", { name: "Show witness trace" }));
    expect(client.findWitness).toHaveBeenCalledWith(MODEL.id, {
      concretePath: [
        { action: "Init", signature: "Init", concreteStateId: "s0" },
        { action: "finish", signature: "finish", concreteStateId: "s1" },
      ],
      title: "Scenario: Happy path to done",
    });

    // Model Health section
    const healthSection = await screen.findByRole("region", { name: "Model Health" });
    expect(within(healthSection).getByText("bfs-shadow")).toBeInTheDocument();
    expect(within(healthSection).getByText("1 hits")).toBeInTheDocument();

    // Scenario coverage
    const coverageBlock = healthSection.querySelector('[data-slot="scenario-coverage"]');
    expect(coverageBlock).not.toBeNull();
    expect(within(coverageBlock as HTMLElement).getByText("Scenario coverage")).toBeInTheDocument();
    expect(within(coverageBlock as HTMLElement).getByText("1/2 actions")).toBeInTheDocument();
    expect(within(coverageBlock as HTMLElement).getByText("retry")).toBeInTheDocument();

    // Run Vacuity & Fault Audit on demand
    const auditBtn = within(healthSection).getByRole("button", {
      name: "Run Vacuity & Fault Audit",
    });
    await user.click(auditBtn);

    expect(client.runVacuityAudit).toHaveBeenCalledTimes(1);
    const results = await within(healthSection).findByText("1/1 killed");
    expect(results).toBeInTheDocument();
    expect(within(healthSection).getByText(/Disable guard in finish/)).toBeInTheDocument();
    expect(within(healthSection).getByText("Surviving invariants")).toBeInTheDocument();
    expect(within(healthSection).getByText("WeakInv")).toBeInTheDocument();

    // Click "Show shortest example trace" on terminal outcome
    const traceBtn = within(healthSection).getByRole("button", {
      name: "Show shortest example trace",
    });
    await user.click(traceBtn);

    const playDrawer = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    expect(await within(playDrawer).findByText("Step 1")).toBeInTheDocument();
    expect(client.findWitness).toHaveBeenCalledWith(MODEL.id, {
      targetBucketId: "done",
      targetStateId: "s1",
    });

    // Save trace as scenario snippet in Play Mode
    const saveBtn = within(playDrawer).getByRole("button", { name: "Save trace as scenario" });
    await user.click(saveBtn);

    const snippetPanel = await within(playDrawer).findByText(/Journey to done/);
    expect(snippetPanel).toBeInTheDocument();
    expect(within(playDrawer).getByText(/"finish"/)).toBeInTheDocument();
  });
});
