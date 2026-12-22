import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
  PlayInitialStatesResponse,
  PlayStepResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

const MODEL: DiscoveredModel = {
  id: "web/src/features/gate/gate.tla.ts",
  title: "Gate Guards",
  sourceKind: "tla-ts",
  entryPath: "web/src/features/gate/gate.tla.ts",
  files: [{ path: "web/src/features/gate/gate.tla.ts", role: "entry", editable: true }],
};

const SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODEL.id,
  title: "Gate Guards",
  engine: "tla-ts",
  sourceKind: "tla-ts",
  stats: {
    distinctStates: 2,
    totalTransitions: 1,
    initialStates: 1,
    maxDepth: 1,
    durationMs: 5,
    truncated: false,
  },
  projection: { mode: "raw", availableVariables: ["open"], activeVariables: ["open"] },
  invariants: [],
  groups: [],
  quotientNodes: [
    {
      id: "closed",
      label: "closed",
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
    {
      id: "open",
      label: "open",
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
      id: "closed-->open::unlock",
      source: "closed",
      target: "open",
      label: "unlock",
      actions: ["unlock"],
      transitionCount: 1,
      onCounterexampleOf: [],
    },
  ],
};

const STEP_S0: PlayStepResponse = {
  modelId: MODEL.id,
  stateId: "s0",
  bucketId: "closed",
  isInitial: true,
  truncated: false,
  vars: { open: false, attempts: 0, pendingRun: null },
  brokenInvariants: [],
  enabledTransitions: [
    {
      transitionId: "t0",
      fromStateId: "s0",
      toStateId: "s1",
      toBucketId: "open",
      action: "unlock",
      signature: "unlock",
      label: "Unlock gate",
      actor: "System",
      changedVars: ["open"],
      previewDiff: { open: { before: false, after: true } },
    },
  ],
  enabledByActor: [
    {
      actor: "System",
      transitions: [
        {
          transitionId: "t0",
          fromStateId: "s0",
          toStateId: "s1",
          toBucketId: "open",
          action: "unlock",
          signature: "unlock",
          label: "Unlock gate",
          actor: "System",
          changedVars: ["open"],
          previewDiff: { open: { before: false, after: true } },
        },
      ],
    },
  ],
  disabledActions: [
    {
      action: "proceed",
      customReason: "Unlock the gate before proceeding.",
      guards: [
        {
          expression: "open === true",
          satisfied: false,
          liveValues: { open: false },
        },
        {
          expression: "attempts < 3",
          satisfied: true,
          liveValues: { attempts: 0 },
        },
      ],
    },
    {
      action: "claimRun",
      guards: [
        {
          expression: "pendingRun !== null",
          satisfied: null,
          liveValues: { pendingRun: null },
        },
      ],
    },
  ],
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
    fetchPlayInitial: vi.fn(
      async (): Promise<PlayInitialStatesResponse> => ({
        modelId: MODEL.id,
        truncated: false,
        initialStates: [
          {
            stateId: "s0",
            bucketId: "closed",
            vars: { open: false, attempts: 0, pendingRun: null },
            brokenInvariants: [],
          },
        ],
      }),
    ),
    fetchPlayStep: vi.fn(async () => STEP_S0),
  };
}

describe("Flow Studio Play Mode Why Blocked UI (#199)", () => {
  it("renders collapsed Why blocked? section and expands to show disabled actions, custom reason, guard badges, and live values", async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Gate Guards" });
    await user.click(screen.getByRole("button", { name: /^Play$/ }));

    const drawer = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    const section = await within(drawer).findByText("Why blocked?");
    const toggleBtn = section.closest("button");
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    expect(
      within(drawer).queryByText("Unlock the gate before proceeding."),
    ).not.toBeInTheDocument();

    // Expand Why blocked?
    await user.click(toggleBtn as HTMLButtonElement);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");

    const sectionEl = drawer.querySelector('[data-slot="why-blocked-section"]') as HTMLElement;
    expect(sectionEl).toBeTruthy();

    // Disabled actions listed
    const proceedItem = sectionEl.querySelector(
      '[data-slot="disabled-action-item"][data-action="proceed"]',
    ) as HTMLElement;
    expect(proceedItem).toBeTruthy();
    expect(within(proceedItem).getByText("Unlock the gate before proceeding.")).toBeInTheDocument();
    expect(within(proceedItem).getByText("open === true")).toBeInTheDocument();
    expect(within(proceedItem).getByText("blocked")).toBeInTheDocument();
    expect(within(proceedItem).getByText("open=false")).toBeInTheDocument();
    expect(within(proceedItem).getByText("attempts < 3")).toBeInTheDocument();
    expect(within(proceedItem).getByText("ok")).toBeInTheDocument();
    expect(within(proceedItem).getByText("attempts=0")).toBeInTheDocument();

    const claimItem = sectionEl.querySelector(
      '[data-slot="disabled-action-item"][data-action="claimRun"]',
    ) as HTMLElement;
    expect(claimItem).toBeTruthy();
    expect(within(claimItem).getByText("pendingRun !== null")).toBeInTheDocument();
    expect(within(claimItem).getByText("unknown")).toBeInTheDocument();
    expect(within(claimItem).getByText("pendingRun=null")).toBeInTheDocument();

    // Collapse again
    await user.click(toggleBtn as HTMLButtonElement);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    expect(
      within(drawer).queryByText("Unlock the gate before proceeding."),
    ).not.toBeInTheDocument();
  });
});
