import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type {
  GraphLayoutFn,
  PhaseGroupNodeData,
  QuotientNodeData,
} from "../../src/lib/elk-layout.ts";

const MODELS_FIXTURE: DiscoveredModel[] = [
  {
    id: ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
    title: "Kora Async Draft Path Generation Lifecycle",
    sourceKind: "tla",
    entryPath: ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
    cfgPath: ".agents/skills/verify-intake-generation/model/IntakeGeneration.cfg",
    viewPath: ".agents/skills/verify-intake-generation/model/IntakeGeneration.view.mjs",
    files: [
      {
        path: ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
        role: "entry",
        editable: true,
      },
    ],
  },
  {
    id: "web/src/features/notes/step-note-autosave.tla.ts",
    title: "Step Note Autosave",
    sourceKind: "tla-ts",
    entryPath: "web/src/features/notes/step-note-autosave.tla.ts",
    files: [
      {
        path: "web/src/features/notes/step-note-autosave.tla.ts",
        role: "entry",
        editable: true,
      },
    ],
  },
];

const INTAKE_SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODELS_FIXTURE[0].id,
  title: "Kora Async Draft Path Generation Lifecycle",
  engine: "tla-ts",
  sourceKind: "tla",
  stats: {
    distinctStates: 3169,
    totalTransitions: 8342,
    initialStates: 1,
    maxDepth: 14,
    durationMs: 42,
    truncated: false,
  },
  projection: {
    mode: "view",
    availableVariables: ["dbStatus", "dbGenStatus"],
    activeVariables: ["dbStatus", "dbGenStatus"],
  },
  invariants: [
    { name: "TypeOK", kind: "invariant", outcome: "holds" },
    { name: "QuotaConservation", kind: "invariant", outcome: "holds" },
  ],
  groups: [
    { id: "Idle", label: "Idle", tone: "neutral" },
    { id: "Generating", label: "Generating", tone: "accent" },
  ],
  quotientNodes: [
    {
      id: "Intake idle",
      label: "Intake idle",
      groupId: "Idle",
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 412,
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
      isTerminal: true,
      concreteStateCount: 1205,
      selfLoopActions: [],
      invariantStatus: "mayBreak",
      brokenInvariantNames: ["QuotaConservation"],
      brokenConcreteStateCount: 3,
    },
  ],
  quotientEdges: [
    {
      id: "Intake idle-->Generating Draft Path::claim generation in DB",
      source: "Intake idle",
      target: "Generating Draft Path",
      label: "claim generation in DB",
      actions: ["ClaimGenerationSuccess"],
      transitionCount: 28,
      onCounterexampleOf: [],
    },
  ],
};

const AUTOSAVE_SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODELS_FIXTURE[1].id,
  title: "Step Note Autosave",
  engine: "tla-ts",
  sourceKind: "tla-ts",
  stats: {
    distinctStates: 18,
    totalTransitions: 44,
    initialStates: 1,
    maxDepth: 5,
    durationMs: 11,
    truncated: false,
  },
  projection: {
    mode: "raw",
    availableVariables: ["status"],
    activeVariables: ["status"],
  },
  invariants: [{ name: "NoLostDraft", kind: "invariant", outcome: "broken" }],
  groups: [],
  quotientNodes: [
    {
      id: "status=dirty",
      label: "status=dirty",
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "breaks",
      brokenInvariantNames: ["NoLostDraft"],
      brokenConcreteStateCount: 1,
    },
  ],
  quotientEdges: [],
};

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
      style: { width: 248, height: 110 },
      data,
    });
  }

  const edges = snapshot.quotientEdges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: "orthogonalEdge",
    data: {
      edge,
      points: [
        { x: 268, y: 95 },
        { x: 300, y: 95 },
      ],
      labelPosition: { x: 284, y: 95 },
      parallelIndex: 0,
      parallelTotal: 1,
    },
  }));

  return { nodes, edges };
};

function createStubApiClient(): {
  client: FlowStudioApiClient;
  runCheck: ReturnType<typeof vi.fn>;
} {
  const fetchModels = vi.fn(async (): Promise<ModelsResponse> => ({ models: MODELS_FIXTURE }));
  const runCheck = vi.fn(async (req: { modelId?: string }): Promise<CheckResponse> => {
    const snapshot = req.modelId === MODELS_FIXTURE[1].id ? AUTOSAVE_SNAPSHOT : INTAKE_SNAPSHOT;
    return { snapshot, diagnostics: [] };
  });
  return {
    client: { fetchModels, runCheck },
    runCheck,
  };
}

describe("FlowStudioApp", () => {
  it("loads models, auto-checks the first model, renders quotient nodes/groups/self-loops/soundness, switches models, and collapses sidebar", async () => {
    const user = userEvent.setup();
    const { client, runCheck } = createStubApiClient();

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);

    // Sidebar lists both models with source kind badges
    expect(await screen.findByText("Step Note Autosave")).toBeInTheDocument();
    expect(screen.getByText(".tla")).toBeInTheDocument();
    expect(screen.getByText(".tla.ts")).toBeInTheDocument();

    // First model auto-checked and rendered on canvas
    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith({ modelId: MODELS_FIXTURE[0].id });
    });

    expect(
      await screen.findByRole("heading", { name: "Kora Async Draft Path Generation Lifecycle" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Intake idle")).toBeInTheDocument();
    expect(screen.getByText("Generating Draft Path")).toBeInTheDocument();
    expect(screen.getByText("Idle")).toBeInTheDocument();
    expect(screen.getByText("Generating")).toBeInTheDocument();
    expect(screen.getByText("INIT")).toBeInTheDocument();
    expect(screen.getByText("END")).toBeInTheDocument();
    expect(screen.getByText("ReserveQuota")).toBeInTheDocument();
    expect(screen.getByText("holds")).toBeInTheDocument();
    expect(screen.getByText("mayBreak")).toBeInTheDocument();
    const sidebar = screen.getByRole("complementary", { name: "Models sidebar" });
    expect(within(sidebar).getByText("3,169")).toBeInTheDocument();

    // Click second model to switch graph
    await user.click(screen.getByRole("button", { name: /Step Note Autosave/i }));
    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith({ modelId: MODELS_FIXTURE[1].id });
    });
    expect(await screen.findByRole("heading", { name: "Step Note Autosave" })).toBeInTheDocument();
    expect(screen.getByText("status=dirty")).toBeInTheDocument();
    expect(screen.getByText("breaks")).toBeInTheDocument();
    expect(screen.getAllByText("1/1 broken")).toHaveLength(2);

    // Collapse and expand sidebar
    await user.click(screen.getByRole("button", { name: "Collapse model sidebar" }));
    expect(
      screen.queryByRole("navigation", { name: "Discovered formal models" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand model sidebar" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Expand model sidebar" }));
    expect(
      screen.getByRole("navigation", { name: "Discovered formal models" }),
    ).toBeInTheDocument();
  });
});
