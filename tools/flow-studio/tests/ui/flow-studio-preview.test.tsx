import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
  PlayInitialStatesResponse,
  PlayStepResponse,
  PreviewEvaluateRequest,
  PreviewEvaluateResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

const MODEL: DiscoveredModel = {
  id: ".agents/skills/verify-note/model/Note.tla",
  title: "Note Autosave",
  sourceKind: "tla",
  entryPath: ".agents/skills/verify-note/model/Note.tla",
  viewPath: ".agents/skills/verify-note/model/Note.view.mjs",
  files: [{ path: ".agents/skills/verify-note/model/Note.tla", role: "entry", editable: true }],
};

const SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODEL.id,
  title: "Note Autosave",
  engine: "tla-ts",
  sourceKind: "tla",
  stats: {
    distinctStates: 2,
    totalTransitions: 1,
    initialStates: 1,
    maxDepth: 1,
    durationMs: 6,
    truncated: false,
  },
  projection: {
    mode: "view",
    availableVariables: ["draft", "status"],
    activeVariables: ["status"],
  },
  invariants: [
    {
      name: "NoLostDraft",
      kind: "invariant",
      outcome: "broken",
      counterexample: {
        invariantName: "NoLostDraft",
        steps: [
          {
            stepIndex: 0,
            action: "Init",
            label: "Init",
            quotientNodeId: "Idle",
            concreteStateId: "s0",
            vars: { draft: "v0", status: "idle", timerPending: false },
            changedVars: [],
          },
          {
            stepIndex: 1,
            action: "edit",
            label: "edit",
            quotientNodeId: "Dirty",
            concreteStateId: "s1",
            vars: { draft: "v1", status: "idle", timerPending: true },
            changedVars: ["draft", "timerPending"],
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
      id: "Dirty",
      label: "Dirty",
      isInitial: false,
      isTerminal: true,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "breaks",
      brokenInvariantNames: ["NoLostDraft"],
      brokenConcreteStateCount: 1,
    },
  ],
  quotientEdges: [
    {
      id: "Idle-->Dirty::edit",
      source: "Idle",
      target: "Dirty",
      label: "edit",
      actions: ["edit"],
      transitionCount: 1,
      onCounterexampleOf: ["NoLostDraft"],
    },
  ],
};

const STEP_S0: PlayStepResponse = {
  modelId: MODEL.id,
  stateId: "s0",
  bucketId: "Idle",
  isInitial: true,
  truncated: false,
  vars: { draft: "v0", status: "idle", timerPending: false },
  brokenInvariants: [],
  enabledTransitions: [
    {
      transitionId: "t0",
      fromStateId: "s0",
      toStateId: "s1",
      toBucketId: "Dirty",
      action: "edit",
      signature: 'edit("v1")',
      label: "edit draft",
      actor: "Learner",
      changedVars: ["draft", "timerPending"],
      previewDiff: {
        draft: { before: "v0", after: "v1" },
        timerPending: { before: false, after: true },
      },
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
          toBucketId: "Dirty",
          action: "edit",
          signature: 'edit("v1")',
          label: "edit draft",
          actor: "Learner",
          changedVars: ["draft", "timerPending"],
          previewDiff: {
            draft: { before: "v0", after: "v1" },
            timerPending: { before: false, after: true },
          },
        },
      ],
    },
  ],
  disabledActions: [
    {
      action: "saveSucceeded",
      guards: [
        {
          expression: "inFlight !== null",
          satisfied: false,
          liveValues: { inFlight: null },
        },
      ],
    },
  ],
  preview: {
    summary: "Idle (clean)",
    badges: [{ label: "Idle: idle", tone: "neutral" }],
    cards: [
      {
        title: "Note Editor",
        subtitle: "clean",
        fields: [
          { label: "draft", value: "v0" },
          { label: "lastSaved", value: "v0" },
        ],
        actions: [
          { label: 'edit("v1")', action: "edit", signature: 'edit("v1")', tone: "accent" },
          { label: "saveSucceeded", action: "saveSucceeded", tone: "muted" },
        ],
      },
    ],
  },
};

const STEP_S1: PlayStepResponse = {
  modelId: MODEL.id,
  stateId: "s1",
  bucketId: "Dirty",
  isInitial: false,
  truncated: false,
  vars: { draft: "v1", status: "idle", timerPending: true },
  brokenInvariants: [],
  enabledTransitions: [],
  enabledByActor: [],
  disabledActions: [],
  preview: {
    summary: "Dirty (debounce pending)",
    badges: [{ label: "Active: idle", tone: "accent" }],
    cards: [
      {
        title: "Note Editor",
        subtitle: "dirty",
        tone: "accent",
        fields: [{ label: "draft", value: "v1", tone: "accent" }],
      },
    ],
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

function createMockClient(withEvaluatePreview = true): FlowStudioApiClient {
  const client: FlowStudioApiClient = {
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
            vars: STEP_S0.vars,
            brokenInvariants: [],
          },
        ],
      }),
    ),
    fetchPlayStep: vi.fn(async (_modelId, stateId) => (stateId === "s1" ? STEP_S1 : STEP_S0)),
  };

  if (withEvaluatePreview) {
    client.evaluatePreview = vi.fn(
      async (
        _modelId: string,
        request: PreviewEvaluateRequest,
      ): Promise<PreviewEvaluateResponse> => {
        const draft = String(request.vars.draft ?? "v0");
        return {
          modelId: MODEL.id,
          source: "view",
          descriptor: {
            summary: draft === "v1" ? "Trace preview: Dirty draft" : "Trace preview: Clean note",
            badges: [
              {
                label: draft === "v1" ? "Dirty" : "Clean",
                tone: draft === "v1" ? "accent" : "neutral",
              },
            ],
            cards: [
              {
                title: "Note Editor",
                fields: [{ label: "draft", value: draft }],
              },
            ],
          },
        };
      },
    );
  }

  return client;
}

describe("FlowStudioApp — Domain UI Preview Cards (#203)", () => {
  it("renders Domain Preview card in Play Mode, opens Why blocked? on disabled action click, and fires enabled action", async () => {
    const user = userEvent.setup();
    const client = createMockClient(true);

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Note Autosave" });
    await user.click(screen.getByRole("button", { name: /^Play$/ }));

    const drawer = await screen.findByRole("complementary", { name: "Interactive Play Mode" });
    const previewSection = await within(drawer).findByRole("region", { name: "Domain UI preview" });
    expect(within(previewSection).getByText("Idle (clean)")).toBeInTheDocument();
    expect(within(previewSection).getByText("Idle: idle")).toBeInTheDocument();
    expect(within(previewSection).getByText("Note Editor")).toBeInTheDocument();

    // Clicking disabled preview action auto-expands and highlights "Why blocked?"
    const disabledPreviewBtn = previewSection.querySelector(
      '[data-slot="preview-action-button"][data-action="saveSucceeded"]',
    ) as HTMLButtonElement;
    expect(disabledPreviewBtn).toHaveAttribute("data-enabled", "false");
    await user.click(disabledPreviewBtn);

    const whyBlockedSection = drawer.querySelector(
      '[data-slot="why-blocked-section"]',
    ) as HTMLElement;
    expect(whyBlockedSection).toHaveAttribute("data-highlighted", "true");
    const whyToggle = within(whyBlockedSection).getByRole("button", { name: /Why blocked\?/i });
    expect(whyToggle).toHaveAttribute("aria-expanded", "true");
    const highlightedItem = whyBlockedSection.querySelector(
      '[data-slot="disabled-action-item"][data-action="saveSucceeded"]',
    );
    expect(highlightedItem).toHaveAttribute("data-highlighted", "true");

    // Clicking enabled preview action fires transition to s1
    const enabledPreviewBtn = previewSection.querySelector(
      '[data-slot="preview-action-button"][data-action="edit"]',
    ) as HTMLButtonElement;
    expect(enabledPreviewBtn).toHaveAttribute("data-enabled", "true");
    await user.click(enabledPreviewBtn);

    await waitFor(() => {
      expect(client.fetchPlayStep).toHaveBeenCalledWith(MODEL.id, "s1");
    });
    expect(await within(drawer).findByText("Dirty (debounce pending)")).toBeInTheDocument();
  });

  it("loads on-demand Domain Preview inside TracePlayDeck and syncs with active step", async () => {
    const user = userEvent.setup();
    const client = createMockClient(true);

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    const sidebar = await screen.findByRole("complementary", { name: "Models sidebar" });
    await user.click(await within(sidebar).findByRole("button", { name: /NoLostDraft/i }));

    const deck = await screen.findByRole("region", { name: "Counterexample trace scrubber" });
    const previewToggle = within(deck).getByRole("button", { name: /Domain Preview/i });
    expect(previewToggle).toHaveAttribute("aria-expanded", "false");
    expect(client.evaluatePreview).not.toHaveBeenCalled();

    // Expand Domain Preview -> evaluates step 0 on demand
    await user.click(previewToggle);
    expect(previewToggle).toHaveAttribute("aria-expanded", "true");
    expect(await within(deck).findByText("Trace preview: Clean note")).toBeInTheDocument();
    expect(client.evaluatePreview).toHaveBeenCalledTimes(1);

    // Advance to step 1 -> evaluates step 1 on demand
    await user.click(within(deck).getByRole("button", { name: "Next trace step" }));
    expect(await within(deck).findByText("Trace preview: Dirty draft")).toBeInTheDocument();
    expect(client.evaluatePreview).toHaveBeenCalledTimes(2);
  });

  it("renders auto-grouped client fallback in TracePlayDeck when evaluatePreview is absent", async () => {
    const user = userEvent.setup();
    const client = createMockClient(false);

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    const sidebar = await screen.findByRole("complementary", { name: "Models sidebar" });
    await user.click(await within(sidebar).findByRole("button", { name: /NoLostDraft/i }));

    const deck = await screen.findByRole("region", { name: "Counterexample trace scrubber" });
    await user.click(within(deck).getByRole("button", { name: /Domain Preview/i }));

    const previewCard = deck.querySelector('[data-slot="domain-preview-card"]');
    expect(previewCard).toHaveAttribute("data-preview-source", "fallback");
    expect(within(deck).getByText("Auto-grouped")).toBeInTheDocument();
    expect(within(deck).getByText("Status & Flags")).toBeInTheDocument();
  });
});
