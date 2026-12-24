import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  BucketStatesResponse,
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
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
    distinctStates: 3,
    totalTransitions: 3,
    initialStates: 1,
    maxDepth: 2,
    durationMs: 12,
    truncated: false,
  },
  projection: { mode: "raw", availableVariables: ["phase"], activeVariables: ["phase"] },
  invariants: [{ name: "ValidPhase", kind: "invariant", outcome: "holds" }],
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
      id: "running",
      label: "running",
      isInitial: false,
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
      id: "idle-->running::start",
      source: "idle",
      target: "running",
      label: "start",
      actions: ["start"],
      transitionCount: 1,
      onCounterexampleOf: [],
    },
    {
      id: "running-->done::finish",
      source: "running",
      target: "done",
      label: "finish",
      actions: ["finish"],
      transitionCount: 1,
      onCounterexampleOf: [],
    },
  ],
};

const STEPS: Record<string, PlayStepResponse> = {
  s0: {
    modelId: MODEL.id,
    stateId: "s0",
    bucketId: "idle",
    isInitial: true,
    truncated: false,
    vars: { phase: "idle", count: 0 },
    brokenInvariants: [],
    enabledTransitions: [
      {
        transitionId: "t0",
        fromStateId: "s0",
        toStateId: "s1",
        toBucketId: "running",
        action: "start",
        signature: "start(1)",
        label: "Start worker",
        actor: "Worker 1",
        changedVars: ["count", "phase"],
        previewDiff: {
          count: { before: 0, after: 1 },
          phase: { before: "idle", after: "running" },
        },
      },
    ],
    enabledByActor: [
      {
        actor: "Worker 1",
        transitions: [
          {
            transitionId: "t0",
            fromStateId: "s0",
            toStateId: "s1",
            toBucketId: "running",
            action: "start",
            signature: "start(1)",
            label: "Start worker",
            actor: "Worker 1",
            changedVars: ["count", "phase"],
            previewDiff: {
              count: { before: 0, after: 1 },
              phase: { before: "idle", after: "running" },
            },
          },
        ],
      },
    ],
  },
  s1: {
    modelId: MODEL.id,
    stateId: "s1",
    bucketId: "running",
    isInitial: false,
    truncated: false,
    vars: { phase: "running", count: 1 },
    brokenInvariants: [],
    enabledTransitions: [
      {
        transitionId: "t1",
        fromStateId: "s1",
        toStateId: "s2",
        toBucketId: "done",
        action: "finish",
        signature: "finish(1)",
        label: "Finish worker",
        actor: "Worker 1",
        changedVars: ["phase"],
        previewDiff: { phase: { before: "running", after: "done" } },
      },
    ],
    enabledByActor: [
      {
        actor: "Worker 1",
        transitions: [
          {
            transitionId: "t1",
            fromStateId: "s1",
            toStateId: "s2",
            toBucketId: "done",
            action: "finish",
            signature: "finish(1)",
            label: "Finish worker",
            actor: "Worker 1",
            changedVars: ["phase"],
            previewDiff: { phase: { before: "running", after: "done" } },
          },
        ],
      },
    ],
  },
  s2: {
    modelId: MODEL.id,
    stateId: "s2",
    bucketId: "done",
    isInitial: false,
    truncated: false,
    vars: { phase: "done", count: 1 },
    brokenInvariants: [],
    enabledTransitions: [],
    enabledByActor: [],
  },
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
    fetchBucketStates: vi.fn(
      async (_modelId, bucketId): Promise<BucketStatesResponse> => ({
        modelId: MODEL.id,
        bucketId,
        total: 1,
        offset: 0,
        limit: 20,
        states: [
          {
            id: bucketId === "done" ? "s2" : bucketId === "running" ? "s1" : "s0",
            isInitial: bucketId === "idle",
            vars: { phase: bucketId },
            brokenInvariants: [],
          },
        ],
      }),
    ),
    fetchPlayInitial: vi.fn(
      async (): Promise<PlayInitialStatesResponse> => ({
        modelId: MODEL.id,
        truncated: false,
        initialStates: [
          {
            stateId: "s0",
            bucketId: "idle",
            vars: { phase: "idle", count: 0 },
            brokenInvariants: [],
          },
        ],
      }),
    ),
    fetchPlayStep: vi.fn(async (_modelId, stateId) => STEPS[stateId]),
    findWitness: vi.fn(
      async (_modelId, req): Promise<WitnessResponse> => ({
        modelId: MODEL.id,
        found: true,
        boundedIncomplete: false,
        truncated: false,
        trace: {
          id: "w-1",
          title: `Path to ${req.targetBucketId ?? req.targetStateId}`,
          tone: "witness",
          steps: [
            {
              stepIndex: 0,
              action: "Init",
              signature: "Init",
              label: "Initial state",
              quotientNodeId: "idle",
              concreteStateId: "s0",
              vars: { phase: "idle", count: 0 },
              changedVars: [],
            },
            {
              stepIndex: 1,
              action: "start",
              signature: "start(1)",
              label: "Start worker",
              quotientNodeId: "running",
              concreteStateId: "s1",
              vars: { phase: "running", count: 1 },
              changedVars: ["count", "phase"],
            },
            ...(req.targetBucketId === "done" || req.targetStateId === "s2"
              ? [
                  {
                    stepIndex: 2,
                    action: "finish",
                    signature: "finish(1)",
                    label: "Finish worker",
                    quotientNodeId: "done",
                    concreteStateId: "s2",
                    vars: { phase: "done", count: 1 },
                    changedVars: ["phase"],
                  },
                ]
              : []),
          ],
        },
      }),
    ),
  };
}

describe("Flow Studio Play Mode UI (#198)", () => {
  it("steps through actions with hover diff preview, highlights canvas, supports undo, breadcrumb fork, and reset", async () => {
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

    // Enter Play Mode from toolbar
    const playToggle = screen.getByRole("button", { name: /^Play$/ });
    await user.click(playToggle);

    const drawer = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    expect(within(drawer).getByText("Worker 1")).toBeInTheDocument();

    const startBtn = await within(drawer).findByRole("button", { name: /start\(1\)/ });

    // Hover shows changed-variable preview
    await user.hover(startBtn);
    const preview = await within(drawer).findByText(/Preview: start\(1\)/);
    expect(preview).toBeInTheDocument();

    // Step to s1
    await user.click(startBtn);
    const finishBtn = await within(drawer).findByRole("button", { name: /finish\(1\)/ });

    // Verify graph canvas highlights active Play bucket ("running")
    await waitFor(() => {
      const activeNode = document.querySelector(
        '[data-slot="quotient-node"][data-node-id="running"]',
      );
      expect(activeNode).toHaveAttribute("data-trace-highlight", "active");
    });

    // Step to s2 (terminal)
    await user.click(finishBtn);
    expect(
      await within(drawer).findByText(/No enabled actions from this state/i),
    ).toBeInTheDocument();

    // Undo back to s1
    await user.click(within(drawer).getByRole("button", { name: "Undo" }));
    expect(await within(drawer).findByRole("button", { name: /finish\(1\)/ })).toBeInTheDocument();

    // Click breadcrumb step 0 to fork back to initial
    const breadcrumbs = within(drawer).getByRole("navigation", { name: "Walked path history" });
    await user.click(within(breadcrumbs).getByRole("button", { name: /0:Init/ }));
    expect(await within(drawer).findByRole("button", { name: /start\(1\)/ })).toBeInTheDocument();

    // Reset keeps Play Mode active at step 0
    await user.click(within(drawer).getByRole("button", { name: "Reset" }));
    expect(within(drawer).getByText("Step 0")).toBeInTheDocument();
  });

  it("opens Play Mode via Walk shortest path here and Play from here in Bucket Inspector", async () => {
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

    // Click "done" quotient node to open Bucket Inspector
    const doneNode = document.querySelector('[data-slot="quotient-node"][data-node-id="done"]');
    expect(doneNode).toBeTruthy();
    fireEvent.click(doneNode as HTMLElement);

    const inspector = await screen.findByRole("complementary", {
      name: "Bucket and action inspector",
    });

    // Click "Walk shortest path here"
    await user.click(within(inspector).getByRole("button", { name: "Walk shortest path here" }));

    const playDrawer = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    expect(await within(playDrawer).findByText("Step 2")).toBeInTheDocument();
    expect(within(playDrawer).getByRole("heading", { name: "done" })).toBeInTheDocument();

    // Exit Play Mode -> returns to Bucket Inspector with "Play from here"
    await user.click(within(playDrawer).getByRole("button", { name: "Exit Play Mode" }));
    const reopenedInspector = await screen.findByRole("complementary", {
      name: "Bucket and action inspector",
    });
    const playFromHereBtn = await within(reopenedInspector).findByRole("button", {
      name: "Play from here",
    });
    await user.click(playFromHereBtn);

    const secondPlay = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    expect(await within(secondPlay).findByText("Step 2")).toBeInTheDocument();
    expect(client.findWitness).toHaveBeenCalledWith(MODEL.id, { targetStateId: "s2" });
  });

  it("keeps quotientStage React Flow wrappers visible across Play Mode entry, stepping, and reset", async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    const styleOnlyLayout: GraphLayoutFn = async (snapshot) => {
      const base = await stubLayout(snapshot);
      return {
        ...base,
        nodes: base.nodes.map(({ width: _w, height: _h, measured: _m, ...rest }) => rest),
      };
    };

    const assertAllQuotientNodesVisible = () => {
      const cards = Array.from(document.querySelectorAll('[data-slot="quotient-node"]'));
      expect(cards.length).toBeGreaterThan(0);
      for (const card of cards) {
        const wrapper = card.closest(".react-flow__node") as HTMLElement | null;
        expect(wrapper).not.toBeNull();
        expect(wrapper?.style.visibility).toBe("visible");
      }
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={styleOnlyLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    assertAllQuotientNodesVisible();

    await user.click(screen.getByRole("button", { name: /^Play$/ }));
    const drawer = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    assertAllQuotientNodesVisible();

    const startBtn = await within(drawer).findByRole("button", { name: /start\(1\)/ });
    await user.click(startBtn);
    await waitFor(() => {
      const activeNode = document.querySelector(
        '[data-slot="quotient-node"][data-node-id="running"]',
      );
      expect(activeNode).toHaveAttribute("data-trace-highlight", "active");
    });
    assertAllQuotientNodesVisible();

    await user.click(within(drawer).getByRole("button", { name: "Reset" }));
    expect(within(drawer).getByText("Step 0")).toBeInTheDocument();
    assertAllQuotientNodesVisible();
  });
});
