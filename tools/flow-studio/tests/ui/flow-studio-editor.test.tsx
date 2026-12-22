import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  CheckRequest,
  CheckResponse,
  DiscoveredModel,
  FileReadResponse,
  FileWriteRequest,
  FileWriteResponse,
  FlowModelSnapshot,
  ModelsResponse,
} from "../../shared/snapshot.ts";
import type { EditorSurfaceProps } from "../../src/components/monaco-surface.tsx";
import { FlowStudioApp } from "../../src/flow-studio-app.tsx";
import { FileConflictClientError, type FlowStudioApiClient } from "../../src/lib/api-client.ts";
import type { GraphLayoutFn, QuotientNodeData } from "../../src/lib/elk-layout.ts";

function TestEditorSurface({
  activePath,
  value,
  readOnly,
  onChange,
  onSave,
  onRunCheck,
}: EditorSurfaceProps) {
  return (
    <textarea
      data-testid="test-editor-surface"
      data-active-path={activePath}
      aria-label={`Editor for ${activePath}`}
      value={value}
      readOnly={readOnly}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          onSave?.();
        } else if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
          event.preventDefault();
          onRunCheck?.();
        }
      }}
    />
  );
}

const ENTRY_PATH = "api/src/counter/counter.tla.ts";
const MACHINE_PATH = "api/src/counter/counter.machine.ts";

const INITIAL_MODELS: DiscoveredModel[] = [
  {
    id: ENTRY_PATH,
    title: "Counter Flow",
    sourceKind: "tla-ts",
    entryPath: ENTRY_PATH,
    files: [
      { path: ENTRY_PATH, role: "entry", editable: true },
      { path: MACHINE_PATH, role: "machine", editable: true },
    ],
  },
];

function makeSnapshot(overrides: Partial<FlowModelSnapshot> = {}): FlowModelSnapshot {
  return {
    schemaVersion: 1,
    modelId: ENTRY_PATH,
    title: "Counter Flow",
    engine: "tla-ts",
    sourceKind: "tla-ts",
    stats: {
      distinctStates: 3,
      totalTransitions: 6,
      initialStates: 1,
      maxDepth: 2,
      durationMs: 18,
      truncated: false,
      ...(overrides.stats ?? {}),
    },
    projection: {
      mode: "raw",
      availableVariables: ["state"],
      activeVariables: ["state"],
    },
    invariants: [{ name: "Bounded", kind: "invariant", outcome: "holds" }],
    groups: [],
    quotientNodes: [
      {
        id: "count=0",
        label: "count=0",
        isInitial: true,
        isTerminal: false,
        concreteStateCount: 1,
        selfLoopActions: [],
        invariantStatus: "holds",
        brokenInvariantNames: [],
        brokenConcreteStateCount: 0,
      },
    ],
    quotientEdges: [],
    ...overrides,
  };
}

const stubLayoutGraph: GraphLayoutFn = async (snapshot) => ({
  nodes: snapshot.quotientNodes.map((qNode, idx) => {
    const data: QuotientNodeData = { node: qNode };
    return {
      id: qNode.id,
      type: "quotientStage",
      position: { x: idx * 260, y: 40 },
      style: { width: 240, height: 100 },
      data,
    };
  }),
  edges: [],
});

interface MockHarnessOptions {
  snapshot?: FlowModelSnapshot;
  saveConflictOnFirst?: boolean;
}

function createEditorApiHarness(options: MockHarnessOptions = {}) {
  const fileContents = new Map<string, { content: string; mtimeMs: number }>([
    [
      ENTRY_PATH,
      {
        content: 'import { step } from "./counter.machine.ts";\nlet c = 0;\n',
        mtimeMs: 1000,
      },
    ],
    [
      MACHINE_PATH,
      {
        content: "export const step = (n: number) => (n < 2 ? n + 1 : n);\n",
        mtimeMs: 2000,
      },
    ],
  ]);

  let models = [...INITIAL_MODELS];
  let conflictRemaining = Boolean(options.saveConflictOnFirst);

  const fetchModels = vi.fn(async (): Promise<ModelsResponse> => ({ models: [...models] }));

  const readFile = vi.fn(async (filePath: string): Promise<FileReadResponse> => {
    const entry = fileContents.get(filePath);
    if (!entry) {
      throw new Error(`Not found: ${filePath}`);
    }
    return { path: filePath, content: entry.content, mtimeMs: entry.mtimeMs };
  });

  const saveFile = vi.fn(async (req: FileWriteRequest): Promise<FileWriteResponse> => {
    if (conflictRemaining && !req.force) {
      conflictRemaining = false;
      throw new FileConflictClientError({
        error: "File changed on disk since it was loaded",
        path: req.path,
        diskContent: "// external disk version\nlet c = 99;\n",
        diskMtimeMs: 9999,
      });
    }

    const nextMtime = Date.now();
    fileContents.set(req.path, { content: req.content, mtimeMs: nextMtime });

    if (req.create && !models.some((m) => m.entryPath === req.path)) {
      models = [
        ...models,
        {
          id: req.path,
          title:
            req.path
              .split("/")
              .pop()
              ?.replace(/\.tla\.ts$/, "") ?? "Saved Flow",
          sourceKind: "tla-ts",
          entryPath: req.path,
          files: [{ path: req.path, role: "entry", editable: true }],
        },
      ];
    }

    return { path: req.path, mtimeMs: nextMtime };
  });

  const runCheck = vi.fn(async (req: CheckRequest): Promise<CheckResponse> => {
    const snapshot =
      options.snapshot ??
      makeSnapshot({
        modelId: req.modelId ?? req.entryPath ?? ENTRY_PATH,
        title: req.entryPath?.includes("scratch") ? "scratch-flow" : "Counter Flow",
      });
    return {
      snapshot,
      compiledTla: "---- MODULE ProgramCode ----\n\\* compiled TLA+ preview\n====",
      diagnostics: [],
    };
  });

  const client: FlowStudioApiClient = {
    fetchModels,
    runCheck,
    readFile,
    saveFile,
  };

  return { client, fetchModels, readFile, saveFile, runCheck };
}

describe("FlowStudioApp — Editor, Live Check, Save, Conflict & Layout", () => {
  it("supports multi-tab switching, read-only Compiled TLA+ tab, dirty edit -> debounced in-memory check, and Revert", async () => {
    const user = userEvent.setup();
    const { client, runCheck, saveFile } = createEditorApiHarness();

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={TestEditorSurface}
        debounceMs={30}
      />,
    );

    // Wait for initial files to load into editor
    const editor = (await screen.findByTestId("test-editor-surface")) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(editor.value).toContain("counter.machine.ts");
    });

    // Multi-tab bar shows .tla.ts, .machine.ts, and read-only Compiled TLA+
    const tabBar = screen.getByRole("tablist", { name: "Model files" });
    expect(within(tabBar).getByRole("tab", { name: /counter\.tla\.ts/ })).toBeInTheDocument();
    expect(within(tabBar).getByRole("tab", { name: /counter\.machine\.ts/ })).toBeInTheDocument();
    const compiledTab = within(tabBar).getByRole("tab", { name: /Compiled TLA\+/ });
    expect(compiledTab).toBeInTheDocument();

    // Switch to .machine.ts tab
    await user.click(within(tabBar).getByRole("tab", { name: /counter\.machine\.ts/ }));
    expect(editor.value).toContain("export const step");

    // Switch to Compiled TLA+ tab -> read-only, Save & Revert disabled
    await user.click(compiledTab);
    expect(editor).toHaveAttribute("readonly");
    expect(editor.value).toContain("MODULE ProgramCode");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Revert" })).toBeDisabled();

    // Switch back to entry tab and edit
    await user.click(within(tabBar).getByRole("tab", { name: /counter\.tla\.ts/ }));
    runCheck.mockClear();

    fireEvent.change(editor, {
      target: { value: 'import { step } from "./counter.machine.ts";\nlet c = 42;\n' },
    });

    // Tab is marked dirty with dot, Save & Revert become enabled
    const entryTab = within(tabBar).getByRole("tab", { name: /counter\.tla\.ts/ });
    expect(entryTab).toHaveAttribute("data-dirty", "true");
    expect(within(entryTab).getByLabelText("Unsaved changes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Revert" })).toBeEnabled();

    // Debounced in-memory check fires with edited files map, WITHOUT calling saveFile
    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith(
        expect.objectContaining({
          modelId: ENTRY_PATH,
          files: expect.objectContaining({
            [ENTRY_PATH]: 'import { step } from "./counter.machine.ts";\nlet c = 42;\n',
          }),
        }),
      );
    });
    expect(saveFile).not.toHaveBeenCalled();

    // Revert restores disk content and clears dirty state
    await user.click(screen.getByRole("button", { name: "Revert" }));
    expect(editor.value).toBe('import { step } from "./counter.machine.ts";\nlet c = 0;\n');
    expect(entryTab).toHaveAttribute("data-dirty", "false");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("handles explicit Save with expectedMtimeMs and resolves 409 Conflict via Reload from Disk or Force Overwrite", async () => {
    const user = userEvent.setup();

    // Scenario A: 409 Conflict -> Reload from Disk
    const harnessA = createEditorApiHarness({ saveConflictOnFirst: true });
    const { unmount } = render(
      <FlowStudioApp
        apiClient={harnessA.client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={TestEditorSurface}
        debounceMs={30}
      />,
    );

    const editorA = (await screen.findByTestId("test-editor-surface")) as HTMLTextAreaElement;
    await waitFor(() => expect(editorA.value).toContain("let c = 0;"));

    fireEvent.change(editorA, { target: { value: "// my local edit\nlet c = 7;\n" } });
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(harnessA.saveFile).toHaveBeenCalledWith({
      path: ENTRY_PATH,
      content: "// my local edit\nlet c = 7;\n",
      expectedMtimeMs: 1000,
    });

    const conflictBanner = await screen.findByRole("alert");
    expect(conflictBanner).toHaveTextContent("File changed on disk since it was loaded");

    await user.click(screen.getByRole("button", { name: "Reload from Disk" }));
    expect(editorA.value).toBe("// external disk version\nlet c = 99;\n");
    expect(screen.queryByRole("button", { name: "Reload from Disk" })).not.toBeInTheDocument();
    unmount();

    // Scenario B: 409 Conflict -> Force Overwrite
    const harnessB = createEditorApiHarness({ saveConflictOnFirst: true });
    render(
      <FlowStudioApp
        apiClient={harnessB.client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={TestEditorSurface}
        debounceMs={30}
      />,
    );

    const editorB = (await screen.findByTestId("test-editor-surface")) as HTMLTextAreaElement;
    await waitFor(() => expect(editorB.value).toContain("let c = 0;"));

    fireEvent.change(editorB, { target: { value: "// forced edit\nlet c = 8;\n" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("button", { name: "Force Overwrite" });

    await user.click(screen.getByRole("button", { name: "Force Overwrite" }));
    await waitFor(() => {
      expect(harnessB.saveFile).toHaveBeenLastCalledWith({
        path: ENTRY_PATH,
        content: "// forced edit\nlet c = 8;\n",
        force: true,
      });
    });
    expect(screen.queryByRole("button", { name: "Force Overwrite" })).not.toBeInTheDocument();
  });

  it("opens + New Scratch Flow in memory, checks it immediately, and persists via Save As…", async () => {
    const user = userEvent.setup();
    const { client, runCheck, saveFile, fetchModels } = createEditorApiHarness();

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={TestEditorSurface}
        debounceMs={30}
      />,
    );

    await screen.findByTestId("test-editor-surface");
    runCheck.mockClear();

    await user.click(screen.getByRole("button", { name: "+ New Scratch Flow" }));

    const editor = screen.getByTestId("test-editor-surface") as HTMLTextAreaElement;
    expect(editor.value).toContain("BoundedRevisions");
    expect(saveFile).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceKind: "tla-ts",
          files: expect.objectContaining({
            "tools/flow-studio/models/scratch-flow.tla.ts":
              expect.stringContaining("BoundedRevisions"),
          }),
        }),
      );
    });

    // Clicking Save on unsaved scratch flow opens Save As… panel
    await user.click(screen.getByRole("button", { name: "Save" }));
    const pathInput = screen.getByLabelText("Save As (repo-relative path)");
    await user.clear(pathInput);
    await user.type(pathInput, "web/src/features/progress/model/my-flow.tla.ts");
    await user.click(screen.getByRole("button", { name: "Save File" }));

    await waitFor(() => {
      expect(saveFile).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "web/src/features/progress/model/my-flow.tla.ts",
          create: true,
        }),
      );
    });
    expect(fetchModels).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("button", { name: /my-flow/i })).toBeInTheDocument();
  });

  it("suppresses auto-check when Auto-run is OFF until manual Run or Cmd+Enter, passes custom limits, and toggles Focus Code / Focus Graph + truncated banner", async () => {
    const user = userEvent.setup();
    const truncatedSnap = makeSnapshot({
      stats: {
        distinctStates: 250,
        totalTransitions: 500,
        initialStates: 1,
        maxDepth: 12,
        durationMs: 44,
        truncated: true,
        capReason: "state_limit",
      },
    });
    const { client, runCheck } = createEditorApiHarness({ snapshot: truncatedSnap });

    render(
      <FlowStudioApp
        apiClient={client}
        layoutGraph={stubLayoutGraph}
        EditorSurface={TestEditorSurface}
        debounceMs={20}
      />,
    );

    const editor = (await screen.findByTestId("test-editor-surface")) as HTMLTextAreaElement;
    await waitFor(() => expect(editor.value).toContain("let c = 0;"));

    // Truncated guardrail banner is visible
    const truncatedBanner = await screen.findByRole("status");
    expect(truncatedBanner).toHaveTextContent(/State cap/i);
    expect(truncatedBanner).toHaveTextContent(/250 distinct states/i);

    // Toggle Auto-run OFF
    const autoRunToggle = screen.getByRole("switch", { name: /Auto-run/i });
    expect(autoRunToggle).toHaveAttribute("aria-checked", "true");
    await user.click(autoRunToggle);
    expect(autoRunToggle).toHaveAttribute("aria-checked", "false");

    runCheck.mockClear();

    // Edit while Auto-run is OFF -> should NOT trigger runCheck automatically
    fireEvent.change(editor, { target: { value: "let c = 5;\n" } });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(runCheck).not.toHaveBeenCalled();

    // Update Max states & Timeout (ms) limits
    const maxStatesInput = screen.getByLabelText("Max states");
    fireEvent.change(maxStatesInput, { target: { value: "2500" } });
    const timeoutInput = screen.getByLabelText("Timeout (ms)");
    fireEvent.change(timeoutInput, { target: { value: "4000" } });

    // Manual Run click triggers check with custom limits and edited files
    await user.click(screen.getByRole("button", { name: /Run/i }));
    await waitFor(() => {
      expect(runCheck).toHaveBeenCalledWith(
        expect.objectContaining({
          modelId: ENTRY_PATH,
          files: expect.objectContaining({ [ENTRY_PATH]: "let c = 5;\n" }),
          limits: { maxStates: 2500, timeoutMs: 4000 },
        }),
      );
    });

    // Cmd+Enter inside editor triggers manual check too
    runCheck.mockClear();
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    await waitFor(() => expect(runCheck).toHaveBeenCalledTimes(1));

    // Layout mode switches: Focus Code hides Graph, Focus Graph hides Editor, Split restores both
    await user.click(screen.getByRole("button", { name: "Focus Code" }));
    expect(screen.getByTestId("test-editor-surface")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fit view" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Focus Graph" }));
    expect(screen.queryByTestId("test-editor-surface")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fit view" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Split" }));
    expect(screen.getByTestId("test-editor-surface")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fit view" })).toBeInTheDocument();
  });
});
