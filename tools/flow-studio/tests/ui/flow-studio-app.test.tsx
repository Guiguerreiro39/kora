import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  AcpProvidersResponse,
  ArchitectSessionState,
  ArchitectStreamEvent,
} from "../../shared/architect.ts";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import {
  estimateNodeHeight,
  type GraphLayoutFn,
  type PhaseGroupNodeData,
  type QuotientNodeData,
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
  it("loads models, auto-checks the first model, shows compact active-model switcher, and switches models via picker", async () => {
    const user = userEvent.setup();
    const { client, runCheck } = createStubApiClient();

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);

    // Sidebar shows compact active-model switcher instead of an inline list of all models
    const sidebar = await screen.findByRole("complementary", { name: "Models sidebar" });
    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith({ modelId: MODELS_FIXTURE[0].id });
    });

    expect(
      await screen.findByRole("heading", { name: "Kora Async Draft Path Generation Lifecycle" }),
    ).toBeInTheDocument();
    expect(
      within(sidebar).queryByRole("navigation", { name: "Discovered formal models" }),
    ).not.toBeInTheDocument();
    expect(within(sidebar).queryByText("Step Note Autosave")).not.toBeInTheDocument();

    const sidebarSwitcher = within(sidebar).getByRole("button", {
      name: /Switch model: Kora Async Draft Path Generation Lifecycle/i,
    });
    expect(within(sidebarSwitcher).getByText(".tla")).toBeInTheDocument();
    expect(within(sidebarSwitcher).getByText("⌘K")).toBeInTheDocument();

    // Quotient graph content renders properly
    expect(screen.getByText("Intake idle")).toBeInTheDocument();
    expect(screen.getByText("Generating Draft Path")).toBeInTheDocument();
    expect(screen.getByText("Idle")).toBeInTheDocument();
    expect(screen.getByText("Generating")).toBeInTheDocument();
    expect(screen.getByText("INIT")).toBeInTheDocument();
    expect(screen.getByText("END")).toBeInTheDocument();
    expect(screen.getByText("ReserveQuota")).toBeInTheDocument();
    expect(screen.getByText("holds")).toBeInTheDocument();
    expect(screen.getByText("mayBreak")).toBeInTheDocument();

    // Sidebar body remains focused on active model inspection panels
    expect(within(sidebar).getByRole("region", { name: "Invariants" })).toBeInTheDocument();
    expect(within(sidebar).getByRole("region", { name: "Group by variables" })).toBeInTheDocument();

    // Open searchable folder-grouped model picker via sidebar switcher
    await user.click(sidebarSwitcher);
    const picker = screen.getByRole("dialog", { name: "Switch model" });
    const skillsGroup = within(picker).getByRole("group", { name: "skills" });
    const webGroup = within(picker).getByRole("group", { name: "web/" });
    expect(within(skillsGroup).getByText("3,169")).toBeInTheDocument();
    expect(within(skillsGroup).getByText(".tla")).toBeInTheDocument();
    expect(within(skillsGroup).getByText("model/IntakeGeneration.tla")).toBeInTheDocument();
    expect(within(webGroup).getByText(".tla.ts")).toBeInTheDocument();
    expect(within(webGroup).getByText("notes/step-note-autosave.tla.ts")).toBeInTheDocument();
    expect(within(picker).getByRole("option", { name: /New scratch flow/i })).toBeInTheDocument();

    // Select second model from picker to switch graph and close dialog
    await user.click(within(picker).getByRole("option", { name: /Step Note Autosave/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Switch model" })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith({ modelId: MODELS_FIXTURE[1].id });
    });
    expect(await screen.findByRole("heading", { name: "Step Note Autosave" })).toBeInTheDocument();
    expect(screen.getByText("status=dirty")).toBeInTheDocument();
    expect(screen.getByText("breaks")).toBeInTheDocument();
    expect(screen.getAllByText("1/1 broken")).toHaveLength(2);
    expect(
      within(sidebar).getByRole("button", { name: /Switch model: Step Note Autosave/i }),
    ).toBeInTheDocument();
  });

  it("opens the picker via Cmd/Ctrl+K, ignores non-editor inputs, filters live, navigates with keyboard, and handles scratch flow", async () => {
    const user = userEvent.setup();
    const extraModels: DiscoveredModel[] = [
      {
        id: "api/src/modules/quota/quota.tla",
        title: "Quota Lease Guard",
        sourceKind: "tla",
        entryPath: "api/src/modules/quota/quota.tla",
        files: [{ path: "api/src/modules/quota/quota.tla", role: "entry", editable: true }],
      },
      ...MODELS_FIXTURE,
      {
        id: "tools/flow-studio/models/demo.tla.ts",
        title: "Studio Demo Flow",
        sourceKind: "tla-ts",
        entryPath: "tools/flow-studio/models/demo.tla.ts",
        files: [{ path: "tools/flow-studio/models/demo.tla.ts", role: "entry", editable: true }],
      },
    ];
    const runCheck = vi.fn(async (req: { modelId?: string; entryPath?: string }) => {
      if (req.entryPath?.includes("scratch-flow")) {
        return {
          snapshot: {
            ...AUTOSAVE_SNAPSHOT,
            modelId: "__scratch__:scratch-flow.tla.ts",
            title: "scratch-flow",
            invariants: [],
          },
          diagnostics: [],
        };
      }
      const match = extraModels.find((m) => m.id === req.modelId) ?? extraModels[0];
      return {
        snapshot: {
          ...INTAKE_SNAPSHOT,
          modelId: match.id,
          title: match.title,
        },
        diagnostics: [],
      };
    });
    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async () => ({ models: extraModels })),
      runCheck,
      readFile: vi.fn(async (filePath: string) => ({
        path: filePath,
        content: "// model source",
        mtimeMs: 100,
      })),
    };

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);
    await screen.findByRole("heading", { name: "Quota Lease Guard" });

    // Non-editor form input ignores Cmd/Ctrl+K
    const maxStatesInput = screen.getByRole("spinbutton", { name: "Max states" });
    await user.click(maxStatesInput);
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("dialog", { name: "Switch model" })).not.toBeInTheDocument();

    // Code editor textarea (inside [data-slot="editor-surface"]) allows Cmd+K
    const editorTextarea = await screen.findByRole("textbox", { name: /Code editor for/i });
    await user.click(editorTextarea);
    await user.keyboard("{Meta>}k{/Meta}");
    const picker = await screen.findByRole("dialog", { name: "Switch model" });

    // Groups appear in canonical repository area order
    const groupNames = within(picker)
      .getAllByRole("group")
      .map((el) => el.getAttribute("aria-label"));
    expect(groupNames).toEqual(["api/", "web/", "skills", "studio"]);

    // Escape closes picker
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Switch model" })).not.toBeInTheDocument();

    // Ctrl+K opens picker again and live search filters by path
    await user.keyboard("{Control>}k{/Control}");
    const reopened = await screen.findByRole("dialog", { name: "Switch model" });
    const searchInput = within(reopened).getByRole("combobox", { name: "Search models" });
    await user.type(searchInput, "features/notes");
    expect(within(reopened).getAllByRole("option")).toHaveLength(1);
    expect(
      within(reopened).getByRole("option", { name: /Step Note Autosave/i }),
    ).toBeInTheDocument();

    // Clear and show empty state when no model matches
    await user.clear(searchInput);
    await user.type(searchInput, "does-not-exist-xyz");
    expect(within(reopened).getByText(/No models match/i)).toBeInTheDocument();

    // Clear and navigate with ArrowDown + Enter to select + New scratch flow
    await user.clear(searchInput);
    await user.keyboard("{ArrowUp}{Enter}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Switch model" })).not.toBeInTheDocument();
    });
    expect(await screen.findByRole("heading", { name: "scratch-flow" })).toBeInTheDocument();

    // Reopen picker: active unsaved scratch flow is listed at the top
    await user.keyboard("{Control>}k{/Control}");
    const withScratch = await screen.findByRole("dialog", { name: "Switch model" });
    const scratchGroup = within(withScratch).getByRole("group", { name: "Scratch" });
    expect(within(scratchGroup).getByText("Scratch flow")).toBeInTheDocument();
    expect(within(scratchGroup).getByText("unsaved")).toBeInTheDocument();

    // ArrowDown from Scratch flow highlights Quota Lease Guard; Enter selects it
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => {
      expect(runCheck).toHaveBeenLastCalledWith({ modelId: "api/src/modules/quota/quota.tla" });
    });
  });

  it("collapses the sidebar to 0px via toolbar toggle or Cmd/Ctrl+B and shows compact toolbar switcher pill when collapsed", async () => {
    const user = userEvent.setup();
    const { client } = createStubApiClient();

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);
    await screen.findByRole("heading", { name: "Kora Async Draft Path Generation Lifecycle" });

    const toolbar = screen.getByRole("toolbar", { name: "Workspace controls" });
    const sidebarEl = document.querySelector('[data-slot="model-sidebar"]') as HTMLElement;
    expect(sidebarEl).toHaveAttribute("data-collapsed", "false");
    expect(
      within(toolbar).queryByRole("button", { name: /Switch model:/i }),
    ).not.toBeInTheDocument();

    // Non-editor input ignores Cmd/Ctrl+B
    const maxStatesInput = screen.getByRole("spinbutton", { name: "Max states" });
    await user.click(maxStatesInput);
    await user.keyboard("{Control>}b{/Control}");
    expect(sidebarEl).toHaveAttribute("data-collapsed", "false");

    // Click toolbar collapse toggle -> 0px collapse (hidden from a11y tree, no narrow rail)
    await user.click(within(toolbar).getByRole("button", { name: "Collapse model sidebar" }));
    expect(sidebarEl).toHaveAttribute("data-collapsed", "true");
    expect(sidebarEl.className).toContain("w-0");
    expect(sidebarEl.className).not.toContain("w-11");
    expect(screen.queryByRole("complementary", { name: "Models sidebar" })).not.toBeInTheDocument();

    // Compact active-model switcher pill (⌘K) appears beside toggle in Workspace Toolbar
    const toolbarSwitcher = within(toolbar).getByRole("button", {
      name: /Switch model: Kora Async Draft Path Generation Lifecycle/i,
    });
    expect(within(toolbarSwitcher).getByText("⌘K")).toBeInTheDocument();

    // Clicking toolbar switcher opens model picker
    await user.click(toolbarSwitcher);
    expect(screen.getByRole("dialog", { name: "Switch model" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Switch model" })).not.toBeInTheDocument();

    // Ctrl+B / Cmd+B expands sidebar back and hides toolbar pill
    await user.keyboard("{Control>}b{/Control}");
    expect(sidebarEl).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByRole("complementary", { name: "Models sidebar" })).toBeInTheDocument();
    expect(
      within(toolbar).queryByRole("button", { name: /Switch model:/i }),
    ).not.toBeInTheDocument();

    // Meta+B collapses again
    await user.keyboard("{Meta>}b{/Meta}");
    expect(sidebarEl).toHaveAttribute("data-collapsed", "true");
    expect(
      within(toolbar).getByRole("button", { name: "Expand model sidebar" }),
    ).toBeInTheDocument();
  });

  it("omits the graph minimap while keeping Fit view and zoom controls", async () => {
    const { client } = createStubApiClient();

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);
    await screen.findByText("Intake idle");

    expect(document.querySelector(".react-flow__minimap")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fit view" })).toBeInTheDocument();
    expect(document.querySelector(".react-flow__controls")).toBeInTheDocument();
  });

  it("traps Tab focus inside the model picker, uses role=group in listbox without middle dots, and toggles closed with Cmd/Ctrl+K", async () => {
    const user = userEvent.setup();
    const { client } = createStubApiClient();

    render(<FlowStudioApp apiClient={client} layoutGraph={stubLayoutGraph} />);
    await screen.findByRole("heading", { name: "Kora Async Draft Path Generation Lifecycle" });

    await user.keyboard("{Control>}k{/Control}");
    const picker = await screen.findByRole("dialog", { name: "Switch model" });

    // No <fieldset> inside role="listbox"; groups use role="group" with aria-labelledby
    const listbox = within(picker).getByRole("listbox", { name: "Models" });
    expect(listbox.querySelector("fieldset")).toBeNull();
    const groups = within(listbox).getAllByRole("group");
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) {
      expect(group).toHaveAttribute("aria-labelledby");
      const labelEl = document.getElementById(group.getAttribute("aria-labelledby") ?? "");
      expect(labelEl).not.toBeNull();
    }

    // Footer hint uses spaced elements with zero banned middle-dot separators
    expect(picker.textContent).not.toContain("·");

    // Tab and Shift+Tab trap focus inside the open dialog
    const searchInput = within(picker).getByRole("combobox", { name: "Search models" });
    const escButton = within(picker).getByRole("button", { name: "Close model picker" });
    await waitFor(() => {
      expect(searchInput).toHaveFocus();
    });
    await user.tab();
    expect(escButton).toHaveFocus();
    await user.tab();
    expect(searchInput).toHaveFocus();
    await user.tab({ shift: true });
    expect(escButton).toHaveFocus();

    // Ctrl+K toggles picker closed even while focus is inside the combobox input
    await user.click(searchInput);
    await user.keyboard("{Control>}k{/Control}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Switch model" })).not.toBeInTheDocument();
    });
  });

  it("clears stale inspector drawer and active trace when applying a background Architect draft", async () => {
    const user = userEvent.setup();
    let emitEvent!: (event: ArchitectStreamEvent) => void;
    let resolveTurn!: () => void;

    const providers: AcpProvidersResponse = {
      providers: [
        {
          id: "agy",
          label: "Antigravity (agy)",
          command: "agy",
          args: ["acp"],
          available: true,
          source: "auto",
        },
      ],
      defaultProviderId: "agy",
      hasAvailableProvider: true,
      setupHint: "",
    };

    const brokenSnapshot: FlowModelSnapshot = {
      ...INTAKE_SNAPSHOT,
      invariants: [
        {
          name: "BrokenInv",
          kind: "invariant",
          outcome: "broken",
          counterexample: {
            invariantName: "BrokenInv",
            steps: [
              {
                stepIndex: 0,
                action: "Init",
                label: "Init",
                quotientNodeId: "Intake idle",
                concreteStateId: "s0",
                vars: { dbStatus: "idle" },
                changedVars: [],
              },
            ],
          },
        },
      ],
    };

    const draftSnapshot: FlowModelSnapshot = {
      ...AUTOSAVE_SNAPSHOT,
      modelId: "__draft__:fresh-draft.tla.ts",
      title: "Fresh Architect Draft",
    };

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async () => ({ models: MODELS_FIXTURE })),
      runCheck: vi.fn(async () => ({ snapshot: brokenSnapshot, diagnostics: [] })),
      readFile: vi.fn(async (filePath: string) => ({
        path: filePath,
        content: "// source",
        mtimeMs: 1,
      })),
      fetchAgentProviders: vi.fn(async () => providers),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-clear-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-clear-1",
            title: "Draft Flow",
            tier: "A",
            actors: [],
            states: [],
            triggers: [],
            failureModes: [],
            invariants: [],
            mustReachJourneys: [],
            openQuestions: [],
            notes: "",
            updatedAt: 1,
          },
          messages: [],
          activeTurn: false,
        }),
      ),
      sendAgentMessage: vi.fn(
        async (_sid, _req, onEvent) =>
          await new Promise<void>((resolve) => {
            emitEvent = onEvent;
            resolveTurn = resolve;
          }),
      ),
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByText("Intake idle");
    // Open node inspector and trace scrubber on current model
    const nodeCard = document.querySelector(
      '[data-slot="quotient-node"][data-node-id="Intake idle"]',
    ) as HTMLElement;
    fireEvent.click(nodeCard);
    expect(
      await screen.findByRole("complementary", { name: "Bucket and action inspector" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /BrokenInv/i }));
    expect(
      await screen.findByRole("region", { name: "Counterexample trace scrubber" }),
    ).toBeInTheDocument();

    // Start Architect turn, switch to Code tab so draft arrives in background
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "Draft it");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => {
      expect(client.sendAgentMessage).toHaveBeenCalledTimes(1);
    });
    await user.click(screen.getByRole("tab", { name: "Code" }));

    await act(async () => {
      emitEvent({
        type: "draft_checked",
        draft: {
          modelId: draftSnapshot.modelId,
          snapshot: draftSnapshot,
          diagnostics: [],
        },
      });
      emitEvent({ type: "done", messageId: "a-1", stopReason: "end_turn" });
      resolveTurn();
    });

    // Apply background draft via "Draft ready — View"
    await user.click(await screen.findByRole("button", { name: /Draft ready/i }));
    await screen.findByText("status=dirty");

    expect(
      screen.queryByRole("complementary", { name: "Bucket and action inspector" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Counterexample trace scrubber" }),
    ).not.toBeInTheDocument();
  });

  it("allocates 2 lines in estimateNodeHeight for short descriptions with ~27-32 chars", () => {
    const baseHeight = estimateNodeHeight({
      ...INTAKE_SNAPSHOT.quotientNodes[0],
      description: undefined,
    });
    const twoLineHeight = estimateNodeHeight({
      ...INTAKE_SNAPSHOT.quotientNodes[0],
      description: "Waiting for HTTP worker retry", // 29 chars
    });
    expect(twoLineHeight - baseHeight).toBeGreaterThanOrEqual(4 + 2 * 16);
  });
});
