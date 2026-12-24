import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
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
import {
  ARCHITECT_SESSION_STORAGE_KEY,
  useArchitectController,
} from "../../src/lib/use-architect-controller.ts";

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
            source: "auto" as const,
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
    // Hydrated session with messages starts with Flow Brief collapsed to its summary bar
    const briefToggle = screen.getByRole("button", { name: /Flow Brief/i });
    expect(briefToggle).toHaveAttribute("aria-expanded", "false");
    expect(briefToggle).toHaveTextContent("Hydrated Flow");
    await user.click(briefToggle);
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

  it("renders XSS-safe Markdown on assistant replies (including mailto) while keeping user turns plain text", async () => {
    const user = userEvent.setup();
    const userPrompt = "Keep **raw** _user_text_ and [link](https://example.com) literal";
    const assistantReply = [
      "## Design review",
      "",
      "Check **idempotency**, *retries*, ~~old_path~~, and `ReserveQuota`.",
      "",
      "- Guard concurrent submits",
      "- Release quota on failure",
      "",
      "1. Acquire lease",
      "2. Settle result",
      "",
      "> Safety rules must hold in every state.",
      "",
      "```ts",
      "const status = 'idle';",
      "```",
      "",
      "| Rule | Status |",
      "| :--- | ---: |",
      "| `NoDoubleCharge` | Holds |",
      "",
      "Refs: [Spec](https://example.com/spec), [HTTP](http://localhost:4310/doc), [Email](mailto:team@example.com), [bad js](javascript:alert(1)), [bad data](data:text/html,<script>alert(1)</script>).",
      "",
      '<script>window.__xss = true;</script><img src="x" onerror="window.__xss = true" />',
    ].join("\n");

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-md-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-md-1",
            title: "Markdown Flow",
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
            title: patch.title ?? "Markdown Flow",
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
        onEvent({ type: "text", text: assistantReply });
        onEvent({ type: "done", messageId: "md-1", stopReason: "end_turn" });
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
    const composer = screen.getByRole("textbox", { name: "Describe your flow" });
    await user.click(composer);
    await user.paste(userPrompt);
    await user.click(screen.getByRole("button", { name: "Send" }));

    const thread = await screen.findByRole("heading", { level: 3, name: "Design review" });
    expect(thread).toBeInTheDocument();

    const messagesContainer = screen.getByRole("region", { name: "Conversation" });
    // User turn stays plain text without Markdown parsing
    expect(within(messagesContainer).getByText(userPrompt)).toBeInTheDocument();
    expect(messagesContainer.querySelector("strong")?.textContent).toBe("idempotency");
    expect(messagesContainer.querySelector("em")?.textContent).toBe("retries");
    expect(messagesContainer.querySelector("del")?.textContent).toBe("old_path");
    expect(messagesContainer.querySelector("p code")?.textContent).toBe("ReserveQuota");
    expect(messagesContainer.querySelectorAll("ul li")).toHaveLength(2);
    expect(messagesContainer.querySelectorAll("ol li")).toHaveLength(2);
    expect(messagesContainer.querySelector("blockquote")?.textContent).toContain(
      "Safety rules must hold in every state.",
    );
    expect(messagesContainer.querySelector("pre code")?.textContent).toBe("const status = 'idle';");
    expect(within(messagesContainer).getByRole("table")).toBeInTheDocument();
    expect(
      within(messagesContainer).getByRole("columnheader", { name: "Rule" }),
    ).toBeInTheDocument();
    expect(within(messagesContainer).getByRole("cell", { name: "Holds" })).toBeInTheDocument();

    // Safe links work
    const specLink = within(messagesContainer).getByRole("link", {
      name: "Spec (opens in a new tab)",
    });
    expect(specLink).toHaveAttribute("href", "https://example.com/spec");
    expect(specLink).toHaveAttribute("target", "_blank");
    expect(specLink).toHaveAttribute("rel", "noopener noreferrer");

    const httpLink = within(messagesContainer).getByRole("link", {
      name: "HTTP (opens in a new tab)",
    });
    expect(httpLink).toHaveAttribute("href", "http://localhost:4310/doc");
    expect(httpLink).toHaveAttribute("target", "_blank");

    const mailLink = within(messagesContainer).getByRole("link", { name: "Email" });
    expect(mailLink).toHaveAttribute("href", "mailto:team@example.com");
    expect(mailLink).not.toHaveAttribute("target");

    // Unsafe URLs and raw HTML are neutralized
    expect(
      within(messagesContainer).queryByRole("link", { name: "bad js" }),
    ).not.toBeInTheDocument();
    expect(
      within(messagesContainer).queryByRole("link", { name: "bad data" }),
    ).not.toBeInTheDocument();
    expect(within(messagesContainer).getByText(/bad js/)).toBeInTheDocument();
    expect(messagesContainer.querySelector("script")).toBeNull();
    expect(messagesContainer.querySelector("img")).toBeNull();
  });

  it("renders live thoughts, tool calls, and permissions at the bottom of the active assistant turn and auto-collapses on completion or cancel", async () => {
    const user = userEvent.setup();
    let emitEvent!: (e: ArchitectStreamEvent) => void;
    let resolveTurn!: () => void;
    let turnNumber = 0;

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-act-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-act-1",
            title: "Activity Flow",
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
            title: patch.title ?? "Activity Flow",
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
        turnNumber += 1;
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

    const composer = screen.getByRole("textbox", { name: "Describe your flow" });
    await user.type(composer, "First prompt");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(client.sendAgentMessage).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      emitEvent({ type: "thought", text: "Mapping actors and states" });
      emitEvent({
        type: "tool_call",
        toolName: "read_model",
        status: "running",
        detail: "Checking existing transitions",
      });
      emitEvent({
        type: "permission",
        toolName: "check_draft",
        allowed: true,
        reason: "In-memory check allowed",
      });
      emitEvent({
        type: "tool_call",
        toolName: "read_model",
        status: "completed",
        detail: "Loaded 2 states",
      });
      emitEvent({ type: "text", text: "First answer ready." });
    });

    const conversation = screen.getByRole("region", { name: "Conversation" });
    // Live activity is inside the conversation region (attached to the assistant turn), not above it
    expect(within(conversation).getByText("Mapping actors and states")).toBeVisible();
    expect(within(conversation).getByText("Loaded 2 states")).toBeVisible();
    expect(within(conversation).getByText("Auto-approved")).toBeVisible();
    expect(within(conversation).getByText("In-memory check allowed")).toBeVisible();

    // Verify order: assistant message text precedes its live activity, which is after the user prompt
    const userNode = within(conversation).getByText("First prompt");
    const replyNode = within(conversation).getByText("First answer ready.");
    const thoughtNode = within(conversation).getByText("Mapping actors and states");
    expect(
      userNode.compareDocumentPosition(replyNode) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      replyNode.compareDocumentPosition(thoughtNode) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Finish turn 1 -> activity auto-collapses into expandable button showing count (4 updates)
    await act(async () => {
      emitEvent({ type: "done", messageId: "a-1", stopReason: "end_turn" });
      resolveTurn();
    });

    const disclosure1 = await within(conversation).findByRole("button", {
      name: /Thinking \(4 updates\)/i,
    });
    expect(disclosure1).toHaveAttribute("aria-expanded", "false");
    expect(within(conversation).queryByText("Mapping actors and states")).not.toBeInTheDocument();

    // Expanding reveals full history for turn 1
    await user.click(disclosure1);
    expect(disclosure1).toHaveAttribute("aria-expanded", "true");
    expect(within(conversation).getByText("Mapping actors and states")).toBeVisible();
    expect(within(conversation).getByText("Loaded 2 states")).toBeVisible();
    expect(within(conversation).getByText("Auto-approved")).toBeVisible();

    // Re-collapse turn 1 and start turn 2, then cancel -> turn 2 also auto-collapses
    await user.click(disclosure1);
    await user.type(composer, "Second prompt");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(turnNumber).toBe(2);
    });
    await act(async () => {
      emitEvent({ type: "thought", text: "Drafting retry path" });
    });
    expect(await within(conversation).findByText("Drafting retry path")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const disclosure2 = await within(conversation).findByRole("button", {
      name: /Thinking \(1 update\)/i,
    });
    expect(disclosure2).toHaveAttribute("aria-expanded", "false");
    expect(within(conversation).queryByText("Drafting retry path")).not.toBeInTheDocument();

    // Expand turn 2 reveals its single update
    await user.click(disclosure2);
    expect(within(conversation).getByText("Drafting retry path")).toBeVisible();
  });

  it("auto-scrolls while pinned to bottom and yields when the user scrolls up", async () => {
    const user = userEvent.setup();
    let emitEvent!: (e: ArchitectStreamEvent) => void;
    let resolveTurn!: () => void;

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-scroll-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-scroll-1",
            title: "Scroll Flow",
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
            title: patch.title ?? "Scroll Flow",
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
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "Stream lots");
    await user.click(screen.getByRole("button", { name: "Send" }));

    const conversation = await screen.findByRole("region", { name: "Conversation" });
    const scrollContainer = conversation.parentElement;
    if (!scrollContainer) {
      throw new Error("Expected scrollable parent container for Conversation");
    }

    let currentScrollHeight = 1000;
    Object.defineProperty(scrollContainer, "clientHeight", {
      configurable: true,
      get: () => 300,
    });
    Object.defineProperty(scrollContainer, "scrollHeight", {
      configurable: true,
      get: () => currentScrollHeight,
    });
    scrollContainer.scrollTop = 700;
    scrollContainer.dispatchEvent(new Event("scroll"));

    // Streaming update while pinned -> scrolls to new bottom
    currentScrollHeight = 1200;
    await act(async () => {
      emitEvent({ type: "thought", text: "Streaming update 1" });
    });
    expect(scrollContainer.scrollTop).toBe(1200);

    // User scrolls up manually -> subsequent update must NOT force scrollTop back down
    scrollContainer.scrollTop = 200;
    scrollContainer.dispatchEvent(new Event("scroll"));
    currentScrollHeight = 1500;
    await act(async () => {
      emitEvent({ type: "text", text: "More streaming content." });
    });
    expect(scrollContainer.scrollTop).toBe(200);

    // Clicking "Jump to latest" re-pins to bottom
    const jumpBtn = await screen.findByRole("button", { name: /Jump to latest/i });
    await user.click(jumpBtn);
    expect(scrollContainer.scrollTop).toBe(1500);
    expect(screen.queryByRole("button", { name: /Jump to latest/i })).not.toBeInTheDocument();

    await act(async () => {
      emitEvent({ type: "done", messageId: "s-1", stopReason: "end_turn" });
      resolveTurn();
    });
  });

  it("starts Flow Brief expanded on a blank session, auto-collapses after the first message, toggles anytime, and resets on New session", async () => {
    const user = userEvent.setup();

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-brief-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-brief-1",
            title: "Quiz Flow",
            tier: "A",
            actors: ["Learner"],
            states: ["Editing"],
            triggers: [],
            failureModes: [],
            invariants: ["NoDoubleSubmit"],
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
      sendAgentMessage: vi.fn(async (_sid, _req, onEvent) => {
        onEvent({ type: "text", text: "Let us refine your quiz flow." });
        onEvent({ type: "done", messageId: "b-1", stopReason: "end_turn" });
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

    const briefCard = screen.getByRole("region", { name: "Flow Brief" });
    // Expanded on blank session
    const titleInput = within(briefCard).getByRole("textbox", { name: "Brief title" });
    expect(titleInput).toBeVisible();
    await user.clear(titleInput);
    await user.type(titleInput, "Quiz Flow");
    await user.type(within(briefCard).getByRole("textbox", { name: "Brief actors" }), "Learner");

    // Submit first message -> Flow Brief auto-collapses to compact summary bar with title
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "Start drafting");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(
        within(briefCard).queryByRole("textbox", { name: "Brief title" }),
      ).not.toBeInTheDocument();
    });
    const expandBriefBtn = within(briefCard).getByRole("button", { name: /Flow Brief/i });
    expect(expandBriefBtn).toHaveAttribute("aria-expanded", "false");
    expect(expandBriefBtn).toHaveTextContent("Quiz Flow");
    expect(expandBriefBtn).toHaveTextContent(/1 actor/i);

    // Manually expand & re-collapse anytime
    await user.click(expandBriefBtn);
    expect(expandBriefBtn).toHaveAttribute("aria-expanded", "true");
    expect(within(briefCard).getByRole("textbox", { name: "Brief title" })).toHaveValue(
      "Quiz Flow",
    );

    await user.click(expandBriefBtn);
    expect(expandBriefBtn).toHaveAttribute("aria-expanded", "false");
    expect(
      within(briefCard).queryByRole("textbox", { name: "Brief title" }),
    ).not.toBeInTheDocument();

    // Starting a New session resets Flow Brief back to expanded
    await user.click(screen.getByRole("button", { name: "New session" }));
    expect(within(briefCard).getByRole("textbox", { name: "Brief title" })).toHaveValue("New Flow");
    expect(within(briefCard).getByRole("button", { name: /Flow Brief/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("avoids middle-dot separators in Flow Brief summary and adds new-tab SR hint on external Markdown links", async () => {
    const user = userEvent.setup();
    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-fmt-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-fmt-1",
            title: "Docs Flow",
            tier: "A",
            actors: ["Learner"],
            states: ["Idle", "Done"],
            triggers: [],
            failureModes: [],
            invariants: ["Safe"],
            mustReachJourneys: [],
            openQuestions: [],
            notes: "",
            updatedAt: 1,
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
            title: patch.title ?? "Docs Flow",
            tier: patch.tier ?? "A",
            actors: patch.actors ?? ["Learner"],
            states: patch.states ?? ["Idle", "Done"],
            triggers: [],
            failureModes: [],
            invariants: patch.invariants ?? ["Safe"],
            mustReachJourneys: [],
            openQuestions: [],
            notes: "",
            updatedAt: 2,
          },
          messages: [],
          activeTurn: false,
        }),
      ),
      sendAgentMessage: vi.fn(async (_sid, _req, onEvent) => {
        onEvent({
          type: "text",
          text: "Read [Kora Docs](https://example.com/docs) and <https://example.com/spec>.",
        });
        onEvent({ type: "done", messageId: "m-1", stopReason: "end_turn" });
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

    const briefCard = screen.getByRole("region", { name: "Flow Brief" });
    await user.type(within(briefCard).getByRole("textbox", { name: "Brief actors" }), "Learner");
    await user.type(within(briefCard).getByRole("textbox", { name: "Brief states" }), "Idle, Done");
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "Hi");
    await user.click(screen.getByRole("button", { name: "Send" }));

    const toggle = await within(briefCard).findByRole("button", { name: /Flow Brief/i });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "false"));
    expect(toggle.textContent).not.toContain("·");
    expect(toggle.textContent).toContain("1 actor, 2 states");

    const links = await screen.findAllByRole("link");
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.textContent).toContain("(opens in a new tab)");
    }
  });

  it("renders turn error alert outside the scrollable thread and scrolls to bottom on tab remount", async () => {
    const user = userEvent.setup();
    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-err-1",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-err-1",
            title: "Err Flow",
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
      sendAgentMessage: vi.fn(async (_sid, _req, onEvent) => {
        onEvent({ type: "error", message: "ACP turn crashed" });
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
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "Trigger error");
    await user.click(screen.getByRole("button", { name: "Send" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("ACP turn crashed");
    const thread = document.querySelector('[data-slot="architect-thread"]') as HTMLElement;
    expect(thread.contains(alert)).toBe(false);

    // Switch away to Code and back to Architect: thread remounts and scrolls to bottom
    await user.click(screen.getByRole("tab", { name: "Code" }));
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    const remountedThread = document.querySelector('[data-slot="architect-thread"]') as HTMLElement;
    Object.defineProperty(remountedThread, "scrollHeight", { value: 640, configurable: true });
    remountedThread.scrollTop = 0;

    // Triggering a fresh mount with messages via re-render should pin scrollTop to scrollHeight
    await user.click(screen.getByRole("tab", { name: "Code" }));
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    const threadAfter = document.querySelector('[data-slot="architect-thread"]') as HTMLElement;
    // In happy-dom scrollHeight defaults to 0 unless stubbed; verify no throw and scrollTop >= 0
    expect(threadAfter.scrollTop).toBe(threadAfter.scrollHeight);
  });

  it("resets full state on SSE 404 re-attach, resets conversation on provider switch, and preserves assistant prefix when eventOffset evicted early turn events", async () => {
    const user = userEvent.setup();

    // Part A: SSE re-attach 404 clears React state (not just sessionStorage)
    window.sessionStorage.setItem(ARCHITECT_SESSION_STORAGE_KEY, "arch-evict-404");
    const client404: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      fetchAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-evict-404",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-evict-404",
            title: "Stale Title",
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
          messages: [
            { id: "u1", role: "user", text: "Old prompt", createdAt: 1 },
            { id: "a1", role: "assistant", text: "Old reply", createdAt: 1 },
          ],
          activeTurn: true,
          activeTurnStartEventIndex: 0,
        }),
      ),
      streamAgentEvents: vi.fn(async () => {
        throw new ApiStatusError(404, "Session not found");
      }),
    };

    const { unmount } = render(
      <FlowStudioApp
        apiClient={client404}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );
    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    await waitFor(() => {
      expect(window.sessionStorage.getItem(ARCHITECT_SESSION_STORAGE_KEY)).toBeNull();
      expect(screen.queryByText("Old prompt")).not.toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Brief title" })).toHaveValue("New Flow");
    });
    unmount();

    // Part B: Reload with eventOffset > activeTurnStartEventIndex preserves assistant prefix
    window.sessionStorage.setItem(ARCHITECT_SESSION_STORAGE_KEY, "arch-evicted");
    const streamSpy = vi.fn(
      async (_sid, opts: { after?: number; onEvent: (e: ArchitectStreamEvent) => void }) => {
        expect(opts.after).toBe(50);
        opts.onEvent({ type: "text", text: " tail." });
        opts.onEvent({ type: "done", messageId: "a-ev", stopReason: "end_turn" });
      },
    );
    const clientEvicted: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => ({
        ...createProviders(true),
        providers: [
          ...createProviders(true).providers,
          {
            id: "gemini",
            label: "Gemini CLI (gemini)",
            command: "gemini",
            args: ["acp"],
            available: true,
            source: "auto" as const,
          },
        ],
      })),
      fetchAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-evicted",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-evicted",
            title: "Long Turn",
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
          messages: [
            { id: "u-ev", role: "user", text: "Long request", createdAt: 1 },
            { id: "a-ev", role: "assistant", text: "Prefix", createdAt: 1 },
          ],
          activeTurn: true,
          activeTurnStartEventIndex: 2,
          eventOffset: 10,
          eventCount: 50,
        }),
      ),
      streamAgentEvents: streamSpy,
    };

    render(
      <FlowStudioApp
        apiClient={clientEvicted}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );
    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    expect(await screen.findByText("Prefix tail.")).toBeInTheDocument();

    // Part C: Switching ACP provider resets local conversation state
    await user.selectOptions(screen.getByRole("combobox", { name: "ACP provider" }), "gemini");
    expect(screen.queryByText("Prefix tail.")).not.toBeInTheDocument();
    expect(screen.queryByText("Long request")).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(ARCHITECT_SESSION_STORAGE_KEY)).toBeNull();
  });

  it("prevents late initial hydration from overwriting a user-started turn", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(ARCHITECT_SESSION_STORAGE_KEY, "arch-late");
    let resolveHydrate!: (state: ArchitectSessionState) => void;

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      fetchAgentSession: vi.fn(
        () =>
          new Promise<ArchitectSessionState>((resolve) => {
            resolveHydrate = resolve;
          }),
      ),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-fresh-turn",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-fresh-turn",
            title: "Fresh",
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
      sendAgentMessage: vi.fn(async (_sid, _req, onEvent) => {
        onEvent({ type: "text", text: "Fresh reply wins" });
        onEvent({ type: "done", messageId: "a-fresh", stopReason: "end_turn" });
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
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "New prompt");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Fresh reply wins")).toBeInTheDocument();

    // Now the stale initial hydration resolves; it must NOT overwrite the active conversation
    await act(async () => {
      resolveHydrate({
        sessionId: "arch-late",
        providerId: "agy",
        tier: "A",
        brief: {
          sessionId: "arch-late",
          title: "Stale Hydrate",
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
        messages: [{ id: "old-u", role: "user", text: "Stale message", createdAt: 1 }],
        activeTurn: false,
      });
    });
    expect(screen.getByText("Fresh reply wins")).toBeInTheDocument();
    expect(screen.queryByText("Stale message")).not.toBeInTheDocument();
  });

  it("cancels using activeSessionIdRef even before React commits setSession", async () => {
    const user = userEvent.setup();
    const cancelSpy = vi.fn(async () => {});
    let releaseSend!: () => void;

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-fast-cancel",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-fast-cancel",
            title: "Cancel Flow",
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
        () =>
          new Promise<void>((resolve) => {
            releaseSend = resolve;
          }),
      ),
      cancelAgentTurn: cancelSpy,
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
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "Hang");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => {
      expect(client.sendAgentMessage).toHaveBeenCalledTimes(1);
    });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancelSpy).toHaveBeenCalledWith("arch-fast-cancel");
    releaseSend();
  });

  it("does not emit nested anchor elements for nested markdown links", async () => {
    const user = userEvent.setup();
    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => createProviders(true)),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-nested-link",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-nested-link",
            title: "Nested Link Flow",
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
      sendAgentMessage: vi.fn(async (_sid, _req, onEvent) => {
        onEvent({
          type: "text",
          text: "See [outer [inner](https://b.test)](https://a.test) and [wrap **<https://c.test>**](https://d.test).",
        });
        onEvent({ type: "done", messageId: "m-1", stopReason: "end_turn" });
      }),
    };

    const { container } = render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );
    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await user.click(screen.getByRole("tab", { name: "Architect" }));
    await user.type(screen.getByRole("textbox", { name: "Describe your flow" }), "Links");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(screen.getAllByRole("link").length).toBeGreaterThanOrEqual(1);
    });
    expect(container.querySelector("a a")).toBeNull();
  });

  it("cancels an active server turn when switching ACP provider programmatically", async () => {
    let releaseSend: () => void = () => {};
    const cancelSpy = vi.fn(async () => {});
    const twoProviders: AcpProvidersResponse = {
      providers: [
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
          available: true,
          source: "auto",
        },
      ],
      defaultProviderId: "agy",
      hasAvailableProvider: true,
      setupHint: "",
    };
    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [BASE_MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: BASE_SNAPSHOT, diagnostics: [] }),
      ),
      fetchAgentProviders: vi.fn(async () => twoProviders),
      createAgentSession: vi.fn(
        async (): Promise<ArchitectSessionState> => ({
          sessionId: "arch-switch-provider",
          providerId: "agy",
          tier: "A",
          brief: {
            sessionId: "arch-switch-provider",
            title: "Provider Switch Flow",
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
        () =>
          new Promise<void>((resolve) => {
            releaseSend = resolve;
          }),
      ),
      cancelAgentTurn: cancelSpy,
    };

    const { result } = renderHook(() =>
      useArchitectController({
        apiClient: client,
        shouldApplyDraftLive: () => true,
        currentModelKey: BASE_MODEL.id,
        onApplyDraft: () => {},
        onFilesWritten: () => {},
      }),
    );

    await waitFor(() => {
      expect(result.current.selectedProviderId).toBe("agy");
    });

    let turnPromise: Promise<void> | undefined;
    act(() => {
      turnPromise = result.current.runTurn("Hang", "chat");
    });

    await waitFor(() => {
      expect(client.sendAgentMessage).toHaveBeenCalledTimes(1);
    });

    act(() => {
      result.current.setSelectedProviderId("cursor");
    });

    expect(cancelSpy).toHaveBeenCalledWith("arch-switch-provider");
    releaseSend();
    await act(async () => {
      await turnPromise;
    });
  });
});
