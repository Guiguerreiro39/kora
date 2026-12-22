import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
  TlcCrossCheckResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

const TIER_B_MODEL: DiscoveredModel = {
  id: ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
  title: "Intake Generation",
  sourceKind: "tla",
  entryPath: ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
  cfgPath: ".agents/skills/verify-intake-generation/model/IntakeGeneration.cfg",
  files: [
    {
      path: ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
      role: "entry",
      editable: true,
    },
  ],
};

const TIER_B_SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: TIER_B_MODEL.id,
  title: "Intake Generation",
  engine: "tla-ts",
  sourceKind: "tla",
  stats: {
    distinctStates: 3169,
    totalTransitions: 8342,
    initialStates: 1,
    maxDepth: 14,
    durationMs: 90,
    truncated: false,
  },
  projection: { mode: "view", availableVariables: ["dbStatus"], activeVariables: ["dbStatus"] },
  invariants: [{ name: "QuotaConservation", kind: "invariant", outcome: "holds" }],
  groups: [],
  quotientNodes: [
    {
      id: "Intake idle",
      label: "Intake idle",
      isInitial: true,
      isTerminal: true,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
  ],
  quotientEdges: [],
};

const stubLayout: GraphLayoutFn = async (snapshot) => ({
  nodes: snapshot.quotientNodes.map((node) => ({
    id: node.id,
    type: "quotientStage",
    position: { x: 0, y: 0 },
    style: { width: 220, height: 96 },
    data: { node } satisfies QuotientNodeData,
  })),
  edges: [],
});

describe("Flow Studio Tier B Java TLC Cross-Check UI (#207)", () => {
  it("shows match verdict, mismatch opening TLC counterexample in TracePlayDeck, and unavailable diagnostic", async () => {
    const user = userEvent.setup();
    const runTlcCrossCheck = vi
      .fn<() => Promise<TlcCrossCheckResponse>>()
      .mockResolvedValueOnce({
        modelId: TIER_B_MODEL.id,
        status: "holds",
        comparison: "match",
        tlaTsDistinctStates: 3169,
        tlcDistinctStates: 3169,
        tlaTsBrokenInvariants: [],
        tlcBrokenInvariants: [],
        mismatchReasons: [],
        durationMs: 120,
      })
      .mockResolvedValueOnce({
        modelId: TIER_B_MODEL.id,
        status: "broken",
        comparison: "mismatch",
        tlaTsDistinctStates: 3169,
        tlcDistinctStates: 3170,
        tlaTsBrokenInvariants: [],
        tlcBrokenInvariants: ["QuotaConservation"],
        mismatchReasons: ["Distinct state count differs: tla-ts=3169, Java TLC=3170."],
        durationMs: 140,
        counterexample: {
          id: "tlc-ce-1",
          title: "Java TLC: QuotaConservation",
          tone: "counterexample",
          invariantName: "QuotaConservation",
          steps: [
            {
              stepIndex: 0,
              action: "Init",
              signature: "Init",
              label: "Init",
              quotientNodeId: "Intake idle",
              concreteStateId: "tlc-0",
              vars: { quota: 0 },
              changedVars: [],
            },
            {
              stepIndex: 1,
              action: "ReserveQuota",
              signature: "ReserveQuota",
              label: "ReserveQuota",
              quotientNodeId: "Intake idle",
              concreteStateId: "tlc-1",
              vars: { quota: -1 },
              changedVars: ["quota"],
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        modelId: TIER_B_MODEL.id,
        status: "unavailable",
        comparison: "unavailable",
        tlaTsDistinctStates: 3169,
        tlaTsBrokenInvariants: [],
        tlcBrokenInvariants: [],
        mismatchReasons: [],
        diagnostic: "Java runtime not available.",
        durationMs: 5,
      });

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [TIER_B_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: TIER_B_SNAPSHOT, diagnostics: [] }),
      ),
      runTlcCrossCheck,
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Intake Generation" });

    // 1. Match verdict
    const btn = screen.getByRole("button", { name: "Java TLC Cross-Check" });
    await user.click(btn);
    expect(await screen.findByText(/TLC: match/i)).toBeInTheDocument();
    expect(screen.getByText(/tla-ts=3,169 vs TLC=3,169/)).toBeInTheDocument();

    // 2. Mismatch opens TLC counterexample in TracePlayDeck
    await user.click(btn);
    expect(await screen.findByText(/TLC: mismatch/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open TLC Trace" }));
    const deck = await screen.findByRole("region", { name: /trace scrubber/i });
    expect(within(deck).getByText("QuotaConservation")).toBeInTheDocument();

    // 3. Unavailable degrades cleanly with diagnostic
    await user.click(btn);
    await waitFor(() => {
      expect(screen.getByText(/TLC: unavailable/i)).toBeInTheDocument();
      expect(screen.getByText("Java runtime not available.")).toBeInTheDocument();
    });
  });
});
