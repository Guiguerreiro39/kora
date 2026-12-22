import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  BucketStatesResponse,
  CheckRequest,
  CheckResponse,
  ConcreteStateItem,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FetchBucketStatesOptions, FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type {
  GraphLayoutFn,
  OrthogonalEdgeData,
  PhaseGroupNodeData,
  QuotientNodeData,
} from "../../src/lib/elk-layout.ts";

const MODEL_ID = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";

const MODELS_FIXTURE: DiscoveredModel[] = [
  {
    id: MODEL_ID,
    title: "Kora Async Draft Path Generation Lifecycle",
    sourceKind: "tla",
    entryPath: MODEL_ID,
    cfgPath: ".agents/skills/verify-intake-generation/model/IntakeGeneration.cfg",
    viewPath: ".agents/skills/verify-intake-generation/model/IntakeGeneration.view.mjs",
    files: [{ path: MODEL_ID, role: "entry", editable: true }],
  },
];

const SNAPSHOT_WITH_VIOLATIONS: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODEL_ID,
  title: "Kora Async Draft Path Generation Lifecycle",
  engine: "tla-ts",
  sourceKind: "tla",
  stats: {
    distinctStates: 64,
    totalTransitions: 128,
    initialStates: 1,
    maxDepth: 6,
    durationMs: 24,
    truncated: false,
  },
  projection: {
    mode: "view",
    availableVariables: ["dbGenStatus", "dbStatus", "quotaReserved"],
    activeVariables: ["dbGenStatus", "dbStatus", "quotaReserved"],
  },
  invariants: [
    { name: "TypeOK", kind: "invariant", outcome: "holds" },
    {
      name: "QuotaConservation",
      kind: "invariant",
      outcome: "broken",
      counterexample: {
        invariantName: "QuotaConservation",
        steps: [
          {
            stepIndex: 0,
            action: "Init",
            label: "Init",
            quotientNodeId: "Intake idle",
            concreteStateId: "s0",
            vars: { dbStatus: "in_progress", dbGenStatus: "idle", quotaReserved: 0 },
            changedVars: [],
          },
          {
            stepIndex: 1,
            action: "ClaimGenerationSuccess",
            label: "claim generation in DB",
            quotientNodeId: "Generating Draft Path",
            concreteStateId: "s1",
            vars: { dbStatus: "in_progress", dbGenStatus: "generating", quotaReserved: 2 },
            changedVars: ["dbGenStatus", "quotaReserved"],
          },
        ],
      },
    },
    {
      name: "EventuallyCompletes",
      kind: "temporal",
      outcome: "broken",
      counterexample: {
        invariantName: "EventuallyCompletes",
        loopStartIndex: 1,
        steps: [
          {
            stepIndex: 0,
            action: "Init",
            label: "Init",
            quotientNodeId: "Intake idle",
            concreteStateId: "s0",
            vars: { dbStatus: "in_progress", dbGenStatus: "idle", quotaReserved: 0 },
            changedVars: [],
          },
          {
            stepIndex: 1,
            action: "ClaimGenerationSuccess",
            label: "claim generation in DB",
            quotientNodeId: "Generating Draft Path",
            concreteStateId: "s1",
            vars: { dbStatus: "in_progress", dbGenStatus: "generating", quotaReserved: 1 },
            changedVars: ["dbGenStatus", "quotaReserved"],
          },
        ],
      },
    },
  ],
  groups: [
    { id: "Idle", label: "Idle", tone: "neutral" },
    { id: "Generating", label: "Generating", tone: "accent" },
    { id: "Terminal", label: "Terminal", tone: "muted" },
  ],
  quotientNodes: [
    {
      id: "Intake idle",
      label: "Intake idle",
      groupId: "Idle",
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 42,
      selfLoopActions: [
        { action: "ReserveQuota", label: "reserve draft_path quota slot", transitionCount: 19 },
      ],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
    {
      id: "Generating Draft Path",
      label: "Generating Draft Path",
      groupId: "Generating",
      isInitial: false,
      isTerminal: false,
      concreteStateCount: 18,
      selfLoopActions: [],
      invariantStatus: "mayBreak",
      brokenInvariantNames: ["QuotaConservation"],
      brokenConcreteStateCount: 3,
    },
    {
      id: "Draft Ready",
      label: "Draft Ready",
      groupId: "Terminal",
      isInitial: false,
      isTerminal: true,
      concreteStateCount: 4,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
  ],
  quotientEdges: [
    {
      id: "Intake idle-->Generating Draft Path::claim generation in DB",
      source: "Intake idle",
      target: "Generating Draft Path",
      label: "claim generation in DB",
      actions: ["ClaimGenerationSuccess", "ClaimRetry"],
      transitionCount: 28,
      onCounterexampleOf: ["EventuallyCompletes", "QuotaConservation"],
    },
    {
      id: "Generating Draft Path-->Draft Ready::publish draft",
      source: "Generating Draft Path",
      target: "Draft Ready",
      label: "publish draft",
      actions: ["PublishDraft"],
      transitionCount: 12,
      onCounterexampleOf: [],
    },
  ],
};

function buildConcreteStates(total: number): ConcreteStateItem[] {
  return Array.from({ length: total }, (_, idx) => ({
    id: `state-${idx}`,
    isInitial: idx === 0,
    vars: {
      dbStatus: "in_progress",
      dbGenStatus: "idle",
      quotaReserved: idx % 3,
      seq: idx,
    },
    brokenInvariants: idx === 2 ? ["QuotaConservation"] : [],
  }));
}

const ALL_IDLE_STATES = buildConcreteStates(42);

const stubLayoutGraph: GraphLayoutFn = async (snapshot) => {
  const nodes = [];
  for (const [idx, group] of snapshot.groups.entries()) {
    const groupData: PhaseGroupNodeData = {
      group,
      nodeCount: snapshot.quotientNodes.filter((n) => n.groupId === group.id).length,
      tone: group.tone,
    };
    nodes.push({
      id: `group::${group.id}`,
      type: "phaseGroup",
      position: { x: idx * 320, y: 0 },
      width: 290,
      height: 180,
      measured: { width: 290, height: 180 },
      style: { width: 290, height: 180 },
      data: groupData,
    });
  }

  for (const [idx, qNode] of snapshot.quotientNodes.entries()) {
    const data: QuotientNodeData = { node: qNode };
    nodes.push({
      id: qNode.id,
      type: "quotientStage",
      ...(qNode.groupId ? { parentId: `group::${qNode.groupId}` } : {}),
      position: { x: 20 + idx * 280, y: 48 },
      width: 248,
      height: 110,
      measured: { width: 248, height: 110 },
      style: { width: 248, height: 110 },
      data,
    });
  }

  const edges = snapshot.quotientEdges.map((edge, idx) => {
    const data: OrthogonalEdgeData = {
      edge,
      points: [
        { x: 268 + idx * 280, y: 95 },
        { x: 300 + idx * 280, y: 95 },
      ],
      labelPosition: { x: 284 + idx * 280, y: 95 },
      parallelIndex: 0,
      parallelTotal: 1,
    };
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: "orthogonalEdge",
      data,
    };
  });

  return { nodes, edges };
};

function createStubApiClient() {
  const fetchModels = vi.fn(async (): Promise<ModelsResponse> => ({ models: MODELS_FIXTURE }));
  const runCheck = vi.fn(async (req: CheckRequest): Promise<CheckResponse> => {
    if (req.projection?.mode === "variables" && req.projection.variables?.length) {
      return {
        snapshot: {
          ...SNAPSHOT_WITH_VIOLATIONS,
          projection: {
            mode: "variables",
            availableVariables: SNAPSHOT_WITH_VIOLATIONS.projection.availableVariables,
            activeVariables: req.projection.variables,
          },
        },
        diagnostics: [],
      };
    }
    return { snapshot: SNAPSHOT_WITH_VIOLATIONS, diagnostics: [] };
  });

  const fetchBucketStates = vi.fn(
    async (
      modelId: string,
      bucketId: string,
      options: FetchBucketStatesOptions = {},
    ): Promise<BucketStatesResponse> => {
      const offset = options.offset ?? 0;
      const limit = options.limit ?? 20;
      return {
        modelId,
        bucketId,
        total: ALL_IDLE_STATES.length,
        offset,
        limit,
        states: ALL_IDLE_STATES.slice(offset, offset + limit),
      };
    },
  );

  const client: FlowStudioApiClient = { fetchModels, runCheck, fetchBucketStates };
  return { client, runCheck, fetchBucketStates };
}

describe("FlowStudioApp — Inspector, Projection Controls & Trace Scrubber", () => {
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
        return Number.parseFloat(this.style.height) || 110;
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
  it("renders sidebar invariants and variable checkboxes, and re-projects when toggling variables", async () => {
    const user = userEvent.setup();
    const { client, runCheck } = createStubApiClient();

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);

    // Wait for initial check
    const sidebar = await screen.findByRole("complementary", { name: "Models sidebar" });
    await waitFor(() => {
      expect(within(sidebar).getByText("TypeOK")).toBeInTheDocument();
    });

    // Invariants panel lists passing and broken invariants
    const invSection = within(sidebar).getByRole("region", { name: "Invariants" });
    expect(within(invSection).getByText("TypeOK")).toBeInTheDocument();
    expect(within(invSection).getByText("pass")).toBeInTheDocument();
    expect(
      within(invSection).getByRole("button", { name: /QuotaConservation/i }),
    ).toBeInTheDocument();
    expect(
      within(invSection).getByRole("button", { name: /EventuallyCompletes/i }),
    ).toBeInTheDocument();

    // Group by variables section has checkboxes for availableVariables
    const projSection = within(sidebar).getByRole("region", { name: "Group by variables" });
    const dbStatusBox = within(projSection).getByRole("checkbox", { name: "Group by dbStatus" });
    expect(dbStatusBox).not.toBeChecked();

    // Toggle dbStatus checkbox -> triggers runCheck with projection: { mode: "variables", variables: ["dbStatus"] }
    await user.click(dbStatusBox);
    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith({
        modelId: MODEL_ID,
        projection: { mode: "variables", variables: ["dbStatus"] },
      });
    });

    // Checkbox now checked and "Use view.mjs" button appears
    await waitFor(() => {
      expect(
        within(projSection).getByRole("checkbox", { name: "Group by dbStatus" }),
      ).toBeChecked();
    });

    const resetBtn = within(projSection).getByRole("button", { name: "Use view.mjs" });
    await user.click(resetBtn);
    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith({
        modelId: MODEL_ID,
        projection: { mode: "view" },
      });
    });
  });

  it("opens Bucket & Action Inspector on node and edge clicks, paginates concrete states, and closes on Escape", async () => {
    const user = userEvent.setup();
    const { client, fetchBucketStates } = createStubApiClient();

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);

    // Wait for nodes to render
    const idleNode = await screen.findByText("Intake idle");
    fireEvent.click(idleNode);

    // Drawer opens in node mode and fetches page 1 lazily
    const drawer = await screen.findByRole("complementary", {
      name: "Bucket and action inspector",
    });
    expect(drawer).toHaveAttribute("data-inspect-kind", "node");
    expect(within(drawer).getByText("Self-loop internal actions")).toBeInTheDocument();
    expect(within(drawer).getByText("ReserveQuota")).toBeInTheDocument();

    await waitFor(() => {
      expect(fetchBucketStates).toHaveBeenCalledWith(MODEL_ID, "Intake idle", {
        offset: 0,
        limit: 20,
      });
    });

    expect(await within(drawer).findByText("Showing 1–20 of 42")).toBeInTheDocument();
    // Violating concrete state (#3) flagged in alarm
    expect(within(drawer).getByText("breaks QuotaConservation")).toBeInTheDocument();

    // Paginate to page 2
    await user.click(within(drawer).getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(fetchBucketStates).toHaveBeenCalledWith(MODEL_ID, "Intake idle", {
        offset: 20,
        limit: 20,
      });
    });
    expect(await within(drawer).findByText("Showing 21–40 of 42")).toBeInTheDocument();

    // Click transition edge label -> drawer switches to edge mode showing collapsed actions & count
    const edgeButton = screen.getByRole("button", { name: /claim generation in DB/i });
    fireEvent.click(edgeButton);

    await waitFor(() => {
      expect(
        screen.getByRole("complementary", { name: "Bucket and action inspector" }),
      ).toHaveAttribute("data-inspect-kind", "edge");
    });

    const edgeDrawer = screen.getByRole("complementary", {
      name: "Bucket and action inspector",
    });
    expect(within(edgeDrawer).getByText("ClaimGenerationSuccess")).toBeInTheDocument();
    expect(within(edgeDrawer).getByText("ClaimRetry")).toBeInTheDocument();
    expect(within(edgeDrawer).getByText("28")).toBeInTheDocument();

    // Pressing Escape dismisses the inspector drawer
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("complementary", { name: "Bucket and action inspector" }),
    ).not.toBeInTheDocument();
  });

  it("opens Counterexample Trace Scrubber on broken invariant click, steps through diffs, highlights path, and renders lasso loop marker", async () => {
    const user = userEvent.setup();
    const { client } = createStubApiClient();

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);

    const sidebar = await screen.findByRole("complementary", { name: "Models sidebar" });
    const quotaBtn = await within(sidebar).findByRole("button", { name: /QuotaConservation/i });
    await user.click(quotaBtn);

    const scrubber = await screen.findByRole("region", { name: "Counterexample trace scrubber" });
    expect(within(scrubber).getByText("Step 1 / 2")).toBeInTheDocument();

    // Active step 0 highlights "Intake idle" node and dims non-trace "Draft Ready" node
    const idleCard = document.querySelector(
      '[data-slot="quotient-node"][data-node-id="Intake idle"]',
    );
    const draftCard = document.querySelector(
      '[data-slot="quotient-node"][data-node-id="Draft Ready"]',
    );
    expect(idleCard).toHaveAttribute("data-trace-highlight", "active");
    expect(within(idleCard as HTMLElement).getByText("Step 0")).toBeInTheDocument();
    expect(draftCard).toHaveAttribute("data-trace-highlight", "dimmed");

    // Step forward to step 1
    await user.click(within(scrubber).getByRole("button", { name: "Next trace step" }));
    expect(within(scrubber).getByText("Step 2 / 2")).toBeInTheDocument();

    const genCard = document.querySelector(
      '[data-slot="quotient-node"][data-node-id="Generating Draft Path"]',
    );
    expect(genCard).toHaveAttribute("data-trace-highlight", "active");
    expect(within(genCard as HTMLElement).getByText("Step 1")).toBeInTheDocument();

    // Variable diff table emphasizes ONLY changedVars (dbGenStatus, quotaReserved), not dbStatus
    const dbGenRow = scrubber.querySelector('[data-var-name="dbGenStatus"]');
    const quotaRow = scrubber.querySelector('[data-var-name="quotaReserved"]');
    const dbStatusRow = scrubber.querySelector('[data-var-name="dbStatus"]');
    expect(dbGenRow).toHaveAttribute("data-changed", "true");
    expect(quotaRow).toHaveAttribute("data-changed", "true");
    expect(dbStatusRow).toHaveAttribute("data-changed", "false");

    // Toggle "All variables" -> "Changed only" hides unchanged dbStatus
    await user.click(within(scrubber).getByRole("button", { name: "All variables" }));
    expect(scrubber.querySelector('[data-var-name="dbStatus"]')).toBeNull();
    expect(scrubber.querySelector('[data-var-name="quotaReserved"]')).not.toBeNull();

    // Step backward returns to step 0
    await user.click(within(scrubber).getByRole("button", { name: "Previous trace step" }));
    expect(within(scrubber).getByText("Step 1 / 2")).toBeInTheDocument();

    // Activate temporal invariant with lasso loopStartIndex === 1
    const lassoBtn = within(sidebar).getByRole("button", { name: /EventuallyCompletes/i });
    await user.click(lassoBtn);

    expect(within(scrubber).getByText("Loops back to step 1")).toBeInTheDocument();
    expect(within(scrubber).getByText("↻ loop")).toBeInTheDocument();

    // Close scrubber clears trace highlights
    await user.click(within(scrubber).getByRole("button", { name: "Close trace scrubber" }));
    expect(
      screen.queryByRole("region", { name: "Counterexample trace scrubber" }),
    ).not.toBeInTheDocument();
  });
});
