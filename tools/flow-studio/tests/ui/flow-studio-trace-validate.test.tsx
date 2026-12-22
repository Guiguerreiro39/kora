import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
  TraceValidationResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

const TIER_B_MODEL: DiscoveredModel = {
  id: ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
  title: "Intake Generation",
  sourceKind: "tla",
  entryPath: ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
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
  projection: { mode: "view", availableVariables: ["quota"], activeVariables: ["quota"] },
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

describe("Flow Studio Tier B NDJSON Trace Validation UI (#208)", () => {
  it("opens Validate Trace modal, submits NDJSON, shows divergence, and opens TracePlayDeck at failing step", async () => {
    const user = userEvent.setup();
    const validateRuntimeTrace = vi.fn(
      async (_modelId: string, _ndjson: string): Promise<TraceValidationResponse> => ({
        modelId: TIER_B_MODEL.id,
        status: "diverged",
        totalSteps: 2,
        matchedSteps: 1,
        divergingStepIndex: 1,
        reason: "Diverged at step 1.",
        durationMs: 40,
        trace: {
          id: "tv-ui-1",
          title: "Trace diverged at step 1",
          tone: "counterexample",
          invariantName: "TraceConformance",
          steps: [
            {
              stepIndex: 0,
              action: "Init",
              signature: "Init",
              label: "Init",
              quotientNodeId: "Intake idle",
              concreteStateId: "tv-0",
              vars: { quota: 0 },
              changedVars: [],
            },
            {
              stepIndex: 1,
              action: "BadAction",
              signature: "BadAction",
              label: "BadAction",
              quotientNodeId: "Intake idle",
              concreteStateId: "tv-1",
              vars: { quota: 99 },
              changedVars: ["quota"],
            },
          ],
        },
      }),
    );

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [TIER_B_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: TIER_B_SNAPSHOT, diagnostics: [] }),
      ),
      validateRuntimeTrace,
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Intake Generation" });
    await user.click(screen.getByRole("button", { name: "Validate Trace" }));

    const dialog = await screen.findByRole("dialog", { name: "Validate NDJSON runtime trace" });
    const textarea = within(dialog).getByRole("textbox", { name: "NDJSON trace input" });
    await user.click(textarea);
    await user.paste(
      '{"action":"Init","vars":{"quota":0}}\n{"action":"BadAction","vars":{"quota":99}}',
    );
    await user.click(within(dialog).getByRole("button", { name: "Validate Trace" }));

    expect(await within(dialog).findByText(/Trace validation: diverged/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Matched 1\/2 step\(s\)/)).toBeInTheDocument();
    expect(within(dialog).getByText("Diverged at step 1.")).toBeInTheDocument();

    await user.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);

    const deck = await screen.findByRole("region", { name: /trace scrubber/i });
    expect(within(deck).getByText("Step 1 / 1")).toBeInTheDocument();
    expect(within(deck).getByText("TraceConformance")).toBeInTheDocument();
  });
});
