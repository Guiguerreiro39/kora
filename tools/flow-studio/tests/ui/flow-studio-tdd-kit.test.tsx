import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckResponse,
  DiscoveredModel,
  FlowModelSnapshot,
  ModelsResponse,
  TddKitRequest,
  TddKitResponse,
} from "../../shared/snapshot.ts";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import { FileConflictClientError, type FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

const MODEL: DiscoveredModel = {
  id: "web/src/features/demo/demo.tla.ts",
  title: "Demo Lifecycle",
  sourceKind: "tla-ts",
  entryPath: "web/src/features/demo/demo.tla.ts",
  files: [{ path: "web/src/features/demo/demo.tla.ts", role: "entry", editable: true }],
};

const SNAPSHOT: FlowModelSnapshot = {
  schemaVersion: 1,
  modelId: MODEL.id,
  title: "Demo Lifecycle",
  engine: "tla-ts",
  sourceKind: "tla-ts",
  stats: {
    distinctStates: 2,
    totalTransitions: 1,
    initialStates: 1,
    maxDepth: 1,
    durationMs: 5,
    truncated: false,
  },
  projection: { mode: "raw", availableVariables: ["phase"], activeVariables: ["phase"] },
  invariants: [{ name: "ValidPhase", kind: "invariant", outcome: "holds" }],
  groups: [],
  quotientNodes: [
    {
      id: "idle",
      label: "idle",
      isInitial: true,
      isTerminal: false,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
    {
      id: "done",
      label: "done",
      isInitial: false,
      isTerminal: true,
      concreteStateCount: 1,
      selfLoopActions: [],
      invariantStatus: "holds",
      brokenInvariantNames: [],
      brokenConcreteStateCount: 0,
    },
  ],
  quotientEdges: [
    {
      id: "idle-->done::finish",
      source: "idle",
      target: "done",
      label: "finish",
      actions: ["finish"],
      transitionCount: 1,
      onCounterexampleOf: [],
    },
  ],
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

function buildKitResponse(req: TddKitRequest = {}): TddKitResponse {
  const tier = req.tier ?? "A";
  const targetDir = req.targetDir ?? "web/src/features/demo";
  const baseName = req.baseName ?? "demo";

  if (tier === "B") {
    return {
      modelId: MODEL.id,
      title: SNAPSHOT.title,
      tier: "B",
      sourceKind: "tla-ts",
      targetDir,
      baseName,
      includePropertyAdapter: false,
      boundedIncomplete: false,
      truncated: false,
      files: [
        {
          path: `${targetDir}/${baseName}.covering-traces.json`,
          role: "covering-traces",
          label: "ITF covering traces fixture",
          content: '{"#meta":{"format":"ITF"},"vars":["phase"],"states":[]}',
          diff: '--- /dev/null\n+++ b/fixture.json\n@@ -0,0 +1,1 @@\n+{"#meta":{"format":"ITF"}}',
          existsOnDisk: false,
          writable: false,
          exportOnly: true,
          writeRestrictionReason: "Export-only fixture (.json is excluded from allowlist).",
        },
        {
          path: `${targetDir}/${baseName}.model.test.ts`,
          role: "test",
          label: "Red-first ActionDriver test",
          content: "// ActionDriver skeleton",
          diff: "--- /dev/null\n+++ b/demo.model.test.ts\n@@ -0,0 +1,1 @@\n+// ActionDriver skeleton",
          existsOnDisk: false,
          writable: true,
        },
      ],
      coveringTraces: [],
      handoffMarkdown: "# Spec Handoff: Demo Lifecycle (Tier B)\n\n## Source-Binding Checklist",
    };
  }

  return {
    modelId: MODEL.id,
    title: SNAPSHOT.title,
    tier: "A",
    sourceKind: "tla-ts",
    targetDir,
    baseName,
    includePropertyAdapter: req.includePropertyAdapter !== false,
    boundedIncomplete: false,
    truncated: false,
    files: [
      {
        path: `${targetDir}/${baseName}.machine.ts`,
        role: "machine",
        label: "Machine kernel",
        content: "export function stepDemo() {}\nexport function transitionDemo() {}",
        diff: "--- a/demo.machine.ts\n+++ b/demo.machine.ts\n@@ -1,1 +1,2 @@\n-old line\n+export function stepDemo() {}",
        existsOnDisk: true,
        writable: true,
      },
      {
        path: `${targetDir}/${baseName}.machine.test.ts`,
        role: "test",
        label: "Red-first Vitest suite",
        content: 'import { describe } from "vitest";',
        diff: '--- /dev/null\n+++ b/demo.machine.test.ts\n@@ -0,0 +1,1 @@\n+import { describe } from "vitest";',
        existsOnDisk: false,
        writable: true,
      },
    ],
    coveringTraces: [
      {
        id: "bucket:idle",
        title: 'Reach bucket "idle"',
        kind: "bucket",
        stepCount: 0,
        actions: [],
        targetBucketId: "idle",
        steps: [],
      },
    ],
    handoffMarkdown:
      "# Spec Handoff: Demo Lifecycle (Tier A)\n\n- `ValidPhase` (invariant): **holds**",
  };
}

describe("Promote to TDD modal UI (#202)", () => {
  it("opens dialog, switches Tier A/B, shows diffs & handoff, cancels without writes, and approves only allowlisted writable files", async () => {
    const user = userEvent.setup();
    const generateTddKit = vi.fn(async (_modelId: string, req?: TddKitRequest) =>
      buildKitResponse(req),
    );
    const saveFile = vi.fn(async (req) => ({ path: req.path, mtimeMs: Date.now() }));
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: SNAPSHOT, diagnostics: [] }),
      ),
      generateTddKit,
      saveFile,
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });

    // Open modal
    await user.click(screen.getByRole("button", { name: "Promote to TDD" }));
    const dialog = await screen.findByRole("dialog", { name: "Promote to TDD Kit" });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    // Tier A preview renders EXISTS + NEW badges and unified diff
    expect(await within(dialog).findByText("EXISTS")).toBeInTheDocument();
    expect(within(dialog).getByText("NEW")).toBeInTheDocument();
    expect(within(dialog).getByText("-old line")).toBeInTheDocument();
    expect(within(dialog).getByText("+export function stepDemo() {}")).toBeInTheDocument();

    // Copy Spec Handoff
    await user.click(within(dialog).getByRole("button", { name: "Copy Spec Handoff" }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("# Spec Handoff: Demo Lifecycle (Tier A)"),
    );
    expect(within(dialog).getByText(/ValidPhase/)).toBeInTheDocument();

    // Deny / Cancel writes zero files
    await user.click(within(dialog).getByRole("button", { name: "Deny / Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Promote to TDD Kit" })).not.toBeInTheDocument();
    expect(saveFile).not.toHaveBeenCalled();

    // Reopen, switch to Tier B, verify export-only fixture cannot be checked or written
    await user.click(screen.getByRole("button", { name: "Promote to TDD" }));
    const reopened = await screen.findByRole("dialog", { name: "Promote to TDD Kit" });
    await user.click(within(reopened).getByRole("button", { name: "Tier B (TLA+ Driver)" }));

    expect(await within(reopened).findByText("EXPORT-ONLY")).toBeInTheDocument();
    const fixtureCheckbox = within(reopened).getByRole("checkbox", {
      name: "Include demo.covering-traces.json",
    });
    expect(fixtureCheckbox).toBeDisabled();

    // Approve & Write Files writes ONLY checked allowlisted writable file with create: true
    await user.click(within(reopened).getByRole("button", { name: "Approve & Write Files" }));
    expect(saveFile).toHaveBeenCalledTimes(1);
    expect(saveFile).toHaveBeenCalledWith({
      path: "web/src/features/demo/demo.model.test.ts",
      content: "// ActionDriver skeleton",
      create: true,
    });
    expect(await within(reopened).findByText(/Wrote 1 file/)).toBeInTheDocument();
  });

  it("closes on Escape and surfaces 409 FileConflict errors cleanly", async () => {
    const user = userEvent.setup();
    const saveFile = vi.fn(async () => {
      throw new FileConflictClientError({
        error: "File already exists on disk: web/src/features/demo/demo.machine.test.ts",
        path: "web/src/features/demo/demo.machine.test.ts",
        diskContent: "// existing",
        diskMtimeMs: 123,
      });
    });

    const client: FlowStudioApiClient = {
      fetchModels: vi.fn(async (): Promise<ModelsResponse> => ({ models: [MODEL] })),
      runCheck: vi.fn(
        async (): Promise<CheckResponse> => ({ snapshot: SNAPSHOT, diagnostics: [] }),
      ),
      generateTddKit: vi.fn(async (_id, req) => buildKitResponse(req)),
      saveFile,
    };

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayout}
        EditorSurface={() => <div data-testid="editor-stub" />}
      />,
    );

    await screen.findByRole("heading", { name: "Demo Lifecycle" });
    await user.click(screen.getByRole("button", { name: "Promote to TDD" }));
    const dialog = await screen.findByRole("dialog", { name: "Promote to TDD Kit" });
    await within(dialog).findByText("NEW");

    // Approve hits 409 Conflict -> surfaced cleanly in alert
    await user.click(within(dialog).getByRole("button", { name: "Approve & Write Files" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(/File already exists on disk/);

    // Escape closes modal
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Promote to TDD Kit" })).not.toBeInTheDocument();
  });
});
