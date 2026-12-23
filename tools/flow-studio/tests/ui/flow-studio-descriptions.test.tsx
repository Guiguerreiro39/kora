import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelHealthReport,
  ModelsResponse,
  PlayInitialStatesResponse,
  PlayStepResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type {
  GraphLayoutFn,
  OrthogonalEdgeData,
  QuotientNodeData,
} from "../../src/lib/elk-layout.ts";

const MODEL_ID = "web/src/features/progress/model/step-note-autosave.tla.ts";

const MODEL: DiscoveredModel = {
  id: MODEL_ID,
  title: "Step Note Autosave Machine",
  sourceKind: "tla-ts",
  entryPath: MODEL_ID,
  viewPath: "web/src/features/progress/model/step-note-autosave.view.mjs",
  files: [{ path: MODEL_ID, role: "entry", editable: true }],
};

const NODE_DESC_IDLE =
  "The note editor matches the last saved text with no save request or debounce timer active and waits quietly for the next keystroke.";
const NODE_DESC_SAVING =
  "A save request is currently running to persist the latest draft to the server while newer edits remain queued.";
const SELF_LOOP_DESC =
  "Cancels any waiting debounce timer when nothing changed so no extra network request is dispatched.";
const EDGE_DESC =
  "Runs when the debounce delay expires or flush is triggered to persist unsaved note changes.";
const ACTION_TIMER_DESC =
  "Runs when the debounce delay expires, starting a save request if unsaved changes remain.";
const ACTION_FLUSH_DESC =
  "Cancels any waiting debounce timer and immediately dispatches a save when unsaved text exists.";
const INV_HOLD_DESC =
  "Whenever the editor reports Saved, the visible draft exactly matches the last saved text and no request is in flight.";
const INV_BROKEN_DESC =
  "Once the editor component unmounts, no pending debounce timer is ever left running in the background.";

const SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODEL_ID,
  title: "Step Note Autosave Machine",
  engine: "tla-ts",
  sourceKind: "tla-ts",
  stats: {
    distinctStates: 4,
    totalTransitions: 6,
    initialStates: 1,
    maxDepth: 2,
    durationMs: 11,
    truncated: false,
  },
  projection: {
    mode: "view",
    availableVariables: ["status", "timerPending"],
    activeVariables: ["status", "timerPending"],
  },
  invariants: [
    {
      name: "SavedMatchesDraft",
      kind: "invariant",
      outcome: "holds",
      description: INV_HOLD_DESC,
      descriptionSource: "view",
    },
    {
      name: "NoTimerWhileUnmounted",
      kind: "invariant",
      outcome: "broken",
      description: INV_BROKEN_DESC,
      descriptionSource: "view",
      counterexample: {
        invariantName: "NoTimerWhileUnmounted",
        steps: [
          {
            stepIndex: 0,
            action: "Init",
            label: "Init",
            quotientNodeId: "Idle (clean)",
            concreteStateId: "s0",
            vars: { status: "idle", timerPending: false },
            changedVars: [],
          },
          {
            stepIndex: 1,
            action: "timerFire",
            label: "debounce fires save",
            quotientNodeId: "Saving in flight",
            concreteStateId: "s1",
            vars: { status: "saving", timerPending: true },
            changedVars: ["status", "timerPending"],
          },
        ],
      },
    },
  ],
  groups: [],
  quotientNodes: [
    {
      id: "Idle (clean)",
      label: "Idle (clean)",
      description: NODE_DESC_IDLE,
      descriptionSource: "view",
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 2,
      selfLoopActions: [
        {
          action: "flush",
          label: "flush requested",
          transitionCount: 1,
          description: SELF_LOOP_DESC,
        },
      ],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
    {
      id: "Saving in flight",
      label: "Saving in flight",
      description: NODE_DESC_SAVING,
      descriptionSource: "view",
      isInitial: false,
      isTerminal: true,
      concreteStateCount: 2,
      selfLoopActions: [],
      invariantStatus: "breaks",
      brokenInvariantNames: ["NoTimerWhileUnmounted"],
      brokenConcreteStateCount: 1,
    },
  ],
  quotientEdges: [
    {
      id: "idle-->saving",
      source: "Idle (clean)",
      target: "Saving in flight",
      label: "timerFire, flush",
      description: EDGE_DESC,
      actions: ["timerFire", "flush"],
      actionDescriptions: {
        timerFire: ACTION_TIMER_DESC,
        flush: ACTION_FLUSH_DESC,
      },
      transitionCount: 3,
      onCounterexampleOf: ["NoTimerWhileUnmounted"],
    },
  ],
};

const stubLayoutGraph: GraphLayoutFn = async (snapshot) => ({
  nodes: snapshot.quotientNodes.map((node, index) => ({
    id: node.id,
    type: "quotientStage",
    position: { x: index * 320, y: 20 },
    style: { width: 248, height: 156 },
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
        { x: 248, y: 98 },
        { x: 320, y: 98 },
      ],
      labelPosition: { x: 284, y: 98 },
      parallelIndex: 0,
      parallelTotal: 1,
    } satisfies OrthogonalEdgeData,
  })),
});

const ACTION_EDIT_DESC =
  "Updates the Learner's draft text and schedules a debounce timer before persisting.";
const HEALTH_ACTION_DESC =
  "Runs when the debounce delay expires, starting a save request if unsaved changes remain in the editor.";

const HEALTH_REPORT: ModelHealthReport = {
  modelId: MODEL_ID,
  boundedIncomplete: false,
  truncated: false,
  hasScenarios: false,
  scenarios: [],
  actions: [
    {
      action: "timerFire",
      description: HEALTH_ACTION_DESC,
      totalTransitions: 2,
      nonStutteringTransitions: 2,
      coverageGenerated: 2,
      coverageDistinct: 2,
      status: "healthy",
    },
  ],
  implicationCoverage: [],
  terminalOutcomes: [],
};

function createClient(): FlowStudioApiClient {
  return {
    fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [MODEL] })),
    runCheck: vi.fn(async (): Promise<CheckResponse> => ({ snapshot: SNAPSHOT, diagnostics: [] })),
    fetchModelHealth: vi.fn(async (): Promise<ModelHealthReport> => HEALTH_REPORT),
    fetchBucketStates: vi.fn(async (modelId, bucketId) => ({
      modelId,
      bucketId,
      total: 1,
      offset: 0,
      limit: 20,
      states: [
        {
          id: "s0",
          isInitial: true,
          vars: { status: "idle", timerPending: false },
          brokenInvariants: [],
        },
      ],
    })),
    fetchPlayInitial: vi.fn(
      async (): Promise<PlayInitialStatesResponse> => ({
        modelId: MODEL_ID,
        truncated: false,
        initialStates: [
          {
            stateId: "s0",
            bucketId: "Idle (clean)",
            vars: { status: "idle", timerPending: false },
            brokenInvariants: [],
          },
        ],
      }),
    ),
    fetchPlayStep: vi.fn(
      async (): Promise<PlayStepResponse> => ({
        modelId: MODEL_ID,
        stateId: "s0",
        bucketId: "Idle (clean)",
        isInitial: true,
        truncated: false,
        vars: { status: "idle", timerPending: false },
        brokenInvariants: [],
        enabledTransitions: [
          {
            transitionId: "t0",
            fromStateId: "s0",
            toStateId: "s1",
            toBucketId: "Saving in flight",
            action: "edit",
            signature: 'edit("v1")',
            label: "edit draft",
            description: ACTION_EDIT_DESC,
            actor: "Learner",
            changedVars: ["status"],
            previewDiff: { status: { before: "idle", after: "saving" } },
          },
        ],
        enabledByActor: [
          {
            actor: "Learner",
            transitions: [
              {
                transitionId: "t0",
                fromStateId: "s0",
                toStateId: "s1",
                toBucketId: "Saving in flight",
                action: "edit",
                signature: 'edit("v1")',
                label: "edit draft",
                description: ACTION_EDIT_DESC,
                actor: "Learner",
                changedVars: ["status"],
                previewDiff: { status: { before: "idle", after: "saving" } },
              },
            ],
          },
        ],
      }),
    ),
  };
}

describe("FlowStudioApp — Plain-English descriptions across UI (#215)", () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  const originalOffsetHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "offsetHeight",
  );

  beforeAll(() => {
    class MeasuringResizeObserver {
      private readonly callback: ResizeObserverCallback;
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }
      observe(target: Element) {
        this.callback(
          [
            {
              target,
              contentRect: target.getBoundingClientRect(),
              borderBoxSize: [],
              contentBoxSize: [],
              devicePixelContentBoxSize: [],
            } as ResizeObserverEntry,
          ],
          this as unknown as ResizeObserver,
        );
      }
      unobserve() {}
      disconnect() {}
    }

    globalThis.ResizeObserver = MeasuringResizeObserver as unknown as typeof ResizeObserver;
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return Number.parseFloat(this.style.width) || 248;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return Number.parseFloat(this.style.height) || 156;
      },
    });
  });

  afterAll(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    if (originalOffsetWidth) {
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", originalOffsetWidth);
    }
    if (originalOffsetHeight) {
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", originalOffsetHeight);
    }
  });

  it("renders clamped plain-English state descriptions on nodes and edge descriptions in edge hover tooltips", async () => {
    const client = createClient();
    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Step Note Autosave Machine" });

    await waitFor(() => {
      expect(document.querySelector('[data-slot="quotient-node"]')).not.toBeNull();
    });

    const idleNode = document.querySelector(
      '[data-slot="quotient-node"][data-node-id="Idle (clean)"]',
    ) as HTMLElement;
    expect(idleNode).toBeTruthy();
    expect(idleNode).toHaveAttribute("title", NODE_DESC_IDLE);
    const idleDesc = within(idleNode).getByText(NODE_DESC_IDLE);
    expect(idleDesc).toHaveClass("line-clamp-2");

    const savingNode = document.querySelector(
      '[data-slot="quotient-node"][data-node-id="Saving in flight"]',
    ) as HTMLElement;
    expect(savingNode).toBeTruthy();
    expect(savingNode).toHaveAttribute("title", NODE_DESC_SAVING);
    expect(within(savingNode).getByText(NODE_DESC_SAVING)).toHaveClass("line-clamp-2");

    const edgeLabel = document.querySelector(
      '[data-slot="edge-label"][data-edge-id="idle-->saving"]',
    ) as HTMLElement;
    expect(edgeLabel).toBeTruthy();
    expect(edgeLabel.getAttribute("title")).toContain(EDGE_DESC);
  });

  it("renders full plain-English descriptions in the Bucket & Edge Inspector drawer", async () => {
    const user = userEvent.setup();
    const client = createClient();
    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-slot="quotient-node"]')).not.toBeNull();
    });

    // Click Idle node -> full state description + self-loop description
    const idleNode = document.querySelector(
      '[data-slot="quotient-node"][data-node-id="Idle (clean)"]',
    ) as HTMLElement;
    fireEvent.click(idleNode);

    const inspector = await screen.findByRole("complementary", {
      name: "Bucket and action inspector",
    });
    expect(within(inspector).getByText(NODE_DESC_IDLE)).toBeInTheDocument();
    expect(within(inspector).getByText(SELF_LOOP_DESC)).toBeInTheDocument();

    // Click Saving node -> full state description + violated invariant description
    const savingNode = document.querySelector(
      '[data-slot="quotient-node"][data-node-id="Saving in flight"]',
    ) as HTMLElement;
    fireEvent.click(savingNode);

    await waitFor(() => {
      expect(within(inspector).getByText(NODE_DESC_SAVING)).toBeInTheDocument();
    });
    expect(within(inspector).getByText(INV_BROKEN_DESC)).toBeInTheDocument();

    // Click transition edge -> edge description + per-action descriptions + violated invariant description
    const edgeLabel = document.querySelector(
      '[data-slot="edge-label"][data-edge-id="idle-->saving"]',
    ) as HTMLElement;
    await user.click(edgeLabel);

    await waitFor(() => {
      expect(inspector).toHaveAttribute("data-inspect-kind", "edge");
    });
    expect(within(inspector).getByText(EDGE_DESC)).toBeInTheDocument();
    expect(within(inspector).getByText(ACTION_TIMER_DESC)).toBeInTheDocument();
    expect(within(inspector).getByText(ACTION_FLUSH_DESC)).toBeInTheDocument();
    expect(within(inspector).getByText(INV_BROKEN_DESC)).toBeInTheDocument();
  });

  it("renders plain-English descriptions on enabled action button cards in Play Mode", async () => {
    const user = userEvent.setup();
    const client = createClient();
    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Step Note Autosave Machine" });
    await user.click(screen.getByRole("button", { name: /^Play$/ }));

    const playDrawer = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    const actionButton = await within(playDrawer).findByRole("button", { name: /edit\("v1"\)/ });
    expect(within(actionButton).getByText(ACTION_EDIT_DESC)).toBeInTheDocument();
  });

  it("renders clamped plain-English action descriptions with tooltip in Model Health actions list", async () => {
    const client = createClient();
    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    const healthSection = await screen.findByRole("region", { name: "Model Health" });
    const actionItem = await within(healthSection).findByText(HEALTH_ACTION_DESC);
    expect(actionItem).toHaveClass("line-clamp-2");
    expect(actionItem.closest('[data-slot="health-action-item"]')).toHaveAttribute(
      "title",
      HEALTH_ACTION_DESC,
    );
  });

  it("renders clamped invariant descriptions with tooltip in sidebar and full description in TracePlayDeck header", async () => {
    const user = userEvent.setup();
    const client = createClient();
    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    const invSection = await screen.findByRole("region", { name: "Invariants" });

    // Holding invariant subtitle + tooltip
    const holdSubtitle = await within(invSection).findByText(INV_HOLD_DESC);
    expect(holdSubtitle).toHaveClass("line-clamp-2");
    expect(holdSubtitle.closest('[data-slot="invariant-item"]')).toHaveAttribute(
      "title",
      INV_HOLD_DESC,
    );

    // Broken invariant subtitle + tooltip + click to open counterexample trace
    const brokenSubtitle = within(invSection).getByText(INV_BROKEN_DESC);
    expect(brokenSubtitle).toHaveClass("line-clamp-2");
    const brokenBtn = within(invSection).getByRole("button", { name: /NoTimerWhileUnmounted/ });
    expect(brokenBtn).toHaveAttribute("title", INV_BROKEN_DESC);

    await user.click(brokenBtn);

    const traceDeck = await screen.findByRole("region", { name: "Counterexample trace scrubber" });
    const deckDesc = within(traceDeck).getByText(INV_BROKEN_DESC);
    expect(deckDesc).toBeInTheDocument();
    expect(deckDesc).not.toHaveClass("line-clamp-2");
  });
});
