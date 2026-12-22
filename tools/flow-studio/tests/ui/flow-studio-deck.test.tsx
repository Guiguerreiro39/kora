import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
  PlayableTrace,
  PlayInitialStatesResponse,
  PlayStepResponse,
  TraceEnrichResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

const MODEL: DiscoveredModel = {
  id: ".agents/skills/verify-demo/model/Demo.tla",
  title: "Demo Lifecycle",
  sourceKind: "tla",
  entryPath: ".agents/skills/verify-demo/model/Demo.tla",
  viewPath: ".agents/skills/verify-demo/model/Demo.view.mjs",
  files: [{ path: ".agents/skills/verify-demo/model/Demo.tla", role: "entry", editable: true }],
};

const SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODEL.id,
  title: "Demo Lifecycle",
  engine: "tla-ts",
  sourceKind: "tla",
  stats: {
    distinctStates: 3,
    totalTransitions: 2,
    initialStates: 1,
    maxDepth: 2,
    durationMs: 10,
    truncated: false,
  },
  projection: { mode: "view", availableVariables: ["phase", "quota"], activeVariables: ["phase"] },
  invariants: [
    {
      name: "NoOverflow",
      kind: "invariant",
      outcome: "broken",
      counterexample: {
        invariantName: "NoOverflow",
        steps: [
          {
            stepIndex: 0,
            action: "Init",
            label: "Init",
            quotientNodeId: "Idle",
            concreteStateId: "s0",
            vars: { phase: "idle", quota: 0 },
            changedVars: [],
          },
          {
            stepIndex: 1,
            action: "Reserve",
            label: "reserve quota",
            quotientNodeId: "Running",
            concreteStateId: "s1",
            vars: { phase: "running", quota: 1 },
            changedVars: ["phase", "quota"],
          },
          {
            stepIndex: 2,
            action: "Overflow",
            label: "overflow quota",
            quotientNodeId: "Broken",
            concreteStateId: "s2",
            vars: { phase: "broken", quota: 2 },
            changedVars: ["phase", "quota"],
          },
        ],
      },
    },
  ],
  groups: [],
  quotientNodes: [
    {
      id: "Idle",
      label: "Idle",
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
    {
      id: "Running",
      label: "Running",
      isInitial: false,
      isTerminal: false,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
    {
      id: "Broken",
      label: "Broken",
      isInitial: false,
      isTerminal: true,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "breaks",
      brokenInvariantNames: ["NoOverflow"],
      brokenConcreteStateCount: 1,
    },
  ],
  quotientEdges: [
    {
      id: "Idle-->Running::reserve",
      source: "Idle",
      target: "Running",
      label: "reserve quota",
      actions: ["Reserve"],
      transitionCount: 1,
      onCounterexampleOf: ["NoOverflow"],
    },
    {
      id: "Running-->Broken::overflow",
      source: "Running",
      target: "Broken",
      label: "overflow quota",
      actions: ["Overflow"],
      transitionCount: 1,
      onCounterexampleOf: ["NoOverflow"],
    },
  ],
};

const PLAY_STEPS: Record<string, PlayStepResponse> = {
  s0: {
    modelId: MODEL.id,
    stateId: "s0",
    bucketId: "Idle",
    isInitial: true,
    truncated: false,
    vars: { phase: "idle", quota: 0 },
    brokenInvariants: [],
    enabledTransitions: [
      {
        transitionId: "t0",
        fromStateId: "s0",
        toStateId: "s1",
        toBucketId: "Running",
        action: "Reserve",
        signature: "Reserve(1)",
        label: "reserve quota",
        actor: "Worker 1",
        changedVars: ["phase", "quota"],
        previewDiff: {
          phase: { before: "idle", after: "running" },
          quota: { before: 0, after: 1 },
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
            toBucketId: "Running",
            action: "Reserve",
            signature: "Reserve(1)",
            label: "reserve quota",
            actor: "Worker 1",
            changedVars: ["phase", "quota"],
            previewDiff: {
              phase: { before: "idle", after: "running" },
              quota: { before: 0, after: 1 },
            },
          },
        ],
      },
    ],
  },
  s1: {
    modelId: MODEL.id,
    stateId: "s1",
    bucketId: "Running",
    isInitial: false,
    truncated: false,
    vars: { phase: "running", quota: 1 },
    brokenInvariants: [],
    enabledTransitions: [
      {
        transitionId: "t1",
        fromStateId: "s1",
        toStateId: "s2",
        toBucketId: "Broken",
        action: "Overflow",
        signature: "Overflow(1)",
        label: "overflow quota",
        actor: "Worker 1",
        changedVars: ["phase", "quota"],
        previewDiff: {
          phase: { before: "running", after: "broken" },
          quota: { before: 1, after: 2 },
        },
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
            toBucketId: "Broken",
            action: "Overflow",
            signature: "Overflow(1)",
            label: "overflow quota",
            actor: "Worker 1",
            changedVars: ["phase", "quota"],
            previewDiff: {
              phase: { before: "running", after: "broken" },
              quota: { before: 1, after: 2 },
            },
          },
        ],
      },
    ],
  },
  s2: {
    modelId: MODEL.id,
    stateId: "s2",
    bucketId: "Broken",
    isInitial: false,
    truncated: false,
    vars: { phase: "broken", quota: 2 },
    brokenInvariants: ["NoOverflow"],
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

function createClient(withEnrich = true): FlowStudioApiClient {
  const base: FlowStudioApiClient = {
    fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [MODEL] })),
    runCheck: vi.fn(async (): Promise<CheckResponse> => ({ snapshot: SNAPSHOT, diagnostics: [] })),
    fetchPlayInitial: vi.fn(
      async (): Promise<PlayInitialStatesResponse> => ({
        modelId: MODEL.id,
        truncated: false,
        initialStates: [
          {
            stateId: "s0",
            bucketId: "Idle",
            vars: { phase: "idle", quota: 0 },
            brokenInvariants: [],
          },
        ],
      }),
    ),
    fetchPlayStep: vi.fn(async (_modelId, stateId) => PLAY_STEPS[stateId]),
  };

  if (withEnrich) {
    base.enrichTrace = vi.fn(
      async (_modelId: string, trace: PlayableTrace): Promise<TraceEnrichResponse> => {
        const actors = [
          { id: "API/DB", label: "API / DB", tone: "neutral" as const },
          { id: "Worker 1", label: "Worker 1", tone: "accent" as const },
          { id: "Quota", label: "Quota", tone: "muted" as const },
        ];
        return {
          actors,
          trace: {
            ...trace,
            actors,
            steps: trace.steps.map((step, idx) => ({
              ...step,
              actor: idx === 0 ? "API/DB" : "Worker 1",
              fromActor: idx === 0 ? "API/DB" : "Worker 1",
              toActor: idx === 0 ? "API/DB" : "Quota",
              message:
                idx === 0
                  ? "Initial intake"
                  : step.action === "Reserve"
                    ? "reserve slot"
                    : "exceed quota",
              narration:
                idx === 0
                  ? "System initialized in Idle."
                  : step.action === "Reserve"
                    ? "Worker 1 reserved a quota slot."
                    : "Worker 1 exceeded the quota limit.",
            })),
          },
        };
      },
    );
  }

  return base;
}

describe("FlowStudioApp — Unified Trace & Play Deck (#200)", () => {
  it("switches counterexample deck modes and syncs graph highlights on SVG arrow and story card clicks", async () => {
    const user = userEvent.setup();
    const client = createClient(true);

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    const sidebar = await screen.findByRole("complementary", { name: "Models sidebar" });
    await user.click(await within(sidebar).findByRole("button", { name: /NoOverflow/i }));

    const deck = await screen.findByRole("region", { name: "Counterexample trace scrubber" });
    expect(deck).toHaveAttribute("data-deck-mode", "diff");
    await waitFor(() => {
      expect(client.enrichTrace).toHaveBeenCalledTimes(1);
    });

    // Switch to Actor Sequence Diagram
    await user.click(within(deck).getByRole("tab", { name: "Actor Sequence Diagram" }));
    expect(deck).toHaveAttribute("data-deck-mode", "sequence");
    expect(deck.querySelector('[data-slot="actor-sequence-diagram"]')).not.toBeNull();
    expect(deck.querySelectorAll('[data-slot="sequence-lane"]')).toHaveLength(3);

    // Click sequence arrow for step 2 ("exceed quota") -> syncs active step & graph bucket "Broken"
    const step2Arrow = deck.querySelector('[data-slot="sequence-step"][data-step-index="2"]');
    expect(step2Arrow).not.toBeNull();
    fireEvent.click(step2Arrow as Element);

    expect(within(deck).getByText("Step 2 / 2")).toBeInTheDocument();
    expect(step2Arrow).toHaveAttribute("data-active", "true");
    await waitFor(() => {
      const brokenNode = document.querySelector(
        '[data-slot="quotient-node"][data-node-id="Broken"]',
      );
      expect(brokenNode).toHaveAttribute("data-trace-highlight", "active");
    });

    // Switch to Story Cards and click step 1 card -> syncs active step & graph bucket "Running"
    await user.click(within(deck).getByRole("tab", { name: "Story Cards" }));
    expect(deck).toHaveAttribute("data-deck-mode", "story");
    expect(within(deck).getByText("Worker 1 reserved a quota slot.")).toBeInTheDocument();
    expect(within(deck).getByText("Worker 1 exceeded the quota limit.")).toBeInTheDocument();

    const step1Card = deck.querySelector('[data-slot="story-card"][data-step-index="1"]');
    expect(step1Card).not.toBeNull();
    await user.click(step1Card as HTMLElement);

    expect(within(deck).getByText("Step 1 / 2")).toBeInTheDocument();
    expect(step1Card).toHaveAttribute("data-active", "true");
    await waitFor(() => {
      const runningNode = document.querySelector(
        '[data-slot="quotient-node"][data-node-id="Running"]',
      );
      expect(runningNode).toHaveAttribute("data-trace-highlight", "active");
    });
  });

  it("renders TracePlayDeck in Play Mode with client-side diff narration fallback when enrichTrace is omitted", async () => {
    const user = userEvent.setup();
    const client = createClient(false);

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });

    // Enter Play Mode and advance one step to Running
    await user.click(screen.getByRole("button", { name: /^Play$/ }));
    const drawer = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    await user.click(await within(drawer).findByRole("button", { name: /Reserve\(1\)/ }));

    // TracePlayDeck appears in interactive accent tone
    const deck = await screen.findByRole("region", { name: "Interactive trace deck" });
    expect(deck).toHaveAttribute("data-trace-tone", "interactive");
    expect(within(deck).getByText("Step 1 / 1")).toBeInTheDocument();

    // Story Cards shows deterministic client-side diff narration
    await user.click(within(deck).getByRole("tab", { name: "Story Cards" }));
    expect(
      within(deck).getByText(/Changed phase from "idle" to "running"; Changed quota from 0 to 1\./),
    ).toBeInTheDocument();

    // Clicking Story Card for step 0 highlights Idle on the graph without truncating Play history
    const step0Card = deck.querySelector('[data-slot="story-card"][data-step-index="0"]');
    expect(step0Card).not.toBeNull();
    await user.click(step0Card as HTMLElement);

    await waitFor(() => {
      const idleNode = document.querySelector('[data-slot="quotient-node"][data-node-id="Idle"]');
      expect(idleNode).toHaveAttribute("data-trace-highlight", "active");
    });
    // Play Mode drawer is still at step 1 (Overflow(1) still enabled)
    expect(within(drawer).getByRole("button", { name: /Overflow\(1\)/ })).toBeInTheDocument();
  });
});
