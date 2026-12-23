import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AcpProvidersResponse,
  ArchitectSessionState,
  ArchitectStreamEvent,
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import { ApiStatusError, type FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";
import { ARCHITECT_SESSION_STORAGE_KEY } from "../../src/lib/use-architect-controller.ts";

const SECOND_MODEL: DiscoveredModel = {
  id: "api/src/features/other/other.tla.ts",
  title: "Other Workflow",
  sourceKind: "tla-ts",
  entryPath: "api/src/features/other/other.tla.ts",
  files: [{ path: "api/src/features/other/other.tla.ts", role: "entry", editable: true }],
};

beforeEach(() => {
  window.sessionStorage.clear();
});

const BASE_MODEL: DiscoveredModel = {
  id: "web/src/features/demo/demo.tla.ts",
  title: "Demo Lifecycle",
  sourceKind: "tla-ts",
  entryPath: "web/src/features/demo/demo.tla.ts",
  files: [{ path: "web/src/features/demo/demo.tla.ts", role: "entry", editable: true }],
};

const BASE_SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: BASE_MODEL.id,
  title: "Demo Lifecycle",
  engine: "tla-ts",
  sourceKind: "tla-ts",
  stats: {
    distinctStates: 2,
    totalTransitions: 2,
    initialStates: 1,
    maxDepth: 1,
    durationMs: 5,
    truncated: false,
  },
  projection: { mode: "raw", availableVariables: ["state"], activeVariables: ["state"] },
  invariants: [{ name: "ValidState", kind: "invariant", outcome: "holds" }],
  groups: [],
  quotientNodes: [
    {
      id: "idle",
      label: "idle",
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

const DRAFT_SNAPSHOT: FlowModelSnapshot = {
  ...BASE_SNAPSHOT,
  modelId: "web/src/features/quiz/quiz.tla.ts",
  title: "Quiz Submission Draft",
  quotientNodes: [
    {
      ...BASE_SNAPSHOT.quotientNodes[0],
      id: "draft_quiz",
      label: "draft_quiz",
    },
  ],
};

const stubLayout: GraphLayoutFn = async (snapshot) => ({
  nodes: snapshot.quotientNodes.map((node, idx) => ({
    id: node.id,
    type: "quotientStage",
    position: { x: idx * 260, y: 20 },
    style: { width: 220, height: 96 },
    data: { node } satisfies QuotientNodeData,
  })),
  edges: [],
});

function createProviders(hasAvailable: boolean): AcpProvidersResponse {
  return {
    providers: hasAvailable
      ? [
          {
            id: "agy",
            label: "Antigravity (agy acp)",
            command: "/usr/local/bin/agy",
            args: ["acp"],
            available: true,
            source: "auto",
          },
          {
            id: "cursor",
            label: "Cursor (agent acp)",
            command: "agent",
            args: ["acp"],
            available: false,
            source: "auto",
          },
        ]
      : [],
    defaultProviderId: hasAvailable ? "agy" : null,
    hasAvailableProvider: hasAvailable,
    setupHint: "Install agy acp or set FLOW_STUDIO_ACP_COMMAND.",
  };
}

describe("Flow Studio Flow Architect UI (#206)", () => {
  it("toggles Code | Architect, streams draft_checked to live graph, enforces anti-vacuity override, and gates disk writes", async () => {
    const user = userEvent.setup();
    const saveFile = vi.fn(async (req: { path: string; content: string; create?: boolean }) => ({
      path: req.path,
      mtimeMs: 123,
    }));

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      saveFile,
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-1",
            title: "New Flow",
            tier: "A",
            actors: [],
            states: [],
            triggers: [],
            failureModes: [],
            invariants: [],
            mustReachJourneys: [],
            openQuestions: [],
            notes: "",
            updatedAt: Date.now(),
          },
          messages: [],
          activeTurn: false,
        }),
      ),
      updateAgentBrief: vi.fn(
        async (_sid, patch): Promise<ArchitectSessionState> => ({
          sessionId: "arch-1",
          providerId: "agy",
          tier: patch.tier ?? "A",
          brief: {
            sessionId: "arch-1",
            title: patch.title ?? "Quiz Flow",
            tier: patch.tier ?? "A",
            actors: patch.actors ?? [],
            states: patch.states ?? [],
            triggers: patch.triggers ?? [],
            failureModes: patch.failureModes ?? [],
            invariants: patch.invariants ?? [],
            mustReachJourneys: patch.mustReachJourneys ?? [],
            openQuestions: [],
            notes: "",
            updatedAt: Date.now(),
          },
          messages: [],
          activeTurn: false,
        }),
      ),
      sendAgentMessage: vi.fn(async (_sid, _req, onEvent: (e: ArchitectStreamEvent) => void) => {
        onEvent({ type: "thought", text: "Designing Tier A model" });
        onEvent({
          type: "permission",
          toolName: "check_draft",
          allowed: true,
          reason: "Auto-approved",
        });
        onEvent({
          type: "draft_checked",
          draft: {
            modelId: DRAFT_SNAPSHOT.modelId,
            snapshot: DRAFT_SNAPSHOT,
            diagnostics: [],
          },
        });
        onEvent({
          type: "vacuity_audited",
          audit: {
            modelId: DRAFT_SNAPSHOT.modelId,
            passed: false,
            boundedIncomplete: false,
            warnings: ["No positive scenarios declared."],
            errors: [],
            layers: [
              { layer: "dead_actions", status: "pass", summary: "All actions fired", details: [] },
              {
                layer: "positive_scenarios",
                status: "warn",
                summary: "No positive scenarios declared",
                details: [],
              },
            ],
            health: {
              modelId: DRAFT_SNAPSHOT.modelId,
              boundedIncomplete: false,
              truncated: false,
              hasScenarios: false,
              scenarios: [],
              actions: [],
              implicationCoverage: [],
              terminalOutcomes: [],
            },
            mutantAudit: {
              modelId: DRAFT_SNAPSHOT.modelId,
              mutants: [],
              killedCount: 0,
              survivedCount: 0,
              errorCount: 0,
              survivingInvariants: [],
              boundedIncomplete: false,
              durationMs: 1,
            },
          },
        });
        onEvent({
          type: "proposal_ready",
          proposal: {
            modelId: DRAFT_SNAPSHOT.modelId,
            tier: "A",
            files: [
              {
                path: "web/src/features/quiz/quiz.machine.ts",
                role: "machine",
                label: "Machine",
                content: "export function stepQuiz() {}",
                diff: "+ export function stepQuiz() {}",
                existsOnDisk: false,
                writable: true,
              },
            ],
            contracts: [
              {
                name: "NoDoubleSubmit",
                kind: "invariant",
                claim: "No double submit holds across all explored states.",
              },
            ],
            handoffMarkdown: "# Handoff",
            coveringTraces: [],
            warnings: [],
          },
        });
        onEvent({ type: "text", text: "Draft verified with 1 warning." });
        onEvent({ type: "done", messageId: "m1", stopReason: "end_turn" });
      }),
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });

    // Switch left pane to Architect while graph remains visible
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    expect(await screen.findByRole("region", { name: "Flow Architect" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Demo Lifecycle" })).toBeInTheDocument();

    // Edit FlowBrief and switch to Tier B then back to Tier A
    const titleInput = screen.getByRole("textbox", { name: "Brief title" });
    await user.clear(titleInput);
    await user.type(titleInput, "Quiz Submission");
    await user.click(screen.getByRole("button", { name: "Tier B" }));
    await user.click(screen.getByRole("button", { name: "Tier A" }));

    // Trigger "Generate draft now"
    await user.click(screen.getByRole("button", { name: "Generate draft now" }));

    // Live quotient graph on the right updates to draft_checked snapshot!
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Quiz Submission Draft" })).toBeInTheDocument();
    });

    // Plain-English Contract Card & Anti-Vacuity warning gate appear
    expect(await screen.findByText("NoDoubleSubmit")).toBeInTheDocument();
    const reviewBtn = screen.getByRole("button", { name: "Review & Save Proposal" });
    expect(reviewBtn).toBeDisabled();

    // Explicit Override & Save Anyway unlocks diff approval
    await user.click(screen.getByRole("checkbox", { name: /Override & Save Anyway/i }));
    expect(reviewBtn).toBeEnabled();

    // Deny writes zero files
    await user.click(reviewBtn);
    const dialog = await screen.findByRole("dialog", {
      name: "Review proposed model and TDD kit diffs",
    });
    await user.click(within(dialog).getByRole("button", { name: "Deny / Cancel" }));
    expect(saveFile).not.toHaveBeenCalled();

    // Reopen and Approve writes with create: true
    await user.click(reviewBtn);
    const dialog2 = await screen.findByRole("dialog", {
      name: "Review proposed model and TDD kit diffs",
    });
    await user.click(within(dialog2).getByRole("button", { name: "Approve & Write Files" }));

    await waitFor(() => {
      expect(saveFile).toHaveBeenCalledWith({
        path: "web/src/features/quiz/quiz.machine.ts",
        content: "export function stepQuiz() {}",
        create: true,
      });
    });
  });

  it("degrades gracefully with setup hint when no local ACP CLI is available", async () => {
    const user = userEvent.setup();
    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(false)),
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await user.click(screen.getByRole("tab", { name: "Architect" }));

    expect(await screen.findByText("No local ACP CLI detected")).toBeInTheDocument();
    expect(screen.getByText(/FLOW_STUDIO_ACP_COMMAND/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate draft now" })).toBeDisabled();
    // Phase 1 Play Mode toggle & quotient graph remain intact
    expect(screen.getByRole("button", { name: /^Play$/ })).toBeEnabled();
  });

  it("keeps streaming alive across Code, Focus Graph, and model switches, defers background draft behind Draft ready — View, and supports New session", async () => {
    const user = userEvent.setup();
    let emitEvent!: (e: ArchitectStreamEvent) => void;
    let resolveTurn!: () => void;

    const OTHER_SNAPSHOT: FlowModelSnapshot = {
      ...BASE_SNAPSHOT,
      modelId: SECOND_MODEL.id,
      title: SECOND_MODEL.title,
    };

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(
        async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL, SECOND_MODEL] }),
      ),
      runCheck: vi.fn(
        async (req): Promise<CheckResponse> => ({
          snapshot: req.modelId === SECOND_MODEL.id ? OTHER_SNAPSHOT : BASE_SNAPSHOT,
          diagnostics: [],
        }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-bg-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-bg-1",
            title: "Background Flow",
            tier: "A",
            actors: [],
            states: [],
            triggers: [],
            failureModes: [],
            invariants: [],
            mustReachJourneys: [],
            openQuestions: [],
            notes: "",
            updatedAt: Date.now(),
          },
          messages: [],
          activeTurn: false,
        }),
      ),
      updateAgentBrief: vi.fn(
        async (sid, patch): Promise<ArchitectSessionState> => ({
          sessionId: sid,
          providerId: "agy",
          tier: patch.tier ?? "A",
          brief: {
            sessionId: sid,
            title: patch.title ?? "Background Flow",
            tier: patch.tier ?? "A",
            actors: patch.actors ?? [],
            states: patch.states ?? [],
            triggers: patch.triggers ?? [],
            failureModes: patch.failureModes ?? [],
            invariants: patch.invariants ?? [],
            mustReachJourneys: patch.mustReachJourneys ?? [],
            openQuestions: [],
            notes: "",
            updatedAt: Date.now(),
          },
          messages: [],
          activeTurn: false,
        }),
      ),
      sendAgentMessage: vi.fn(async (_sid, _req, onEvent) => {
        emitEvent = onEvent;
        await new Promise<void>((resolve) => {
          resolveTurn = resolve;
        });
      }),
      cancelAgentTurn: vi.fn(async () => {}),
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    await screen.findByRole("region", { name: "Flow Architect" });

    // Start turn
    const composer = screen.getByRole("textbox", { name: "Describe your flow" });
    await user.type(composer, "Design background flow");
    await user.click(screen.getByRole("button", { name: "Send" }));

    // Active sessionId persisted to sessionStorage; New session disabled while streaming
    await waitFor(() => {
      expect(window.sessionStorage.getItem(ARCHITECT_SESSION_STORAGE_KEY)).toBe("arch-bg-1");
    });
    expect(screen.getByRole("button", { name: "New session" })).toBeDisabled();

    // Switch to Code tab while turn is streaming -> tab shows running indicator
    await user.click(screen.getByRole("tab", { name: /Code/i }));
    expect(screen.getByRole("tab", { name: /Architect.*Running/i })).toBeInTheDocument();
    expect(client.cancelAgentTurn).not.toHaveBeenCalled();

    // Switch to Focus Graph -> toolbar shows jump-back pill while running
    await user.click(screen.getByRole("button", { name: "Focus Graph" }));
    const runningPill = screen.getByRole("button", { name: /Architect running/i });
    expect(runningPill).toBeInTheDocument();

    // Select another model while Architect is still running via the model picker
    await user.click(screen.getByRole("button", { name: /Switch model:/i }));
    const modelPicker = await screen.findByRole("dialog", { name: "Switch model" });
    await user.click(within(modelPicker).getByRole("option", { name: /Other Workflow/i }));
    await screen.findByRole("heading", { name: "Other Workflow" });

    // Emit draft_checked + proposal + text + done in the background
    emitEvent({ type: "thought", text: "Checking edge cases in background" });
    emitEvent({
      type: "draft_checked",
      draft: {
        modelId: DRAFT_SNAPSHOT.modelId,
        snapshot: DRAFT_SNAPSHOT,
        diagnostics: [],
      },
    });
    emitEvent({
      type: "proposal_ready",
      proposal: {
        modelId: DRAFT_SNAPSHOT.modelId,
        tier: "A",
        files: [
          {
            path: "web/src/features/quiz/quiz.machine.ts",
            role: "machine",
            label: "Machine",
            content: "export const ok = true;",
            diff: "+ export const ok = true;",
            existsOnDisk: false,
            writable: true,
          },
        ],
        contracts: [{ name: "Safe", kind: "invariant", claim: "Safe claim" }],
        handoffMarkdown: "# Handoff",
        coveringTraces: [],
        warnings: [],
      },
    });
    emitEvent({ type: "text", text: "Background draft is complete." });
    emitEvent({ type: "done", messageId: "a1", stopReason: "end_turn" });
    resolveTurn();

    // Active graph is NOT hijacked (still Other Workflow), and toolbar pill updates to Draft ready — View
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Draft ready — View/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: "Other Workflow" })).toBeInTheDocument();

    // Clicking Draft ready — View applies the draft and jumps back to Split + Architect
    await user.click(screen.getByRole("button", { name: /Draft ready — View/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Quiz Submission Draft" })).toBeInTheDocument();
    });
    expect(screen.getByRole("region", { name: "Flow Architect" })).toBeInTheDocument();
    expect(screen.getByText("Background draft is complete.")).toBeInTheDocument();
    expect(screen.getByText("Safe")).toBeInTheDocument();

    // New session is enabled now and resets state + clears sessionStorage
    const newSessionBtn = screen.getByRole("button", { name: "New session" });
    expect(newSessionBtn).toBeEnabled();
    await user.click(newSessionBtn);
    expect(window.sessionStorage.getItem(ARCHITECT_SESSION_STORAGE_KEY)).toBeNull();
    expect(screen.queryByText("Background draft is complete.")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Brief title" })).toHaveValue("New Flow");
  });

  it("re-hydrates active session from sessionStorage on mount, re-attaches live events without duplication, and resets silently on 404", async () => {
    const user = userEvent.setup();
    let emitReplay!: (e: ArchitectStreamEvent) => void;
    let finishReplay!: () => void;

    window.sessionStorage.setItem(ARCHITECT_SESSION_STORAGE_KEY, "arch-live");
    const cancelAgentTurn = vi.fn(async () => {});

    const liveClient: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      fetchAgentSession: vi.fn(
        async (sid): Promise<ArchitectSessionState> => ({
          sessionId: sid,
          providerId: "agy",
          tier: "B",
          brief: {
            sessionId: sid,
            title: "Hydrated Flow",
            tier: "B",
            actors: ["Learner"],
            states: [],
            triggers: [],
            failureModes: [],
            invariants: [],
            mustReachJourneys: [],
            openQuestions: [],
            notes: "",
            updatedAt: Date.now(),
          },
          messages: [
            { id: "u-1", role: "user", text: "Hello reload", createdAt: 1 },
            {
              id: "a-1",
              role: "assistant",
              text: "Partial",
              thoughts: ["Old thought"],
              toolEvents: [],
              permissions: [],
              createdAt: 2,
            },
          ],
          activeTurn: true,
          activeTurnStartEventIndex: 0,
        }),
      ),
      streamAgentEvents: vi.fn(async (_sid, opts) => {
        expect(opts.after).toBe(0);
        emitReplay = opts.onEvent;
        await new Promise<void>((resolve) => {
          finishReplay = resolve;
        });
      }),
      cancelAgentTurn,
    };

    const { unmount } = render(
      <FlowStudioApp
        apiClient={liveClient}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await waitFor(() => {
      expect(liveClient.fetchAgentSession).toHaveBeenCalledWith("arch-live");
      expect(liveClient.streamAgentEvents).toHaveBeenCalled();
    });

    // Live indicator appears on Architect tab immediately upon reload re-attach
    expect(screen.getByRole("tab", { name: /Architect.*Running/i })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Architect/i }));

    // Replayed full text for the active turn should replace partial text, not duplicate it
    emitReplay({ type: "thought", text: "Fresh thought" });
    emitReplay({ type: "text", text: "Partial + finished" });
    emitReplay({ type: "done", messageId: "a-1", stopReason: "end_turn" });
    finishReplay();

    await waitFor(() => {
      expect(screen.getByText("Partial + finished")).toBeInTheDocument();
    });
    expect(screen.queryByText("PartialPartial + finished")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Brief title" })).toHaveValue("Hydrated Flow");
    unmount();

    // Now simulate stale session ID returning 404 after server restart
    window.sessionStorage.setItem(ARCHITECT_SESSION_STORAGE_KEY, "arch-stale");
    const staleClient: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      fetchAgentSession: vi.fn(async () => {
        throw new ApiStatusError(404, "Architect session not found.");
      }),
    };

    render(
      <FlowStudioApp
        apiClient={staleClient}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await waitFor(() => {
      expect(window.sessionStorage.getItem(ARCHITECT_SESSION_STORAGE_KEY)).toBeNull();
    });
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Brief title" })).toHaveValue("New Flow");
  });

  it("defers draft_checked while Play Mode is open and applies it cleanly on Draft ready — View", async () => {
    const user = userEvent.setup();
    let emitEvent!: (e: ArchitectStreamEvent) => void;
    let resolveTurn!: () => void;

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchPlayInitial: vi.fn(async () => ({
        modelId: BASE_MODEL.id,
        truncated: false,
        initialStates: [
          {
            stateId: "s0",
            bucketId: "idle",
            vars: { state: "idle" },
            brokenInvariants: [],
          },
        ],
      })),
      fetchPlayStep: vi.fn(async () => ({
        modelId: BASE_MODEL.id,
        stateId: "s0",
        bucketId: "idle",
        bucketLabel: "idle",
        isInitial: true,
        vars: { state: "idle" },
        brokenInvariants: [],
        truncated: false,
        enabledTransitions: [],
        enabledByActor: [],
        disabledActions: [],
      })),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-play-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-play-1",
            title: "Play Background Flow",
            tier: "A",
            actors: [],
            states: [],
            triggers: [],
            failureModes: [],
            invariants: [],
            mustReachJourneys: [],
            openQuestions: [],
            notes: "",
            updatedAt: Date.now(),
          },
          messages: [],
          activeTurn: false,
        }),
      ),
      updateAgentBrief: vi.fn(
        async (sid, patch): Promise<ArchitectSessionState> => ({
          sessionId: sid,
          providerId: "agy",
          tier: patch.tier ?? "A",
          brief: {
            sessionId: sid,
            title: patch.title ?? "Play Background Flow",
            tier: patch.tier ?? "A",
            actors: patch.actors ?? [],
            states: patch.states ?? [],
            triggers: patch.triggers ?? [],
            failureModes: patch.failureModes ?? [],
            invariants: patch.invariants ?? [],
            mustReachJourneys: patch.mustReachJourneys ?? [],
            openQuestions: [],
            notes: "",
            updatedAt: Date.now(),
          },
          messages: [],
          activeTurn: false,
        }),
      ),
      sendAgentMessage: vi.fn(async (_sid, _req, onEvent) => {
        emitEvent = onEvent;
        await new Promise<void>((resolve) => {
          resolveTurn = resolve;
        });
      }),
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "Draft in play");
    await user.click(screen.getByRole("button", { name: "Send" }));

    // Open Play Mode while turn is active
    await user.click(screen.getByRole("button", { name: /^Play$/ }));
    expect(await screen.findByRole("button", { name: "Exit Play" })).toBeInTheDocument();

    emitEvent({
      type: "draft_checked",
      draft: {
        modelId: DRAFT_SNAPSHOT.modelId,
        snapshot: DRAFT_SNAPSHOT,
        diagnostics: [],
      },
    });
    emitEvent({ type: "done", messageId: "p1", stopReason: "end_turn" });
    resolveTurn();

    // Still showing Demo Lifecycle (not overwritten while in Play Mode)
    const viewBtn = await screen.findByRole("button", { name: /Draft ready — View/i });
    expect(screen.getByRole("heading", { name: "Demo Lifecycle" })).toBeInTheDocument();

    // Clicking Draft ready — View exits Play Mode and applies draft
    await user.click(viewBtn);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Quiz Submission Draft" })).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /^Play$/ })).toBeInTheDocument();
  });
});
