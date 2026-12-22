import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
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
import type { FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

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
});
